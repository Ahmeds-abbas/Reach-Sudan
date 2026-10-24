import type { ScenarioLabController } from '../../hooks/useScenarioLab'

const interventions = [
  ['12 hours earlier', 'Advance the response, without moving before hour zero.'],
  ['20% more food', 'Increase available food while holding other assumptions fixed.'],
  ['20% more transport', 'Increase dispatch capacity, not vehicle speed or road safety.'],
  ['Current conditions', 'Keep the confirmed scenario as the comparison baseline.'],
]

export function Interventions({ lab }: { lab: ScenarioLabController }) {
  return <section className="panel lab-result-panel" id="interventions" aria-labelledby="interventions-title"><div className="panel-heading"><div><span className="eyebrow">INTERVENTION RANKING</span><h2 id="interventions-title">What would help most?</h2><p className="helper">Compare changes one at a time, against the same modelled baseline.</p></div><span className="small-badge">Awaiting backend contract</span></div>
    <div className="intervention-list">{interventions.map(([title, detail]) => <article key={title}><div><h3>{title}</h3><p>{detail}</p></div><span>Not calculated</span></article>)}</div>
    <div className="lab-actions"><button className="outline-button" disabled>Rank interventions</button></div>
    <p className="panel-footnote">The /api/interventions contract is not available. No impact figures or rankings are assumed. Once supported, rank by reduction in simulated unmet person-days, not financial cost-effectiveness. {lab.draftChanged ? 'Confirm supported parameters before requesting any analysis.' : 'The existing model results remain available above.'}</p>
  </section>
}
