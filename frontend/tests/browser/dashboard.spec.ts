import { expect, test } from '@playwright/test'

test('demo flow: select community, change delay and policy, optimize, explain, reset', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: /The Cost.*Waiting/ })).toBeVisible()
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 0h')
  await expect(page.locator('.community-map-marker')).toHaveCount(0)
  const initial = await page.locator('.impact-number').innerText()
  await page.getByRole('button', { name: 'Community C — Adequate', exact: true }).click()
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
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 72h')
  await page.getByRole('button', { name: 'Read demo explanation' }).click()
  await expect(page.getByText('Source: deterministic demo summary')).toBeVisible()
  await page.getByRole('button', { name: 'Reset response delay' }).click()
  await expect(slider).toHaveValue('0')
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 0h')
  await expect(page.getByText('Source: deterministic demo summary')).toHaveCount(0)
  await expect(page.locator('tbody tr')).toHaveCount(4)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  // Panels must not shrink and clip their content in the stacked mobile layout.
  expect(await page.locator('.delay-panel').evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
  expect(await page.locator('.policy-panel').evaluate((element) => element.scrollHeight <= element.clientHeight + 1)).toBe(true)
  expect(errors).toEqual([])
  await page.screenshot({ path: testInfo.outputPath('dashboard.png'), fullPage: true, scale: 'css' })
})

test('basemap tiles load with attribution', async ({ page }, testInfo) => {
  await page.goto('/')
  await expect.poll(() => page.locator('.leaflet-tile').evaluateAll((elements) => elements.some((element) => (element as HTMLImageElement).complete && (element as HTMLImageElement).naturalWidth > 0)), { timeout: 25000 }).toBe(true)
  await expect(page.locator('.leaflet-control-attribution')).toContainText('OpenStreetMap')
  await page.screenshot({ path: testInfo.outputPath('basemap.png'), fullPage: true, scale: 'css' })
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

test('light map zooms, pans, and recentres without assigning demo coordinates', async ({ page }) => {
  // Interaction checks use a local one-pixel tile, not extra automated requests to OSM.
  await page.route('https://tile.openstreetmap.org/**', (route) => route.fulfill({ contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6iUAAAAASUVORK5CYII=', 'base64') }))
  await page.goto('/')
  await expect(page.locator('.community-status-card')).toHaveCount(4)
  await expect(page.locator('.community-map-marker')).toHaveCount(0)
  const map = page.locator('.leaflet-container')
  await map.scrollIntoViewIfNeeded()
  const originalTiles = await map.locator('.leaflet-tile-container').evaluateAll((layers) => layers.map((layer) => (layer as HTMLElement).style.transform).join('|'))
  await page.getByRole('button', { name: 'Zoom in', exact: true }).click()
  await expect.poll(() => map.locator('.leaflet-tile-container').evaluateAll((layers) => layers.map((layer) => (layer as HTMLElement).style.transform).join('|'))).not.toBe(originalTiles)
  await expect(map).not.toHaveClass(/leaflet-zoom-anim/)
  await map.scrollIntoViewIfNeeded()
  const pane = map.locator('.leaflet-map-pane')
  const beforePan = await pane.evaluate((element) => (element as HTMLElement).style.transform)
  const bounds = await map.boundingBox()
  const x = bounds!.x + bounds!.width * .35
  const y = bounds!.y + bounds!.height * .6
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 45, y + 25, { steps: 6 })
  await page.mouse.up()
  await expect.poll(() => pane.evaluate((element) => (element as HTMLElement).style.transform)).not.toBe(beforePan)
  await page.getByRole('button', { name: 'Return to Tawila region' }).click()
  await expect(page.locator('.map-context strong')).toHaveText('Tawila')
  await expect(page.getByText('A schematic, not a geographic layout.', { exact: true })).toBeVisible()
})
