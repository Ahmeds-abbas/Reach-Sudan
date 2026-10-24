export type Policy = 'proportional' | 'greedy' | 'optimized'
export type CommunityStatus = 'adequate' | 'warning' | 'critical'

export interface Scenario {
  id: string
  name: string
  description: string
}

export interface SimulationRequest {
  overrides?: ScenarioOverrides
  scenario_id: string
  /** Delivery offset from the fixed scenario start; does not shift the horizon. */
  delay_hours: number
  policy: Policy
}

export interface Community {
  id: string
  name: string
  latitude: number | null
  longitude: number | null
  population: number
  /** Inventory at +72h, after deliveries and before that hour's demand. */
  inventory_units: number
  /** First simulated hourly interval with unmet demand, relative to start; not a countdown. */
  time_to_shortage_hours: number | null
  /** State at the evaluation snapshot, not a summary of cumulative unmet demand. */
  status: CommunityStatus
  allocated_units: number
  /** First delivery hour relative to start; later deliveries may occur. Null means none. */
  arrival_hour: number | null
  unmet_person_days: number
  projected_demand_units?: number
}

export interface SimulationResponse extends SimulationRequest {
  effective_parameters?: EffectiveParameters
  weighted_unmet_person_days?: number
  total_unmet_person_days: number
  marginal_delay_cost_per_hour: number
  demand_coverage_pct: number
  communities: Community[]
  remaining_stock_units?: number
  horizon_hours?: number
}

export interface CompareRequest {
  overrides?: ScenarioOverrides
  scenario_id: string
  delay_hours: number
}

export interface StrategyResult {
  weighted_unmet_person_days?: number
  policy: Policy
  total_unmet_person_days: number
  demand_coverage_pct: number
}

export interface CompareResponse { strategies: StrategyResult[]; effective_parameters?: EffectiveParameters; impact_summary?: { note: string; comparisons: Array<{ reference_policy: Policy; unmet_person_days_avoided: number; weighted_unmet_person_days_avoided: number; note?: string }> } }
export interface ExplainResponse { explanation: string; source: 'gemini' | 'fallback' | 'demo'; question?: string | null; grounding_check?: string | null }
export interface ScenariosResponse { scenarios: Scenario[] }

/** GET /api/delay-curve uses the backend's decision_time information mode by default. */
export interface DelayCurveRequest {
  overrides?: ScenarioOverrides
  step_hours?: number
  scenario_id: string
  policy: Policy
}

export interface DelayCurvePoint {
  delay_hours: number
  total_unmet_person_days: number
  demand_coverage_pct: number
  marginal_delay_cost_per_hour: number
}

export interface DelayCurveResponse extends DelayCurveRequest {
  effective_parameters?: EffectiveParameters
  information_mode: 'decision_time' | 'perfect_information'
  points: DelayCurvePoint[]
}

/** v2 Monte Carlo adds percentiles and histograms; v1 ranges remain readable. */
export interface MonteCarloRequest {
  overrides?: ScenarioOverrides
  scenario_id: string
  delay_hours: number
  policies: Policy[]
  n_samples: number
  seed: number
}

export interface UncertaintyResult {
  p10_unmet_person_days?: number
  p90_unmet_person_days?: number
  histogram_counts?: number[]
  policy: Policy
  deterministic_unmet_person_days: number
  p5_unmet_person_days: number
  p50_unmet_person_days: number
  p95_unmet_person_days: number
  mean_demand_coverage_pct: number
  prob_any_community_critical: number
}

export interface MonteCarloResponse {
  histogram_bin_edges?: number[]
  interval_note?: string
  scope?: string
  effective_parameters?: EffectiveParameters
  scenario_id: string
  delay_hours: number
  n_samples: number
  seed: number
  information_mode: 'decision_time' | 'perfect_information'
  method: string
  results: UncertaintyResult[]
}

export interface ScenarioOverrides {
  food_supply_units?: number
  food_supply_multiplier?: number
  demand_multiplier?: number
  transport_capacity_multiplier?: number
  information_lead_hours?: number
}
export interface EffectiveParameters {
  delay_hours: number | null
  policy: Policy | null
  food_supply_multiplier: number
  food_supply_units: number
  baseline_food_supply_units: number
  demand_multiplier: number
  demand_units: number
  baseline_demand_units: number
  transport_capacity_multiplier: number
  transport_capacity_units_per_day: number
  baseline_transport_capacity_units_per_day: number
  information_lead_hours: number
  is_baseline: boolean
  notes: string[]
}
export interface ParseScenarioResponse {
  answerable_questions?: string[]
  scenario_id: string
  extracted_parameters: Partial<Record<'delay_hours' | 'food_supply_units' | 'food_supply_multiplier' | 'demand_multiplier' | 'transport_capacity_multiplier' | 'information_lead_hours', number | null>> & { policy?: Policy | null }
  evidence: Record<string, string>
  missing_fields: string[]
  assumptions: string[]
  ambiguities: string[]
  unsupported: string[]
  requires_confirmation: boolean
  proposed_request: SimulationRequest
  source: 'gemini' | 'rules'
  gemini_status: 'ok' | 'not_configured' | 'failed' | 'invalid_output'
}
export interface InterventionsResponse {
  scenario_id: string
  delay_hours: number
  policy: Policy
  baseline: { total_unmet_person_days: number; effective_parameters: EffectiveParameters }
  interventions: Array<{ id: string; label: string; rank: number; status: 'ok' | 'clamped' | 'no_change'; total_unmet_person_days: number; unmet_person_days_reduced: number; weighted_unmet_person_days_reduced: number; improvement_pct: number; tradeoffs: string[]; effective_parameters: EffectiveParameters }>
  headline: string
  note: string
}
export interface ScenarioCompareRequest {
  scenario_id: string
  policy: Policy
  a: { label: string; delay_hours: number; overrides?: ScenarioOverrides }
  b: { label: string; delay_hours: number; overrides?: ScenarioOverrides }
}
export interface ScenarioCompareResponse {
  scenario_id: string
  policy: Policy
  a: { label: string; effective_parameters: EffectiveParameters; total_unmet_person_days: number; weighted_unmet_person_days: number; demand_coverage_pct: number }
  b: ScenarioCompareResponse['a']
  difference: { unmet_person_days_b_minus_a: number; pct_change_b_vs_a: number; demand_coverage_pct_points_b_minus_a: number; communities: Array<{ id: string; name: string; status_a: CommunityStatus; status_b: CommunityStatus; unmet_person_days_b_minus_a: number }> }
  headline: string
}
export interface BriefingResponse { markdown: string; confirmed_parameters: EffectiveParameters; disclaimers: string[] }
export type DemoStep = { step: number; title: string } & (
  { endpoint: 'POST /api/simulate' | 'POST /api/interventions'; request: SimulationRequest }
  | { endpoint: 'POST /api/parse-scenario'; request: { scenario_id: string; text: string } }
  | { endpoint: 'POST /api/scenario-compare'; request: ScenarioCompareRequest }
)
export interface DemoResponse { scenario_id: string; steps: DemoStep[]; computed_highlights: Record<string, number | string | Record<string, unknown>>; note: string }

export interface ScenarioProvenance {
  scenario_id: string
  data_type: string
  simulated_operations: {
    _label: string
    depot_initial_stock_units: number
    depot_inflow_units_per_day: number
    dispatch_capacity_units_per_day: number
  }
  observations: Array<{ id: string; source_id: string; verification_status: string; derivation: string }>
}
