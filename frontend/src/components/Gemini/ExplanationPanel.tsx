import { useState } from 'react'
import { ArrowRight, MessageSquareText } from 'lucide-react'
import { isDemoMode } from '../../services/api'
import type { ExplainResponse, SimulationResponse } from '../../types/api'
import { number } from '../Dashboard/format'

interface Props { explanation: ExplainResponse | null; pending: boolean; explaining: boolean; error: string | null; policy: string; onExplain: (question?: string) => void; result?: SimulationResponse | null }

export function ExplanationPanel({ explanation, pending, explaining, error, policy, onExplain, result }: Props) {
  const [question, setQuestion] = useState('')
  return <section className="panel explanation-panel" id="understanding-results" aria-labelledby="explain-title">
    <div className="explain-heading"><span className="gemini-icon"><MessageSquareText size={21} /></span><div><span className="eyebrow">PYTHON CALCULATES. GEMINI EXPLAINS.</span><h2 id="explain-title">Understanding your results</h2></div></div>
    {result && <p className="explanation-outcome">At {result.delay_hours}h response delay, the calculation shows {number(result.total_unmet_person_days)} unmet person-days and {result.demand_coverage_pct.toFixed(1)}% demand coverage. {pending ? 'These are previous results; review the pending changes before requesting an explanation.' : 'These figures are computed by the model, not by Gemini.'}</p>}
    <p>{error ?? explanation?.explanation ?? `Why do some communities receive aid before others? Read how ${policy.toLowerCase()} weighs available food, delivery times and unmet needs.`}</p>
    {explanation && <span className="small-badge">{explanation.source === 'gemini' ? 'Source: Gemini' : explanation.source === 'demo' ? 'Source: deterministic demo summary' : 'Source: backend fallback'}</span>}
    <label htmlFor="explanation-question">Ask about this calculation (optional, 300 characters)</label><textarea id="explanation-question" maxLength={300} rows={2} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Why does transport matter more than food here?" />
    {explanation?.grounding_check && <p className="lab-note">Backend grounding check: {explanation.grounding_check}. This checks supported numbers, not independent humanitarian verification.</p>}
    <button className="text-button" onClick={() => onExplain(question)} disabled={pending || explaining}>{explaining ? 'Preparing explanation…' : isDemoMode ? 'Read demo explanation' : 'Why this decision?'}<ArrowRight size={15} /></button>
    <details className="explanation-context"><summary>Constraints, assumptions and limits</summary><p>The current calculation uses the confirmed backend supply, demand and delivery constraints (see effective parameters above). Community status is evaluated at +72h; cumulative unmet assistance covers 168h. Different inventories and delivery timing can lead to different allocations. Any specific prioritization rationale comes from the backend explanation above, not an inferred frontend narrative.</p><p>Historical context and hypothetical operational assumptions are distinct. Deterministic results do not measure forecast uncertainty; the uncertainty panel evaluates sampled scenarios separately. A fallback explanation is deterministic text, not Gemini output.</p></details>
  </section>
}
