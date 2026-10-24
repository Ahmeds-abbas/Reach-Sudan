import type { LabParameters, ParameterOrigins } from '../types/scenarioLab'

export const baselineParameters: LabParameters = {
  delayHours: 0, supplyUnits: null, demandMultiplier: 1, transportMultiplier: 1, policy: 'proportional',
}
export const baselineOrigins: ParameterOrigins = {
  delayHours: 'baseline', supplyUnits: 'baseline', demandMultiplier: 'baseline', transportMultiplier: 'baseline', policy: 'baseline',
}

export function validateLabParameters(parameters: LabParameters): string[] {
  const errors: string[] = []
  if (parameters.delayHours === null || !Number.isInteger(parameters.delayHours) || parameters.delayHours < 0 || parameters.delayHours > 72) errors.push('Response delay must be a whole hour from 0 to 72.')
  if (parameters.supplyUnits !== null && (!Number.isSafeInteger(parameters.supplyUnits) || parameters.supplyUnits < 0)) errors.push('Food supply must be a nonnegative whole number of person-day rations, or blank to retain the baseline.')
  for (const key of ['demandMultiplier', 'transportMultiplier'] as const) {
    const value = parameters[key]
    if (value === null || !Number.isFinite(value) || value < .1 || value > 5) errors.push(`${key === 'demandMultiplier' ? 'Demand' : 'Transport capacity'} must be between 0.1× and 5× (frontend draft bounds).`)
  }
  if (!['proportional', 'greedy', 'optimized'].includes(parameters.policy)) errors.push('Choose a supported allocation strategy.')
  return errors
}

export function hasResourceOverrides(parameters: LabParameters, baselineSupply: number | null): boolean {
  return (parameters.supplyUnits !== null && parameters.supplyUnits !== baselineSupply)
    || parameters.demandMultiplier !== 1 || parameters.transportMultiplier !== 1
}

export const parameterKey = (parameters: LabParameters) => JSON.stringify(parameters)

export function v1Request(parameters: LabParameters, baselineSupply: number | null) {
  const errors = validateLabParameters(parameters)
  if (errors.length) throw new Error(errors.join(' '))
  if (hasResourceOverrides(parameters, baselineSupply)) throw new Error('The current v1 backend cannot apply food, demand or transport overrides. Restore baseline assumptions before running; the draft has not been sent.')
  // Do not spread UI parameters into requests: v1 silently ignores unknown fields.
  return { scenario_id: 'tawila_2025', delay_hours: parameters.delayHours!, policy: parameters.policy }
}
