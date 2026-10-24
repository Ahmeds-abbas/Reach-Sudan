import { isDemoMode } from '../../services/api'
import type { ScenarioLabController } from '../../hooks/useScenarioLab'
import { number, unmetChange } from '../Dashboard/format'

export function Interventions({ lab }: { lab: ScenarioLabController }) {
  const data = lab.interventions
  const scale = Math.max(1, ...(data?.interventions.map((r) => Math.abs(r.unmet_person_days_reduced)) ?? []))
  return <section className="panel lab-result-panel" id="interventions" aria-labelledby="interventions-title" aria-busy={lab.analysisPending}>
    <div className="panel-heading"><div><span className="eyebrow">INTERVENTION RANKING</span><h2 id="interventions-title">What would help most?</h2><p className="helper">Earlier aid, faster reporting, more food or more transport—each re-simulated against your confirmed scenario.</p></div></div>
    <button className="outline-button" disabled={!lab.usable || isDemoMode || lab.analysisPending} onClick={lab.rankInterventions}>{lab.analysisPending ? 'Calculating…' : 'Rank interventions'}</button>
    {lab.analysisError && <p role="alert">{lab.analysisError}</p>}
    {data ? <><p className="lab-note">{data.policy} · {data.delay_hours}h delay · baseline {number(data.baseline.total_unmet_person_days)} unmet person-days · food {number(data.baseline.effective_parameters.food_supply_units)} units · demand ×{data.baseline.effective_parameters.demand_multiplier} · transport ×{data.baseline.effective_parameters.transport_capacity_multiplier} · information lead {data.baseline.effective_parameters.information_lead_hours}h</p><p>{data.headline}</p><ol className="intervention-ranking">{data.interventions.map((row) => <li key={row.id}><h3>{row.rank}. {row.label}</h3><p>{unmetChange(row.unmet_person_days_reduced)} ({Math.abs(row.improvement_pct)}% {row.unmet_person_days_reduced < 0 ? 'increase' : 'reduction'}) · {row.status}</p><div className="ranking-track"><span style={{ width: `${Math.abs(row.unmet_person_days_reduced) / scale * 100}%`, background: row.unmet_person_days_reduced < 0 ? '#CE1126' : '#007A3D' }} /></div><small>Priority-weighted objective: {unmetChange(row.weighted_unmet_person_days_reduced, true)}. Weighted and unweighted outcomes can move in different directions.</small><ul>{row.tradeoffs.map((note) => <li key={note}>{note}</li>)}</ul></li>)}</ol><p className="panel-footnote">{data.note}</p></> : <p className="empty-state">No intervention ranking calculated. Live solver results will appear here.</p>}
    <p className="panel-footnote">Ranks modelled effectiveness, not cost-effectiveness. Person-day equivalents are not actual people reached. No costs, verified real-world impact or lives saved are calculated.</p>
  </section>
}
