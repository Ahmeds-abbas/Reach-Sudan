import { compareMock, delayCurveMock, explainMock, mockScenario, simulateMock } from '../data/mockScenario'
import type { BriefingResponse, DemoResponse, InterventionsResponse, ParseScenarioResponse, ScenarioCompareRequest, ScenarioCompareResponse, ScenarioOverrides, Community, CompareRequest, CompareResponse, DelayCurveRequest, DelayCurveResponse, ExplainResponse, MonteCarloRequest, MonteCarloResponse, ScenarioProvenance, ScenariosResponse, SimulationRequest, SimulationResponse } from '../types/api'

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
function effective(value: unknown): boolean {
  return object(value) && ['food_supply_multiplier', 'food_supply_units', 'baseline_food_supply_units', 'demand_multiplier', 'demand_units', 'baseline_demand_units', 'transport_capacity_multiplier', 'transport_capacity_units_per_day', 'baseline_transport_capacity_units_per_day', 'information_lead_hours'].every((key) => nonnegative(value[key]))
    && typeof value.is_baseline === 'boolean' && strings(value.notes)
}
const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((item) => typeof item === 'string')
function simulation(value: unknown): value is SimulationResponse {
  return object(value) && typeof value.scenario_id === 'string'
    && nonnegative(value.delay_hours) && Number.isInteger(value.delay_hours) && value.delay_hours <= 72
    && policy(value.policy) && nonnegative(value.total_unmet_person_days)
    && finite(value.marginal_delay_cost_per_hour) && coverage(value.demand_coverage_pct)
    && Array.isArray(value.communities) && value.communities.every(community)
    && (value.effective_parameters == null || effective(value.effective_parameters))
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
    && Array.isArray(value.points) && value.points.length >= 4 && value.points[0]?.delay_hours === 0 && value.points.at(-1)?.delay_hours === 72
    && value.points.every((point, index) => object(point) && nonnegative(point.delay_hours) && (index === 0 || point.delay_hours > (value.points as Array<{ delay_hours: number }>)[index - 1].delay_hours)
      && nonnegative(point.total_unmet_person_days) && coverage(point.demand_coverage_pct)
      && finite(point.marginal_delay_cost_per_hour))
}

function applied(value: unknown, overrides?: ScenarioOverrides): boolean {
  if (!overrides || !Object.keys(overrides).length) return true
  if (!effective(value) || !object(value)) return false
  return Object.entries(overrides).every(([key, expected]) => expected === undefined ||
    (finite(value[key]) && Math.abs(value[key] - expected) <= Math.max(key === 'food_supply_units' ? 0.11 : .000002, Math.abs(expected) * .000002)))
}

function preserveCancellation(cause: unknown, signal?: AbortSignal) {
  signal?.throwIfAborted()
  if (cause instanceof Error && cause.name === 'AbortError') throw cause
}

