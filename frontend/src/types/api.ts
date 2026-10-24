export type Policy = 'proportional' | 'greedy' | 'optimized'
export type CommunityStatus = 'adequate' | 'warning' | 'critical'

export interface Scenario {
  id: string
  name: string
  description: string
}

export interface SimulationRequest {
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
  total_unmet_person_days: number
  marginal_delay_cost_per_hour: number
  demand_coverage_pct: number
  communities: Community[]
  remaining_stock_units?: number
  horizon_hours?: number
}

export interface CompareRequest {
  scenario_id: string
  delay_hours: number
}

export interface StrategyResult {
  policy: Policy
  total_unmet_person_days: number
  demand_coverage_pct: number
}

export interface CompareResponse { strategies: StrategyResult[] }
export interface ExplainResponse { explanation: string; source: 'gemini' | 'fallback' | 'demo' }
export interface ScenariosResponse { scenarios: Scenario[] }

/** GET /api/delay-curve uses the backend's decision_time information mode by default. */
export interface DelayCurveRequest {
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
  information_mode: 'decision_time' | 'perfect_information'
  points: DelayCurvePoint[]
}

/** Verified v1 Monte Carlo fields (not a Phase 2 response proposal). */
export interface MonteCarloRequest {
  scenario_id: string
  delay_hours: number
  policies: Policy[]
  n_samples: number
  seed: number
}

export interface UncertaintyResult {
  policy: Policy
  deterministic_unmet_person_days: number
  p5_unmet_person_days: number
  p50_unmet_person_days: number
  p95_unmet_person_days: number
  mean_demand_coverage_pct: number
  prob_any_community_critical: number
}

export interface MonteCarloResponse {
  scenario_id: string
  delay_hours: number
  n_samples: number
  seed: number
  information_mode: 'decision_time' | 'perfect_information'
  method: string
  results: UncertaintyResult[]
}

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
