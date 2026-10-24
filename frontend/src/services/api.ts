import { compareMock, explainMock, mockScenario, simulateMock } from '../data/mockScenario'
import type { CompareRequest, CompareResponse, ExplainResponse, ScenariosResponse, SimulationRequest, SimulationResponse } from '../types/api'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '')
export const isDemoMode = import.meta.env.VITE_USE_MOCK_API !== 'false'

async function request<T>(path: string, signal?: AbortSignal, body?: unknown): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: body === undefined ? 'GET' : 'POST', signal,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`API request failed (${response.status}). Check the backend connection and retry.`)
  return response.json() as Promise<T>
}

async function demo<T>(calculate: () => T, signal?: AbortSignal): Promise<T> {
  await Promise.resolve()
  signal?.throwIfAborted()
  return calculate()
}

export const api = {
  getScenarios: (signal?: AbortSignal): Promise<ScenariosResponse> => isDemoMode
    ? demo(() => ({ scenarios: [mockScenario] }), signal) : request('/scenarios', signal),
  simulate: (body: SimulationRequest, signal?: AbortSignal): Promise<SimulationResponse> => isDemoMode
    ? demo(() => simulateMock(body), signal) : request('/simulate', signal, body),
  compare: (body: CompareRequest, signal?: AbortSignal): Promise<CompareResponse> => isDemoMode
    ? demo(() => compareMock(body), signal) : request('/compare', signal, body),
  explain: (body: SimulationRequest, signal?: AbortSignal): Promise<ExplainResponse> => isDemoMode
    ? demo(() => explainMock(body), signal) : request('/explain', signal, body),
}
