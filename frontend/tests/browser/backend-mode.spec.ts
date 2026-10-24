import { expect, test } from '@playwright/test'
import { compareMock, simulateMock } from '../../src/data/mockScenario'
import type { SimulationRequest } from '../../src/types/api'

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
  await expect(page.locator('.mode-badge')).toHaveText('LIVE API MODE')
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
  await expect(page.getByRole('status').first()).toContainText('Showing time-aware optimized · 72h')
  expect(requests.at(-1)).toEqual({ scenario_id: 'tawila_2025', delay_hours: 72, policy: 'optimized' })
  await page.getByRole('button', { name: 'Explain allocation' }).click()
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
  await expect(page.getByText('Reported inventory', { exact: true })).toBeVisible()
})
