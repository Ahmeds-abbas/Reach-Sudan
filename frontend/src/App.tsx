import { useState } from 'react'
import { Activity, ArrowDown, ArrowRight, Check, Clock3, ExternalLink, Info, LoaderCircle, Truck, Users } from 'lucide-react'
import { CommunityMap } from './components/Map/CommunityMap'
import { DelayControl } from './components/Controls/DelayControl'
import { PolicyComparison } from './components/Charts/PolicyComparison'
import { DelayCurve } from './components/Charts/DelayCurve'
import { AllocationPanel } from './components/Dashboard/AllocationPanel'
import { ExplanationPanel } from './components/Gemini/ExplanationPanel'
import { number, policies } from './components/Dashboard/format'
import { useDashboard } from './hooks/useDashboard'
import { useScenarioLab } from './hooks/useScenarioLab'
import { ScenarioBuilder } from './components/ScenarioLab/ScenarioBuilder'
import { ScenarioComparison } from './components/ScenarioLab/ScenarioComparison'
import { Interventions } from './components/ScenarioLab/Interventions'
import { Uncertainty } from './components/ScenarioLab/Uncertainty'
import { BriefingAction } from './components/ScenarioLab/BriefingAction'
import { isDemoMode } from './services/api'
import type { Policy } from './types/api'

