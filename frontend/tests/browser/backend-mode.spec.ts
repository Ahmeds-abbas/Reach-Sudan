import { expect, test } from '@playwright/test'
import { compareMock, delayCurveMock, simulateMock } from '../../src/data/mockScenario'
import type { EffectiveParameters, Policy, SimulationRequest } from '../../src/types/api'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/delay-curve', (route) => {
    const body = route.request().postDataJSON()
    const query = new URLSearchParams(body)
    return route.fulfill({ json: delayCurveMock({ scenario_id: query.get('scenario_id')!, policy: query.get('policy') as Policy }) })
  })
})

test('real API contract, stale requests, recoverable errors, and unavailable Gemini', async ({ page }) => {
  const requests: SimulationRequest[] = []
  let failSimulation = false
  await page.route('**/api/simulate', async (route) => {
    expect(route.request().method()).toBe('POST')
    const body = route.request().postDataJSON() as SimulationRequest
    requests.push(body)
    if (failSimulation) { await route.fulfill({ status: 503 }); return }
    // The obsolete response deliberately returns after its successor.
    if (body.delay_hours === 24) await new Promise((resolve) => setTimeout(resolve, 900))
    await route.fulfill({ json: simulateMock(body) })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: compareMock(route.request().postDataJSON()) }))
  await page.route('**/api/explain', (route) => route.fulfill({ status: 503 }))
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 0h')
  await expect(page.locator('.mode-badge')).toHaveText('LIVE MODEL')
  // Missing coordinates stay absent in live mode, never mapped as demo points or (0,0).
  await expect(page.locator('.leaflet-interactive')).toHaveCount(0)
  await expect(page.getByText('Some communities have no verified coordinates', { exact: false })).toBeVisible()
  const slider = page.getByRole('slider', { name: 'Response delay' })
  await slider.fill('24')
  await expect.poll(() => requests.some((request) => request.delay_hours === 24)).toBe(true)
  await slider.fill('48')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 48h')
  await expect.poll(() => requests.some((request) => request.delay_hours === 48)).toBe(true)
  failSimulation = true
  await slider.fill('72')
  await expect(page.getByRole('alert')).toContainText('API request failed (503)')
  await expect(page.locator('.map-panel .small-badge')).toHaveText('Response +48h')
  failSimulation = false
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 72h')
  await page.getByRole('button', { name: 'Optimize Aid Allocation' }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 72h')
  expect(requests.at(-1)).toEqual({ scenario_id: 'tawila_2025', delay_hours: 72, policy: 'optimized' })
  await page.getByRole('button', { name: 'Why this decision?' }).click()
  await expect(page.getByText('Explanation service unavailable.', { exact: false })).toBeVisible()
  await expect(page.locator('tbody tr')).toHaveCount(4)
  await expect(page.locator('.impact-number')).not.toContainText('—')
})

test('initial backend failure shows no invented results and can retry', async ({ page }) => {
  let unavailable = true
  await page.route('**/api/simulate', (route) => {
    if (unavailable) return route.fulfill({ status: 503 })
    const response = simulateMock(route.request().postDataJSON())
    response.communities[0].arrival_hour = null
    return route.fulfill({ json: response })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: compareMock(route.request().postDataJSON()) }))
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('No results are available.')
  await expect(page.locator('.impact-number')).toContainText('—')
  await expect(page.locator('tbody tr')).toHaveCount(0)
  unavailable = false
  await page.getByRole('button', { name: 'Retry', exact: true }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 0h')
  await expect(page.getByText('Not scheduled', { exact: true })).toBeVisible()
  await expect(page.getByText('Inventory at +72h', { exact: true })).toBeVisible()
})

