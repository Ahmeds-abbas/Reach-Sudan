import { Download } from 'lucide-react'
import type { ScenarioLabController } from '../../hooks/useScenarioLab'
import { isDemoMode } from '../../services/api'
import { downloadBriefing } from '../../services/briefing'

export function BriefingAction({ lab }: { lab: ScenarioLabController }) {
  return <section className="briefing-action" aria-labelledby="briefing-title"><div><span className="eyebrow">TAKE THE CALCULATION WITH YOU</span><h2 id="briefing-title">A briefing, not a promise.</h2><p>Download the backend-generated Markdown briefing, including sources, assumptions, intervention results and simulated uncertainty. Mock mode retains its labelled HTML report. Draft changes and unavailable analyses are never passed off as results.</p></div><button className="outline-button" disabled={!lab.usable || lab.briefingPending} onClick={() => { if (!isDemoMode) { void lab.downloadMarkdown(); return } const data = lab.briefing(); if (data) downloadBriefing(data) }}><Download size={15} />{lab.briefingPending ? 'Preparing briefing…' : 'Download Briefing'}</button>{lab.briefingError && <p role="alert">{lab.briefingError}</p>}</section>
}
