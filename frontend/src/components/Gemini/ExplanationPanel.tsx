import { useState } from 'react'
import { ArrowRight, MessageSquareText } from 'lucide-react'
import { isDemoMode } from '../../services/api'
import type { ExplainResponse, SimulationResponse } from '../../types/api'
import { number } from '../Dashboard/format'

interface Props { explanation: ExplainResponse | null; pending: boolean; explaining: boolean; error: string | null; policy: string; onExplain: (question?: string) => void; result?: SimulationResponse | null }

export function ExplanationPanel({ explanation, pending, explaining, error, policy, onExplain, result }: Props) {
  const [question, setQuestion] = useState('')
  const paragraphs = explanation?.explanation.split(/\n\s*\n/).filter(Boolean) ?? []
  const first = paragraphs[0] ?? ''
  // Prefer a complete opening paragraph, or a complete first sentence for a long response.
  // Do not paraphrase, synthesize or truncate a numerical claim.
  const opening = first.length <= 600 ? first : first.match(/^.*?[.!?](?:\s|$)/s)?.[0]?.trim() ?? ''
  const concise = opening.length <= 600 ? opening : ''
  return <section className="panel explanation-panel" id="understanding-results" aria-labelledby="explain-title">
    <div className="explain-heading"><span className="gemini-icon"><MessageSquareText size={21} /></span><div><span className="eyebrow">PYTHON CALCULATES. GEMINI EXPLAINS.</span><h2 id="explain-title">Understanding your results</h2></div></div>
    {result && <p className="explanation-outcome">At {result.delay_hours}h response delay, the calculation shows {number(result.total_unmet_person_days)} unmet person-days and {result.demand_coverage_pct.toFixed(1)}% demand coverage. {pending ? 'These are previous results; review the pending changes before requesting an explanation.' : 'These figures are computed by the model, not by Gemini.'}</p>}
    <p className="explanation-summary">{error ?? (explanation ? concise || 'An explanation is ready. Open the full explanation and technical detail below.' : undefined) ?? `Why do some communities receive aid before others? Read how ${policy.toLowerCase()} weighs available food, delivery times and unmet needs.`}</p>
    {explanation && <span className="small-badge">{explanation.source === 'gemini' ? 'Source: Gemini' : explanation.source === 'demo' ? 'Source: deterministic demo summary' : 'Source: backend fallback'}</span>}
    <label htmlFor="explanation-question">Ask about this calculation (optional, 300 characters)</label><textarea id="explanation-question" maxLength={300} rows={2} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Why does transport matter more than food here?" />

    <button className="text-button" onClick={() => onExplain(question)} disabled={pending || explaining}>{explaining ? 'Preparing explanation…' : isDemoMode ? 'Read demo explanation' : 'Why this decision?'}<ArrowRight size={15} /></button>
    <details className="explanation-context"><summary>{explanation ? 'Full explanation and technical detail' : 'Constraints, assumptions and limits'}</summary>
      {explanation && <><div className="explanation-full">{paragraphs.map((paragraph, i) => <p key={i}>{paragraph}</p>)}</div>{explanation.grounding_check && <p className="lab-note">Backend grounding check: {explanation.grounding_check}. This checks supported numbers, not independent humanitarian verification.</p>}</>}<p>The current calculation uses the confirmed backend supply, demand and delivery constraints (see effective parameters above). Community status is evaluated at +72h; cumulative unmet assistance covers 168h. Adequate status does not erase earlier shortages in that cumulative total. The solver minimizes priority-weighted unmet need, not necessarily the lowest unweighted total. Different inventories and delivery timing can lead to different allocations. Any specific prioritization rationale comes from the backend explanation above, not an inferred frontend narrative.</p><p>Historical context and hypothetical operational assumptions are distinct. Deterministic results do not measure forecast uncertainty; the uncertainty panel evaluates sampled scenarios separately. A fallback explanation is deterministic text, not Gemini output.</p></details>
  </section>
}