function App() {
  const dashboard = useDashboard()
  const lab = useScenarioLab(dashboard)
  const [selected, setSelected] = useState('community_a')
  const { result, pending, error } = dashboard
  const communities = result?.communities ?? []
  const completedDelay = result?.delay_hours ?? dashboard.delay
  const selectedId = communities.some((community) => community.id === selected) ? selected : communities[0]?.id ?? selected

  return <div className="app-shell">
    <header className="app-header"><a href="#home" className="brand"><span className="sudan-flag" aria-label="Sudanese flag" role="img" /><span>The Cost of Waiting<small>A question of time. A matter of people.</small></span></a>
      <nav aria-label="Dashboard navigation"><a href="#story">Our story</a><a href="#explore">Explore the model</a><a href="#comparison">The approaches</a></nav>
      <span className="mode-badge"><i />{isDemoMode ? 'DEMO MODEL' : 'LIVE MODEL'}</span></header>
    <main>
      <section className="hero" id="home">
        <div className="hero-main"><span className="eyebrow intro-eyebrow">SUDAN, THROUGH THE LENS OF TIME <span>OXHACK 2026</span></span><h1>The Cost<br />of <em>Waiting</em><span className="hero-period">.</span></h1><h2>Every hour counts.<br className="mobile-break" /> So does every person.</h2><p className="hero-description">When families are displaced, getting help to the right place at the right time can make all the difference. We built this to explore how better decisions could reduce the cost of waiting.</p><a className="hero-link" href="#explore">Explore the cost of delay <span><ArrowDown size={18} /></span></a></div>
        <aside className="decision-overview" aria-labelledby="decision-overview-title">
          <h2 id="decision-overview-title" className="eyebrow">FROM CRISIS TO DECISION</h2>
          <ol>
            <li><span className="overview-number" aria-hidden="true">01</span><div><h3>Understand</h3><p>Gemini interprets operational constraints from natural language.</p></div></li>
            <li><span className="overview-number" aria-hidden="true">02</span><div><h3>Optimize</h3><p>A Python optimization engine evaluates aid allocation strategies.</p></div></li>
            <li><span className="overview-number" aria-hidden="true">03</span><div><h3>Evaluate</h3><p>Compare interventions, response delays and uncertainty.</p></div></li>
          </ol>
          <p className="overview-footnote">Historical displacement data · Simulated logistics · Transparent assumptions</p>
        </aside>
      </section>
      <div className="context-banner"><Info size={16} /><p>{isDemoMode ? 'Demo simulation' : 'Scenario replay'}<span> · Tawila displacement context, April 2025. {isDemoMode ? 'All populations, inventories, allocations and community positions are illustrative.' : 'Operational assumptions are supplied by the backend.'}</span></p><span className="context-tag">7-DAY HORIZON</span></div>
      <div className="chapter-heading" id="explore"><span className="chapter-number">01</span><div><span className="eyebrow">EXPLORE THE SCENARIO</span><h2>What changes when help comes later?</h2></div><p>One scenario. Four communities.<br />A limited supply, and a clock that keeps moving.</p></div>
      <div className="workspace-status" role="status" aria-live="polite"><span>{error ? 'Scenario update failed' : pending ? 'Updating scenario…' : `Showing ${policies[result?.policy ?? 'proportional'].toLowerCase()} · ${completedDelay}h response delay`}</span><span>{pending && <LoaderCircle size={12} className="spin" />}{result && pending ? `Previous results: +${completedDelay}h` : 'All times from scenario start'}</span></div>
      {error && <div className="error-banner" role="alert"><span>{error} {result ? 'Previous results are retained and labelled above.' : 'No results are available.'}</span><button onClick={dashboard.retry}>Retry</button></div>}
      <ScenarioBuilder lab={lab} pending={pending} />
      {lab.draftChanged && <div className="draft-stale" aria-live="polite"><strong>Scenario draft changed.</strong> Displayed results are from the last calculated scenario, not these edits. Confirm supported parameters to recalculate.</div>}
      <div className="primary-grid" id="scenario-results">
        <div className={`map-column ${pending ? 'is-updating' : ''}`} aria-busy={pending}><CommunityMap communities={communities} selected={selectedId} onSelect={setSelected} delay={completedDelay} /></div>
        <aside className="control-column" aria-label="Simulation controls and outcomes">
          <DelayControl delay={dashboard.delay} onChange={dashboard.setDelay} pending={pending} />
          <section className="panel impact-panel" aria-labelledby="impact-title" aria-busy={pending}>
            <span className="eyebrow"><Activity size={14} /> THE COST OF DELAY {isDemoMode && <span className="demo-label">DEMO</span>}</span>
            <h2 id="impact-title">Cumulative unmet food assistance</h2><div className="impact-number">{result ? number(result.total_unmet_person_days) : '—'}<span>person-days</span></div>
            <div className="marginal-cost"><Clock3 size={15} /><span>{completedDelay === 72 ? 'Cost of the last hour' : 'Cost of one additional hour'}<strong>{result ? `≈ ${number(result.marginal_delay_cost_per_hour)}` : '—'} <small>person-days</small></strong></span></div>
            <div className="coverage-row"><span>Demand covered</span><strong>{result ? `${result.demand_coverage_pct.toFixed(1)}%` : '—'}</strong></div><div className="coverage-track"><span style={{ width: `${result?.demand_coverage_pct ?? 0}%` }} /></div>
            <p className="helper">A person-day is one person’s food assistance for one day. Values reflect the full seven-day horizon.</p>
          </section>
          <section className="panel policy-panel" aria-labelledby="policy-title"><span className="eyebrow"><Truck size={14} /> HOW SHOULD AID BE SHARED?</span><label id="policy-title" htmlFor="policy">Allocation policy</label><select id="policy" value={dashboard.policy} onChange={(event) => dashboard.setPolicy(event.target.value as Policy)}>{(Object.keys(policies) as Policy[]).map((policy) => <option key={policy} value={policy}>{policies[policy]}</option>)}</select>
            <button className="primary-button" onClick={() => { if (dashboard.policy === 'optimized') dashboard.retry(); else dashboard.setPolicy('optimized') }} disabled={pending && !error}>{pending && !error ? <LoaderCircle size={15} className="spin" /> : dashboard.policy === 'optimized' ? <Check size={15} /> : <Activity size={15} />}{pending && !error ? 'Updating allocation…' : 'Optimize Aid Allocation'}<ArrowRight size={16} /></button><p className="helper">{isDemoMode ? 'A fixed demo recipe, not a mathematical optimum.' : 'Find an allocation within the model’s supply and delivery constraints.'}</p></section>
        </aside>
      </div>
      {result?.effective_parameters && <section className="panel effective-parameters"><span className="eyebrow">ACTUALLY USED BY THE BACKEND</span><h2>Confirmed model parameters</h2><p>{number(result.effective_parameters.food_supply_units)} total food units over seven days · demand ×{result.effective_parameters.demand_multiplier} · transport {number(result.effective_parameters.transport_capacity_units_per_day)} units/day · reports up to {result.effective_parameters.information_lead_hours}h sooner.</p><ul>{result.effective_parameters.notes.map((note) => <li key={note}>{note}</li>)}</ul><p>Priority-weighted unmet need: {result.weighted_unmet_person_days === undefined ? 'unavailable' : number(result.weighted_unmet_person_days)} weighted person-days; unweighted: {number(result.total_unmet_person_days)}. The optimizer minimizes priority-weighted need, not necessarily the unweighted total. Forecast-driven decisions can underperform greedy. Food gaps are not deaths or lives saved.</p></section>}
      <DelayCurve overrides={dashboard.overrides} result={pending ? null : result} delay={dashboard.delay} policy={dashboard.policy} onChange={dashboard.setDelay} />
      <div className="chapter-heading"><span className="chapter-number">03</span><div><span className="eyebrow">DIFFERENT CHOICES, DIFFERENT OUTCOMES</span><h2>There is more than one way to share.</h2></div></div>
      <div className={`secondary-grid ${pending ? 'is-updating' : ''}`} aria-busy={pending}><PolicyComparison comparison={dashboard.comparison} delay={completedDelay} /><AllocationPanel result={result} selected={selectedId} onSelect={setSelected} /></div>
      <div className="chapter-heading"><span className="chapter-number">04</span><div><span className="eyebrow">SCENARIO LAB / LOOK BEYOND ONE RESULT</span><h2>Compare, question, understand.</h2></div></div>
      <div className="lab-results-grid"><Interventions lab={lab} /><ScenarioComparison lab={lab} /></div>
      <Uncertainty lab={lab} />
      <div className="bottom-grid"><ExplanationPanel explanation={dashboard.explanation} pending={pending || !!error || lab.draftChanged} explaining={dashboard.explaining} error={dashboard.explanationError} policy={policies[result?.policy ?? dashboard.policy]} onExplain={dashboard.explain} result={result} />
        <section className="panel assumptions-panel"><span className="eyebrow"><Users size={14} /> WHAT THE NUMBERS CAN’T TELL US</span><h2>A model is a starting point.</h2><p>{isDemoMode ? 'These four communities, populations and food stocks are illustrative. The demo accounts for hourly demand and deliveries, but not forecast uncertainty.' : 'These results depend on modelled populations, supply and delivery assumptions. Food quantities are person-day rations in a simulation, not verified inventory measurements.'} Local knowledge, safety and people’s own priorities belong in every real decision. This prototype is not operational guidance.</p><a href="https://www.unocha.org/sudan" target="_blank" rel="noreferrer">Read more about the humanitarian context <ExternalLink size={13} /></a></section></div>
      <BriefingAction lab={lab} />
      <section className="our-story" id="story" aria-labelledby="our-story-title"><div><span className="eyebrow">OUR STORY</span><h2 id="our-story-title">Rooted in Sudan.</h2></div><p>We are two Sudanese students. Our experiences of displacement inspired us to explore a question that matters deeply to us: <em>when help is limited, how can we make the time we have count?</em></p></section>
      <footer><div><span className="sudan-flag" aria-hidden="true" /><span className="footer-title">The Cost of Waiting<small>Made with purpose. Rooted in Sudan.</small></span></div><span>OxHack 2026<br />{isDemoMode ? 'Illustrative simulation · Not operational guidance' : 'Historical replay · Decision-support prototype'}</span><a href="#story">Our story</a><a href="#home">Back to the beginning ↑</a></footer>
    </main>
  </div>
}

export default App
