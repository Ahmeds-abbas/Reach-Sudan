import { expect, test } from '@playwright/test'
import type { DelayCurveResponse, SimulationResponse } from '../../src/types/api'
import type { InterventionsResponse, MonteCarloResponse, ParseScenarioResponse, ScenarioCompareResponse } from '../../src/types/api'
import { readFile } from 'node:fs/promises'

const number = (value: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value)

test('68-hour plans consider the existing caseload through a labelled prior, not retrospective reports', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  await page.locator('#lab-delay').fill('68')
  for (const policy of ['proportional', 'greedy', 'optimized'] as const) {
    await page.locator('#lab-policy').selectOption(policy)
    const response = page.waitForResponse((r) => r.url().endsWith('/api/simulate') && r.ok()
      && r.request().postDataJSON()?.delay_hours === 68 && r.request().postDataJSON()?.policy === policy)
    await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
    const result = await (await response).json() as SimulationResponse
    const existing = result.communities.find((c) => c.id === 'tawila_existing')!
    expect(existing.allocated_units).toBeGreaterThan(0)
    expect(existing.arrival_hour).toBe(policy === 'greedy' ? 84 : 72)
    expect(result.remaining_stock_units).toBeGreaterThanOrEqual(2680000)
    await expect(page.locator('.effective-parameters')).toContainText('Hypothetical planning prior')
    await expect(page.locator('.effective-parameters')).toContainText('200,000')
    const row = page.getByRole('row').filter({ hasText: existing.name })
    await expect(row).toContainText(`+${existing.arrival_hour}h`)
    await expect(row).toContainText(number(existing.allocated_units))
    await expect(row).not.toContainText('Not scheduled')
  }
})