test('four prominent community cards include all unlocated sites; curve is cached per policy', async ({ page }) => {
  const names = ['Tawila: existing IDP caseload', 'Reception site A (hypothetical)', 'Reception site B (hypothetical)', 'Reception site C (hypothetical)']
  const curveRequests: string[] = []
  await page.route('**/api/simulate', (route) => {
    const response = simulateMock(route.request().postDataJSON())
    response.communities.forEach((community, index) => {
      community.name = names[index]
      // The only actual coordinate pair, verified from the running backend.
      if (index === 0) { community.latitude = 13.51573; community.longitude = 24.86526 }
    })
    return route.fulfill({ json: response })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: compareMock(route.request().postDataJSON()) }))
  await page.route('**/api/delay-curve', (route) => {
    const body = route.request().postDataJSON()
    const query = new URLSearchParams(body)
    const policy = query.get('policy') as Policy
    curveRequests.push(policy)
    return route.fulfill({ json: delayCurveMock({ scenario_id: 'tawila_2025', policy }) })
  })
  await page.goto('/')
  await expect(page.locator('.curve-summary')).toBeVisible()
  await expect(page.locator('.community-status-card')).toHaveCount(4)
  await expect(page.locator('.leaflet-interactive')).toHaveCount(1)
  await expect(page.getByText('No coordinates · not plotted', { exact: true })).toHaveCount(3)
  await expect(page.getByText('Community conditions shown at +72 hours.', { exact: true })).toBeVisible()
  await expect(page.getByText('Evaluation time has not been supplied', { exact: false })).toHaveCount(0)
  for (const name of names) {
    const card = page.locator('.community-status-card').filter({ hasText: name })
    await expect(card.locator('.status')).toBeVisible()
    await card.click()
    await expect(card).toHaveAttribute('aria-pressed', 'true')
    await expect(page.locator('.community-detail-title h3')).toHaveText(name)
  }
  const initialRequests = curveRequests.length
  await page.getByRole('slider', { name: 'Response delay' }).fill('72')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 72h')
  expect(curveRequests.length).toBe(initialRequests)
  await page.getByRole('combobox', { name: 'Allocation policy', exact: true }).selectOption('greedy')
  await expect(page.locator('.delay-curve-panel .small-badge')).toHaveText('Greedy urgency')
  await expect(page.locator('.curve-summary')).toBeVisible()
  const requestsAfterGreedy = curveRequests.length
  expect(curveRequests).toContain('greedy')
  await page.getByRole('combobox', { name: 'Allocation policy', exact: true }).selectOption('proportional')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 72h')
  await expect(page.locator('.curve-summary')).toContainText('72 hours')
  expect(curveRequests.length).toBe(requestsAfterGreedy)
})

test('curve failures are isolated, retryable, and obsolete policy requests cannot replace the latest', async ({ page }) => {
  let failCurve = true
  let slowRequested = false
  await page.route('**/api/simulate', (route) => route.fulfill({ json: simulateMock(route.request().postDataJSON()) }))
  await page.route('**/api/compare', (route) => route.fulfill({ json: compareMock(route.request().postDataJSON()) }))
  await page.route('**/api/delay-curve', async (route) => {
    const policy = route.request().postDataJSON().policy as Policy
    if (failCurve) { await route.fulfill({ status: 503 }); return }
    if (policy === 'greedy') { slowRequested = true; await new Promise((resolve) => setTimeout(resolve, 800)) }
    await route.fulfill({ json: delayCurveMock({ scenario_id: 'tawila_2025', policy }) })
  })
  await page.goto('/')
  await expect(page.locator('.delay-curve-panel').getByRole('alert')).toContainText('Delay curve unavailable')
  await expect(page.locator('tbody tr')).toHaveCount(4)
  await expect(page.locator('.impact-number')).not.toContainText('—')
  failCurve = false
  await page.getByRole('button', { name: 'Retry curve' }).click()
  await expect(page.locator('.curve-summary')).toBeVisible()
  await page.getByRole('combobox', { name: 'Allocation policy', exact: true }).selectOption('greedy')
  await expect.poll(() => slowRequested).toBe(true)
  await page.getByRole('combobox', { name: 'Allocation policy', exact: true }).selectOption('optimized')
  await expect(page.locator('.curve-summary')).toBeVisible()
  await expect(page.locator('.delay-curve-panel .small-badge')).toHaveText('Optimized allocation')
  await page.getByRole('slider', { name: 'Response delay' }).fill('24')
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 24h')
  const expected = delayCurveMock({ scenario_id: 'tawila_2025', policy: 'optimized' }).points[24]
  await expect(page.locator('.curve-summary')).toContainText(new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(expected.total_unmet_person_days))
})

