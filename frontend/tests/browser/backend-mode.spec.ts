import { expect, test } from '@playwright/test'
import { compareMock, delayCurveMock, simulateMock } from '../../src/data/mockScenario'
import type { Policy, SimulationRequest } from '../../src/types/api'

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
