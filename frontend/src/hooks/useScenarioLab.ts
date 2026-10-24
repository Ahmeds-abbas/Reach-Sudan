import { useEffect, useRef, useState } from 'react'
import { api, isDemoMode } from '../services/api'
import { scenarioLabAdapter } from '../services/scenarioLab'
import { baselineOrigins, baselineParameters, hasResourceOverrides, parameterKey, scenarioRequest, validateLabParameters } from '../services/labParameters'
import type { DemoResponse, DemoStep, InterventionsResponse, ParseScenarioResponse, ScenarioCompareResponse, SimulationRequest, MonteCarloResponse, ScenarioProvenance } from '../types/api'
import type { BriefingData, LabParameters, ParameterOrigins, SavedScenario } from '../types/scenarioLab'
import type { useDashboard } from './useDashboard'

export function useScenarioLab(dashboard: ReturnType<typeof useDashboard>) {
  const [interpretation, setInterpretation] = useState<ParseScenarioResponse | null>(null)
  const [interventions, setInterventions] = useState<InterventionsResponse | null>(null)
  const [analysisPending, setAnalysisPending] = useState(false)
  const [analysisError, setAnalysisError] = useState<string | null>(null)
  const [scenarioComparison, setScenarioComparison] = useState<ScenarioCompareResponse | null>(null)
  const [demoConfig, setDemoConfig] = useState<DemoResponse | null>(null)
  const [demoPending, setDemoPending] = useState(false)
  const [briefingPending, setBriefingPending] = useState(false)
  const [briefingError, setBriefingError] = useState<string | null>(null)
  const analysisController = useRef<AbortController | null>(null)
  const briefingController = useRef<AbortController | null>(null)
  const demoController = useRef<AbortController | null>(null)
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
  const baselineSupply = dashboard.result?.effective_parameters?.baseline_food_supply_units ?? null
  const validationErrors = validateLabParameters(draft, baselineSupply)
  const resourceOverrides = isDemoMode && hasResourceOverrides(draft, baselineSupply)
  const requestKey = (p: LabParameters) => { try { return JSON.stringify(scenarioRequest(p, baselineSupply)) } catch { return 'invalid' } }
  const activeRequest = { scenario_id: 'tawila_2025', delay_hours: dashboard.delay, policy: dashboard.policy,
    ...(dashboard.overrides && Object.keys(dashboard.overrides).length ? { overrides: dashboard.overrides } : {}) }
  const draftChanged = !!dashboard.result && (resourceOverrides || validationErrors.length > 0 || requestKey(draft) !== JSON.stringify(activeRequest))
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
    analysisController.current?.abort()
    briefingController.current?.abort()
    setAnalysisPending(false)
    setBriefingPending(false)
    setBriefingError(null)
    setInterventions(null)
    setAnalysisError(null)
    setParserPending(false)
    setUncertaintyPending(false)
    setUncertainty(null)
    setUncertaintyError(null)
    return () => { parserController.current?.abort(); uncertaintyController.current?.abort(); analysisController.current?.abort(); briefingController.current?.abort() }
  }, [key, dashboard.result])

  function edit<K extends keyof LabParameters>(field: K, value: LabParameters[K]) {
    setDraft((current) => ({ ...current, [field]: value, ...(field === 'supplyUnits' ? { supplyMultiplier: undefined } : {}) }))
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
      if (description.trim().length < 3 || description.length > 1000) throw new Error('Enter 3–1,000 characters.')
      const parsed = await scenarioLabAdapter.interpret(description, controller.signal)
      const req = parsed.proposed_request
      const parameters: LabParameters = { delayHours: req.delay_hours, policy: req.policy,
        supplyUnits: req.overrides?.food_supply_units ?? null, supplyMultiplier: req.overrides?.food_supply_multiplier,
        demandMultiplier: req.overrides?.demand_multiplier ?? 1, transportMultiplier: req.overrides?.transport_capacity_multiplier ?? 1,
        informationLeadHours: req.overrides?.information_lead_hours ?? 0 }
      const extracted = parsed.extracted_parameters
      const nextOrigins: ParameterOrigins = { ...baselineOrigins,
        delayHours: extracted.delay_hours == null ? 'baseline' : 'description',
        supplyUnits: extracted.food_supply_units == null && extracted.food_supply_multiplier == null ? 'baseline' : 'description',
        demandMultiplier: extracted.demand_multiplier == null ? 'baseline' : 'description',
        transportMultiplier: extracted.transport_capacity_multiplier == null ? 'baseline' : 'description',
        informationLeadHours: extracted.information_lead_hours == null ? 'baseline' : 'description',
        policy: extracted.policy == null ? 'baseline' : 'description' }
      if (!controller.signal.aborted && version === generation.current) {
        setInterpretation(parsed)
        setConfirmedKey(null)
        setDraft(parameters)
        setOrigins(nextOrigins)
      }
    } catch (cause) {
      if (!controller.signal.aborted && version === generation.current) setParserError(cause instanceof Error ? cause.message : 'Scenario interpretation is unavailable. You can use manual controls.')
    } finally {
      if (!controller.signal.aborted && version === generation.current) setParserPending(false)
    }
  }

  function commit(next: LabParameters) {
    try {
      const request = scenarioRequest(next, baselineSupply)
      if (isDemoMode && hasResourceOverrides(next, baselineSupply)) throw new Error('Overrides require the live backend.')
      suppressOriginSync.current = true
      setDraft({ ...next })
      setConfirmedKey(parameterKey(next))
      setActionError(null)
      dashboard.runScenario(request.delay_hours, request.policy, request.overrides)
    } catch (cause) { setActionError(cause instanceof Error ? cause.message : 'Review the scenario parameters.') }
  }

  function reset() {
    setDraft({ ...baselineParameters })
    setOrigins({ ...baselineOrigins })
    setParserError(null)
    setInterpretation(null)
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
      parameters: { ...draft },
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
        overrides: dashboard.overrides, policies: ['proportional', 'greedy', 'optimized'], n_samples: samples, seed: 42 }, controller.signal)
      if (!controller.signal.aborted && version === generation.current) setUncertainty(result)
    } catch (cause) {
      if (!controller.signal.aborted && version === generation.current) setUncertaintyError(cause instanceof Error ? cause.message : 'Uncertainty evaluation failed. Deterministic results remain available.')
    } finally {
      if (!controller.signal.aborted && version === generation.current) setUncertaintyPending(false)
    }
  }

  async function analyze(operation: (signal: AbortSignal) => Promise<void>) {
    analysisController.current?.abort()
    const controller = new AbortController()
    analysisController.current = controller
    const version = generation.current
    setAnalysisPending(true); setAnalysisError(null)
    try { await operation(controller.signal) }
    catch (cause) { if (!controller.signal.aborted && version === generation.current) setAnalysisError(cause instanceof Error ? cause.message : 'Analysis failed.') }
    finally { if (!controller.signal.aborted && version === generation.current) setAnalysisPending(false) }
  }
  function rankInterventions() {
    if (!usable) return
    void analyze(async (signal) => {
      const data = await scenarioLabAdapter.rankInterventions(draft, signal, baselineSupply)
      if (!signal.aborted) setInterventions(data)
    })
  }
  async function compareB() {
    const current = currentScenario()
    if (!current || !scenarioA) return
    if (current.parameters.policy !== scenarioA.parameters.policy) {
      setAnalysisError('A/B comparison requires the same policy. Recalculate B using A’s strategy, or replace A.')
      return
    }
    setScenarioB(current); setScenarioComparison(null)
    if (isDemoMode) return
    void analyze(async (signal) => {
      const a = scenarioRequest(scenarioA.parameters, baselineSupply)
      const b = scenarioRequest(current.parameters, baselineSupply)
      const result = await api.scenarioCompare({ scenario_id: a.scenario_id, policy: a.policy,
        a: { label: 'Scenario A', delay_hours: a.delay_hours, overrides: a.overrides },
        b: { label: 'Scenario B', delay_hours: b.delay_hours, overrides: b.overrides } }, signal)
      if (!signal.aborted) setScenarioComparison(result)
    })
  }
  async function downloadMarkdown() {
    if (!usable || isDemoMode) return
    briefingController.current?.abort()
    const controller = new AbortController()
    briefingController.current = controller
    setBriefingPending(true); setBriefingError(null)
    try {
      const data = await api.briefing(scenarioRequest(draft, baselineSupply), controller.signal)
      if (controller.signal.aborted) return
      const url = URL.createObjectURL(new Blob([data.markdown], { type: 'text/markdown;charset=utf-8' }))
      const link = document.createElement('a'); link.href = url; link.download = 'the-cost-of-waiting-briefing.md'; link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (cause) { if (!controller.signal.aborted) setBriefingError(cause instanceof Error ? cause.message : 'Briefing failed.') }
    finally { if (!controller.signal.aborted) setBriefingPending(false) }
  }
  async function startExample() {
    if (isDemoMode) return
    demoController.current?.abort()
    const controller = new AbortController()
    demoController.current = controller
    setActionError(null)
    setDemoPending(true)
    try {
      const config = await api.demo(controller.signal)
      if (!controller.signal.aborted) { setDemoConfig(config); setGuideStep(0) }
    } catch (cause) { if (!controller.signal.aborted) setActionError(cause instanceof Error ? cause.message : 'Demo unavailable.') }
    finally { if (!controller.signal.aborted) setDemoPending(false) }
  }
  function runDemoStep(step: DemoStep) {
    const request = step.request
    if (step.endpoint === 'POST /api/simulate') {
      const req = request as SimulationRequest
      commit({ ...baselineParameters, delayHours: req.delay_hours, policy: req.policy })
    } else if (step.endpoint === 'POST /api/parse-scenario') {
      parserController.current?.abort(); setParserPending(false); setParserError(null)
      setDescription(step.request.text); setInterpretation(null)
      // The description is reviewed and interpreted explicitly, never auto-confirmed.
    } else if (step.endpoint === 'POST /api/interventions') {
      void analyze(async (signal) => {
        const data = await api.interventions(step.request, signal)
        if (!signal.aborted) setInterventions(data)
      })
    } else if (step.endpoint === 'POST /api/scenario-compare') {
      setScenarioA(null); setScenarioB(null); setScenarioComparison(null)
      void analyze(async (signal) => {
        const data = await api.scenarioCompare(step.request, signal)
        if (!signal.aborted) setScenarioComparison(data)
      })
    }
  }
  useEffect(() => () => demoController.current?.abort(), [])

  function briefing(): BriefingData | null {
    const scenario = currentScenario()
    return scenario ? { scenario, scenarioA, scenarioB, provenance, uncertainty, interventions: null,
      explanation: dashboard.explanation } : null
  }

  return { interpretation, interventions, analysisPending, analysisError, rankInterventions, scenarioComparison,
    demoConfig, demoPending, runDemoStep, downloadMarkdown, briefingPending, briefingError, description, setDescription: (value: string) => {
    parserController.current?.abort(); setParserPending(false); setParserError(null); setInterpretation(null); setDescription(value)
  }, draft, origins, edit, confirmed, validationErrors, resourceOverrides, draftChanged, usable,
    parserPending, parserError, interpret, actionError, baselineSupply, provenance, provenanceUnavailable,
    confirm: () => commit(draft), optimize: () => {
      setOrigins((current) => ({ ...current, policy: 'manual' }))
      commit({ ...draft, policy: 'optimized' })
    }, reset, scenarioA, scenarioB,
    saveA: () => { const current = currentScenario(); if (current) { analysisController.current?.abort(); setAnalysisPending(false); setScenarioA(current); setScenarioB(null); setScenarioComparison(null) } },
    saveB: compareB,
    clearComparison: () => { analysisController.current?.abort(); setAnalysisPending(false); setScenarioA(null); setScenarioB(null); setScenarioComparison(null) },
    uncertainty, uncertaintyPending, uncertaintyError, runUncertainty, cancelUncertainty: () => {
      uncertaintyController.current?.abort(); setUncertaintyPending(false)
    }, samples, setSamples, guideStep, setGuideStep,
    startExample, briefing }
}

export type ScenarioLabController = ReturnType<typeof useScenarioLab>
