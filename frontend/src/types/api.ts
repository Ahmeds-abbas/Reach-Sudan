export interface ScenarioMetric {
  label: string
  value: number
  unit: string
}

export interface Scenario {
  id: string
  name: string
  description: string
  delayYears: number
  metrics: ScenarioMetric[]
}

export interface ApiError {
  message: string
  status?: number
}
