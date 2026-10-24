/** Typed lab operations. Wire schemas and validation live in api.ts;
 * scenarioRequest maps reviewed drafts without inventing values. */
import { api } from './api'
import { scenarioRequest } from './labParameters'
import type { LabParameters } from '../types/scenarioLab'

export const scenarioLabAdapter = {
  interpret: (description: string, signal?: AbortSignal) => api.parseScenario(description, signal),
  rankInterventions: (parameters: LabParameters, signal?: AbortSignal, baselineSupply: number | null = null) => api.interventions(scenarioRequest(parameters, baselineSupply), signal),
}
