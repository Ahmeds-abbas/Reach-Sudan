import { ArrowRight, Sparkles } from 'lucide-react'
import { isDemoMode } from '../../services/api'
import type { ExplainResponse } from '../../types/api'

interface Props { explanation: ExplainResponse | null; pending: boolean; explaining: boolean; error: string | null; policy: string; onExplain: () => void }

export function ExplanationPanel({ explanation, pending, explaining, error, policy, onExplain }: Props) {
  return <section className="panel explanation-panel" aria-labelledby="explain-title">
    <div className="explain-heading"><span className="gemini-icon"><Sparkles size={17} /></span><div><h2 id="explain-title">Explain This Decision</h2><span>{isDemoMode ? 'Gemini integration · awaiting backend' : 'Backend explanation service'}</span></div></div>
    <p>{error ?? explanation?.explanation ?? `Explore the reasoning behind the ${policy.toLowerCase()} allocation: priorities, delivery constraints and the effect of waiting.`}</p>
    {explanation && <span className="small-badge">{explanation.source === 'gemini' ? 'Source: Gemini' : explanation.source === 'demo' ? 'Source: deterministic demo summary' : 'Source: backend fallback'}</span>}
    <button className="text-button" onClick={onExplain} disabled={pending || explaining}>{explaining ? 'Preparing explanation…' : isDemoMode ? 'Read demo explanation' : 'Explain allocation'}<ArrowRight size={15} /></button>
  </section>
}
