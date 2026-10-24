import { ArrowRight, MessageSquareText } from 'lucide-react'
import { isDemoMode } from '../../services/api'
import type { ExplainResponse } from '../../types/api'

interface Props { explanation: ExplainResponse | null; pending: boolean; explaining: boolean; error: string | null; policy: string; onExplain: () => void }

export function ExplanationPanel({ explanation, pending, explaining, error, policy, onExplain }: Props) {
  return <section className="panel explanation-panel" aria-labelledby="explain-title">
    <div className="explain-heading"><span className="gemini-icon"><MessageSquareText size={21} /></span><div><span className="eyebrow">BEHIND THE NUMBERS</span><h2 id="explain-title">Why this allocation?</h2></div></div>
    <p>{error ?? explanation?.explanation ?? `Why do some communities receive aid before others? Read how ${policy.toLowerCase()} weighs available food, delivery times and unmet needs.`}</p>
    {explanation && <span className="small-badge">{explanation.source === 'gemini' ? 'Source: Gemini' : explanation.source === 'demo' ? 'Source: deterministic demo summary' : 'Source: backend fallback'}</span>}
    <button className="text-button" onClick={onExplain} disabled={pending || explaining}>{explaining ? 'Preparing explanation…' : isDemoMode ? 'Read demo explanation' : 'Explain allocation'}<ArrowRight size={15} /></button>
  </section>
}
