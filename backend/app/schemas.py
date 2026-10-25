"""Pydantic schemas for the shared API contract.

Contract fields (agreed with the frontend) are listed first in each model and
must not be renamed. The fields after them are optional additions.
"""

from __future__ import annotations

from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

ScenarioId = Field(..., pattern=r"^[a-z0-9_]{1,64}$", examples=["tawila_2025"])
DelayHours = Field(..., ge=0, le=72, description="Additional response delay in whole hours (0-72).")


class PolicyName(str, Enum):
    proportional = "proportional"
    greedy = "greedy"
    optimized = "optimized"


class InformationMode(str, Enum):
    decision_time = "decision_time"
    perfect_information = "perfect_information"


class ScenarioOverrides(BaseModel):
    """Optional what-if changes to the scenario's SIMULATED operational assumptions.

    Multipliers are relative to the scenario baseline (1.0 = unchanged). Give the
    food supply either as a multiplier or as an absolute total, not both.
    Historical displacement observations are never modified.
    """

    model_config = ConfigDict(extra="forbid")

    food_supply_multiplier: float | None = Field(
        None, ge=0.25, le=2.0, description="Scales total food the depot can dispatch over the horizon."
    )
    food_supply_units: float | None = Field(
        None, ge=0, le=1e9,
        description="Absolute food available to dispatch over the whole horizon, in person-day food units "
        "(1 unit = one person's daily requirement). At most 2x the baseline.",
    )
    demand_multiplier: float | None = Field(
        None, ge=0.25, le=2.0, description="Hypothetical scaling of population-driven food demand."
    )
    transport_capacity_multiplier: float | None = Field(
        None, ge=0.25, le=2.0, description="Scales hourly dispatch (transport) capacity."
    )
    information_lead_hours: int | None = Field(
        None, ge=0, le=72,
        description="Counterfactual: displacement reports reach planners up to this many hours sooner "
        "(never before they were observed).",
    )

    @model_validator(mode="after")
    def _one_supply_form(self):
        if self.food_supply_multiplier is not None and self.food_supply_units is not None:
            raise ValueError("Give either food_supply_multiplier or food_supply_units, not both.")
        return self


class EffectiveParameters(BaseModel):
    delay_hours: int | None = None
    policy: str | None = None
    food_supply_multiplier: float
    food_supply_units: float
    baseline_food_supply_units: float
    demand_multiplier: float
    demand_units: float
    baseline_demand_units: float
    transport_capacity_multiplier: float
    transport_capacity_units_per_day: float
    baseline_transport_capacity_units_per_day: float
    information_lead_hours: int = 0
    is_baseline: bool
    notes: list[str] = []


class SimulateRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policy: PolicyName
    information_mode: InformationMode = InformationMode.decision_time
    overrides: ScenarioOverrides | None = None


class CompareRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    information_mode: InformationMode = InformationMode.decision_time
    overrides: ScenarioOverrides | None = None


class ExplainRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policy: PolicyName
    overrides: ScenarioOverrides | None = None
    question: str | None = Field(
        None, max_length=300,
        description="Optional follow-up question, e.g. 'Why does transport matter more than food here?'",
    )


class InterventionSpec(BaseModel):
    """A custom intervention, applied relative to the user's scenario."""

    model_config = ConfigDict(extra="forbid")

    id: str = Field(..., pattern=r"^[a-z0-9_]{1,40}$")
    label: str = Field(..., min_length=1, max_length=80)
    delay_change_hours: int = Field(0, ge=-72, le=72)
    food_supply_factor: float = Field(1.0, ge=0.25, le=4.0)
    transport_capacity_factor: float = Field(1.0, ge=0.25, le=4.0)
    information_lead_change_hours: int = Field(0, ge=0, le=72)


class InterventionsRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policy: PolicyName = PolicyName.optimized
    overrides: ScenarioOverrides | None = None
    interventions: list[InterventionSpec] | None = Field(None, min_length=1, max_length=6)

    @model_validator(mode="after")
    def _unique_ids(self):
        if self.interventions and len({i.id for i in self.interventions}) != len(self.interventions):
            raise ValueError("Intervention ids must be unique.")
        return self


class MonteCarloRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policies: list[PolicyName] = Field(default_factory=lambda: list(PolicyName), min_length=1, max_length=3)
    n_samples: int = Field(500, ge=10, le=2000)
    seed: int = Field(42, ge=0, le=2**32 - 1)
    overrides: ScenarioOverrides | None = None


class ScenarioSpec(BaseModel):
    label: str = Field("Scenario", min_length=1, max_length=60)
    delay_hours: int = DelayHours
    overrides: ScenarioOverrides | None = None


class ScenarioCompareRequest(BaseModel):
    scenario_id: str = ScenarioId
    policy: PolicyName = PolicyName.optimized
    a: ScenarioSpec
    b: ScenarioSpec


class BriefingRequest(BaseModel):
    scenario_id: str = ScenarioId
    delay_hours: int = DelayHours
    policy: PolicyName = PolicyName.optimized
    overrides: ScenarioOverrides | None = None
    include_uncertainty: bool = True
    n_samples: int = Field(200, ge=50, le=500)
    seed: int = Field(42, ge=0, le=2**32 - 1)


class DelayCurveRequest(BaseModel):
    scenario_id: str = ScenarioId
    policy: PolicyName = PolicyName.optimized
    information_mode: InformationMode = InformationMode.decision_time
    overrides: ScenarioOverrides | None = None
    step_hours: int = Field(
        6, ge=1, le=24, description="Delay spacing. 1 gives all 73 points; custom scenarios compute on demand."
    )


class ParseScenarioRequest(BaseModel):
    scenario_id: str = ScenarioId
    text: str = Field(..., min_length=3, max_length=1000, description="Plain-language description (max 1000 characters).")


class ExtractedParameters(BaseModel):
    information_lead_hours: int | None = Field(None, ge=0, le=72)
    delay_hours: int | None = None
    food_supply_units: float | None = None
    food_supply_multiplier: float | None = None
    demand_multiplier: float | None = None
    transport_capacity_multiplier: float | None = None
    policy: PolicyName | None = None


class ProposedRequest(BaseModel):
    scenario_id: str
    delay_hours: int
    policy: PolicyName
    overrides: dict


class ParseScenarioResponse(BaseModel):
    answerable_questions: list[str] = Field(default_factory=list)
    scenario_id: str
    extracted_parameters: ExtractedParameters
    evidence: dict[str, str]
    missing_fields: list[str]
    assumptions: list[str]
    ambiguities: list[str]
    unsupported: list[str]
    requires_confirmation: bool
    proposed_request: ProposedRequest
    source: Literal["gemini", "rules"]
    gemini_status: Literal["ok", "not_configured", "failed", "invalid_output"]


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
    inventory_units: float = Field(description="Food units in stock at the start of hour 72, after that hour's arrivals and before its demand.")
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
    effective_parameters: EffectiveParameters | None = None
    delay_impact: dict | None = None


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
    effective_parameters: EffectiveParameters | None = None
    impact_summary: dict | None = None


class ExplainResponse(BaseModel):
    explanation: str
    source: Literal["gemini", "fallback", "demo"]
    model: str | None = None
    grounding: dict | None = None
    question: str | None = None
    grounding_check: str | None = Field(
        None, description="'passed' when every number in a Gemini answer matches a computed value; otherwise why Gemini was not used."
    )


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
    effective_parameters: EffectiveParameters | None = None
    step_hours: int | None = None
