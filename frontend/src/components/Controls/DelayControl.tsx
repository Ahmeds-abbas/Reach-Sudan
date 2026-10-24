import { Clock3, RotateCcw } from 'lucide-react'

interface Props { delay: number; onChange: (value: number) => void; pending: boolean }

export function DelayControl({ delay, onChange, pending }: Props) {
  return <section className="panel delay-panel" aria-labelledby="delay-title">
    <div className="panel-heading"><div><span className="eyebrow"><Clock3 size={14} /> TURN THE CLOCK FORWARD</span><h2 id="delay-title">What if help has to wait?</h2></div>
      <button className="icon-button" onClick={() => onChange(0)} aria-label="Reset response delay"><RotateCcw size={16} /></button></div>
    <div className="delay-value"><label htmlFor="response-delay">Response delay<small>Additional hours before dispatch</small></label><output htmlFor="response-delay">{delay}<span> hours</span></output></div>
    <input id="response-delay" type="range" min="0" max="72" step="1" value={delay} onChange={(event) => onChange(Number(event.target.value))}
      aria-valuetext={`${delay} hours`} aria-label="Response delay" style={{ background: `linear-gradient(to right, #CE1126 ${delay / 72 * 100}%, #d8dcd5 ${delay / 72 * 100}%)` }} />
    <div className="range-labels"><span>Act now</span><span>24h</span><span>48h</span><span>72h</span></div>
    <p className="helper">{pending ? 'Updating the scenario…' : 'Move the slider. Watch needs and deliveries change.'} The projection always covers the same seven days.</p>
  </section>
}
