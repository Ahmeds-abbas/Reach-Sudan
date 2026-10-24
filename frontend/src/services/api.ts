import { compareMock, delayCurveMock, explainMock, mockScenario, simulateMock } from '../data/mockScenario'
import type { Community, CompareRequest, CompareResponse, DelayCurveRequest, DelayCurveResponse, ExplainResponse, MonteCarloRequest, MonteCarloResponse, ScenarioProvenance, ScenariosResponse, SimulationRequest, SimulationResponse } from '../types/api'

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api').replace(/\/$/, '')
export const isDemoMode = import.meta.env.VITE_USE_MOCK_API !== 'false'

export type ApiErrorKind = 'http' | 'connection' | 'invalid_response'

export class ApiError extends Error {
  readonly kind: ApiErrorKind
  readonly status?: number

  constructor(message: string, kind: ApiErrorKind, status?: number, cause?: unknown) {
    super(message, { cause })
    this.name = 'ApiError'
    this.kind = kind
    this.status = status
  }
}

type JsonObject = Record<string, unknown>
const object = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const nonnegative = (value: unknown): value is number => finite(value) && value >= 0
const nullableNumber = (value: unknown) => value === null || nonnegative(value)
const policy = (value: unknown) => value === 'proportional' || value === 'greedy' || value === 'optimized'
const coverage = (value: unknown) => nonnegative(value) && value <= 100
const optionalNumber = (value: unknown) => value === undefined || nonnegative(value)

function community(value: unknown): value is Community {
  return object(value) && typeof value.id === 'string' && typeof value.name === 'string'
    && (value.latitude === null || (finite(value.latitude) && Math.abs(value.latitude) <= 90))
    && (value.longitude === null || (finite(value.longitude) && Math.abs(value.longitude) <= 180))
    && nonnegative(value.population) && nonnegative(value.inventory_units)
    && nullableNumber(value.time_to_shortage_hours) && nullableNumber(value.arrival_hour)
    && (value.status === 'adequate' || value.status === 'warning' || value.status === 'critical')
    && nonnegative(value.allocated_units) && nonnegative(value.unmet_person_days)
    && optionalNumber(value.projected_demand_units)
}

// Validate stable fields only, allowing additional backend fields. No response
// defaults or mock fallback: malformed data must not become plausible UI metrics.
function simulation(value: unknown): value is SimulationResponse {
  return object(value) && typeof value.scenario_id === 'string'
    && nonnegative(value.delay_hours) && Number.isInteger(value.delay_hours) && value.delay_hours <= 72
    && policy(value.policy) && nonnegative(value.total_unmet_person_days)
    && finite(value.marginal_delay_cost_per_hour) && coverage(value.demand_coverage_pct)
    && Array.isArray(value.communities) && value.communities.every(community)
    && optionalNumber(value.remaining_stock_units) && optionalNumber(value.horizon_hours)
}

function comparison(value: unknown): value is CompareResponse {
  return object(value) && Array.isArray(value.strategies) && value.strategies.every((item) =>
    object(item) && policy(item.policy) && nonnegative(item.total_unmet_person_days) && coverage(item.demand_coverage_pct))
}

function explanation(value: unknown): value is ExplainResponse {
  return object(value) && typeof value.explanation === 'string' && value.explanation.trim().length > 0
    && (value.source === 'gemini' || value.source === 'fallback' || value.source === 'demo')
}

function scenarios(value: unknown): value is ScenariosResponse {
  return object(value) && Array.isArray(value.scenarios) && value.scenarios.every((item) =>
    object(item) && typeof item.id === 'string' && typeof item.name === 'string' && typeof item.description === 'string')
}

function delayCurve(value: unknown): value is DelayCurveResponse {
  return object(value) && typeof value.scenario_id === 'string' && policy(value.policy)
    && (value.information_mode === 'decision_time' || value.information_mode === 'perfect_information')
    && Array.isArray(value.points) && value.points.length === 73
    && value.points.every((point, index) => object(point) && point.delay_hours === index
      && nonnegative(point.total_unmet_person_days) && coverage(point.demand_coverage_pct)
      && finite(point.marginal_delay_cost_per_hour))
}

function preserveCancellation(cause: unknown, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (cause instanceof Error && cause.name === 'AbortError') throw cause
}

function monteCarlo(value: unknown): value is MonteCarloResponse {
  return object(value) && typeof value.scenario_id === 'string' && nonnegative(value.delay_hours)
    && Number.isInteger(value.n_samples) && nonnegative(value.seed) && typeof value.method === 'string'
    && (value.information_mode === 'decision_time' || value.information_mode === 'perfect_information')
    && Array.isArray(value.results) && value.results.length > 0 && value.results.every((row) =>
      object(row) && policy(row.policy) && nonnegative(row.deterministic_unmet_person_days)
      && nonnegative(row.p5_unmet_person_days) && nonnegative(row.p50_unmet_person_days)
      && nonnegative(row.p95_unmet_person_days) && row.p5_unmet_person_days <= row.p50_unmet_person_days
      && row.p50_unmet_person_days <= row.p95_unmet_person_days && coverage(row.mean_demand_coverage_pct)
      && nonnegative(row.prob_any_community_critical) && row.prob_any_community_critical <= 1)
}

