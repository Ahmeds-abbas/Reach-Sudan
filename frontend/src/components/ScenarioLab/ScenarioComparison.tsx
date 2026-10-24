import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { ScenarioLabController } from '../../hooks/useScenarioLab'
import type { SavedScenario } from '../../types/scenarioLab'
import { number, policies, statuses } from '../Dashboard/format'

function ScenarioCard({ label, scenario }: { label: string; scenario: SavedScenario | null }) {
  return <article className="saved-scenario"><span className="eyebrow">SCENARIO {label}</span>{scenario ? <><h3>{policies[scenario.result.policy]}</h3><dl><div><dt>Response delay</dt><dd>{scenario.result.delay_hours} hours</dd></div><div><dt>Resources / demand / transport</dt><dd>Unchanged Tawila baseline</dd></div><div><dt>Unmet assistance</dt><dd>{number(scenario.result.total_unmet_person_days)} person-days</dd></div><div><dt>Demand coverage</dt><dd>{scenario.result.demand_coverage_pct.toFixed(1)}%</dd></div></dl><small>{scenario.mode === 'live' ? 'Captured backend calculation' : 'Captured demo simulation'} · fixed 168h horizon</small></> : <p>{label === 'A' ? 'Save the current computed scenario as your reference.' : 'Adjust a supported parameter, recalculate, then capture Scenario B.'}</p>}</article>
}

export function ScenarioComparison({ lab }: { lab: ScenarioLabController }) {
  const a = lab.scenarioA
  const b = lab.scenarioB
  const delta = a && b ? b.result.total_unmet_person_days - a.result.total_unmet_person_days : null
  return <section className="panel lab-result-panel" id="scenario-comparison" aria-labelledby="scenario-comparison-title"><div className="panel-heading"><div><span className="eyebrow">KEEP A REFERENCE, EXPLORE A CHANGE</span><h2 id="scenario-comparison-title">Two scenarios. Side by side.</h2></div></div>
    <div className="lab-actions"><button className="outline-button" onClick={lab.saveA} disabled={!lab.usable}>{a ? 'Replace saved Scenario A' : 'Save current as A'}</button><button className="outline-button" onClick={lab.saveB} disabled={!lab.usable || !a}>Compare current as B</button>{a && <button className="text-button" onClick={lab.clearComparison}>Clear comparison</button>}</div>
    <div className="scenario-comparison-cards"><ScenarioCard label="A" scenario={a} /><ScenarioCard label="B" scenario={b} /></div>
    {a && b && <><div className="scenario-difference"><strong>B − A: {delta! > 0 ? '+' : ''}{number(delta!)} unmet person-days</strong><span>{delta! < 0 ? 'Less' : delta! > 0 ? 'More' : 'Equal'} unmet assistance in B. Coverage difference: {(b.result.demand_coverage_pct - a.result.demand_coverage_pct).toFixed(1)} percentage points. This is a difference between computed results, not a new simulation.</span></div>
      <div className="scenario-ab-chart" aria-label="Scenario A and B cumulative unmet person-days"><ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={[{ name: 'Scenario A', unmet: a.result.total_unmet_person_days }, { name: 'Scenario B', unmet: b.result.total_unmet_person_days }]} margin={{ left: 0, right: 20, top: 8, bottom: 0 }} accessibilityLayer><CartesianGrid stroke="#dce1d7" horizontal={false} /><XAxis type="number" tick={{ fill: '#596157', fontSize: 10 }} /><YAxis type="category" dataKey="name" width={90} tick={{ fill: '#111111', fontSize: 11 }} /><Tooltip formatter={(value) => [`${number(Number(value))} person-days`, 'Unmet assistance']} /><Bar dataKey="unmet" barSize={22} isAnimationActive={false}><Cell fill="#303b34" /><Cell fill="#007A3D" /></Bar></BarChart></ResponsiveContainer></div>
      <details className="lab-community-deltas"><summary>Community-level changes (B − A)</summary><ul>{b.result.communities.map((community) => {
        const before = a.result.communities.find((item) => item.id === community.id)
        return <li key={community.id}><strong>{community.name}</strong><span>{before ? `${number(community.unmet_person_days - before.unmet_person_days)} unmet person-days; ${statuses[before.status]} → ${statuses[community.status]}` : 'No matching community in A; no difference calculated.'}</span></li>
      })}</ul></details></>}
    <p className="panel-footnote">A and B are immutable snapshots of actual service responses. Editing the current draft does not rewrite saved results. Resource overrides are not supported by v1.</p>
  </section>
}
