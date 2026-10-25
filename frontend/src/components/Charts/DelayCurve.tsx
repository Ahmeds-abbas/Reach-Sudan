import { Clock3, LoaderCircle } from 'lucide-react'
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { useDelayCurve } from '../../hooks/useDelayCurve'
import { isDemoMode } from '../../services/api'
import type { Policy, ScenarioOverrides, SimulationResponse } from '../../types/api'
import { number, policies } from '../Dashboard/format'

interface Props { overrides?: ScenarioOverrides; result?: SimulationResponse | null; delay: number; policy: Policy; onChange: (delay: number) => void }
const CHART_MARGIN = { top: 12, right: 24, left: 8, bottom: 6 }
const Y_AXIS_WIDTH = 60

export function DelayCurve({ delay, policy, onChange, overrides, result }: Props) {
  const { curve, pending, error, retry } = useDelayCurve('tawila_2025', policy, overrides)
  const point = curve?.points.find((point) => point.delay_hours === delay) ?? (result?.delay_hours === delay && result.policy === policy ? result : null)

  return <section className="panel delay-curve-panel" id="delay-curve" aria-labelledby="delay-curve-title" aria-busy={pending}>
    <div className="panel-heading">
      <div><span className="eyebrow"><span className="inline-chapter">02</span><Clock3 size={14} /> THE COST OF DELAY {isDemoMode && <span className="demo-label">DEMO</span>}</span><h2 id="delay-curve-title">The shape of <em>waiting.</em></h2><p className="helper">Follow the curve to see what changes when assistance arrives later.</p></div>
      <span className="small-badge">{policies[policy]}</span>
    </div>
    {pending && !curve && <div className="empty-state"><LoaderCircle size={16} className="spin" /> Loading delay curve…</div>}
    {error && <div className="error-banner" role="alert"><span>Delay curve unavailable. {error} Other dashboard results remain available.</span><button onClick={retry}>Retry curve</button></div>}
    {curve && <>
      <div className="curve-summary" aria-live="polite">
        <div><span>Additional response delay</span><strong>{delay}<small> hours</small></strong></div>
        <div><span>Cumulative unmet assistance</span><strong>{point ? number(point.total_unmet_person_days) : 'Recalculating…'}<small> person-days</small></strong></div>
        <div><span>Demand covered</span><strong>{point ? point.demand_coverage_pct.toFixed(1) : '—'}<small>%</small></strong></div>
      </div>
      <div className="delay-curve-chart" role="group" aria-label="Interactive delay curve. Click a point or use arrow keys to change the response delay." tabIndex={0}
        onClick={(event) => {
          // Use actual SVG coordinates rather than tooltip state, which can lag
          // clicks/taps in Recharts. This selects an existing hour, not a metric.
          const svg = event.currentTarget.querySelector<SVGSVGElement>('svg.recharts-surface')
          if (!svg) return
          const bounds = svg.getBoundingClientRect()
          if (!bounds.width) return
          const width = svg.viewBox.baseVal.width
          const x = (event.clientX - bounds.left) * width / bounds.width
          const left = CHART_MARGIN.left + Y_AXIS_WIDTH
          const right = width - CHART_MARGIN.right
          if (x >= left && x <= right) onChange(Math.round((x - left) / (right - left) * 72))
        }}
        onKeyDown={(event) => {
          const next = event.key === 'ArrowRight' ? Math.min(72, delay + 1) : event.key === 'ArrowLeft' ? Math.max(0, delay - 1) : event.key === 'Home' ? 0 : event.key === 'End' ? 72 : null
          if (next !== null) { event.preventDefault(); onChange(next) }
        }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart data={curve.points} margin={CHART_MARGIN} accessibilityLayer={false}>
            <CartesianGrid stroke="#d9dfd6" vertical={false} strokeDasharray="2 5" />
            <XAxis dataKey="delay_hours" type="number" domain={[0, 72]} ticks={[0, 12, 24, 36, 48, 60, 72]} tick={{ fill: '#525d52', fontSize: 'var(--text-chart)' }} tickFormatter={(value: number) => `${value}h`} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: '#525d52', fontSize: 'var(--text-chart)' }} tickFormatter={(value: number) => new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 }).format(value)} width={Y_AXIS_WIDTH} axisLine={false} tickLine={false} domain={[0, 'auto']} />
            <Tooltip contentStyle={{ background: '#ffffff', border: '1px solid #c4ccbf', borderRadius: 3, color: '#111111', padding: '12px 16px' }} labelFormatter={(label) => `${label}h response delay`} formatter={(value) => [`${number(Number(value))} person-days`, 'Cumulative unmet assistance']} />
            <Area type="linear" dataKey="total_unmet_person_days" stroke="#CE1126" strokeWidth={2.5} fill="#CE1126" fillOpacity={0.045} isAnimationActive={false} activeDot={{ r: 5, stroke: '#ffffff', fill: '#CE1126' }} />
            <ReferenceLine x={delay} stroke="#111111" strokeDasharray="3 5" />
            {point && <ReferenceDot x={point.delay_hours} y={point.total_unmet_person_days} r={6} fill="#CE1126" stroke="#ffffff" strokeWidth={2} />}
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <p className="chart-axis-title">Additional response delay (hours)</p>
      <div className="curve-actions"><span>Click the curve, use ← / →, or move the response-delay slider.</span><div>{[0, 24, 48, 72].map((hour) => <button key={hour} onClick={() => onChange(hour)} aria-pressed={delay === hour}>{hour === 0 ? 'Act now' : `+${hour}h`}</button>)}</div></div>
    </>}
    <p className="panel-footnote">{isDemoMode ? 'Deterministic demo simulator · fixed policy recipes, not a mathematical optimum.' : 'Backend-computed sampled results (default: every 6 hours) · decision-time information. Lines connect computed points, not additional simulations.'} Each point covers the full seven-day horizon; it is not demand accumulated by that response hour.</p>
  </section>
}
