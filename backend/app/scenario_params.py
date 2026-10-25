"""Operational what-if parameters: the single place where overrides are applied.

A request may override three simulated operational assumptions, each as a
multiplier on the scenario's baseline:

* food supply: the depot's initial stock and its inflow schedule are both
  scaled, so the total food that can be dispatched over the horizon changes by
  the same factor and keeps its timing. Food already held in communities at
  hour 0 is physical stock and is not scaled.
* demand: a hypothetical sensitivity. The population trajectory, and therefore
  hourly demand, is scaled. The observations planners see are scaled by the same
  factor, as are configured hypothetical planning priors, so the information lag stays the same and only the size of the crisis
  changes. The historical observation files and the baseline scenario are never
  modified: a variant is a separate copy.
* transport capacity: the hourly dispatch capacity is scaled.
* information lead: a counterfactual in which each displacement report becomes
  available to planners up to N hours sooner, but never before the moment it
  was observed. Report values are unchanged; only *when* planners can use them.

``food_supply_units`` (an absolute total in person-day food units over the
horizon) is converted to the equivalent multiplier, so every downstream
calculation goes through the same three numbers.

Delay and policy are request fields, not overrides: delay sets the earliest
dispatch hour and policy picks the allocation rule (see ``simulation.py``).
"""

from __future__ import annotations

import dataclasses
from dataclasses import dataclass
from functools import lru_cache

from .data_loader import Scenario, _validate, get_scenario

MULT_MIN = 0.25
MULT_MAX = 2.0


@dataclass(frozen=True)
class Params:
    food_supply_multiplier: float = 1.0
    demand_multiplier: float = 1.0
    transport_capacity_multiplier: float = 1.0
    information_lead_hours: int = 0

    def key(self) -> tuple:
        """Hashable cache key. Rounding avoids distinct cache entries for float noise."""
        return (
            round(self.food_supply_multiplier, 9),
            round(self.demand_multiplier, 9),
            round(self.transport_capacity_multiplier, 9),
            int(self.information_lead_hours),
        )

    @property
    def is_baseline(self) -> bool:
        return self.key() == BASELINE_KEY


BASELINE = Params()
BASELINE_KEY = BASELINE.key()


def baseline_food_supply_units(scn: Scenario) -> float:
    """Total food the depot can dispatch over the horizon: initial stock plus scheduled inflow."""
    return float(scn.depot_initial_stock + scn.depot_inflow.sum())


def baseline_capacity_per_day(scn: Scenario) -> float:
    return float(scn.capacity.sum() * 24.0 / scn.horizon)


def resolve(scn: Scenario, overrides: dict | None) -> Params:
    """Turn validated request overrides into effective multipliers. Raises ValueError on inconsistent input."""
    if not overrides:
        return BASELINE
    supply_mult = overrides.get("food_supply_multiplier")
    supply_units = overrides.get("food_supply_units")
    if supply_mult is not None and supply_units is not None:
        raise ValueError("Give either food_supply_multiplier or food_supply_units, not both.")
    if supply_units is not None:
        base = baseline_food_supply_units(scn)
        if supply_units > MULT_MAX * base:
            raise ValueError(
                f"food_supply_units {supply_units:,.0f} exceeds {MULT_MAX:g}x the baseline supply ({base:,.0f} units)."
            )
        supply_mult = supply_units / base
    return Params(
        food_supply_multiplier=1.0 if supply_mult is None else float(supply_mult),
        demand_multiplier=float(overrides.get("demand_multiplier") or 1.0),
        transport_capacity_multiplier=float(overrides.get("transport_capacity_multiplier") or 1.0),
        information_lead_hours=int(overrides.get("information_lead_hours") or 0),
    )


@lru_cache(maxsize=128)
def variant(scenario_id: str, key: tuple = BASELINE_KEY) -> Scenario:
    """The scenario with operational overrides applied. The baseline key returns the original object."""
    scn = get_scenario(scenario_id)
    if key == BASELINE_KEY:
        return scn
    supply, demand, capacity, lead = key
    observations = [
        dataclasses.replace(o, value=o.value * demand, available_hour=max(o.hour, o.available_hour - lead))
        for o in scn.observations
    ]
    customised = dataclasses.replace(
        scn,
        population=scn.population * demand,
        demand=scn.demand * demand,
        group_population={g: v * demand for g, v in scn.group_population.items()},
        observations=observations,
        groups={
            group: {**config, **({"planning_prior": {
                **config["planning_prior"], "population": config["planning_prior"]["population"] * demand,
            }} if config.get("planning_prior") is not None else {})}
            for group, config in scn.groups.items()
        },
        depot_initial_stock=scn.depot_initial_stock * supply,
        depot_inflow=scn.depot_inflow * supply,
        capacity=scn.capacity * capacity,
        forecast_cache={},  # forecasts depend on both scaled reports and scaled priors
        validation_warnings=list(scn.validation_warnings),
    )
    customised.validation_warnings = _validate(customised)
    return customised


def effective_parameters(scenario_id: str, params: Params, delay_hours: int, policy: str | None) -> dict:
    """The parameters a run actually used, in absolute and baseline-relative terms."""
    base = get_scenario(scenario_id)
    supply = baseline_food_supply_units(base)
    cap = baseline_capacity_per_day(base)
    demand = float(base.demand.sum())
    notes = []
    for group, config in base.groups.items():
        prior = config.get("planning_prior")
        if prior is not None:
            notes.append(
                f"Hypothetical planning prior for {group}: {prior['population'] * params.demand_multiplier:,.0f} people "
                "if no eligible report is available. Not a verified historical observation; an eligible report replaces it."
            )
    if params.food_supply_multiplier != 1.0:
        notes.append("Food supply differs from the baseline: a hypothetical operational assumption.")
    if params.demand_multiplier != 1.0:
        notes.append(
            "Demand is scaled as a hypothetical sensitivity. The historical displacement observations are unchanged."
        )
    if params.transport_capacity_multiplier != 1.0:
        notes.append("Transport capacity differs from the baseline: a hypothetical operational assumption.")
    if params.information_lead_hours:
        notes.append(
            f"Counterfactual: displacement reports reach planners up to {params.information_lead_hours} h sooner "
            "(never before they were observed). Report values are unchanged."
        )
    return {
        "delay_hours": delay_hours,
        "policy": policy,
        "food_supply_multiplier": round(params.food_supply_multiplier, 6),
        "food_supply_units": round(supply * params.food_supply_multiplier, 1),
        "baseline_food_supply_units": round(supply, 1),
        "demand_multiplier": round(params.demand_multiplier, 6),
        "demand_units": round(demand * params.demand_multiplier, 1),
        "baseline_demand_units": round(demand, 1),
        "transport_capacity_multiplier": round(params.transport_capacity_multiplier, 6),
        "transport_capacity_units_per_day": round(cap * params.transport_capacity_multiplier, 1),
        "baseline_transport_capacity_units_per_day": round(cap, 1),
        "information_lead_hours": params.information_lead_hours,
        "is_baseline": params.is_baseline,
        "notes": notes,
    }
