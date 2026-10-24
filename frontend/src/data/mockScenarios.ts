import type { Scenario } from '../types/api'

export const mockScenarios: Scenario[] = [
  {
    id: 'act-now',
    name: 'Act now',
    description: 'A baseline scenario with immediate intervention.',
    delayYears: 0,
    metrics: [],
  },
  {
    id: 'wait-five-years',
    name: 'Wait five years',
    description: 'A comparison scenario with action delayed by five years.',
    delayYears: 5,
    metrics: [],
  },
]
