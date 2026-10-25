// Reproducible visual evidence against a real local backend; no fixture metrics.
// Phase labels the output folder; it does not check out an earlier revision.
// Capture "before" before editing source, and "after" after implementation.
import { chromium } from '@playwright/test'
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const phase = process.argv[2]
if (!['before', 'after'].includes(phase)) throw new Error('Use before or after')
const baseURL = process.env.LIVE_FRONTEND_URL ?? 'http://127.0.0.1:5175'
const root = resolve('test-results/ui-review', phase)
await mkdir(root, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  for (const [device, width, height] of [['desktop', 1440, 1000], ['mobile', 390, 844]]) {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1,
      isMobile: device === 'mobile', hasTouch: device === 'mobile', reducedMotion: 'reduce' })
    const page = await context.newPage()
    await page.goto(baseURL)
    await page.getByRole('status').first().filter({ hasText: 'Showing proportional' }).waitFor()
    await page.evaluate(() => document.fonts.ready)
    const capture = async (name, locator) => {
      await locator.scrollIntoViewIfNeeded()
      await locator.screenshot({ path: resolve(root, `${device}-${name}.png`), animations: 'disabled', scale: 'css' })
    }
    await capture('homepage', page.locator('.app-header').locator('..').locator('.hero'))
    await capture('scenario-lab', page.locator('.scenario-builder'))
    await capture('map', page.locator('.map-panel'))
    await capture('strategy-comparison', page.locator('.secondary-grid'))
    await page.getByRole('button', { name: 'Rank interventions', exact: true }).click()
    await page.locator('.intervention-ranking > li').first().waitFor()
    await capture('interventions', page.locator('#interventions'))
    const interventionSize = await page.locator('.intervention-ranking p').first().evaluate((el) => getComputedStyle(el).fontSize)
    await page.getByRole('button', { name: 'Save current as A', exact: true }).click()
    await page.locator('#lab-delay').fill('24')
    await page.getByRole('button', { name: 'Confirm Scenario', exact: true }).click()
    await page.getByRole('status').first().filter({ hasText: '24h response delay' }).waitFor()
    await page.getByRole('button', { name: 'Compare current as B', exact: true }).click()
    await page.locator('.scenario-difference').waitFor()
    await capture('scenario-comparison', page.locator('#scenario-comparison'))
    await page.locator('#uncertainty-samples').fill('30')
    await page.getByRole('button', { name: 'Evaluate uncertainty', exact: true }).click()
    await page.locator('.histogram-grid').waitFor()
    await capture('uncertainty', page.locator('#uncertainty'))
    if (phase === 'after') {
      await capture('our-story', page.locator('.our-story'))
      await capture('navigation', page.locator('.app-header'))
    }
    const audit = await page.evaluate(() => ({
      viewport: innerWidth, documentWidth: document.documentElement.scrollWidth,
      sizes: Object.fromEntries(['.hero-description', '.eyebrow', '.helper', '.lab-fields label',
        '.lab-fields label > small', '.community-card-name', '.coordinate-note', '.detail-grid dt',
        '.panel-footnote', '.intervention-ranking p', '.saved-scenario dd', '.recharts-cartesian-axis-tick-value']
        .map((selector) => [selector, document.querySelector(selector)
          ? getComputedStyle(document.querySelector(selector)).fontSize : null])),
    }))
    audit.sizes['.intervention-ranking p'] = interventionSize
    await writeFile(resolve(root, `${device}-typography.json`), JSON.stringify(audit, null, 2))
    if (audit.documentWidth > width) throw new Error(`${device}: horizontal page overflow`)
    console.log(`${phase}/${device}: screenshots captured; no page overflow`)
    await context.close()
  }
} finally {
  await browser.close()
}
