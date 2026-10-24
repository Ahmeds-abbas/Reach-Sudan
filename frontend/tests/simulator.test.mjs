import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareMock, simulateMock } from '../src/data/mockScenario.ts'

const request = (delay_hours, policy = 'proportional') => ({ scenario_id: 'tawila_2025', delay_hours, policy })

test('all 219 delay/policy combinations conserve aid, sum metrics, and have bounded coverage', () => {
  for (const policy of ['proportional', 'greedy', 'optimized']) {
    let previousUnmet = -1
    for (let delay = 0; delay <= 72; delay++) {
      const result = simulateMock(request(delay, policy))
      assert.ok(Math.abs(result.communities.reduce((sum, c) => sum + c.allocated_units, 0) - 150000) < 1e-6)
      assert.equal(result.remaining_stock_units, 0)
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

test('comparisons match each standalone simulation and results are deterministic', () => {
  const comparison = compareMock({ scenario_id: 'tawila_2025', delay_hours: 36 })
  for (const strategy of comparison.strategies) {
    const result = simulateMock(request(36, strategy.policy))
    assert.equal(strategy.total_unmet_person_days, result.total_unmet_person_days)
    assert.equal(strategy.demand_coverage_pct, result.demand_coverage_pct)
    assert.deepEqual(result, simulateMock(request(36, strategy.policy)))
  }
})

test('response status changes as initial stocks run out', () => {
  assert.equal(simulateMock(request(0)).communities[0].status, 'warning')
  assert.equal(simulateMock(request(12)).communities[0].status, 'critical')
  assert.equal(simulateMock(request(0)).communities[2].status, 'adequate')
  assert.equal(simulateMock(request(48)).communities[2].status, 'warning')
  assert.equal(simulateMock(request(72)).communities[2].status, 'critical')
})

test('invalid inputs are rejected rather than silently clamped', () => {
  for (const delay of [-1, 73, 1.5, NaN]) assert.throws(() => simulateMock(request(delay)))
  assert.throws(() => simulateMock({ ...request(0), scenario_id: 'unknown' }))
  assert.throws(() => simulateMock(request(0, 'unknown')))
})