test('Scenario Lab cancels obsolete uncertainty and requires confirmation before sending resource overrides', async ({ page }) => {
  const simulationRequests: SimulationRequest[] = []
  let oldEvaluationStarted = false
  let oldEvaluationCompleted = false
  await page.route('**/api/simulate', (route) => {
    const body = route.request().postDataJSON() as SimulationRequest
    simulationRequests.push(body)
    return route.fulfill({ json: simulateMock(body) })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: compareMock(route.request().postDataJSON()) }))
  await page.route('**/api/montecarlo', async (route) => {
    const body = route.request().postDataJSON()
    if (body.delay_hours === 0) {
      oldEvaluationStarted = true
      await new Promise((resolve) => setTimeout(resolve, 800))
      oldEvaluationCompleted = true
    }
    await route.fulfill({ json: { ...body, information_mode: 'decision_time', method: 'Explicit test fixture, not a real Monte Carlo calculation.',
      results: body.policies.map((policy: Policy) => ({ policy, deterministic_unmet_person_days: 20, p5_unmet_person_days: 10,
        p50_unmet_person_days: 20, p95_unmet_person_days: 30, mean_demand_coverage_pct: 80, prob_any_community_critical: .5 })) } })
  })
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 0h')
  await page.locator('#lab-transport').fill('.7')
  await expect(page.getByRole('button', { name: 'Confirm Scenario', exact: true })).toBeEnabled()
  expect(simulationRequests).toHaveLength(1)
  await page.locator('#lab-transport').fill('1')
  await page.locator('#uncertainty-samples').fill('10')
  await page.getByRole('button', { name: 'Evaluate uncertainty' }).click()
  await expect.poll(() => oldEvaluationStarted).toBe(true)
  await page.locator('#lab-delay').fill('24')
  await expect(page.locator('.draft-stale')).toBeVisible()
  await expect.poll(() => oldEvaluationCompleted).toBe(true)
  await expect(page.locator('.uncertainty-row')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Evaluate uncertainty' })).toBeDisabled()
  await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 24h')
  expect(simulationRequests.at(-1)).toEqual({ scenario_id: 'tawila_2025', delay_hours: 24, policy: 'proportional' })
  await page.getByRole('button', { name: 'Evaluate uncertainty' }).click()
  await expect(page.locator('.uncertainty-row')).toHaveCount(3)
  await expect(page.locator('.uncertainty-caption')).toContainText('24h delay')
})

// Controlled browser fixtures only: they exercise UI/cancellation, not numerical science.
function effectiveFixture(body: SimulationRequest): EffectiveParameters {
  return { delay_hours: body.delay_hours, policy: body.policy, food_supply_units: body.overrides?.food_supply_units ?? 4600000,
    food_supply_multiplier: body.overrides?.food_supply_multiplier ?? 1, baseline_food_supply_units: 4600000,
    demand_multiplier: body.overrides?.demand_multiplier ?? 1, demand_units: 3084622, baseline_demand_units: 3084622,
    transport_capacity_multiplier: body.overrides?.transport_capacity_multiplier ?? 1,
    transport_capacity_units_per_day: 480000 * (body.overrides?.transport_capacity_multiplier ?? 1), baseline_transport_capacity_units_per_day: 480000,
    information_lead_hours: body.overrides?.information_lead_hours ?? 0, is_baseline: !body.overrides, notes: ['Explicit browser test fixture.'] }
}

test('interpretation distinguishes defaults, comparison questions, ambiguities and unsupported operations', async ({ page }) => {
  const text = 'Deliveries are delayed by 24 hours, and transport capacity has fallen by 30%. Which allocation strategy should we use?'
  let mixed = false
  await page.route('**/api/simulate', (route) => route.fulfill({ json: simulateMock(route.request().postDataJSON()) }))
  await page.route('**/api/compare', (route) => route.fulfill({ json: compareMock(route.request().postDataJSON()) }))
  await page.route('**/api/parse-scenario', (route) => route.fulfill({ json: { scenario_id: 'tawila_2025', source: 'gemini', gemini_status: 'ok',
    extracted_parameters: { delay_hours: 24, transport_capacity_multiplier: .7, policy: null }, evidence: { delay: 'delayed by 24 hours', 'transport capacity': 'transport capacity has fallen by 30%' },
    proposed_request: { scenario_id: 'tawila_2025', delay_hours: 24, policy: 'optimized', overrides: { transport_capacity_multiplier: .7 } },
    assumptions: ['Explicit test fixture: proposal default policy is optimized.'], missing_fields: ['food_supply', 'demand_multiplier', 'policy'], requires_confirmation: true,
    ambiguities: mixed ? ['A few trucks is not a precise quantity.'] : [], unsupported: mixed ? ['Medical allocation is not modelled.'] : [], answerable_questions: ['Which allocation strategy should we use?'] } }))
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  await page.locator('#scenario-description').fill(text)
  await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
  await expect(page.locator('#lab-delay')).toHaveValue('24')
  await expect(page.locator('#lab-transport')).toHaveValue('0.7')
  const review = page.locator('.parser-review')
  await expect(review).toContainText('Using baseline defaults')
  await expect(review).toContainText('proposal default, not an extracted choice')
  await expect(review).toContainText('Questions you can explore')
  await expect(review).not.toContainText('Unsupported inputs')
  await expect(review).not.toContainText('Needs clarification')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  mixed = true
  await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
  await expect(review).toContainText('Unsupported inputs')
  await expect(review).toContainText('Medical allocation is not modelled.')
  await expect(review).toContainText('Needs clarification')
})

