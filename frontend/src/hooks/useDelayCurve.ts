import { useEffect, useRef, useState } from 'react'
import { api } from '../services/api'
import type { DelayCurveResponse, Policy, ScenarioOverrides } from '../types/api'

/** Fetch once per scenario/policy, not once per slider movement. */
export function useDelayCurve(scenarioId: string, policy: Policy, overrides?: ScenarioOverrides) {
  const overridesKey = JSON.stringify(overrides ?? {})
  const cache = useRef(new Map<string, DelayCurveResponse>())
  const [loadedKey, setLoadedKey] = useState('')
  const [curve, setCurve] = useState<DelayCurveResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const key = `${scenarioId}:${policy}:${overridesKey}`
    setCurve(null)
    setLoading(true)
    setError(null)
    async function load() {
      try {
        const next = cache.current.get(key) ?? await api.customDelayCurve({ scenario_id: scenarioId, policy, overrides }, controller.signal)
        if (controller.signal.aborted) return
        cache.current.set(key, next)
        setLoadedKey(key)
        setCurve(next)
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Unable to load the delay curve.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [scenarioId, policy, attempt, overridesKey, overrides])

  // Hide an older policy immediately, including the render before effect cleanup.
  const current = loadedKey === `${scenarioId}:${policy}:${overridesKey}` && curve?.scenario_id === scenarioId && curve.policy === policy ? curve : null
  return { curve: current, pending: loading || (!current && !error), error,
    retry: () => { cache.current.delete(`${scenarioId}:${policy}:${overridesKey}`); setAttempt((value) => value + 1) } }
}
