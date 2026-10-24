import assert from 'node:assert/strict'
import { test } from 'node:test'
import { baselineParameters, hasResourceOverrides, validateLabParameters, v1Request } from '../src/services/labParameters.ts'
import { buildBriefing, escapeHtml } from '../src/services/briefing.ts'
import { simulateMock } from '../src/data/mockScenario.ts'

test('v1 adapter sends only verified parameters and never leaks draft resources', () => {
  assert.deepEqual(v1Request({ ...baselineParameters, delayHours: 36, policy: 'optimized' }, 2500000), {
    scenario_id: 'tawila_2025', delay_hours: 36, policy: 'optimized',
  })
  assert.deepEqual(v1Request({ ...baselineParameters, supplyUnits: 2500000 }, 2500000), {
    scenario_id: 'tawila_2025', delay_hours: 0, policy: 'proportional',
  })
  for (const parameters of [
    { ...baselineParameters, supplyUnits: 150000 },
    { ...baselineParameters, demandMultiplier: 1.2 },
    { ...baselineParameters, transportMultiplier: .7 },
  ]) {
    assert.equal(hasResourceOverrides(parameters, 2500000), true)
    assert.throws(() => v1Request(parameters, 2500000), /cannot apply/)
  }
})

test('draft validation covers empty values, unsafe supply and 0–72 hour boundaries', () => {
  for (const delayHours of [0, 72]) assert.equal(validateLabParameters({ ...baselineParameters, delayHours }).length, 0)
  for (const delayHours of [null, -1, 73, 1.5, NaN]) assert.ok(validateLabParameters({ ...baselineParameters, delayHours }).length)
  for (const supplyUnits of [-1, 1.2, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.ok(validateLabParameters({ ...baselineParameters, supplyUnits }).length)
  for (const demandMultiplier of [null, 0, .09, 5.1, NaN]) assert.ok(validateLabParameters({ ...baselineParameters, demandMultiplier }).length)
  assert.equal(hasResourceOverrides(baselineParameters, null), false)
})

test('HTML briefing exports computed values and escapes untrusted text without inventing analyses', () => {
  const result = simulateMock({ scenario_id: 'tawila_2025', delay_hours: 24, policy: 'proportional' })
  result.communities[0].name = '<script>alert("test")</script>'
  const html = buildBriefing({ scenario: { result, parameters: baselineParameters, mode: 'demo', capturedAt: '2026-10-24T12:00:00Z' },
    scenarioA: null, scenarioB: null, provenance: null, uncertainty: null, interventions: null,
    explanation: { source: 'demo', explanation: '<img src=x onerror=alert(1)>' } })
  assert.match(html, /&lt;script&gt;/)
  assert.doesNotMatch(html, /<script>/)
  assert.doesNotMatch(html, /<img src=x/)
  assert.match(html, /DEMO SIMULATION/)
  assert.match(html, /not a mathematical optimum/)
  assert.match(html, /First delivery/)
  assert.match(html, /No uncertainty evaluation was calculated/)
  assert.match(html, /No historical source identifiers were supplied/)
  assert.match(html, /unsupported draft edits are not part/i)
  assert.equal(escapeHtml(`&<>"'`), '&amp;&lt;&gt;&quot;&#39;')
})
