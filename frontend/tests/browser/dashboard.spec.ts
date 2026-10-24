import { expect, test } from '@playwright/test'

test('demo flow: select community, change delay and policy, optimize, explain, reset', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'When aid arrives matters.' })).toBeVisible()
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 0h')
  await expect(page.locator('.leaflet-interactive')).toHaveCount(4)
  const initial = await page.locator('.impact-number').innerText()
  await page.getByRole('button', { name: 'C Adequate', exact: true }).click()
  await expect(page.locator('.community-detail-title h3')).toHaveText('Community C')
  const slider = page.getByRole('slider', { name: 'Response delay' })
  await slider.fill('72')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 72h')
  await expect(page.locator('.impact-number')).not.toHaveText(initial)
  await expect(page.getByText('Cost of the last hour')).toBeVisible()
  await expect(page.locator('.community-detail-title .status')).toHaveText('Unmet demand')
  await page.getByRole('combobox', { name: 'Allocation policy' }).selectOption('greedy')
  await expect(page.getByRole('status').first()).toContainText('Showing greedy urgency · 72h')
  await page.getByRole('button', { name: 'Optimize Aid Allocation' }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing time-aware optimized · 72h')
  await page.getByRole('button', { name: 'Read demo explanation' }).click()
  await expect(page.getByText('Source: deterministic demo summary')).toBeVisible()
  await page.getByRole('button', { name: 'Reset response delay' }).click()
  await expect(slider).toHaveValue('0')
  await expect(page.getByRole('status').first()).toContainText('Showing time-aware optimized · 0h')
  await expect(page.getByText('Source: deterministic demo summary')).toHaveCount(0)
  await expect(page.locator('tbody tr')).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  // Panels must not shrink and clip their content in the stacked mobile layout.
  expect(await page.locator('.delay-panel').evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
  expect(await page.locator('.policy-panel').evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
  expect(errors).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('dashboard.png'), fullPage: true })
})

test('basemap tiles load with attribution', async ({ page }, testInfo) => {
  await page.goto('/')
  await expect.poll(() => page.locator('.leaflet-tile').evaluateAll((elements) => elements.some((element) => (element as HTMLImageElement).complete && (element as HTMLImageElement).naturalWidth > 0)), { timeout: 25000 }).toBe(true)
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')
  await page.screenshot({ path: testInfo.outputPath('basemap.png'), fullPage: true })
})

test('rapid slider changes keep the latest delay and keyboard input works', async ({ page, isMobile }) => {
  await page.goto('/')
  const slider = page.getByRole('slider', { name: 'Response delay' })
  for (const value of ['24', '48', '12', '72', '36']) await slider.fill(value)
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 36h')
  if (!isMobile) {
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    await expect(slider).toHaveValue('37')
    await expect(page.getByRole('status').first()).toContainText('Showing proportional · 37h')
  }
})

test('map tile failure is recoverable without losing community details', async ({ page }) => {
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
  await expect(page.getByText('Some map tiles are unavailable.', { exact: false })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Retry map' })).toBeVisible()
  await expect(page.locator('.community-detail-title h3')).toHaveText('Community A')
})
