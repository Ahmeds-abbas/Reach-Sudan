import { Download } from 'lucide-react'
import type { ScenarioLabController } from '../../hooks/useScenarioLab'
import { downloadBriefing } from '../../services/briefing'

export function BriefingAction({ lab }: { lab: ScenarioLabController }) {
  return <section className="briefing-action" aria-labelledby="briefing-title"><div><span className="eyebrow">TAKE THE CALCULATION WITH YOU</span><h2 id="briefing-title">A briefing, not a promise.</h2><p>Download a print-friendly HTML report of the calculated scenario. Open it in a browser to print or save as PDF. Draft changes and unavailable analyses are never passed off as results.</p></div><button className="outline-button" disabled={!lab.usable} onClick={() => { const data = lab.briefing(); if (data) downloadBriefing(data) }}><Download size={15} />Download Briefing</button></section>
}
