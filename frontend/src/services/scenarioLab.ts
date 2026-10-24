import type { InterventionOutcome, LabParameters, ScenarioInterpretation } from '../types/scenarioLab'

export class LabFeatureUnavailable extends Error {
  constructor(feature: string) {
    super(`${feature} is awaiting the Phase 2 backend contract. No request was sent and no results were generated.`)
    this.name = 'LabFeatureUnavailable'
  }
}

/** Typed UI integration boundary. Replace adapters only after docs/api-contract.md
 * defines the wire schemas; do not guess /parse-scenario or /interventions bodies. */
export interface ScenarioLabAdapter {
  interpret(description: string, signal?: AbortSignal): Promise<ScenarioInterpretation>
  rankInterventions(parameters: LabParameters, signal?: AbortSignal): Promise<InterventionOutcome[]>
}

export const scenarioLabAdapter: ScenarioLabAdapter = {
  async interpret(_description, signal) {
    await Promise.resolve()
    signal?.throwIfAborted()
    throw new LabFeatureUnavailable('Gemini scenario interpretation')
  },
  async rankInterventions(_parameters, signal) {
    await Promise.resolve()
    signal?.throwIfAborted()
    throw new LabFeatureUnavailable('Intervention ranking')
  },
}