test('negative interventions, weighted objective, recovered shortages and concise explanation remain honest', async ({ page }) => {
  await page.route('**/api/simulate', (route) => {
    const body = route.request().postDataJSON() as SimulationRequest
    const result = { ...simulateMock(body), effective_parameters: effectiveFixture(body), weighted_unmet_person_days: 2500 }
    result.communities[0].status = 'adequate'; result.communities[0].unmet_person_days = 1234; result.communities[0].time_to_shortage_hours = 12
    result.communities[1].status = 'adequate'; result.communities[1].unmet_person_days = 20; result.communities[1].time_to_shortage_hours = 110
    return route.fulfill({ json: result })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: { ...compareMock(route.request().postDataJSON()),
    impact_summary: { note: 'Explicit fixture: weighted and unweighted totals differ.', comparisons: [{ reference_policy: 'greedy', unmet_person_days_avoided: -100, weighted_unmet_person_days_avoided: 200 }] } } }))
  await page.route('**/api/interventions', (route) => {
    const body = route.request().postDataJSON()
    return route.fulfill({ json: { ...body, baseline: { total_unmet_person_days: 2000, effective_parameters: effectiveFixture(body) },
      interventions: [{ id: 'more_food', label: 'Test intervention', rank: 1, status: 'ok', total_unmet_person_days: 2100, unmet_person_days_reduced: -100,
        weighted_unmet_person_days_reduced: 200, improvement_pct: -5, tradeoffs: ['Explicit test fixture.'], effective_parameters: effectiveFixture(body) }],
      headline: 'Fixture: an intervention can increase unmet need.', note: 'Modelled effectiveness only, not cost-effectiveness or actual people reached.' } })
  })
  await page.route('**/api/explain', (route) => route.fulfill({ json: { explanation: 'A concise, source-labelled summary.\n\nTechnical fixture detail: the solver objective uses priority weights.', source: 'gemini', grounding_check: 'passed' } }))
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  await expect(page.locator('.recovery-note')).toContainText('Adequate at +72h, with earlier simulated unmet need')
  await expect(page.locator('.recovery-note')).toContainText('1,234')
  await page.locator('.community-status-card').nth(1).click()
  await expect(page.locator('.recovery-note')).toContainText('not a guarantee for the whole horizon')
  await expect(page.locator('.recovery-note')).not.toContainText('earlier simulated unmet need')
  await expect(page.locator('#comparison')).toContainText('100 person-days increased unmet need')
  await expect(page.locator('#comparison')).toContainText('200 weighted person-days reduced unmet need')
  await page.getByRole('button', { name: 'Rank interventions', exact: true }).click()
  await expect(page.locator('.intervention-ranking')).toContainText('100 person-days increased unmet need (5% increase)')
  await expect(page.locator('.intervention-ranking')).not.toContainText('-100 person-days avoided')
  await page.getByRole('button', { name: 'Why this decision?' }).click()
  await expect(page.locator('.explanation-summary')).toHaveText('A concise, source-labelled summary.')
  await expect(page.locator('.explanation-full')).not.toBeVisible()
  await page.getByText('Full explanation and technical detail', { exact: true }).click()
  await expect(page.locator('.explanation-full')).toBeVisible()
  await expect(page.locator('.explanation-full')).toContainText('priority weights')
})

