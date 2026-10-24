import { ArrowUpRight, Truck } from 'lucide-react'
import type { SimulationResponse } from '../../types/api'
import { number, policies, statuses } from './format'

export function AllocationPanel({ result, selected, onSelect }: { result: SimulationResponse | null; selected: string; onSelect: (id: string) => void }) {
  return <section className="panel allocation-panel" id="allocations" aria-labelledby="allocation-title">
    <div className="panel-heading"><div><span className="eyebrow"><Truck size={14} /> THE ALLOCATION</span><h2 id="allocation-title">What each community receives.</h2></div></div>
    <div className="allocation-summary"><span>{result ? policies[result.policy] : 'Awaiting scenario'}</span><span>Unassigned stock <strong>{result?.remaining_stock_units == null ? 'Not supplied' : `${number(result.remaining_stock_units)} rations`}</strong></span></div>
    <div className="table-scroll"><table><caption className="sr-only">Modelled allocations by community; first delivery hour is relative to scenario start</caption><thead><tr><th scope="col">Community</th><th scope="col">Food rations</th><th scope="col">First delivery</th><th scope="col">Unmet / person-days</th></tr></thead><tbody>{result?.communities.map((c) => <tr key={c.id} className={selected === c.id ? 'active-row' : ''}>
      <th scope="row"><button onClick={() => onSelect(c.id)} aria-label={`View ${c.name}`}><span>{c.name}<ArrowUpRight size={12} /></span><small className={`text-${c.status}`}>{statuses[c.status]}</small></button></th>
      <td>{number(c.allocated_units)}</td><td>{c.arrival_hour === null ? 'Not scheduled' : `+${c.arrival_hour}h`}</td><td>{number(c.unmet_person_days)}</td>
    </tr>)}</tbody></table></div>
    {!result && <div className="empty-state">Allocation results will appear here.</div>}
    <p className="panel-footnote">Quantities are modelled person-day food rations, not verified inventory measurements. One ration covers one person for one day. First delivery is relative to scenario start; later deliveries may also be scheduled.</p>
  </section>
}