function provenance(value: unknown): value is ScenarioProvenance {
  if (!object(value) || typeof value.scenario_id !== 'string' || typeof value.data_type !== 'string'
    || !object(value.simulated_operations) || !Array.isArray(value.observations)) return false
  const operations = value.simulated_operations
  return typeof operations._label === 'string' && nonnegative(operations.depot_initial_stock_units)
    && nonnegative(operations.depot_inflow_units_per_day) && nonnegative(operations.dispatch_capacity_units_per_day)
    && value.observations.every((observation) => object(observation) && ['id', 'source_id', 'verification_status', 'derivation'].every((key) => typeof observation[key] === 'string'))
}

async function request<T>(path: string, validate: (value: unknown) => value is T, signal?: AbortSignal, body?: unknown): Promise<T> {
  signal?.throwIfAborted()
  let response: Response
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: body === undefined ? 'GET' : 'POST', signal,
      headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  } catch (cause) {
    preserveCancellation(cause, signal)
    throw new ApiError('Unable to connect to the API. Check the backend URL, network connection and CORS settings, then retry.', 'connection', undefined, cause)
  }

  // Read once so failed/empty/malformed bodies can be reported consistently.
  let text: string
  try {
    text = await response.text()
  } catch (cause) {
    preserveCancellation(cause, signal)
    throw new ApiError(`API response could not be read (${response.status}). Retry the request.`, response.ok ? 'connection' : 'http', response.status, cause)
  }
  signal?.throwIfAborted()
  let data: unknown
  try { data = JSON.parse(text) } catch { /* Report the HTTP error first, if present. */ }

  if (!response.ok) {
    // Only expose a bounded plain-string message, never an HTML error page or object dump.
    const detail = object(data) ? data.message ?? data.detail : undefined
    const message = typeof detail === 'string' && !/[<>]/.test(detail) ? ` ${detail.slice(0, 240)}` : ''
    throw new ApiError(`API request failed (${response.status}).${message} Retry or check the backend service.`, 'http', response.status)
  }
  const mediaType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (!mediaType || (mediaType !== 'application/json' && !/^application\/[\w.+-]+\+json$/.test(mediaType))) {
    throw new ApiError('API returned a non-JSON response. Check the API base URL and backend routing.', 'invalid_response', response.status)
  }
  if (!validate(data)) {
    throw new ApiError('API returned invalid or incomplete JSON for this endpoint. Check the backend response contract.', 'invalid_response', response.status)
  }
  return data
}

async function demo<T>(calculate: () => T, signal?: AbortSignal): Promise<T> {
  await Promise.resolve()
  signal?.throwIfAborted()
  return calculate()
}

export const api = {
  getScenarios: (signal?: AbortSignal): Promise<ScenariosResponse> => isDemoMode
    ? demo(() => ({ scenarios: [mockScenario] }), signal) : request('/scenarios', scenarios, signal),
  simulate: (body: SimulationRequest, signal?: AbortSignal): Promise<SimulationResponse> => isDemoMode
    ? demo(() => simulateMock(body), signal) : request('/simulate', simulation, signal, body),
  compare: (body: CompareRequest, signal?: AbortSignal): Promise<CompareResponse> => isDemoMode
    ? demo(() => compareMock(body), signal) : request('/compare', comparison, signal, body),
  explain: (body: SimulationRequest, signal?: AbortSignal): Promise<ExplainResponse> => isDemoMode
    ? demo(() => explainMock(body), signal) : request('/explain', explanation, signal, body),
  getDelayCurve: (query: DelayCurveRequest, signal?: AbortSignal): Promise<DelayCurveResponse> => isDemoMode
    ? demo(() => delayCurveMock(query), signal)
    : request(`/delay-curve?${new URLSearchParams({ scenario_id: query.scenario_id, policy: query.policy })}`,
      (value): value is DelayCurveResponse => delayCurve(value) && value.scenario_id === query.scenario_id && value.policy === query.policy,
      signal),
  monteCarlo: (body: MonteCarloRequest, signal?: AbortSignal): Promise<MonteCarloResponse> => isDemoMode
    ? demo(() => { throw new Error('Monte Carlo uncertainty is not implemented by the deterministic demo. Use the live backend; no intervals have been fabricated.') }, signal)
    : request('/montecarlo', (value): value is MonteCarloResponse => monteCarlo(value)
      && value.scenario_id === body.scenario_id && value.delay_hours === body.delay_hours
      && value.n_samples === body.n_samples && value.seed === body.seed
      && value.results.length === body.policies.length && new Set(value.results.map((row) => row.policy)).size === body.policies.length
      && value.results.every((row) => body.policies.includes(row.policy)), signal, body),
  getProvenance: (scenarioId: string, signal?: AbortSignal): Promise<ScenarioProvenance> => isDemoMode
    ? demo(() => { throw new Error('Historical provenance is unavailable for synthetic demo fixtures.') }, signal)
    : request(`/scenarios/${encodeURIComponent(scenarioId)}/provenance`,
      (value): value is ScenarioProvenance => provenance(value) && value.scenario_id === scenarioId, signal),
}
