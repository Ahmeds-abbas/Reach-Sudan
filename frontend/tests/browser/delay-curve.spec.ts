import { expect, test } from '@playwright/test'
import { delayCurveMock } from '../../src/data/mockScenario'

test('curve and existing slider share selection through pointer, keyboard and presets', async ({ page }, testInfo) => {
  await page.goto('/')
  const panel = page.locator('.delay-curve-panel')
  const summary = panel.locator('.curve-summary')
  const slider = page.getByRole('slider', { name: 'Response delay' })
  await expect(summary).toContainText('0 hours')
  await expect(page.getByText('Community conditions shown at +72 hours.', { exact: true })).toBeVisible()
  await expect(page.locator('.community-status-card')).toHaveCount(4)
  for (const card of await page.locator('.community-status-card').all()) {
    await expect(card.locator('.status')).toBeVisible()
  }
  await slider.fill('48')
  const point = delayCurveMock({ scenario_id: 'tawila_2025', policy: 'proportional' }).points[48]
  await expect(summary).toContainText('48 hours')
  await expect(summary).toContainText(new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(point.total_unmet_person_days))
  const chart = panel.getByRole('group', { name: 'Interactive delay curve.', exact: false })
  await chart.focus()
  await page.keyboard.press('ArrowRight')
  await expect(slider).toHaveValue('49')
  await page.keyboard.press('Home')
  await expect(slider).toHaveValue('0')
  await page.keyboard.press('End')
  await expect(slider).toHaveValue('72')
  await panel.getByRole('button', { name: '+24h', exact: true }).click()
  await expect(slider).toHaveValue('24')
  // Click the plotted area (not just a preset) to change the shared delay.
  const area = panel.locator('.recharts-wrapper')
  const bounds = await area.boundingBox()
  expect(bounds).not.toBeNull()
  await area.click({ position: { x: bounds!.width * 0.65, y: bounds!.height * 0.45 } })
  await expect(slider).not.toHaveValue('24')
  await expect(page.getByRole('status').first()).toContainText(`· ${await slider.inputValue()}h`)
  await expect(panel.locator('.recharts-reference-dot')).toHaveCount(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: testInfo.outputPath('delay-curve.png'), fullPage: true, scale: 'css' })
})
