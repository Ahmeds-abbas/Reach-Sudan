import type { CommunityStatus, Policy } from '../../types/api'

export const number = (value: number) => new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }).format(value)
export const policies: Record<Policy, string> = { proportional: 'Proportional', greedy: 'Greedy urgency', optimized: 'Time-aware optimized' }
export const statuses: Record<CommunityStatus, string> = { adequate: 'Adequate', warning: 'At risk', critical: 'Unmet demand' }
export const statusColors: Record<CommunityStatus, string> = { adequate: '#62c8a5', warning: '#edbb62', critical: '#ee8079' }
