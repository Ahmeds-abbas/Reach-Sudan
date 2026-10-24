import { ArrowRight, Check, FileText, LoaderCircle, RotateCcw } from 'lucide-react'
import { isDemoMode } from '../../services/api'
import type { ScenarioLabController } from '../../hooks/useScenarioLab'
import type { Policy } from '../../types/api'
import { number, policies } from '../Dashboard/format'
import { GuidedExample } from './GuidedExample'

const examples = [
  'We have 150,000 daily food rations, 30% less transport capacity and a 36-hour delay. How should we distribute the supplies?',
  'Compare an immediate response with waiting 24 hours, using the Tawila baseline resources.',
]
const originLabels = { baseline: 'Baseline assumption', manual: 'Manually entered', description: 'From your description' }

export function ScenarioBuilder({ lab, pending }: { lab: ScenarioLabController; pending: boolean }) {
  return <section className="panel scenario-builder" id="scenario-lab" aria-labelledby="scenario-builder-title">
    <div className="panel-heading"><div><span className="eyebrow">SCENARIO LAB / REVIEW BEFORE YOU RUN</span><h2 id="scenario-builder-title">Tell us what you’re working with.</h2><p className="helper">Describe the resources you have, the communities you’re trying to reach, and the challenges you’re facing.</p></div>
      <button className="outline-button" onClick={lab.startExample} disabled={isDemoMode}>Explore an Example <ArrowRight size={14} /></button></div>
    {isDemoMode && <p className="lab-note">The guided example requires the real backend. Manual delay/policy runs remain available as explicitly labelled demo simulations.</p>}
    <div className="scenario-input-layout">
      <div className="scenario-description"><label htmlFor="scenario-description">Your situation, in your own words</label><textarea id="scenario-description" rows={5} maxLength={4000} value={lab.description} onChange={(event) => lab.setDescription(event.target.value)} placeholder="Tell us about food supplies, delivery delays and the communities you need to reach…" aria-describedby="scenario-limits" />
        <div className="example-prompts"><span>Try a prompt</span>{examples.map((example, index) => <button key={example} onClick={() => lab.setDescription(example)}>Example {index + 1}<ArrowRight size={12} /></button>)}</div>
        <button className="outline-button" onClick={lab.interpret} disabled={!lab.description.trim() || lab.parserPending}>{lab.parserPending ? <LoaderCircle size={14} className="spin" /> : <FileText size={14} />}{lab.parserPending ? 'Interpreting…' : 'Interpret Scenario'}</button>
        {lab.parserError && <p className="lab-inline-error" role="alert">{lab.parserError} Nothing has been extracted from your description. You can still enter supported parameters manually.</p>}
        <p className="lab-note" id="scenario-limits">Current support: the Tawila historical replay, four existing model communities, a fixed 168-hour horizon, delay and allocation policy. Gemini parsing and resource overrides await the Phase 2 API contract. No new communities, routes or coordinates are inferred from text.</p>
      </div>
      <div className="parameter-confirmation"><h3>Check the assumptions.</h3><p className="helper">Blank food supply retains the backend baseline. Missing details are never filled in from the example text.</p>
        <div className="lab-fields">
          <label htmlFor="lab-delay">Response delay <small>{originLabels[lab.origins.delayHours]}</small><div className="unit-input"><input id="lab-delay" type="number" min={0} max={72} step={1} value={lab.draft.delayHours ?? ''} onChange={(event) => lab.edit('delayHours', event.target.value === '' ? null : Number(event.target.value))} /><span>hours · 0–72</span></div></label>
          <label htmlFor="lab-supply">Available food supply <small>{originLabels[lab.origins.supplyUnits]} · override awaiting backend</small><div className="unit-input"><input id="lab-supply" type="number" min={0} step={1} value={lab.draft.supplyUnits ?? ''} placeholder={lab.baselineSupply === null ? 'Keep baseline' : number(lab.baselineSupply)} onChange={(event) => lab.edit('supplyUnits', event.target.value === '' ? null : Number(event.target.value))} /><span>initial depot rations</span></div></label>
          <label htmlFor="lab-demand">Population / demand multiplier <small>{originLabels[lab.origins.demandMultiplier]} · override awaiting backend</small><div className="unit-input"><input id="lab-demand" type="number" min={.1} max={5} step={.1} value={lab.draft.demandMultiplier ?? ''} onChange={(event) => lab.edit('demandMultiplier', event.target.value === '' ? null : Number(event.target.value))} /><span>× baseline</span></div></label>
          <label htmlFor="lab-transport">Transport capacity multiplier <small>{originLabels[lab.origins.transportMultiplier]} · override awaiting backend</small><div className="unit-input"><input id="lab-transport" type="number" min={.1} max={5} step={.1} value={lab.draft.transportMultiplier ?? ''} onChange={(event) => lab.edit('transportMultiplier', event.target.value === '' ? null : Number(event.target.value))} /><span>× baseline</span></div></label>
          <label htmlFor="lab-policy">Allocation strategy <small>{originLabels[lab.origins.policy]}</small><select id="lab-policy" value={lab.draft.policy} onChange={(event) => lab.edit('policy', event.target.value as Policy)}>{(Object.keys(policies) as Policy[]).map((policy) => <option value={policy} key={policy}>{policies[policy]}</option>)}</select></label>
        </div>
        <p className="lab-note">Demand and transport draft bounds: 0.1–5×; food supply: nonnegative whole person-day rations. These are review inputs, not supported v1 overrides.</p>
        {lab.provenance && <div className="baseline-summary"><strong>Backend baseline · simulated operations</strong><span>{number(lab.provenance.simulated_operations.depot_initial_stock_units)} initial depot rations · {number(lab.provenance.simulated_operations.depot_inflow_units_per_day)} replenishment rations/day · {number(lab.provenance.simulated_operations.dispatch_capacity_units_per_day)} dispatch rations/day.</span></div>}
        {lab.provenanceUnavailable && <p className="lab-note">Baseline resource metadata could not be loaded. The existing simulation remains usable with unchanged backend defaults; no replacement values are assumed.</p>}
        {lab.validationErrors.length > 0 && <ul className="lab-validation">{lab.validationErrors.map((message) => <li key={message}>{message}</li>)}</ul>}
        {lab.resourceOverrides && <p className="lab-blocked">Resource edits are draft-only. This backend cannot apply them yet. Restore baseline values to enable a run; previous results do not represent these edits.</p>}
        {lab.actionError && <p role="alert" className="lab-inline-error">{lab.actionError}</p>}
        <div className="lab-actions"><button className="primary-button" onClick={lab.confirm} disabled={pending || lab.resourceOverrides || lab.validationErrors.length > 0}><Check size={14} />{lab.confirmed ? 'Scenario confirmed · run again' : 'Confirm Scenario'}</button><button className="outline-button" onClick={lab.optimize} disabled={pending || !lab.confirmed || lab.resourceOverrides || lab.validationErrors.length > 0}>Run Optimization <ArrowRight size={14} /></button><button className="text-button" onClick={lab.reset}><RotateCcw size={13} />Reset to Tawila Baseline</button></div>
        <p className="lab-note">Confirm Scenario runs the reviewed delay and strategy through the existing API. Run Optimization then requests the optimized policy. {isDemoMode ? 'Demo mode uses a fixed recipe, not a mathematical optimum.' : 'Python calculates allocations; Gemini interprets and explains.'}</p>
      </div>
    </div>
    <GuidedExample lab={lab} pending={pending} />
  </section>
}
