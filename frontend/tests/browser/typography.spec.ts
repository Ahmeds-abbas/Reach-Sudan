import { expect, test } from '@playwright/test'

test('hero explains the workflow while the Sudanese motivation stays in Our Story', async ({ page }) => {
  await page.goto('/')
  const hero = page.locator('.hero')
  await expect(hero.getByRole('heading', { level: 1 })).toHaveText('The Costof Waiting.')
  await expect(hero.getByRole('heading', { name: 'FROM CRISIS TO DECISION' })).toBeVisible()
  await expect(hero.locator('.decision-overview li')).toHaveCount(3)
  await expect(hero.locator('.decision-overview h3')).toHaveText(['Understand', 'Optimize', 'Evaluate'])
  await expect(hero).not.toContainText('WHY WE BUILT THIS')
  await expect(hero).not.toContainText('We are two Sudanese students')
  await expect(hero.locator('.overview-footnote')).toHaveText('Historical displacement data · Simulated logistics · Transparent assumptions')
  const story = page.locator('#story')
  await expect(story).toContainText('We are two Sudanese students. Our experiences of displacement')
  await page.getByRole('link', { name: 'Our story', exact: true }).first().click()
  await expect(story).toBeInViewport()
  await page.getByRole('link', { name: 'Back to the beginning ↑' }).click()
  await expect(hero.getByRole('heading', { level: 1 })).toBeInViewport()
})

test('shared type scale keeps labels, notes, community details and chart ticks readable', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('status').first()).toContainText('Showing proportional')
  const minimums: [string, number][] = [
    ['body', 16], ['.hero-description', 16], ['.eyebrow', 12], ['.mode-badge', 12],
    ['.helper', 13], ['.panel-footnote', 13], ['.lab-fields label', 15],
    ['.lab-fields label > small', 13], ['.unit-input input', 16],
    ['.community-card-name', 15], ['.coordinate-note', 13], ['.detail-grid dt', 15],
    ['.modelled-note', 13], ['.recharts-cartesian-axis-tick-value', 13],
  ]
  for (const [selector, min] of minimums) {
    const sizes = await page.locator(selector).evaluateAll((elements) => elements.map((el) => parseFloat(getComputedStyle(el).fontSize)))
    expect(sizes.length, selector).toBeGreaterThan(0)
    expect(Math.min(...sizes), selector).toBeGreaterThanOrEqual(min)
  }
  await expect(page.locator('.sudan-flag').first()).toHaveAttribute('aria-label', 'Sudanese flag')
})

test('long labels and larger text fit narrow phones, tablets and desktop without page overflow', async ({ page }) => {
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 })
    await page.goto('/')
    await expect(page.getByRole('status').first()).toContainText('Showing proportional')
    const overflow = await page.evaluate(() => ({
      page: document.documentElement.scrollWidth > innerWidth,
      inputs: [...document.querySelectorAll('.unit-input')].some((el) => el.scrollWidth > el.clientWidth + 1),
      table: document.querySelector('.table-scroll')!.scrollWidth > document.querySelector('.table-scroll')!.clientWidth + 1,
      chartLabels: [...document.querySelectorAll('.comparison-chart .recharts-text')].some((el) => {
        const bounds = el.getBoundingClientRect()
        const chart = el.closest('.recharts-wrapper')!.getBoundingClientRect()
        return bounds.left < chart.left - 1 || bounds.right > chart.right + 1
      }),
    }))
    expect(overflow, `${width}px layout`).toEqual({ page: false, inputs: false, table: false, chartLabels: false })
  }
  // Text-only zoom: rem-based prose grows, while display headings stay unchanged.
  await page.evaluate(() => { document.documentElement.style.fontSize = '125%' })
  expect(await page.locator('.hero-description').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(20.625)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
