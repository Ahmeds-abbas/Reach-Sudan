import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareMock, delayCurveMock, DEMO_EVALUATION_HOUR, explainMock, simulateMock } from '../src/data/mockScenario.ts'

const request = (delay_hours, policy = 'proportional') => ({ scenario_id: 'tawila_2025', delay_hours, policy })

test('all 219 delay/policy combinations conserve aid, sum metrics, and have bounded coverage', () => {
  for (const policy of ['proportional', 'greedy', 'optimized']) {
    let previousUnmet = -1
    for (let delay = 0; delay <= 72; delay++) {
      const result = simulateMock(request(delay, policy))
      assert.ok(Math.abs(result.communities.reduce((sum, c) => sum + c.allocated_units, 0) - 150000) < 1e-6)
      assert.equal(result.remaining_stock_units, 0)
      assert.equal(result.horizon_hours, 168)
      assert.equal(result.total_unmet_person_days, result.communities.reduce((sum, c) => sum + c.unmet_person_days, 0))
      assert.ok(result.total_unmet_person_days >= previousUnmet - 1e-6)
      previousUnmet = result.total_unmet_person_days
      assert.ok(result.demand_coverage_pct >= 0 && result.demand_coverage_pct <= 100)
      assert.ok(Math.abs(result.demand_coverage_pct - (1 - result.total_unmet_person_days / 168000) * 100) < 1e-6)
      for (const c of result.communities) {
        assert.ok(c.inventory_units >= 0)
        assert.ok(c.arrival_hour >= delay)
        assert.ok(c.unmet_person_days >= 0 && c.unmet_person_days <= c.projected_demand_units)
        assert.equal(c.latitude, null)
        assert.equal(c.longitude, null)
        assert.equal(c.time_to_shortage_hours === null, c.unmet_person_days === 0)
        if (c.time_to_shortage_hours !== null) assert.ok(c.time_to_shortage_hours >= 0 && c.time_to_shortage_hours < 168)
      }
    }
    assert.ok(simulateMock(request(72, policy)).total_unmet_person_days > simulateMock(request(0, policy)).total_unmet_person_days)
  }
})

test('marginal costs come from adjacent runs, including the upper boundary', () => {
  for (const delay of [0, 12, 24, 48, 71, 72]) {
    const current = simulateMock(request(delay))
    const start = delay === 72 ? 71 : delay
    const expected = simulateMock(request(start + 1)).total_unmet_person_days - simulateMock(request(start)).total_unmet_person_days
    assert.equal(current.marginal_delay_cost_per_hour, expected)
  }
})

test('all delay-curve points match the simulator and use the inspected response schema', () => {
  for (const policy of ['proportional', 'greedy', 'optimized']) {
    const curve = delayCurveMock({ scenario_id: 'tawila_2025', policy })
    assert.equal(curve.information_mode, 'decision_time')
    assert.equal(curve.points.length, 73)
    curve.points.forEach((point, hour) => {
      const simulation = simulateMock(request(hour, policy))
      assert.deepEqual(point, { delay_hours: hour, total_unmet_person_days: simulation.total_unmet_person_days,
        demand_coverage_pct: simulation.demand_coverage_pct, marginal_delay_cost_per_hour: simulation.marginal_delay_cost_per_hour })
    })
  }
})

test('comparisons match each standalone simulation and results are deterministic', () => {
  const comparison = compareMock({ scenario_id: 'tawila_2025', delay_hours: 36 })
  for (const strategy of comparison.strategies) {
    const result = simulateMock(request(36, strategy.policy))
    assert.equal(strategy.total_unmet_person_days, result.total_unmet_person_days)
    assert.equal(strategy.demand_coverage_pct, result.demand_coverage_pct)
    assert.deepEqual(result, simulateMock(request(36, strategy.policy)))
  }
})

