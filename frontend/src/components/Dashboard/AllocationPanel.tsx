import { ArrowUpRight, Truck } from 'lucide-react'
import type { SimulationResponse } from '../../types/api'
import { number, policies, statuses } from './format'

export function AllocationPanel({ result, selected, onSelect }: { result: SimulationResponse | null; selected: string; onSelect: (id: string) => void }) {
  return <section className="panel allocation-panel" id="allocations" aria-labelledby="allocation-title">
    <div className="panel-heading"><div><span className="eyebrow"><Truck size={14} /> ALLOCATION PLAN</span><h2 id="allocation-title">Get resources where they’re needed.</h2></div></div>
    <div className="allocation-summary"><span>{result ? policies[result.policy] : 'Awaiting scenario'}</span><span>Unassigned stock <strong>{result?.remaining_stock_units == null ? 'Not supplied' : `${number(result.remaining_stock_units)} rations`}</strong></span></div>
    <div className="table-scroll"><table><caption className="sr-only">Recommended allocations by community, with arrival hours relative to scenario start</caption><thead><tr><th scope="col">Community</th><th scope="col">Aid / rations</th><th scope="col">Arrival</th><th scope="col">Unmet / person-days</th></tr></thead><tbody>{result?.communities.map((c) => <tr key={c.id} className={selected === c.id ? 'active-row' : ''}>
      <th scope="row"><button onClick={() => onSelect(c.id)} aria-label={`View ${c.name}`}><span>{c.name}<ArrowUpRight size={12} /></span><small className={`text-${c.status}`}>{statuses[c.status]}</small></button></th>
      <td>{number(c.allocated_units)}</td><td>{c.arrival_hour === null ? 'Not scheduled' : `+${c.arrival_hour}h`}</td><td>{number(c.unmet_person_days)}</td>
    </tr>)}</tbody></table></div>
    {!result && <div className="empty-state">Allocation results will appear here.</div>}
    <p className="panel-footnote">One demo ration provides one person-day of food assistance. Arrival hours include response delay and delivery lead time.</p>
  </section>
}
