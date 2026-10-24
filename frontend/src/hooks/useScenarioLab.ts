import { useEffect, useRef, useState } from 'react'
import { api, isDemoMode } from '../services/api'
import { baselineOrigins, baselineParameters, hasResourceOverrides, parameterKey, v1Request, validateLabParameters } from '../services/labParameters'
import { scenarioLabAdapter } from '../services/scenarioLab'
import type { MonteCarloResponse, ScenarioProvenance } from '../types/api'
import type { BriefingData, LabParameters, ParameterOrigins, SavedScenario } from '../types/scenarioLab'
import type { useDashboard } from './useDashboard'

export function useScenarioLab(dashboard: ReturnType<typeof useDashboard>) {
  const [description, setDescription] = useState('')
  const [draft, setDraft] = useState<LabParameters>({ ...baselineParameters })
  const [origins, setOrigins] = useState<ParameterOrigins>({ ...baselineOrigins })
  const [confirmedKey, setConfirmedKey] = useState<string | null>(null)
  const [parserPending, setParserPending] = useState(false)
  const [parserError, setParserError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [provenance, setProvenance] = useState<ScenarioProvenance | null>(null)
  const [provenanceUnavailable, setProvenanceUnavailable] = useState(false)
  const [scenarioA, setScenarioA] = useState<SavedScenario | null>(null)
  const [scenarioB, setScenarioB] = useState<SavedScenario | null>(null)
  const [uncertainty, setUncertainty] = useState<MonteCarloResponse | null>(null)
  const [uncertaintyPending, setUncertaintyPending] = useState(false)
  const [uncertaintyError, setUncertaintyError] = useState<string | null>(null)
  const [samples, setSamples] = useState(200)
  const [guideStep, setGuideStep] = useState<number | null>(null)
  const parserController = useRef<AbortController | null>(null)
  const uncertaintyController = useRef<AbortController | null>(null)
  const generation = useRef(0)
  const previousGlobal = useRef({ delay: dashboard.delay, policy: dashboard.policy })
  const suppressOriginSync = useRef(false)
  const key = parameterKey(draft)
  const baselineSupply = provenance?.simulated_operations.depot_initial_stock_units ?? null
  const validationErrors = validateLabParameters(draft)
  const resourceOverrides = hasResourceOverrides(draft, baselineSupply)
  const draftChanged = !!dashboard.result && (resourceOverrides || validationErrors.length > 0
    || draft.delayHours !== dashboard.result.delay_hours || draft.policy !== dashboard.result.policy)
  const usable = !!dashboard.result && !dashboard.pending && !dashboard.error && !draftChanged
  const confirmed = key === confirmedKey

  useEffect(() => {
    if (isDemoMode) return
    const controller = new AbortController()
    api.getProvenance('tawila_2025', controller.signal).then((data) => {
      if (!controller.signal.aborted) setProvenance(data)
    }).catch(() => { if (!controller.signal.aborted) setProvenanceUnavailable(true) })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const previous = previousGlobal.current
    if (previous.delay === dashboard.delay && previous.policy === dashboard.policy) return
    setDraft((current) => ({ ...current, delayHours: dashboard.delay, policy: dashboard.policy }))
    if (!suppressOriginSync.current) setOrigins((current) => ({ ...current,
      delayHours: previous.delay !== dashboard.delay ? 'manual' : current.delayHours,
      policy: previous.policy !== dashboard.policy ? 'manual' : current.policy }))
    suppressOriginSync.current = false
    previousGlobal.current = { delay: dashboard.delay, policy: dashboard.policy }
  }, [dashboard.delay, dashboard.policy])

  useEffect(() => {
    generation.current += 1
    parserController.current?.abort()
    uncertaintyController.current?.abort()
    setParserPending(false)
    setUncertaintyPending(false)
    setUncertainty(null)
    setUncertaintyError(null)
    return () => { parserController.current?.abort(); uncertaintyController.current?.abort() }
  }, [key, dashboard.result])

  function edit<K extends keyof LabParameters>(field: K, value: LabParameters[K]) {
    setDraft((current) => ({ ...current, [field]: value }))
    setOrigins((current) => ({ ...current, [field]: 'manual' }))
    setActionError(null)
  }

  async function interpret() {
    parserController.current?.abort()
    const controller = new AbortController()
    parserController.current = controller
    const version = generation.current
    setParserPending(true)
    setParserError(null)
    try {
      const interpretation = await scenarioLabAdapter.interpret(description, controller.signal)
      if (!controller.signal.aborted && version === generation.current) {
        setDraft(interpretation.parameters)
        setOrigins(interpretation.origins)
      }
    } catch (cause) {
      if (!controller.signal.aborted && version === generation.current) setParserError(cause instanceof Error ? cause.message : 'Scenario interpretation is unavailable. You can use manual controls.')
    } finally {
      if (!controller.signal.aborted && version === generation.current) setParserPending(false)
    }
  }

  function commit(next: LabParameters) {
    try {
      const request = v1Request(next, baselineSupply)
      suppressOriginSync.current = true
      setDraft({ ...next })
      setConfirmedKey(parameterKey(next))
      setActionError(null)
      dashboard.runScenario(request.delay_hours, request.policy)
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Review the scenario parameters.') }
  }

  function reset() {
    setDraft({ ...baselineParameters })
    setOrigins({ ...baselineOrigins })
    setParserError(null)
    setActionError(null)
    setConfirmedKey(null)
    suppressOriginSync.current = true
    dashboard.runScenario(0, 'proportional')
  }

  function currentScenario(): SavedScenario | null {
    if (!usable || !dashboard.result) return null
    return {
      // Capture immutable computed results, never unsubmitted drafts.
      result: structuredClone(dashboard.result),
      parameters: { ...baselineParameters, delayHours: dashboard.result.delay_hours, policy: dashboard.result.policy },
      mode: isDemoMode ? 'demo' : 'live', capturedAt: new Date().toISOString(),
    }
  }

  async function runUncertainty() {
    if (!usable || !dashboard.result || isDemoMode) return
    if (!Number.isInteger(samples) || samples < 10 || samples > 2000) {
      setUncertaintyError('Choose a whole sample count between 10 and 2,000.')
      return
    }
    uncertaintyController.current?.abort()
    const controller = new AbortController()
    uncertaintyController.current = controller
    const version = generation.current
    setUncertaintyPending(true)
    setUncertaintyError(null)
    try {
      const result = await api.monteCarlo({ scenario_id: dashboard.result.scenario_id, delay_hours: dashboard.result.delay_hours,
        policies: ['proportional', 'greedy', 'optimized'], n_samples: samples, seed: 42 }, controller.signal)
      if (!controller.signal.aborted && version === generation.current) setUncertainty(result)
    } catch (cause) {
      if (!controller.signal.aborted && version === generation.current) setUncertaintyError(cause instanceof Error ? cause.message : 'Uncertainty evaluation failed. Deterministic results remain available.')
    } finally {
      if (!controller.signal.aborted && version === generation.current) setUncertaintyPending(false)
    }
  }

  function briefing(): BriefingData | null {
    const scenario = currentScenario()
    return scenario ? { scenario, scenarioA, scenarioB, provenance, uncertainty, interventions: null,
      explanation: dashboard.explanation } : null
  }

  return { description, setDescription: (value: string) => {
    parserController.current?.abort(); setParserPending(false); setParserError(null); setDescription(value)
  }, draft, origins, edit, confirmed, validationErrors, resourceOverrides, draftChanged, usable,
    parserPending, parserError, interpret, actionError, baselineSupply, provenance, provenanceUnavailable,
    confirm: () => commit(draft), optimize: () => {
      setOrigins((current) => ({ ...current, policy: 'manual' }))
      commit({ ...draft, policy: 'optimized' })
    }, reset, scenarioA, scenarioB,
    saveA: () => { const current = currentScenario(); if (current) { setScenarioA(current); setScenarioB(null) } },
    saveB: () => { const current = currentScenario(); if (current && scenarioA) setScenarioB(current) },
    clearComparison: () => { setScenarioA(null); setScenarioB(null) },
    uncertainty, uncertaintyPending, uncertaintyError, runUncertainty, cancelUncertainty: () => {
      uncertaintyController.current?.abort(); setUncertaintyPending(false)
    }, samples, setSamples, guideStep, setGuideStep,
    startExample: () => {
      if (isDemoMode) return
      setOrigins({ ...baselineOrigins, delayHours: 'manual' })
      commit({ ...baselineParameters, delayHours: 24 })
      setGuideStep(0)
    }, briefing }
}

export type ScenarioLabController = ReturnType<typeof useScenarioLab>