test('rapid confirmed overrides cancel stale simulation/explanation and next-step links never recalculate', async ({ page }) => {
  const requests: SimulationRequest[] = []
  let oldStarted = false, oldFinished = false, explanationStarted = false
  await page.route('**/api/simulate', async (route) => {
    const body = route.request().postDataJSON() as SimulationRequest
    requests.push(body)
    if (body.overrides?.transport_capacity_multiplier === .7) {
      oldStarted = true; await new Promise((resolve) => setTimeout(resolve, 800)); oldFinished = true
    }
    await route.fulfill({ json: { ...simulateMock(body), effective_parameters: effectiveFixture(body) } })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: { ...compareMock(route.request().postDataJSON()), effective_parameters: effectiveFixture(route.request().postDataJSON()) } }))
  await page.route('**/api/delay-curve', (route) => route.fulfill({ json: { ...delayCurveMock(route.request().postDataJSON()), effective_parameters: effectiveFixture(route.request().postDataJSON()) } }))
  await page.route('**/api/explain', async (route) => {
    explanationStarted = true
    await new Promise((resolve) => setTimeout(resolve, 1000))
    await route.fulfill({ json: { explanation: 'Obsolete explanation must never appear.', source: 'gemini', grounding_check: 'passed' } })
  })
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  await page.getByRole('button', { name: 'Why this decision?' }).click()
  await expect.poll(() => explanationStarted).toBe(true)
  await page.locator('#lab-transport').fill('.7')
  await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
  await expect.poll(() => oldStarted).toBe(true)
  await page.locator('#lab-transport').fill('.8')
  await page.locator('#lab-transport').fill('.9')
  await expect(page.getByRole('button', { name: 'Download Briefing' })).toBeDisabled()
  await expect.poll(() => oldFinished).toBe(true)
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  await expect(page.locator('.draft-stale')).toBeVisible()
  await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
  await expect(page.locator('.effective-parameters')).toContainText('432,000 units/day')
  await expect(page.locator('.draft-stale')).toHaveCount(0)
  await expect(page.locator('.explanation-panel')).not.toContainText('Obsolete explanation')
  expect(requests.at(-1)?.overrides?.transport_capacity_multiplier).toBe(.9)
  const count = requests.length
  const nav = page.getByRole('navigation', { name: 'Next steps for this scenario' })
  await expect(nav.getByRole('link')).toHaveCount(6)
  for (const link of await nav.getByRole('link').all()) await link.click()
  expect(requests.length).toBe(count)
})

test('reporting interpretation populates 12h with provenance, separate from delivery delay, and waits for confirmation', async ({ page }) => {
  const requests: SimulationRequest[] = []
  const text = 'Displacement reports could reach planners 12 hours earlier.'
  await page.route('**/api/simulate', (route) => {
    const body = route.request().postDataJSON() as SimulationRequest
    requests.push(body)
    return route.fulfill({ json: { ...simulateMock(body), effective_parameters: effectiveFixture(body) } })
  })
  await page.route('**/api/compare', (route) => route.fulfill({ json: { ...compareMock(route.request().postDataJSON()), effective_parameters: effectiveFixture(route.request().postDataJSON()) } }))
  await page.route('**/api/delay-curve', (route) => route.fulfill({ json: { ...delayCurveMock(route.request().postDataJSON()), effective_parameters: effectiveFixture(route.request().postDataJSON()) } }))
  await page.route('**/api/parse-scenario', (route) => route.fulfill({ json: { scenario_id: 'tawila_2025', source: 'gemini', gemini_status: 'ok',
    extracted_parameters: { information_lead_hours: 12, delay_hours: null, policy: null }, evidence: { 'information lead time': text.slice(0, -1) },
    proposed_request: { scenario_id: 'tawila_2025', delay_hours: 0, policy: 'optimized', overrides: { information_lead_hours: 12 } },
    assumptions: ['Explicit browser fixture: reporting changes information, not aid delivery.'], missing_fields: ['food_supply', 'demand_multiplier', 'policy', 'delay_hours'],
    requires_confirmation: true, ambiguities: [], unsupported: [] } }))
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  const before = requests.length
  await page.locator('#scenario-description').fill(text)
  await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
  await expect(page.locator('#lab-information')).toHaveValue('12')
  await expect(page.locator('label[for="lab-information"]')).toContainText('From the last interpreted description')
  await expect(page.locator('#lab-delay')).toHaveValue('0')
  await expect(page.locator('.parser-review')).toContainText(text.slice(0, -1))
  await expect(page.locator('.parser-review')).not.toContainText('Unsupported inputs')
  expect(requests.length).toBe(before)
  await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 0h')
  expect(requests.at(-1)?.overrides?.information_lead_hours).toBe(12)
  expect(requests.at(-1)?.delay_hours).toBe(0)
  await expect(page.locator('.effective-parameters')).toContainText('reports up to 12h sooner')
})