test('real backend, verified geography, and delay-curve selection remain consistent', async ({ page }, testInfo) => {
  const runtimeErrors: string[] = []
  page.on('pageerror', (error) => runtimeErrors.push(error.message))
  const curveResponse = page.waitForResponse((response) => response.url().endsWith('/api/delay-curve') && response.ok())
  const initialSimulation = page.waitForResponse((response) => response.url().endsWith('/api/simulate') && response.ok())
  await page.goto('/')
  await expect(page.locator('.mode-badge')).toHaveText('LIVE MODEL')
  const curve = await (await curveResponse).json() as DelayCurveResponse
  const simulation = await (await initialSimulation).json() as SimulationResponse
  expect(curve.points).toHaveLength(13)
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
  const point = curve.points.find((p) => p.delay_hours === 24)!
  expect(result.total_unmet_person_days).toBeCloseTo(point.total_unmet_person_days, 0)
  await expect(page.locator('.impact-number')).toContainText(number(result.total_unmet_person_days))
  await expect(page.locator('.curve-summary')).toContainText(number(point.total_unmet_person_days))
  await expect(page.getByRole('status').first()).toContainText('24h response delay')
  await page.locator('.delay-curve-panel').getByRole('button', { name: '+72h', exact: true }).click()
  await expect(slider).toHaveValue('72')
  await expect(page.getByRole('status').first()).toContainText('72h response delay')
  await expect(page.locator('.curve-summary')).toContainText(number(curve.points.find((p) => p.delay_hours === 72)!.total_unmet_person_days))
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

test('v2 lab integrates parser, every override, interventions, A/B, distributions, grounding, briefing and judging demo', async ({ page }, testInfo) => {
  test.setTimeout(180000)
  const errors: string[] = []
  const failedRequests: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => { if (r.url().includes('/api/') && r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`) })
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  const status = page.getByRole('status').first()
  const confirm = page.getByRole('button', { name: 'Confirm Scenario', exact: true })
  const prompt = 'We have 150,000 rations per day, deliveries may be delayed by 36 hours, and we have 30% less transport capacity than usual.'
  await page.locator('#scenario-description').fill(prompt)
  expect(await page.locator('#scenario-description').getAttribute('maxlength')).toBe('1000')
  const parseResponse = page.waitForResponse((r) => r.url().endsWith('/api/parse-scenario') && r.ok())
  await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
  const parsed = await (await parseResponse).json() as ParseScenarioResponse
  expect(parsed.proposed_request.overrides?.food_supply_units).toBe(1050000)
  await expect(page.locator('#lab-supply')).toHaveValue('1050000')
  await expect(page.locator('#lab-delay')).toHaveValue('36')
  await expect(page.locator('#lab-transport')).toHaveValue('0.7')
  await expect(page.locator('.parser-review')).toContainText(parsed.source)
  await expect(status).toContainText('Showing proportional')
  await expect(page.locator('.draft-stale')).toBeVisible()
  const parsedRun = page.waitForResponse((r) => r.url().endsWith('/api/simulate') && r.request().postDataJSON()?.overrides?.food_supply_units === 1050000 && r.ok())
  await confirm.click()
  const parsedResult = await (await parsedRun).json() as SimulationResponse
  expect(parsedResult.effective_parameters?.food_supply_units).toBe(1050000)
  await expect(status).toContainText('36h response delay')

  // Isolate each lever against the same baseline: the UI must send actual overrides.
  await page.getByRole('button', { name: 'Reset to Tawila Baseline' }).click()
  await expect(status).toContainText('Showing proportional · 0h')
  await page.locator('#lab-delay').fill('24')
  await page.locator('#lab-policy').selectOption('optimized')
  const baselineResponse = page.waitForResponse((r) => r.url().endsWith('/api/simulate') && r.request().postDataJSON()?.delay_hours === 24 && r.ok())
  await confirm.click()
  const baseline = await (await baselineResponse).json() as SimulationResponse
  await expect(status).toContainText('Showing optimized allocation · 24h')
  const baseFood = baseline.effective_parameters!.baseline_food_supply_units
  expect(baseFood).toBeGreaterThan(2500000) // Includes scheduled inflow, not only initial stock.
  const controls = [
    { id: '#lab-supply', value: String(baseFood / 2), restore: '', field: 'food_supply_units', expected: baseFood / 2 },
    { id: '#lab-demand', value: '1.2', restore: '1', field: 'demand_multiplier', expected: 1.2 },
    { id: '#lab-transport', value: '.7', restore: '1', field: 'transport_capacity_multiplier', expected: .7 },
    { id: '#lab-information', value: '12', restore: '0', field: 'information_lead_hours', expected: 12 },
  ]
  let customizedCurve: DelayCurveResponse | null = null
  for (const control of controls) {
    await page.locator(control.id).fill(control.value)
    const curveResponse = control.field === 'transport_capacity_multiplier' ? page.waitForResponse((r) => r.url().endsWith('/api/delay-curve') && r.request().postDataJSON()?.overrides?.transport_capacity_multiplier === .7 && r.ok()) : null
    const response = page.waitForResponse((r) => r.url().endsWith('/api/simulate') && r.request().postDataJSON()?.overrides?.[control.field] === control.expected && r.ok())
    await confirm.click()
    const result = await (await response).json() as SimulationResponse
    if (curveResponse) customizedCurve = await (await curveResponse).json() as DelayCurveResponse
    expect((result.effective_parameters as unknown as Record<string, unknown>)[control.field]).toBe(control.expected)
    expect(result.total_unmet_person_days).not.toBe(baseline.total_unmet_person_days)
    await expect(status).toContainText('Showing optimized allocation · 24h')
    await expect(page.locator('.effective-parameters')).toContainText(number(result.total_unmet_person_days))
    await page.locator(control.id).fill(control.restore)
    await confirm.click()
    await expect(status).toContainText('Showing optimized allocation · 24h')
    await expect(page.locator('.effective-parameters')).toContainText(number(baseline.total_unmet_person_days))
  }
  await page.getByRole('button', { name: 'Save current as A', exact: true }).click()
  await page.locator('#lab-delay').fill('36')
  await page.locator('#lab-transport').fill('.7')
  await confirm.click()
  await expect(status).toContainText('Showing optimized allocation · 36h')
  // This curve is deliberately cached: changing delay must not refetch all points.
  const curve = customizedCurve!
  expect(curve.points).toHaveLength(13)
  expect(curve.effective_parameters?.transport_capacity_multiplier).toBe(.7)
  const abResponse = page.waitForResponse((r) => r.url().endsWith('/api/scenario-compare') && r.ok())
  await page.getByRole('button', { name: 'Compare current as B' }).click()
  const ab = await (await abResponse).json() as ScenarioCompareResponse
  await expect(page.locator('#scenario-comparison')).toContainText(ab.headline)
  expect(ab.a.total_unmet_person_days).toBe(baseline.total_unmet_person_days)
  expect(ab.b.effective_parameters.transport_capacity_multiplier).toBe(.7)

  const rankResponse = page.waitForResponse((r) => r.url().endsWith('/api/interventions') && r.ok())
  await page.getByRole('button', { name: 'Rank interventions', exact: true }).click()
  const ranked = await (await rankResponse).json() as InterventionsResponse
  expect(ranked.baseline.effective_parameters.transport_capacity_multiplier).toBe(.7)
  await expect(page.locator('.intervention-ranking > li')).toHaveCount(4)
  await expect(page.locator('#interventions')).toContainText(ranked.note)
  for (const row of ranked.interventions.filter((r) => r.unmet_person_days_reduced < 0)) {
    await expect(page.locator('.intervention-ranking > li').filter({ hasText: row.label })).toContainText(`${number(Math.abs(row.unmet_person_days_reduced))} person-days increased unmet need`)
  }

  await page.locator('#explanation-question').fill('Why does transport matter more than food here?')
  const explainResponse = page.waitForResponse((r) => r.url().endsWith('/api/explain') && r.ok())
  await page.getByRole('button', { name: 'Why this decision?' }).click()
  const explanation = await (await explainResponse).json()
  expect(explanation.question).toBe('Why does transport matter more than food here?')
  await expect(page.locator('.explanation-panel')).toContainText(explanation.grounding_check)
  await expect(page.locator('.explanation-panel')).toContainText(explanation.source === 'gemini' ? 'Source: Gemini' : 'Source: backend fallback')

  await page.locator('#uncertainty-samples').fill('50')
  const mcResponse = page.waitForResponse((r) => r.url().endsWith('/api/montecarlo') && r.ok())
  await page.getByRole('button', { name: 'Evaluate uncertainty' }).click()
  const mc = await (await mcResponse).json() as MonteCarloResponse
  await expect(page.locator('.uncertainty-caption')).toContainText('10th–90th')
  await expect(page.locator('.histogram-chart')).toHaveCount(3)
  expect(mc.effective_parameters?.transport_capacity_multiplier).toBe(.7)
  for (const row of mc.results) {
    expect(row.histogram_counts!.reduce((a, b) => a + b, 0)).toBe(50)
    await expect(page.locator('.uncertainty-plot')).toContainText(number(row.p10_unmet_person_days!))
    await expect(page.locator('.uncertainty-plot')).toContainText(number(row.p90_unmet_person_days!))
  }
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download Briefing' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/\.md$/)
  const reportPath = testInfo.outputPath('scenario-briefing.md')
  await download.saveAs(reportPath)
  const markdown = await readFile(reportPath, 'utf8')
  expect(markdown).toContain('10th–90th percentile')
  expect(markdown).toContain('0.70x baseline')
  expect(markdown).toContain('not measured aid deliveries')
  expect(markdown).toContain('## Sources')
  await page.locator('.uncertainty-panel').screenshot({ path: testInfo.outputPath('uncertainty-v2.png'), scale: 'css' })
  await page.locator('#interventions').screenshot({ path: testInfo.outputPath('interventions-v2.png'), scale: 'css' })

  const demoResponse = page.waitForResponse((r) => r.url().endsWith('/api/demo') && r.ok())
  await page.getByRole('button', { name: 'Explore an Example' }).click()
  const demo = await (await demoResponse).json()
  const guide = page.getByRole('complementary', { name: 'Guided live example' })
  await expect(guide).toContainText(demo.steps[0].title)
  await guide.getByRole('button', { name: 'Run this demo step' }).click()
  await expect(status).toContainText('Showing optimized allocation · 0h')
  await guide.getByRole('button', { name: 'Next step' }).click()
  await guide.getByRole('button', { name: 'Run this demo step' }).click()
  await expect(status).toContainText('Showing optimized allocation · 24h')
  await guide.getByRole('button', { name: 'Next step' }).click()
  await guide.getByRole('button', { name: 'Load demo description for review' }).click()
  await expect(page.locator('#scenario-description')).toHaveValue(demo.steps[2].request.text)
  const demoParserResponse = page.waitForResponse((r) => r.url().endsWith('/api/parse-scenario') && r.ok())
  await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
  await demoParserResponse
  await expect(page.locator('#lab-transport')).toHaveValue('0.7')
  await confirm.click()
  await expect(status).toContainText('Showing optimized allocation · 24h')
  await guide.getByRole('button', { name: 'Next step' }).click()
  const demoRankingResponse = page.waitForResponse((r) => r.url().endsWith('/api/interventions') && r.ok())
  await guide.getByRole('button', { name: 'Run this demo step' }).click()
  const demoRanking = await (await demoRankingResponse).json() as InterventionsResponse
  await expect(page.locator('#interventions')).toContainText(demoRanking.headline)
  await guide.getByRole('button', { name: 'Next step' }).click()
  const demoComparisonResponse = page.waitForResponse((r) => r.url().endsWith('/api/scenario-compare') && r.ok())
  await guide.getByRole('button', { name: 'Run this demo step' }).click()
  const demoComparison = await (await demoComparisonResponse).json() as ScenarioCompareResponse
  await expect(page.locator('#scenario-comparison')).toContainText(demoComparison.headline)
  expect(demoComparison.a.effective_parameters.delay_hours).toBe(36)
  expect(demoComparison.b.effective_parameters.transport_capacity_multiplier).toBe(1.2)
  expect(failedRequests).toEqual([])
  expect(errors).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.locator('.scenario-builder').screenshot({ path: testInfo.outputPath('scenario-builder-v2.png'), scale: 'css' })
  await page.screenshot({ path: testInfo.outputPath('scenario-lab-v2.png'), fullPage: true, scale: 'css' })
})

test('reported strategy question retains exact provenance, defaults and supported comparison navigation', async ({ page }, testInfo) => {
  test.setTimeout(120000)
  const text = 'Deliveries are delayed by 24 hours, and transport capacity has fallen by 30%. Which allocation strategy should we use?'
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  await page.locator('#scenario-description').fill(text)
  const response = page.waitForResponse((r) => r.url().endsWith('/api/parse-scenario') && r.ok())
  await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
  const parsed = await (await response).json() as ParseScenarioResponse
  console.info(`Live parser source=${parsed.source} status=${parsed.gemini_status}`)
  expect(parsed.extracted_parameters.delay_hours).toBe(24)
  expect(parsed.extracted_parameters.transport_capacity_multiplier).toBe(.7)
  expect(parsed.extracted_parameters.policy).toBeNull()
  expect(parsed.unsupported).toEqual([])
  expect(parsed.ambiguities).toEqual([])
  expect(parsed.answerable_questions).toContain('Which allocation strategy should we use?')
  for (const quote of Object.values(parsed.evidence)) expect(text.toLowerCase()).toContain(quote.toLowerCase())
  await expect(page.locator('.parser-review')).toContainText('Using baseline defaults')
  await expect(page.locator('.parser-review')).toContainText('Questions you can explore')
  await expect(page.locator('.parser-review')).not.toContainText('Unsupported inputs')
  await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 24h')
  const nav = page.getByRole('navigation', { name: 'Next steps for this scenario' })
  await expect(nav.getByRole('link')).toHaveCount(6)
  await nav.getByRole('link', { name: 'Inspect results' }).click()
  expect(new URL(page.url()).hash).toBe('#scenario-results')
  await page.locator('.scenario-builder').screenshot({ path: testInfo.outputPath('interpretation-review.png'), scale: 'css' })
})

test('reporting lead time reaches the confirmed override and explanations preserve snapshot/horizon scope', async ({ page }) => {
  test.setTimeout(180000)
  const prompts = [
    'Displacement reports could reach planners 12 hours earlier.',
    'We have 150,000 daily food rations, deliveries are delayed by 72 hours, demand has increased by 100%, and transport capacity has fallen by 75%. Displacement reports could reach planners 12 hours earlier. Which allocation strategy should we use?',
  ]
  let simulationCount = 0
  page.on('request', (r) => { if (r.url().endsWith('/api/simulate')) simulationCount += 1 })
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  for (const [index, prompt] of prompts.entries()) {
    const count = simulationCount
    await page.locator('#scenario-description').fill(prompt)
    const parsedResponse = page.waitForResponse((r) => r.url().endsWith('/api/parse-scenario') && r.ok())
    await page.getByRole('button', { name: 'Interpret Scenario', exact: true }).click()
    const parsed = await (await parsedResponse).json() as ParseScenarioResponse
    console.info(`Live reporting parser source=${parsed.source} status=${parsed.gemini_status}`)
    expect(parsed.extracted_parameters.information_lead_hours).toBe(12)
    expect(parsed.proposed_request.overrides?.information_lead_hours).toBe(12)
    expect(prompt).toContain(parsed.evidence['information lead time'])
    expect(parsed.unsupported).toEqual([])
    await expect(page.locator('#lab-information')).toHaveValue('12')
    await expect(page.locator('label[for="lab-information"]')).toContainText('From the last interpreted description')
    await expect(page.locator('#lab-delay')).toHaveValue(index === 0 ? '0' : '72')
    expect(simulationCount).toBe(count)
    const simulationResponse = page.waitForResponse((r) => r.url().endsWith('/api/simulate') && r.request().postDataJSON()?.overrides?.information_lead_hours === 12 && r.ok())
    await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
    const result = await (await simulationResponse).json() as SimulationResponse
    expect(result.effective_parameters?.information_lead_hours).toBe(12)
    await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation')
    await expect(page.locator('.draft-stale')).toHaveCount(0)
    if (index === 1) {
      expect(result.effective_parameters?.food_supply_units).toBe(150000)
      expect(result.effective_parameters?.demand_multiplier).toBe(2)
      expect(result.effective_parameters?.transport_capacity_multiplier).toBe(.25)
    }
  }
  // A known baseline request with recovered sites; no invented coverage values.
  await page.getByRole('button', { name: 'Reset to Tawila Baseline' }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing proportional · 0h')
  await page.locator('#lab-delay').fill('36')
  await page.locator('#lab-policy').selectOption('optimized')
  await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
  await expect(page.getByRole('status').first()).toContainText('Showing optimized allocation · 36h')
  await page.locator('#explanation-question').fill('Explain adequate community statuses and cumulative coverage with their separate time scopes.')
  const response = page.waitForResponse((r) => r.url().endsWith('/api/explain') && r.ok())
  await page.getByRole('button', { name: 'Why this decision?' }).click()
  const explanation = await (await response).json()
  console.info(`Live scoped explanation source=${explanation.source} check=${explanation.grounding_check}`)
  expect(explanation.grounding.time_scopes.status_snapshot_hour).toBe(72)
  expect(explanation.grounding.time_scopes.cumulative_end_hour).toBe(168)
  expect(explanation.explanation).toMatch(/hour 72|72[- ]hour|72h/i)
  expect(explanation.explanation).toMatch(/168|seven[- ]day|7[- ]day|7 days/i)
  if (explanation.source === 'fallback') {
    expect(explanation.explanation).toContain('cumulative seven-day demand coverage')
    expect(explanation.explanation).toContain('shortages at other times')
  }
  await page.getByText('Full explanation and technical detail', { exact: true }).click()
  await expect(page.locator('.explanation-full')).toContainText(explanation.explanation.split(/\n\s*\n/)[0])
})
