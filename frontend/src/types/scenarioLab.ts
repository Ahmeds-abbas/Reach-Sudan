import type { MonteCarloResponse, Policy, ScenarioProvenance, SimulationResponse } from './api'

/** Frontend view models only. These are deliberately NOT proposed backend JSON. */
export interface LabParameters {
  delayHours: number | null
  supplyUnits: number | null
  demandMultiplier: number | null
  transportMultiplier: number | null
  informationLeadHours?: number | null
  supplyMultiplier?: number
  policy: Policy
}
export type ParameterOrigin = 'baseline' | 'manual' | 'description'
export type ParameterOrigins = Record<keyof LabParameters, ParameterOrigin>

export interface ScenarioInterpretation {
  parameters: LabParameters
  origins: ParameterOrigins
  notes: string[]
}

export interface InterventionOutcome {
  label: string
  unmetPersonDays: number
  reductionPersonDays: number
}

export interface SavedScenario {
  parameters: LabParameters
  result: SimulationResponse
  mode: 'live' | 'demo'
  capturedAt: string
}

export interface BriefingData {
  scenario: SavedScenario
  scenarioA: SavedScenario | null
  scenarioB: SavedScenario | null
  provenance: ScenarioProvenance | null
  uncertainty: MonteCarloResponse | null
  interventions: InterventionOutcome[] | null
  explanation: { explanation: string; source: 'gemini' | 'fallback' | 'demo' } | null
}
