import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { compareMock, delayCurveMock, mockScenario, simulateMock } from '../../src/data/mockScenario'

const body = { scenario_id: 'tawila_2025', delay_hours: 0, policy: 'optimized' as const }

async function callApi(page: Page, method = 'simulate', args: unknown[] = [body]) {
  return page.evaluate(async ({ method, args }) => {
    const modulePath = '/src/services/api.ts'
    const { api } = await import(modulePath)
    try {
      return { ok: true, data: await api[method](...args) }
    } catch (cause) {
      if (!(cause instanceof Error)) throw cause
      return { ok: false, error: { name: cause.name, message: cause.message,
        kind: 'kind' in cause ? cause.kind : undefined,
        status: 'status' in cause ? cause.status : undefined } }
    }
  }, { method, args })
}

test.beforeEach(async ({ page }) => {
  // API service tests do not need the application or external tiles. Vite still
  // transforms the imported module with real API mode and the configured base URL.
  await page.route('**/api/**', (route) => route.fulfill({ status: 503 }))
  await page.route('**/service-test', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>API test</title>' }))
  await page.goto('/service-test')
})

test('stable endpoints, methods and bodies; nullable arrival and extra fields remain compatible', async ({ page }) => {
  const simulation = simulateMock(body)
  simulation.communities[0].arrival_hour = null
  simulation.communities[0].allocated_units = 0
  delete simulation.horizon_hours
  delete simulation.remaining_stock_units
  for (const community of simulation.communities) delete community.projected_demand_units
  const endpoints = [
    { method: 'getScenarios', path: '/api/scenarios', verb: 'GET', args: [], data: { scenarios: [mockScenario] } },
    { method: 'simulate', path: '/api/simulate', verb: 'POST', args: [body], data: { ...simulation, backend_extension: 'allowed' } },
    { method: 'compare', path: '/api/compare', verb: 'POST', args: [{ scenario_id: body.scenario_id, delay_hours: 0 }], data: compareMock(body) },
    { method: 'explain', path: '/api/explain', verb: 'POST', args: [body], data: { explanation: 'Backend explanation.', source: 'gemini' } },
  ]
  for (const endpoint of endpoints) {
    await page.route(`**${endpoint.path}`, async (route) => {
      expect(route.request().method()).toBe(endpoint.verb)
      expect(route.request().postDataJSON()).toEqual(endpoint.args[0] ?? null)
      await route.fulfill({ json: endpoint.data })
    })
    const result = await callApi(page, endpoint.method, endpoint.args)
    expect(result.ok).toBe(true)
    expect(result.data).toEqual(endpoint.data)
  }
})

const failures = [
  { name: 'JSON server failure', status: 503, contentType: 'application/json', body: '{"message":"Service temporarily unavailable"}', kind: 'http', message: 'Service temporarily unavailable' },
  { name: 'FastAPI error detail', status: 422, contentType: 'application/json', body: '{"detail":"Invalid scenario"}', kind: 'http', message: 'Invalid scenario' },
  { name: 'HTML server failure', status: 502, contentType: 'text/html', body: '<h1>Proxy error</h1>', kind: 'http', message: 'API request failed (502)' },
  { name: 'HTML success from wrong routing', status: 200, contentType: 'text/html', body: '<html>SPA fallback</html>', kind: 'invalid_response', message: 'non-JSON response' },
  { name: 'malformed JSON', status: 200, contentType: 'application/json', body: '{broken', kind: 'invalid_response', message: 'invalid or incomplete JSON' },
  { name: 'empty HTTP success', status: 204, contentType: 'application/json', body: '', kind: 'invalid_response', message: 'invalid or incomplete JSON' },
  { name: 'null JSON', status: 200, contentType: 'application/json', body: 'null', kind: 'invalid_response', message: 'invalid or incomplete JSON' },
  { name: 'missing stable fields', status: 200, contentType: 'application/json', body: '{"communities":[]}', kind: 'invalid_response', message: 'invalid or incomplete JSON' },
  { name: 'incorrect field type', status: 200, contentType: 'application/json', body: JSON.stringify({ ...simulateMock(body), demand_coverage_pct: '100' }), kind: 'invalid_response', message: 'invalid or incomplete JSON' },
  { name: 'unknown shortage status', status: 200, contentType: 'application/json', body: JSON.stringify({ ...simulateMock(body), communities: [{ ...simulateMock(body).communities[0], status: 'unknown' }] }), kind: 'invalid_response', message: 'invalid or incomplete JSON' },
]

for (const failure of failures) {
  test(`reports ${failure.name} without returning mock data`, async ({ page }) => {
    await page.route('**/api/simulate', (route) => route.fulfill(failure))
    const result = await callApi(page)
    expect(result.ok).toBe(false)
    expect(result.error).toMatchObject({ name: 'ApiError', kind: failure.kind, status: failure.status })
    expect(result.error?.message).toContain(failure.message)
    expect(result.error?.message).not.toContain('<h1>')
    expect(result.data).toBeUndefined()
  })
}

test('accepts application/*+json and validates other endpoint shapes', async ({ page }) => {
  await page.route('**/api/simulate', (route) => route.fulfill({ contentType: 'application/vnd.oxhack+json; charset=utf-8', body: JSON.stringify(simulateMock(body)) }))
  expect((await callApi(page)).ok).toBe(true)
  for (const [method, path] of [['getScenarios', 'scenarios'], ['compare', 'compare'], ['explain', 'explain']]) {
    await page.route(`**/api/${path}`, (route) => route.fulfill({ json: {} }))
    expect((await callApi(page, method, method === 'getScenarios' ? [] : [body])).error?.kind).toBe('invalid_response')
  }
})

test('connection failures remain distinct from HTTP errors', async ({ page }) => {
  await page.route('**/api/simulate', (route) => route.abort('connectionrefused'))
  const result = await callApi(page)
  expect(result.error).toMatchObject({ name: 'ApiError', kind: 'connection' })
  expect(result.error?.message).toContain('Unable to connect')
  expect(result.data).toBeUndefined()
})

test('delay-curve uses GET query parameters and rejects incomplete or mismatched curves', async ({ page }) => {
  const query = { scenario_id: body.scenario_id, policy: body.policy }
  const curve = delayCurveMock(query)
  await page.route('**/api/delay-curve?**', async (route) => {
    const url = new URL(route.request().url())
    expect(route.request().method()).toBe('GET')
    expect(url.searchParams.get('scenario_id')).toBe(body.scenario_id)
    expect(url.searchParams.get('policy')).toBe(body.policy)
    expect(route.request().postData()).toBeNull()
    await route.fulfill({ json: { ...curve, extra_backend_field: true } })
  })
  expect((await callApi(page, 'getDelayCurve', [query])).data).toEqual({ ...curve, extra_backend_field: true })
  for (const invalid of [
    { ...curve, points: curve.points.slice(0, 72) },
    { ...curve, points: [...curve.points].reverse() },
    { ...curve, policy: 'greedy' },
    { ...curve, scenario_id: 'unknown' },
    { ...curve, information_mode: 'unknown' },
    { ...curve, points: curve.points.map((point) => ({ ...point, total_unmet_person_days: -1 })) },
  ]) {
    await page.route('**/api/delay-curve?**', (route) => route.fulfill({ json: invalid }))
    expect((await callApi(page, 'getDelayCurve', [query])).error?.kind).toBe('invalid_response')
  }
})

test('preserves cancellation before fetch, during fetch, and during body consumption', async ({ page }) => {
  const result = await page.evaluate(async (requestBody) => {
    const modulePath = '/src/services/api.ts'
    const { api } = await import(modulePath)
    const outcomes: boolean[] = []
    const originalFetch = window.fetch
    for (const phase of ['before', 'fetch', 'body']) {
      const controller = new AbortController()
      const reason = new DOMException(`Cancelled ${phase}`, 'AbortError')
      window.fetch = async () => {
        if (phase === 'fetch') { controller.abort(reason); throw reason }
        return { ok: true, status: 200, text: async () => { controller.abort(reason); throw reason } } as unknown as Response
      }
      if (phase === 'before') controller.abort(reason)
      try { await api.simulate(requestBody, controller.signal); outcomes.push(false) }
      catch (cause) { outcomes.push(cause === reason) }
    }
    // Non-abort failures reading a response body become connection errors.
    window.fetch = async () => ({ ok: true, status: 200, text: async () => { throw new TypeError('Stream interrupted') } }) as unknown as Response
    let bodyError = ''
    try { await api.simulate(requestBody) } catch (cause) { bodyError = cause instanceof Error && 'kind' in cause ? String(cause.kind) : '' }
    window.fetch = originalFetch
    return { outcomes, bodyError }
  }, body)
  expect(result.outcomes).toEqual([true, true, true])
  expect(result.bodyError).toBe('connection')
})

test('Monte Carlo validates percentile ordering and request identity without relabelling the range', async ({ page }) => {
  const query = { scenario_id: 'tawila_2025', delay_hours: 24, policies: ['proportional', 'greedy', 'optimized'], n_samples: 10, seed: 42 }
  const valid = { ...query, information_mode: 'decision_time', method: 'Test fixture only.', results: query.policies.map((policy) => ({ policy,
    deterministic_unmet_person_days: 15, p5_unmet_person_days: 10, p50_unmet_person_days: 20, p95_unmet_person_days: 30,
    mean_demand_coverage_pct: 80, prob_any_community_critical: .2 })) }
  await page.route('**/api/montecarlo', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().postDataJSON()).toEqual(query)
    await route.fulfill({ json: valid })
  })
  expect((await callApi(page, 'monteCarlo', [query])).data).toEqual(valid)
  for (const invalid of [
    { ...valid, delay_hours: 0 }, { ...valid, seed: 43 }, { ...valid, n_samples: 200 },
    { ...valid, results: [valid.results[0], valid.results[0], valid.results[0]] },
    { ...valid, results: valid.results.map((row) => ({ ...row, p5_unmet_person_days: 40 })) },
  ]) {
    await page.route('**/api/montecarlo', (route) => route.fulfill({ json: invalid }))
    expect((await callApi(page, 'monteCarlo', [query])).error?.kind).toBe('invalid_response')
  }
})
test('v2 customized curves accept 13 computed points and reject silently ignored overrides', async ({ page }) => {
  const query = { scenario_id: body.scenario_id, policy: body.policy, overrides: { transport_capacity_multiplier: .7 } }
  const parameters = { delay_hours: null, policy: 'optimized', food_supply_multiplier: 1, food_supply_units: 4600000, baseline_food_supply_units: 4600000,
    demand_multiplier: 1, demand_units: 3084622.4, baseline_demand_units: 3084622.4, transport_capacity_multiplier: .7,
    transport_capacity_units_per_day: 336000, baseline_transport_capacity_units_per_day: 480000, information_lead_hours: 0, is_baseline: false, notes: ['Explicit test fixture.'] }
  const curve = { ...delayCurveMock(query), step_hours: 6, effective_parameters: parameters,
    points: delayCurveMock(query).points.filter((p) => p.delay_hours % 6 === 0) }
  await page.route('**/api/delay-curve', async (route) => {
    expect(route.request().method()).toBe('POST')
    expect(route.request().postDataJSON()).toEqual(query)
    await route.fulfill({ json: curve })
  })
  expect((await callApi(page, 'customDelayCurve', [query])).data.points).toHaveLength(13)
  await page.route('**/api/delay-curve', (route) => route.fulfill({ json: { ...curve, effective_parameters: { ...parameters, transport_capacity_multiplier: 1 } } }))
  expect((await callApi(page, 'customDelayCurve', [query])).error?.kind).toBe('invalid_response')
  await page.route('**/api/simulate', (route) => route.fulfill({ json: simulateMock(body) }))
  expect((await callApi(page, 'simulate', [{ ...body, overrides: query.overrides }])).error?.kind).toBe('invalid_response')
})

