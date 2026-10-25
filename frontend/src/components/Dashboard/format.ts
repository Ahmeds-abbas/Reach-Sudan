import type { CommunityStatus, Policy } from '../../types/api'

export const number = (value: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value)
/** A signed reduction is a display comparison, not a new simulation metric. */
export const unmetChange = (reduction: number, weighted = false) => `${number(Math.abs(reduction))} ${weighted ? 'weighted ' : ''}person-days ${reduction < 0 ? 'increased unmet need' : reduction > 0 ? 'reduced unmet need' : 'change in unmet need'}`
export const policies: Record<Policy, string> = { proportional: 'Proportional', greedy: 'Greedy urgency', optimized: 'Optimized allocation' }
export const statuses: Record<CommunityStatus, string> = { adequate: 'Adequate', warning: 'At risk', critical: 'Unmet demand' }
export const statusColors: Record<CommunityStatus, string> = { adequate: '#007A3D', warning: '#986100', critical: '#CE1126' }
