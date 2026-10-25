import type { SimulationRequest } from '../types/api'
import type { LabParameters, ParameterOrigins } from '../types/scenarioLab'

export const baselineParameters: LabParameters = {
  delayHours: 0, supplyUnits: null, demandMultiplier: 1, transportMultiplier: 1, informationLeadHours: 0, policy: 'proportional',
}
export const baselineOrigins: ParameterOrigins = {
  delayHours: 'baseline', supplyUnits: 'baseline', demandMultiplier: 'baseline', transportMultiplier: 'baseline', informationLeadHours: 'baseline', supplyMultiplier: 'baseline', policy: 'baseline',
}

export function validateLabParameters(parameters: LabParameters, baselineSupply: number | null = null): string[] {
  const errors: string[] = []
  if (parameters.delayHours === null || !Number.isInteger(parameters.delayHours) || parameters.delayHours < 0 || parameters.delayHours > 72) errors.push('Response delay must be a whole hour from 0 to 72.')
  if (parameters.supplyUnits !== null && (!Number.isFinite(parameters.supplyUnits) || parameters.supplyUnits < 0)) errors.push('Food supply must be a nonnegative number of person-day rations, or blank to retain the baseline.')
  for (const key of ['demandMultiplier', 'transportMultiplier'] as const) {
    const value = parameters[key]
    if (value === null || !Number.isFinite(value) || value < .25 || value > 2) errors.push(`${key === 'demandMultiplier' ? 'Demand' : 'Transport capacity'} must be between 0.25× and 2×.`)
  }
  if (parameters.supplyUnits !== null && baselineSupply !== null && parameters.supplyUnits > baselineSupply * 2) errors.push('Food supply cannot exceed twice the baseline seven-day total.')
  if (parameters.supplyMultiplier !== undefined && (parameters.supplyMultiplier < .25 || parameters.supplyMultiplier > 2 || !Number.isFinite(parameters.supplyMultiplier))) errors.push('Food supply multiplier must be 0.25–2.')
  if (parameters.supplyUnits !== null && parameters.supplyMultiplier !== undefined) errors.push('Use either absolute food supply or a multiplier, not both.')
  const lead = parameters.informationLeadHours ?? 0
  if (!Number.isInteger(lead) || lead < 0 || lead > 72) errors.push('Information lead time must be a whole hour from 0 to 72.')
  if (!['proportional', 'greedy', 'optimized'].includes(parameters.policy)) errors.push('Choose a supported allocation strategy.')
  return errors
}

export function hasResourceOverrides(parameters: LabParameters, baselineSupply: number | null): boolean {
  return (parameters.supplyUnits !== null && parameters.supplyUnits !== baselineSupply)
    || parameters.demandMultiplier !== 1 || parameters.transportMultiplier !== 1 || (parameters.informationLeadHours ?? 0) !== 0 || (parameters.supplyMultiplier ?? 1) !== 1
}

export const parameterKey = (parameters: LabParameters) => JSON.stringify(parameters)

export function scenarioRequest(parameters: LabParameters, baselineSupply: number | null): SimulationRequest {
  const errors = validateLabParameters(parameters, baselineSupply)
  if (errors.length) throw new Error(errors.join(' '))

  // Only send documented snake_case wire fields.
  const overrides = {
    ...(parameters.supplyUnits === null ? {} : { food_supply_units: parameters.supplyUnits }),
    ...(parameters.supplyMultiplier === undefined ? {} : { food_supply_multiplier: parameters.supplyMultiplier }),
    ...(parameters.demandMultiplier === 1 ? {} : { demand_multiplier: parameters.demandMultiplier! }),
    ...(parameters.transportMultiplier === 1 ? {} : { transport_capacity_multiplier: parameters.transportMultiplier! }),
    ...((parameters.informationLeadHours ?? 0) === 0 ? {} : { information_lead_hours: parameters.informationLeadHours! }),
  }
  return { scenario_id: 'tawila_2025', delay_hours: parameters.delayHours!, policy: parameters.policy,
    ...(Object.keys(overrides).length ? { overrides } : {}) }
}

/** Baseline-only compatibility helper; customized lab runs use scenarioRequest. */
export function v1Request(parameters: LabParameters, baselineSupply: number | null) {
  if (hasResourceOverrides(parameters, baselineSupply)) throw new Error('Resource overrides require the v2 scenarioRequest boundary.')
  const request = scenarioRequest(parameters, baselineSupply)
  delete request.overrides
  return request
}
