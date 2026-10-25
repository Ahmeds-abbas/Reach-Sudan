import { BarChart3 } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CompareResponse, Policy } from '../../types/api'
import { number, policies, unmetChange } from '../Dashboard/format'
import { isDemoMode } from '../../services/api'

const colors: Record<Policy, string> = { proportional: '#303b34', greedy: '#a46b16', optimized: '#007A3D' }

export function PolicyComparison({ comparison, delay }: { comparison: CompareResponse | null; delay: number }) {
  const data = comparison?.strategies.map((s) => ({ ...s, name: policies[s.policy] })) ?? []
  return <section className="panel comparison-panel" id="comparison" aria-labelledby="comparison-title">
    <div className="panel-heading"><div><span className="eyebrow"><BarChart3 size={14} /> STRATEGY COMPARISON</span><h2 id="comparison-title">Three approaches. One supply budget.</h2></div><span className="small-badge">+{delay}h delay</span></div>
    <p className="helper chart-caption">Unweighted outcome · cumulative unmet person-days · lower is better</p>
    <div className="comparison-chart" aria-label="Bar chart comparing unmet person-days by allocation policy">
      <ResponsiveContainer width="100%" height="100%" minWidth={0}>
        <BarChart data={data} layout="vertical" margin={{ top: 8, right: 20, left: 0, bottom: 0 }} accessibilityLayer>
          <CartesianGrid stroke="#dce1d8" horizontal={false} strokeDasharray="2 4" />
          <XAxis type="number" tick={{ fill: '#555f54', fontSize: 'var(--text-chart)' }} minTickGap={24} tickFormatter={(value: number) => `${Math.round(value / 1000)}k`} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" width={150} tick={{ fill: '#323c33', fontSize: 'var(--text-chart)' }} axisLine={false} tickLine={false} />
          <Tooltip cursor={{ fill: '#007A3D06' }} contentStyle={{ background: '#ffffff', border: '1px solid #c4ccbf', borderRadius: 3, color: '#111111' }} formatter={(value) => [`${number(Number(value))} person-days`, 'Unmet assistance']} />
          <Bar dataKey="total_unmet_person_days" barSize={20} radius={[0, 1, 1, 0]} isAnimationActive={false}>{data.map((s) => <Cell key={s.policy} fill={colors[s.policy]} />)}</Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
    <div className="strategy-values">{data.map((s) => <div key={s.policy}><span><i style={{ background: colors[s.policy] }} />{s.name}</span><strong>{number(s.total_unmet_person_days)} <small>person-days</small></strong><small>{s.demand_coverage_pct.toFixed(1)}% demand covered</small>{s.weighted_unmet_person_days !== undefined && <small>{number(s.weighted_unmet_person_days)} priority-weighted unmet person-days</small>}</div>)}</div>
    {comparison?.impact_summary && <div className="lab-note"><p>{comparison.impact_summary.note}</p>{comparison.impact_summary.comparisons.map((c) => <p key={c.reference_policy}>Optimized versus {policies[c.reference_policy]} — unweighted outcome: {unmetChange(c.unmet_person_days_avoided)}; priority-weighted objective: {unmetChange(c.weighted_unmet_person_days_avoided, true)}. {c.note}</p>)}</div>}
    <p className="panel-footnote">The solver minimizes priority-weighted unmet need (new arrivals carry 1.5× priority), not necessarily the unweighted outcome charted above. Person-day equivalents do not count actual people reached.</p>
    <p className="panel-footnote">{isDemoMode ? 'The optimized policy is a fixed demo recipe. ' : ''}Outcomes depend on the assumptions; no strategy is guaranteed to win.</p>
  </section>
}
