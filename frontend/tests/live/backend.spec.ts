import { expect, test } from '@playwright/test'
import type { DelayCurveResponse, SimulationResponse } from '../../src/types/api'

const number = (value: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value)

test('real backend, verified geography, and delay-curve selection remain consistent', async ({ page }, testInfo) => {
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  const curveResponse = page.waitForResponse((response) => response.url().includes('/api/delay-curve?') && response.ok())
  const initialSimulation = page.waitForResponse((response) => response.url().endsWith('/api/simulate') && response.ok())
  await page.goto('/')
  await expect(page.locator('.mode-badge')).toHaveText('LIVE MODEL')
  const curve = await (await curveResponse).json() as DelayCurveResponse
  const simulation = await (await initialSimulation).json() as SimulationResponse
  expect(curve.points).toHaveLength(73)
  expect(curve.information_mode).toBe('decision_time')
  const located = simulation.communities.filter((community) => community.latitude !== null && community.longitude !== null)
  expect(located).toHaveLength(1)
  await expect(page.locator('.community-map-marker')).toHaveCount(1)
  await expect(page.locator('.community-status-card')).toHaveCount(4)
  await expect(page.getByText('No coordinates · not plotted', { exact: true })).toHaveCount(3)
  await expect(page.getByText('Community conditions shown at +72 hours.', { exact: true })).toBeVisible()
  await expect(page.getByRole('columnheader', { name: 'First delivery', exact: true })).toBeVisible()
  // Select a hypothetical site, then return through the actual marker using the keyboard.
  await page.locator('.schematic-site').first().click()
  await expect(page.locator('.community-tooltip')).toHaveCount(0)
  const marker = page.locator('.community-map-marker')
  await marker.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.community-detail-title h3')).toHaveText(located[0].name)
  await expect(page.locator('.community-tooltip')).toHaveCount(1)
  await expect(page.locator('.community-tooltip')).toBeVisible()
  const tooltipBounds = await page.locator('.community-tooltip').boundingBox()
  expect(tooltipBounds!.width).toBeGreaterThan(190)
  expect(tooltipBounds!.height).toBeLessThan(150)
  const selectedSimulation = page.waitForResponse((response) => response.url().endsWith('/api/simulate') && response.request().postDataJSON()?.delay_hours === 24 && response.ok())
  const slider = page.getByRole('slider', { name: 'Response delay', exact: true })
  await slider.fill('24')
  const result = await (await selectedSimulation).json() as SimulationResponse
  const point = curve.points[24]
  expect(result.total_unmet_person_days).toBeCloseTo(point.total_unmet_person_days, 0)
  await expect(page.locator('.impact-number')).toContainText(number(result.total_unmet_person_days))
  await expect(page.locator('.curve-summary')).toContainText(number(point.total_unmet_person_days))
  await expect(page.getByRole('status').first()).toContainText('24h response delay')
  await page.locator('.delay-curve-panel').getByRole('button', { name: '+72h', exact: true }).click()
  await expect(slider).toHaveValue('72')
  await expect(page.getByRole('status').first()).toContainText('72h response delay')
  await expect(page.locator('.curve-summary')).toContainText(number(curve.points[72].total_unmet_person_days))
  await expect.poll(() => page.locator('.leaflet-tile').evaluateAll((tiles) => tiles.some((tile) => (tile as HTMLImageElement).complete && (tile as HTMLImageElement).naturalWidth > 0)), { timeout: 25000 }).toBe(true)
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')
  await expect(page.locator('.leaflet-control-attribution')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(runtimeErrors).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('editorial-page.png'), fullPage: true, scale: 'css' })
  await page.locator('.hero').screenshot({ path: testInfo.outputPath('hero.png'), scale: 'css' })
  await page.locator('.map-panel').screenshot({ path: testInfo.outputPath('geographic-context.png'), scale: 'css' })
  await page.locator('.delay-curve-panel').screenshot({ path: testInfo.outputPath('delay-curve.png'), scale: 'css' })
})