function monteCarlo(value: unknown): value is MonteCarloResponse {
  return object(value) && typeof value.scenario_id === 'string' && nonnegative(value.delay_hours)
    && Number.isInteger(value.n_samples) && nonnegative(value.seed) && typeof value.method === 'string'
    && (value.information_mode === 'decision_time' || value.information_mode === 'perfect_information')
    && (value.histogram_bin_edges === undefined || (Array.isArray(value.histogram_bin_edges) && value.histogram_bin_edges.length >= 2 && value.histogram_bin_edges.every((edge, i, edges) => finite(edge) && (i === 0 || edge > edges[i - 1]))))
    && Array.isArray(value.results) && value.results.length > 0 && value.results.every((row) =>
      object(row) && policy(row.policy) && nonnegative(row.deterministic_unmet_person_days)
      && nonnegative(row.p5_unmet_person_days) && nonnegative(row.p50_unmet_person_days)
      && nonnegative(row.p95_unmet_person_days) && row.p5_unmet_person_days <= row.p50_unmet_person_days
      && row.p50_unmet_person_days <= row.p95_unmet_person_days
      && ((row.p10_unmet_person_days === undefined) === (row.p90_unmet_person_days === undefined))
      && (row.p10_unmet_person_days === undefined || (nonnegative(row.p10_unmet_person_days) && row.p5_unmet_person_days <= row.p10_unmet_person_days && row.p10_unmet_person_days <= row.p50_unmet_person_days))
      && (row.p90_unmet_person_days === undefined || (nonnegative(row.p90_unmet_person_days) && row.p50_unmet_person_days <= row.p90_unmet_person_days && row.p90_unmet_person_days <= row.p95_unmet_person_days))
      && (row.histogram_counts === undefined || (Array.isArray(row.histogram_counts) && Array.isArray(value.histogram_bin_edges) && row.histogram_counts.length + 1 === value.histogram_bin_edges.length && row.histogram_counts.every((n) => nonnegative(n) && Number.isInteger(n)) && row.histogram_counts.reduce((a: number, b: number) => a + b, 0) === value.n_samples))
       && coverage(row.mean_demand_coverage_pct)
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
    const rawDetail = object(data) ? data.message ?? data.detail : undefined
    const detail = Array.isArray(rawDetail) ? rawDetail.filter(object).map((item) => `${Array.isArray(item.loc) ? item.loc.join('.') : 'Input'}: ${typeof item.msg === 'string' ? item.msg : 'invalid value'}`).join('; ') : rawDetail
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

function liveRequest<T>(path: string, validate: (value: unknown) => value is T, signal?: AbortSignal, body?: unknown): Promise<T> {
  if (isDemoMode) return Promise.reject(new Error('This analysis requires the live backend. No result has been fabricated.'))
  return request(path, validate, signal, body)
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
    ? demo(() => { if (body.overrides && Object.keys(body.overrides).length) throw new Error('Overrides require the live backend.'); return simulateMock(body) }, signal)
    : request('/simulate', (v): v is SimulationResponse => simulation(v) && v.scenario_id === body.scenario_id && v.delay_hours === body.delay_hours && v.policy === body.policy && applied(v.effective_parameters, body.overrides), signal, body),
  compare: (body: CompareRequest, signal?: AbortSignal): Promise<CompareResponse> => isDemoMode
    ? demo(() => compareMock(body), signal) : request('/compare', (v): v is CompareResponse => comparison(v) && applied(v.effective_parameters, body.overrides), signal, body),
  explain: (body: SimulationRequest & { question?: string }, signal?: AbortSignal): Promise<ExplainResponse> => isDemoMode
    ? demo(() => explainMock(body), signal) : request('/explain', explanation, signal, body),
  customDelayCurve: (body: DelayCurveRequest, signal?: AbortSignal): Promise<DelayCurveResponse> => isDemoMode
    ? demo(() => { if (body.overrides && Object.keys(body.overrides).length) throw new Error('Resource overrides require the live backend.'); return delayCurveMock(body) }, signal)
    : request('/delay-curve', (v): v is DelayCurveResponse => delayCurve(v) && v.scenario_id === body.scenario_id && v.policy === body.policy && applied(v.effective_parameters, body.overrides), signal, body),
  parseScenario: (text: string, signal?: AbortSignal) => liveRequest<ParseScenarioResponse>('/parse-scenario', (v): v is ParseScenarioResponse =>
    object(v) && v.scenario_id === 'tawila_2025' && object(v.extracted_parameters) && object(v.evidence) && Object.values(v.evidence).every((x) => typeof x === 'string')
    && (v.answerable_questions === undefined || strings(v.answerable_questions))
    && strings(v.assumptions) && strings(v.ambiguities) && strings(v.unsupported) && strings(v.missing_fields)
    && (v.extracted_parameters.information_lead_hours == null || (nonnegative(v.extracted_parameters.information_lead_hours) && Number.isInteger(v.extracted_parameters.information_lead_hours) && v.extracted_parameters.information_lead_hours <= 72))
    && v.requires_confirmation === true && object(v.proposed_request) && policy(v.proposed_request.policy) && nonnegative(v.proposed_request.delay_hours)
    && (v.extracted_parameters.information_lead_hours == null || (object(v.proposed_request.overrides) && v.proposed_request.overrides.information_lead_hours === v.extracted_parameters.information_lead_hours))
    && (v.source === 'gemini' || v.source === 'rules'), signal, { scenario_id: 'tawila_2025', text }),
  interventions: (body: SimulationRequest, signal?: AbortSignal) => liveRequest<InterventionsResponse>('/interventions', (v): v is InterventionsResponse =>
    object(v) && typeof v.headline === 'string' && typeof v.note === 'string' && object(v.baseline) && nonnegative(v.baseline.total_unmet_person_days) && effective(v.baseline.effective_parameters) && applied(v.baseline.effective_parameters, body.overrides)
    && Array.isArray(v.interventions) && v.interventions.every((r) => object(r) && typeof r.label === 'string' && nonnegative(r.rank)
      && ['ok', 'clamped', 'no_change'].includes(String(r.status)) && finite(r.unmet_person_days_reduced) && finite(r.weighted_unmet_person_days_reduced) && finite(r.improvement_pct) && strings(r.tradeoffs) && effective(r.effective_parameters)), signal, body),
  scenarioCompare: (body: ScenarioCompareRequest, signal?: AbortSignal) => liveRequest<ScenarioCompareResponse>('/scenario-compare', (v): v is ScenarioCompareResponse =>
    object(v) && v.policy === body.policy && typeof v.headline === 'string' && object(v.a) && object(v.b)
    && [v.a, v.b].every((r) => object(r) && effective(r.effective_parameters) && nonnegative(r.total_unmet_person_days) && nonnegative(r.weighted_unmet_person_days) && coverage(r.demand_coverage_pct))
    && object(v.difference) && finite(v.difference.unmet_person_days_b_minus_a) && finite(v.difference.pct_change_b_vs_a) && finite(v.difference.demand_coverage_pct_points_b_minus_a)
    && Array.isArray(v.difference.communities) && v.difference.communities.every((r) => object(r) && typeof r.name === 'string' && finite(r.unmet_person_days_b_minus_a)), signal, body),
  briefing: (body: SimulationRequest, signal?: AbortSignal) => liveRequest<BriefingResponse>('/briefing', (v): v is BriefingResponse =>
    object(v) && typeof v.markdown === 'string' && effective(v.confirmed_parameters) && applied(v.confirmed_parameters, body.overrides) && strings(v.disclaimers), signal,
    { ...body, include_uncertainty: true, n_samples: 200, seed: 42 }),
  demo: (signal?: AbortSignal) => liveRequest<DemoResponse>('/demo', (v): v is DemoResponse =>
    object(v) && typeof v.note === 'string' && object(v.computed_highlights) && Array.isArray(v.steps) && v.steps.length > 0
    && v.steps.every((r) => object(r) && typeof r.title === 'string' && ['POST /api/simulate', 'POST /api/parse-scenario', 'POST /api/interventions', 'POST /api/scenario-compare'].includes(String(r.endpoint)) && object(r.request)), signal),
  getDelayCurve: (query: DelayCurveRequest, signal?: AbortSignal): Promise<DelayCurveResponse> => isDemoMode
    ? demo(() => delayCurveMock(query), signal)
    : request(`/delay-curve?${new URLSearchParams({ scenario_id: query.scenario_id, policy: query.policy })}`,
      (value): value is DelayCurveResponse => delayCurve(value) && value.scenario_id === query.scenario_id && value.policy === query.policy,
      signal),
  monteCarlo: (body: MonteCarloRequest, signal?: AbortSignal): Promise<MonteCarloResponse> => isDemoMode
    ? demo(() => { throw new Error('Monte Carlo uncertainty is not implemented by the deterministic demo. Use the live backend; no intervals have been fabricated.') }, signal)
    : request('/montecarlo', (value): value is MonteCarloResponse => monteCarlo(value)
      && value.scenario_id === body.scenario_id && value.delay_hours === body.delay_hours
      && applied(value.effective_parameters, body.overrides)
      && value.n_samples === body.n_samples && value.seed === body.seed
      && value.results.length === body.policies.length && new Set(value.results.map((row) => row.policy)).size === body.policies.length
      && value.results.every((row) => body.policies.includes(row.policy)), signal, body),
  getProvenance: (scenarioId: string, signal?: AbortSignal): Promise<ScenarioProvenance> => isDemoMode
    ? demo(() => { throw new Error('Historical provenance is unavailable for synthetic demo fixtures.') }, signal)
    : request(`/scenarios/${encodeURIComponent(scenarioId)}/provenance`,
      (value): value is ScenarioProvenance => provenance(value) && value.scenario_id === scenarioId, signal),
}
