import type { CompareResponse, DelayCurveRequest, DelayCurveResponse, ExplainResponse, Policy, Scenario, SimulationRequest, SimulationResponse } from '../types/api'

/** Development assumptions only. See frontend/README.md for the model and units. */
export const mockScenario: Scenario = {
  id: 'tawila_2025',
  name: 'Tawila Displacement Replay',
  description: 'Historical displacement context with illustrative communities and simulated food supply assumptions.',
}

const HORIZON = 168
// A fixed observation time, independent of the delivery-delay input. At hour h,
// arrivals are received first, then demand over [h, h + 1) is served.
export const DEMO_EVALUATION_HOUR = 72
const WARNING_WINDOW_HOURS = 24
const EPSILON = 1e-8
const SUPPLY = 150_000
const fixtures = [
  { id: 'community_a', name: 'Community A', population: 6400, inventory: 3200, travel: 6 },
  { id: 'community_b', name: 'Community B', population: 4200, inventory: 4200, travel: 12 },
  { id: 'community_c', name: 'Community C', population: 7800, inventory: 19500, travel: 18 },
  { id: 'community_d', name: 'Community D', population: 5600, inventory: 21000, travel: 24 },
]

// Fixed strategy recipes for demo comparisons; "optimized" is NOT a solver.
const allocationShares: Record<Policy, number[]> = {
  proportional: fixtures.map((c) => c.population / 24000),
  greedy: [0.42, 0.30, 0.18, 0.10],
  optimized: [0.34, 0.23, 0.26, 0.17],
}

function evaluate(request: SimulationRequest) {
  if (request.scenario_id !== mockScenario.id) throw new Error('Unknown demo scenario.')
  if (!Number.isInteger(request.delay_hours) || request.delay_hours < 0 || request.delay_hours > 72) {
    throw new Error('Response delay must be an integer from 0 to 72 hours.')
  }
  const shares = allocationShares[request.policy]
  if (!Object.hasOwn(allocationShares, request.policy)) throw new Error('Unknown allocation policy.')
  const communities = fixtures.map((c, index) => {
    const hourlyDemand = c.population / 24
    const allocation = SUPPLY * shares[index]
    const arrival = request.delay_hours + c.travel
    let inventory = c.inventory
    let unmet = 0
    let firstShortage: number | null = null
    let snapshotInventory = 0
    let currentUnmet = false
    let shortageSoon = false
    for (let hour = 0; hour < HORIZON; hour += 1) {
      if (hour === arrival) inventory += allocation
      if (hour === DEMO_EVALUATION_HOUR) snapshotInventory = inventory
      const served = Math.min(inventory, hourlyDemand)
      inventory = Math.max(0, inventory - served)
      // Ignore floating-point dust so exact coverage never produces a false shortage.
      const hourlyUnmet = hourlyDemand - served > EPSILON ? hourlyDemand - served : 0
      unmet += hourlyUnmet
      if (hourlyUnmet > 0) {
        if (firstShortage === null) firstShortage = hour
        if (hour === DEMO_EVALUATION_HOUR) currentUnmet = true
        if (hour > DEMO_EVALUATION_HOUR && hour <= DEMO_EVALUATION_HOUR + WARNING_WINDOW_HOURS) shortageSoon = true
      }
    }
    return {
      id: c.id, name: c.name, latitude: null, longitude: null, population: c.population,
      inventory_units: snapshotInventory,
      projected_demand_units: c.population * HORIZON / 24,
      time_to_shortage_hours: firstShortage,
      status: currentUnmet ? 'critical' as const : shortageSoon ? 'warning' as const : 'adequate' as const,
      allocated_units: allocation, arrival_hour: arrival, unmet_person_days: unmet,
    }
  })
  const unmet = communities.reduce((sum, c) => sum + c.unmet_person_days, 0)
  return {
    ...request, communities, total_unmet_person_days: unmet,
    demand_coverage_pct: (1 - unmet / (24000 * HORIZON / 24)) * 100,
    remaining_stock_units: SUPPLY - communities.reduce((sum, c) => sum + c.allocated_units, 0),
    horizon_hours: HORIZON,
  }
}

export function simulateMock(request: SimulationRequest): SimulationResponse {
  const result = evaluate(request)
  const adjacentDelay = request.delay_hours === 72 ? 71 : request.delay_hours + 1
  const adjacent = evaluate({ ...request, delay_hours: adjacentDelay })
  return { ...result, marginal_delay_cost_per_hour: request.delay_hours === 72
    ? result.total_unmet_person_days - adjacent.total_unmet_person_days
    : adjacent.total_unmet_person_days - result.total_unmet_person_days }
}

export function compareMock(request: Omit<SimulationRequest, 'policy'>): CompareResponse {
  return { strategies: (['proportional', 'greedy', 'optimized'] as const).map((policy) => {
    const result = evaluate({ ...request, policy })
    return { policy, total_unmet_person_days: result.total_unmet_person_days, demand_coverage_pct: result.demand_coverage_pct }
  }) }
}

/** All points use the same documented demo simulator, never slider-derived counters. */
export function delayCurveMock(request: DelayCurveRequest): DelayCurveResponse {
  return {
    ...request,
    information_mode: 'decision_time',
    points: Array.from({ length: 73 }, (_, delay_hours) => {
      const result = simulateMock({ ...request, delay_hours })
      return { delay_hours, total_unmet_person_days: result.total_unmet_person_days,
        demand_coverage_pct: result.demand_coverage_pct,
        marginal_delay_cost_per_hour: result.marginal_delay_cost_per_hour }
    }),
  }
}

export function explainMock(request: SimulationRequest): ExplainResponse {
  const result = simulateMock(request)
  return { source: 'demo', explanation: `This is a deterministic demo summary, not a Gemini response. At a ${request.delay_hours}-hour delay, the ${request.policy} recipe covers ${result.demand_coverage_pct.toFixed(1)}% of seven-day food demand. Delivery lead times and existing inventory determine when gaps occur. The fixed ${SUPPLY.toLocaleString('en-GB')}-ration budget is shared using illustrative policy weights; the optimized recipe is a placeholder, not a mathematical optimum. Population, stock and travel assumptions are synthetic, and uncertainty is not modelled.` }
}
