import { useState } from 'react'
import { Activity, ArrowRight, Check, Clock3, ExternalLink, Info, LoaderCircle, MapPin, ShieldCheck, Truck, Users } from 'lucide-react'
import { CommunityMap } from './components/Map/CommunityMap'
import { DelayControl } from './components/Controls/DelayControl'
import { PolicyComparison } from './components/Charts/PolicyComparison'
import { AllocationPanel } from './components/Dashboard/AllocationPanel'
import { ExplanationPanel } from './components/Gemini/ExplanationPanel'
import { number, policies } from './components/Dashboard/format'
import { useDashboard } from './hooks/useDashboard'
import { isDemoMode } from './services/api'
import type { Policy } from './types/api'

function App() {
  const dashboard = useDashboard()
  const [selected, setSelected] = useState('community_a')
  const { result, pending, error } = dashboard
  const communities = result?.communities ?? []
  const completedDelay = result?.delay_hours ?? dashboard.delay

  return <div className="app-shell">
    <header className="app-header"><a href="#" className="brand"><span className="brand-icon"><Clock3 size={23} strokeWidth={1.6} /></span><span>The Cost of Waiting<small>Time-aware humanitarian allocation intelligence.</small></span></a>
      <nav aria-label="Dashboard navigation"><a href="#map">Overview</a><a href="#comparison">Strategies</a><a href="#allocations">Allocations</a></nav>
      <span className="mode-badge"><i />{isDemoMode ? 'DEMO WORKSPACE' : 'LIVE API MODE'}</span></header>
    <main>
      <div className="page-intro"><div><span className="eyebrow intro-eyebrow"><MapPin size={13} /> SUDAN <span>/</span> NORTH DARFUR</span><h1>When aid arrives matters.</h1><p>Explore the human cost of delayed food assistance.</p></div><div className="replay-badge"><ShieldCheck size={18} /><span>Historical replay<small>Simulated operational assumptions</small></span></div></div>
      <div className="context-banner"><Info size={16} /><p>{isDemoMode ? 'Demo simulation' : 'Scenario replay'}<span> · Tawila displacement context, April 2025. {isDemoMode ? 'All populations, inventories, allocations and community positions are illustrative.' : 'Operational assumptions are supplied by the backend.'}</span></p><span className="context-tag">7-DAY HORIZON</span></div>
      <div className="workspace-status" role="status" aria-live="polite"><span>{error ? 'Scenario update failed' : pending ? 'Updating scenario…' : `Showing ${policies[result?.policy ?? 'proportional'].toLowerCase()} · ${completedDelay}h response delay`}</span><span>{pending && <LoaderCircle size={12} className="spin" />}{result && pending ? `Previous results: +${completedDelay}h` : 'All times from scenario start'}</span></div>
      {error && <div className="error-banner" role="alert"><span>{error} {result ? 'Previous results are retained and labelled above.' : 'No results are available.'}</span><button onClick={dashboard.retry}>Retry</button></div>}
      <div className="primary-grid">
        <div className={`map-column ${pending ? 'is-updating' : ''}`} aria-busy={pending}><CommunityMap communities={communities} selected={selected} onSelect={setSelected} delay={completedDelay} /></div>
        <aside className="control-column" aria-label="Simulation controls and outcomes">
          <DelayControl delay={dashboard.delay} onChange={dashboard.setDelay} pending={pending} />
          <section className="panel impact-panel" aria-labelledby="impact-title" aria-busy={pending}>
            <span className="eyebrow"><Activity size={14} /> PROJECTED IMPACT {isDemoMode && <span className="demo-label">DEMO</span>}</span>
            <h2 id="impact-title">Cumulative unmet food assistance</h2><div className="impact-number">{result ? number(result.total_unmet_person_days) : '—'}<span>person-days</span></div>
            <div className="marginal-cost"><Clock3 size={15} /><span>{completedDelay === 72 ? 'Cost of the last hour' : 'Cost of one additional hour'}<strong>{result ? `≈ ${number(result.marginal_delay_cost_per_hour)}` : '—'} <small>person-days</small></strong></span></div>
            <div className="coverage-row"><span>Demand covered</span><strong>{result ? `${result.demand_coverage_pct.toFixed(1)}%` : '—'}</strong></div><div className="coverage-track"><span style={{ width: `${result?.demand_coverage_pct ?? 0}%` }} /></div>
            <p className="helper">A person-day is one person’s food assistance for one day. Values reflect the full seven-day horizon.</p>
          </section>
          <section className="panel policy-panel" aria-labelledby="policy-title"><span className="eyebrow"><Truck size={14} /> RESPONSE STRATEGY</span><label id="policy-title" htmlFor="policy">Allocation policy</label><select id="policy" value={dashboard.policy} onChange={(event) => dashboard.setPolicy(event.target.value as Policy)}>{(Object.keys(policies) as Policy[]).map((policy) => <option key={policy} value={policy}>{policies[policy]}</option>)}</select>
            <button className="primary-button" onClick={() => { if (dashboard.policy === 'optimized') dashboard.retry(); else dashboard.setPolicy('optimized') }} disabled={pending && !error}>{pending && !error ? <LoaderCircle size={15} className="spin" /> : dashboard.policy === 'optimized' ? <Check size={15} /> : <Activity size={15} />}{pending && !error ? 'Updating allocation…' : 'Optimize Aid Allocation'}<ArrowRight size={16} /></button><p className="helper">{isDemoMode ? 'Uses a fixed optimized-policy demo recipe, not a live solver.' : 'Requests the optimized policy from /api/simulate.'}</p></section>
        </aside>
      </div>
      <div className={`secondary-grid ${pending ? 'is-updating' : ''}`} aria-busy={pending}><PolicyComparison comparison={dashboard.comparison} delay={completedDelay} /><AllocationPanel result={result} selected={selected} onSelect={setSelected} /></div>
      <div className="bottom-grid"><ExplanationPanel explanation={dashboard.explanation} pending={pending || !!error} explaining={dashboard.explaining} error={dashboard.explanationError} policy={policies[dashboard.policy]} onExplain={dashboard.explain} />
        <section className="panel assumptions-panel"><span className="eyebrow"><Users size={14} /> KNOW WHAT YOU’RE LOOKING AT</span><h2>A decision aid, with context.</h2><p>{isDemoMode ? 'Four illustrative communities. Fixed population and food stocks. Hourly demand and delivery accounting. No forecast uncertainty or real-world recommendations.' : 'Results reflect backend assumptions. Verify the data and operational constraints before interpreting recommendations.'}</p><a href="https://www.unocha.org/sudan" target="_blank" rel="noreferrer">Sudan humanitarian context <ExternalLink size={13} /></a></section></div>
      <footer><span><Clock3 size={13} /> THE COST OF WAITING <span> / </span> OXHACK 2026</span><span>{isDemoMode ? 'Illustrative simulation · Not operational guidance' : 'Historical replay · Decision-support prototype'}</span></footer>
    </main>
  </div>
}

export default App