test('Pydantic validation arrays produce readable bounded field errors', async ({ page }) => {
  await page.route('**/api/parse-scenario', (route) => route.fulfill({ status: 422, json: { detail: [{ loc: ['body', 'text'], msg: 'String should have at most 1000 characters', type: 'string_too_long' }] } }))
  const result = await callApi(page, 'parseScenario', ['x'.repeat(1001)])
  expect(result.error?.kind).toBe('http')
  expect(result.error?.status).toBe(422)
  expect(result.error?.message).toContain('body.text: String should have at most 1000 characters')
  expect(result.data).toBeUndefined()
})

test('v2 uncertainty validates histogram sums, ordered edges and p10/p90', async ({ page }) => {
  const query = { scenario_id: 'tawila_2025', delay_hours: 24, policies: ['optimized'], n_samples: 10, seed: 42 }
  const valid = { ...query, method: 'Explicit test fixture', information_mode: 'decision_time', histogram_bin_edges: [0, 20, 40],
    results: [{ policy: 'optimized', deterministic_unmet_person_days: 15, p5_unmet_person_days: 5, p10_unmet_person_days: 10,
      p50_unmet_person_days: 20, p90_unmet_person_days: 30, p95_unmet_person_days: 35, histogram_counts: [4, 6], mean_demand_coverage_pct: 80, prob_any_community_critical: .2 }] }
  await page.route('**/api/montecarlo', (route) => route.fulfill({ json: valid }))
  expect((await callApi(page, 'monteCarlo', [query])).ok).toBe(true)
  for (const invalid of [
    { ...valid, histogram_bin_edges: [0, 40, 20] },
    { ...valid, results: [{ ...valid.results[0], histogram_counts: [2, 3] }] },
    { ...valid, results: [{ ...valid.results[0], p10_unmet_person_days: 25 }] },
    { ...valid, results: [{ ...valid.results[0], p90_unmet_person_days: 15 }] },
  ]) {
    await page.route('**/api/montecarlo', (route) => route.fulfill({ json: invalid }))
    expect((await callApi(page, 'monteCarlo', [query])).error?.kind).toBe('invalid_response')
  }
})

