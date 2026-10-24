import { LoaderCircle } from 'lucide-react'
import { isDemoMode } from '../../services/api'
import type { ScenarioLabController } from '../../hooks/useScenarioLab'
import { number, policies } from '../Dashboard/format'

export function Uncertainty({ lab }: { lab: ScenarioLabController }) {
  const result = lab.uncertainty
  const scale = result ? Math.max(1, ...result.results.map((row) => row.p95_unmet_person_days)) : 1
  return <section className="panel lab-result-panel uncertainty-panel" id="uncertainty" aria-labelledby="uncertainty-title" aria-busy={lab.uncertaintyPending}><div className="panel-heading"><div><span className="eyebrow">UNCERTAINTY, NOT CERTAINTY</span><h2 id="uncertainty-title">How much could the picture change?</h2><p className="helper">Evaluate deterministic plans under sampled population and delivery-delay uncertainty.</p></div></div>
    <div className="lab-actions"><label className="sample-input" htmlFor="uncertainty-samples">Samples <input id="uncertainty-samples" type="number" min={10} max={2000} step={1} value={Number.isNaN(lab.samples) ? '' : lab.samples} onChange={(event) => lab.setSamples(event.target.value === '' ? NaN : Number(event.target.value))} /></label><button className="outline-button" disabled={!lab.usable || isDemoMode || lab.uncertaintyPending} onClick={lab.runUncertainty}>{lab.uncertaintyPending ? <><LoaderCircle size={14} className="spin" />Evaluating samples…</> : 'Evaluate uncertainty'}</button>{lab.uncertaintyPending && <button className="text-button" onClick={lab.cancelUncertainty}>Cancel evaluation</button>}</div>
    <p className="lab-note">{isDemoMode ? 'The deterministic demo does not model uncertainty. Connect the live backend; no intervals will be invented.' : 'This can take time. The v1 backend returns a 5th–95th percentile simulated range, not a statistically calibrated confidence interval. A 10th–90th range is not currently supplied.'}</p>
    {lab.uncertaintyError && <p role="alert" className="lab-inline-error">{lab.uncertaintyError}</p>}
    {result ? <><p className="uncertainty-caption">{result.n_samples} samples · seed {result.seed} · {result.delay_hours}h delay · median and 5th–95th percentile unmet person-days</p>
      <div className="uncertainty-plot" role="group" aria-label="Simulated uncertainty intervals across strategies; dots show medians, horizontal lines show 5th–95th percentiles">{result.results.map((row) => <div className="uncertainty-row" key={row.policy}><strong>{policies[row.policy]}</strong><div className="uncertainty-track" aria-hidden="true"><span style={{ left: `${row.p5_unmet_person_days / scale * 100}%`, width: `${(row.p95_unmet_person_days - row.p5_unmet_person_days) / scale * 100}%` }} /><i style={{ left: `${row.p50_unmet_person_days / scale * 100}%` }} /></div><span><b>{number(row.p50_unmet_person_days)}</b> median<br />{number(row.p5_unmet_person_days)}–{number(row.p95_unmet_person_days)} range</span></div>)}</div>
      <p className="panel-footnote">{result.method} These ranges reflect supplied modelling assumptions, not measured predictive accuracy or robust optimization. A different policy may perform better under uncertainty than in the deterministic run.</p></> : <div className="empty-state">No uncertainty evaluation yet. Only calculated backend ranges will appear here.</div>}
  </section>
}