test('aid before inventory exhaustion prevents shortage and yields zero unmet demand', () => {
  const result = simulateMock(request(0, 'optimized'))
  assert.equal(result.total_unmet_person_days, 0)
  assert.equal(result.demand_coverage_pct, 100)
  for (const c of result.communities) {
    assert.equal(c.status, 'adequate')
    assert.equal(c.time_to_shortage_hours, null)
    assert.ok(c.inventory_units > 0)
  }
  // Community A has 12h initial cover; arrival exactly at 12h still prevents a gap.
  const atExhaustion = simulateMock(request(6, 'optimized')).communities[0]
  assert.equal(atExhaustion.arrival_hour, 12)
  assert.equal(atExhaustion.unmet_person_days, 0)
  assert.equal(atExhaustion.time_to_shortage_hours, null)
})

test('delayed aid causes real shortages and cumulative unmet demand at a fixed snapshot', () => {
  const result = simulateMock(request(72, 'optimized'))
  const a = result.communities[0]
  assert.equal(DEMO_EVALUATION_HOUR, 72)
  assert.equal(a.arrival_hour, 78)
  assert.equal(a.time_to_shortage_hours, 12)
  assert.equal(a.inventory_units, 0)
  assert.equal(a.status, 'critical')
  assert.ok(Math.abs(a.unmet_person_days - 6400 / 24 * (78 - 12)) < 1e-6)
  assert.equal(result.communities[3].status, 'warning') // Future gap: hours 90–95.
})

test('recovery restores status and stock without erasing past shortages', () => {
  const a = simulateMock(request(48, 'optimized')).communities[0]
  assert.equal(a.arrival_hour, 54)
  assert.equal(a.time_to_shortage_hours, 12)
  assert.ok(a.unmet_person_days > 0)
  assert.equal(a.status, 'adequate')
  assert.ok(Math.abs(a.inventory_units - (51000 - (72 - 54) * 6400 / 24)) < 1e-6)
})

test('warning lookahead includes deliveries, not only the remaining initial inventory', () => {
  const d = simulateMock(request(60, 'optimized')).communities[3]
  assert.equal(d.arrival_hour, 84) // Before initial stock exhausts at hour 90.
  assert.equal(d.status, 'adequate')
  assert.equal(d.time_to_shortage_hours, null)
  assert.equal(d.unmet_person_days, 0)
})

test('first shortage is an absolute hour, even when beyond the warning window', () => {
  const a = simulateMock(request(0)).communities[0]
  assert.equal(a.time_to_shortage_hours, 162)
  assert.equal(a.status, 'adequate') // No unmet demand at 72h or in hours 73–96.
  assert.ok(a.unmet_person_days > 0)
})

test('arrivals exactly at the evaluation hour are processed before current demand', () => {
  const atSnapshot = simulateMock(request(66, 'optimized')).communities[0]
  const afterSnapshot = simulateMock(request(67, 'optimized')).communities[0]
  assert.equal(atSnapshot.arrival_hour, 72)
  assert.ok(Math.abs(atSnapshot.inventory_units - 51000) < 1e-6)
  assert.equal(atSnapshot.status, 'adequate')
  assert.equal(afterSnapshot.arrival_hour, 73)
  assert.equal(afterSnapshot.inventory_units, 0)
  assert.equal(afterSnapshot.status, 'critical')
})

test('0–72h delays shift arrivals but not evaluation time, horizon or projected demand', () => {
  const start = simulateMock(request(0, 'optimized'))
  const end = simulateMock(request(72, 'optimized'))
  assert.equal(start.horizon_hours, 168)
  assert.equal(end.horizon_hours, 168)
  start.communities.forEach((c, index) => {
    assert.equal(end.communities[index].arrival_hour - c.arrival_hour, 72)
    assert.equal(end.communities[index].projected_demand_units, c.projected_demand_units)
  })
})

test('explanations identify demo data and never claim a mathematical optimum', () => {
  const result = explainMock(request(24, 'optimized'))
  assert.equal(result.source, 'demo')
  assert.match(result.explanation, /not a mathematical optimum/)
  assert.match(result.explanation, /synthetic/)
})

test('invalid inputs are rejected rather than silently clamped', () => {
  for (const delay of [-1, 73, 1.5, NaN]) assert.throws(() => simulateMock(request(delay)))
  assert.throws(() => simulateMock({ ...request(0), scenario_id: 'unknown' }))
  assert.throws(() => simulateMock(request(0, 'unknown')))
  assert.throws(() => simulateMock(request(0, 'toString')))
})