test('reporting extraction is optional for legacy responses but must match valid proposed reporting overrides', async ({ page }) => {
  const base = { scenario_id: 'tawila_2025', source: 'rules', gemini_status: 'not_configured', extracted_parameters: {}, evidence: {},
    proposed_request: { ...body, overrides: {} }, missing_fields: [], assumptions: [], ambiguities: [], unsupported: [], requires_confirmation: true }
  await page.route('**/api/parse-scenario', (route) => route.fulfill({ json: base }))
  expect((await callApi(page, 'parseScenario', ['Reports arrive 12 hours earlier.'])).ok).toBe(true)
  const valid = { ...base, extracted_parameters: { information_lead_hours: 12 }, proposed_request: { ...body, overrides: { information_lead_hours: 12 } } }
  await page.route('**/api/parse-scenario', (route) => route.fulfill({ json: valid }))
  expect((await callApi(page, 'parseScenario', ['Reports arrive 12 hours earlier.'])).ok).toBe(true)
  for (const invalid of [
    { ...valid, extracted_parameters: { information_lead_hours: 73 } },
    { ...valid, extracted_parameters: { information_lead_hours: 1.5 } },
    { ...valid, proposed_request: { ...body, overrides: { information_lead_hours: 0 } } },
  ]) {
    await page.route('**/api/parse-scenario', (route) => route.fulfill({ json: invalid }))
    expect((await callApi(page, 'parseScenario', ['Reports arrive 12 hours earlier.'])).error?.kind).toBe('invalid_response')
  }
})
