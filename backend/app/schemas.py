"""Pydantic schemas for the shared API contract.

Contract fields (agreed with the frontend) are listed first in each model and
must not be renamed. The fields after them are optional additions.
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field

ScenarioId = Field(..., pattern=r"^[a-z0-9_]{1,64}$", examples=["tawila_2025"])
DelayHours = Field(..., ge=0, le=72, description="Additional response delay in whole hours (0-72).")


class PolicyName(str, Enum):
    proportional = "proportional"
    greedy = "greedy"
    optimized = "optimized"


class InformationMode(str, Enum):
    decision_time = "decision_time"
    perfect_information = "perfect_information"


class SimulateRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policy: PolicyName
    information_mode: InformationMode = InformationMode.decision_time


class CompareRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    information_mode: InformationMode = InformationMode.decision_time


class ExplainRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policy: PolicyName


class MonteCarloRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policies: list[PolicyName] = Field(default_factory=lambda: list(PolicyName), min_length=1, max_length=3)
    n_samples: int = Field(500, ge=10, le=2000)
    seed: int = Field(42, ge=0, le=2**32 - 1)


class TrajectoryPoint(BaseModel):
    hour: int
    population: float
    demand_units: float
    inventory_units: float
    cumulative_delivered_units: float
    cumulative_unmet_person_days: float


class CommunityResult(BaseModel):
    id: str
    name: str
    latitude: float | None
    longitude: float | None
    population: int = Field(description="Realised population at the snapshot hour (72).")
    inventory_units: float = Field(description="Food units in stock at the snapshot hour (72), after that hour's deliveries and consumption.")
    time_to_shortage_hours: int | None = Field(description="First hour (from scenario start) with unmet demand; null if none.")
    status: Literal["adequate", "warning", "critical"]
    allocated_units: float = Field(description="Food units delivered (arrived) over the horizon.")
    arrival_hour: int | None = Field(description="Hour of the first delivery arrival; null if none.")
    unmet_person_days: float
    projected_demand_units: float = Field(description="Modelled food demand of the community over the evaluation horizon (units = person-days).")
    priority_weight: float | None = None
    transit_hours: int | None = None
    initial_population: int | None = None
    initial_inventory_units: float | None = None
    demand_person_days: float | None = None
    coverage_pct: float | None = None
    snapshot_hour: int | None = None
    snapshot_coverage_pct: float | None = None
    final_population: int | None = None
    final_inventory_units: float | None = None
    first_dispatch_hour: int | None = None
    shortage_hours: int | None = None
    data_label: str | None = None
    trajectory: list[TrajectoryPoint] | None = None


class SimulateResponse(BaseModel):
    scenario_id: str
    delay_hours: int
    policy: PolicyName
    total_unmet_person_days: float
    marginal_delay_cost_per_hour: float
    demand_coverage_pct: float
    remaining_stock_units: float = Field(description="Undispatched depot stock at the end of the evaluation horizon.")
    horizon_hours: int
    communities: list[CommunityResult]
    information_mode: InformationMode | None = None
    weighted_unmet_person_days: float | None = None
    total_demand_person_days: float | None = None
    marginal_delay_convention: Literal["forward", "backward"] | None = None
    time_step_hours: int | None = None
    scenario_start: str | None = None
    diagnostics: dict | None = None
    status_thresholds: dict | None = None
    data_type: str | None = None


class StrategyResult(BaseModel):
    policy: PolicyName
    total_unmet_person_days: float
    demand_coverage_pct: float
    weighted_unmet_person_days: float | None = None
    marginal_delay_cost_per_hour: float | None = None


class BenchmarkResult(BaseModel):
    label: str
    total_unmet_person_days: float
    demand_coverage_pct: float
    weighted_unmet_person_days: float


class CompareResponse(BaseModel):
    strategies: list[StrategyResult]
    scenario_id: str | None = None
    delay_hours: int | None = None
    information_mode: InformationMode | None = None
    perfect_information_benchmark: BenchmarkResult | None = None


class ExplainResponse(BaseModel):
    explanation: str
    source: Literal["gemini", "fallback", "demo"]
    model: str | None = None
    grounding: dict | None = None


class HealthResponse(BaseModel):
    status: Literal["ok"]


class ScenarioSummary(BaseModel):
    id: str
    name: str
    description: str
    data_type: str | None = None
    horizon_hours: int | None = None
    start_time: str | None = None
    community_count: int | None = None


class ScenariosResponse(BaseModel):
    scenarios: list[ScenarioSummary]


class DelayCurvePoint(BaseModel):
    delay_hours: int
    total_unmet_person_days: float
    demand_coverage_pct: float
    marginal_delay_cost_per_hour: float


class DelayCurveResponse(BaseModel):
    scenario_id: str
    policy: PolicyName
    information_mode: InformationMode
    points: list[DelayCurvePoint]
