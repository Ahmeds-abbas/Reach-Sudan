import { Clock3, RotateCcw } from 'lucide-react'

interface Props { delay: number; onChange: (value: number) => void; pending: boolean }

export function DelayControl({ delay, onChange, pending }: Props) {
  return <section className="panel delay-panel" aria-labelledby="delay-title">
    <div className="panel-heading"><div><span className="eyebrow"><Clock3 size={14} /> THE COST OF DELAY</span><h2 id="delay-title">Every hour changes the picture.</h2></div>
      <button className="icon-button" onClick={() => onChange(0)} aria-label="Reset response delay"><RotateCcw size={16} /></button></div>
    <div className="delay-value"><label htmlFor="response-delay">Response delay</label><output htmlFor="response-delay">{delay}<span> hours</span></output></div>
    <input id="response-delay" type="range" min="0" max="72" step="1" value={delay} onChange={(event) => onChange(Number(event.target.value))}
      aria-valuetext={`${delay} hours`} style={{ background: `linear-gradient(to right, #e9ba75 ${delay / 72 * 100}%, #34414a ${delay / 72 * 100}%)` }} />
    <div className="range-labels"><span>Act now</span><span>24h</span><span>48h</span><span>72h</span></div>
    <p className="helper">{pending ? 'Updating the scenario…' : 'Move the slider to explore delayed response.'} Seven-day projection; all times relative to scenario start.</p>
  </section>
}
