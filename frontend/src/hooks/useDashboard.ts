import { useEffect, useRef, useState } from 'react'
import { api } from '../services/api'
import type { CompareResponse, ExplainResponse, Policy, ScenarioOverrides, SimulationResponse } from '../types/api'

const SCENARIO_ID = 'tawila_2025'

export function useDashboard() {
  const [delay, setDelay] = useState(0)
  const [policy, setPolicy] = useState<Policy>('proportional')
  const [overrides, setOverrides] = useState<ScenarioOverrides | undefined>()
  const overridesKey = JSON.stringify(overrides ?? {})
  const [result, setResult] = useState<SimulationResponse | null>(null)
  const [completedKey, setCompletedKey] = useState('')
  const [comparison, setComparison] = useState<CompareResponse | null>(null)
  const [explanation, setExplanation] = useState<ExplainResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [explaining, setExplaining] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [explanationError, setExplanationError] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)
  const cache = useRef(new Map<string, { result: SimulationResponse; comparison: CompareResponse }>())
  const generation = useRef(0)
  const explainController = useRef<AbortController | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    const id = ++generation.current
    explainController.current?.abort()
    setLoading(true)
    setError(null)
    setExplanation(null)
    setExplanationError(null)
    setExplaining(false)
    const timer = window.setTimeout(async () => {
      const key = `${delay}:${policy}:${overridesKey}`
      try {
        let next = cache.current.get(key)
        if (!next) {
          const body = { scenario_id: SCENARIO_ID, delay_hours: delay, ...(overrides ? { overrides } : {}) }
          const [simulation, strategies] = await Promise.all([
            api.simulate({ ...body, policy }, controller.signal), api.compare(body, controller.signal),
          ])
          next = { result: simulation, comparison: strategies }
          cache.current.set(key, next)
        }
        if (controller.signal.aborted || generation.current !== id) return
        setCompletedKey(key)
        setResult(next.result)
        setComparison(next.comparison)
      } catch (cause) {
        if (!controller.signal.aborted && generation.current === id) {
          setError(cause instanceof Error ? cause.message : 'Unable to calculate this scenario.')
        }
      } finally {
        if (!controller.signal.aborted && generation.current === id) setLoading(false)
      }
    }, 180)
    return () => { window.clearTimeout(timer); controller.abort(); explainController.current?.abort() }
  }, [delay, policy, retry, overridesKey, overrides])

  const pending = completedKey !== `${delay}:${policy}:${overridesKey}` || loading || !result || result.delay_hours !== delay || result.policy !== policy

  async function explain(question?: string) {
    if (!result || pending) return
    explainController.current?.abort()
    const controller = new AbortController()
    explainController.current = controller
    const id = generation.current
    setExplaining(true)
    setExplanationError(null)
    try {
      const response = await api.explain({ scenario_id: result.scenario_id, delay_hours: result.delay_hours, policy: result.policy, overrides, ...(question?.trim() ? { question: question.trim() } : {}) }, controller.signal)
      if (!controller.signal.aborted && generation.current === id) setExplanation(response)
    } catch {
      if (!controller.signal.aborted && generation.current === id) {
        setExplanationError('Explanation service unavailable. The computed allocations and comparison remain available; an AI explanation has not been generated.')
      }
    } finally {
      if (!controller.signal.aborted && generation.current === id) setExplaining(false)
    }
  }

  return { overrides, delay, setDelay, policy, setPolicy, result, comparison, explanation, explaining, explanationError,
    pending, error, explain,
    runScenario: (nextDelay: number, nextPolicy: Policy, nextOverrides?: ScenarioOverrides) => {
      cache.current.clear()
      setOverrides(nextOverrides)
      setDelay(nextDelay)
      setPolicy(nextPolicy)
      setRetry((value) => value + 1)
    },
    retry: () => { cache.current.clear(); setRetry((value) => value + 1) } }
}
