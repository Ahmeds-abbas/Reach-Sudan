"""Hourly food-inventory simulation, shared by every allocation policy.

Order of events within hour t, for each community i:

1. Shipments with arrival hour t are added: x[i, t].
2. Demand d[i, t] is consumed from inventory. Unmet demand is the minimal
   shortfall, u = max(0, d - (I[t-1] + x)), so food is never held back while
   someone goes unfed.
3. The depot receives its inflow. If t >= delay_hours, the policy dispatches
   y[i, t], which arrives at t + transit_hours[i].

The balance I[t] = I[t-1] + x[t] - d[t] + u[t] holds with I >= 0 and u >= 0.
One food unit is one person's daily requirement, so summed unmet units are
unmet person-days.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from functools import cached_property
from typing import Protocol

import numpy as np

from .data_loader import Scenario
from .forecasting import forecast_demand, information_signature


def dispatch_mask(scn: Scenario, delay_hours: int) -> np.ndarray:
    """(n, H) bool: dispatching to i at hour s is allowed (after the delay, and arrives in an open window within H)."""
    n, H = scn.n, scn.horizon
    mask = np.zeros((n, H), dtype=bool)
    for i, L in enumerate(scn.transit):
        s = np.arange(max(delay_hours, 0), H - L)
        if s.size:
            mask[i, s] = scn.arrival_open[i, s + L]
    return mask


@dataclass
class DecisionState:
    scn: Scenario
    t: int
    delay_hours: int
    mode: str
    inventory: np.ndarray  # (n,) after consumption in hour t
    pipeline: np.ndarray  # (n, H) units already dispatched, indexed by arrival hour
    depot_stock: float
    capacity: float
    mask: np.ndarray  # (n, H) dispatch mask

    @cached_property
    def demand_forecast(self) -> np.ndarray:
        return forecast_demand(self.scn, self.t, self.mode)

    @property
    def info_signature(self) -> tuple[str, ...]:
        return information_signature(self.scn, self.t, self.mode)

    @property
    def budget(self) -> float:
        return max(0.0, min(self.capacity, self.depot_stock))


class Policy(Protocol):
    name: str

    def reset(self, scn: Scenario, delay_hours: int, mode: str) -> None: ...

    def decide(self, state: DecisionState) -> np.ndarray: ...


@dataclass
class SimulationResult:
    scenario_id: str
    policy: str
    delay_hours: int
    mode: str
    population: np.ndarray
    demand: np.ndarray
    inventory: np.ndarray  # end-of-hour inventory
    arrivals: np.ndarray
    unmet: np.ndarray
    dispatch: np.ndarray  # indexed by dispatch hour
    depot_stock: np.ndarray  # end-of-hour depot stock
    weights: np.ndarray
    clipped_hours: int = 0
    extras: dict = field(default_factory=dict)

    @property
    def total_unmet(self) -> float:
        return float(self.unmet.sum())

    @property
    def weighted_unmet(self) -> float:
        return float((self.unmet.sum(axis=1) * self.weights).sum())

    @property
    def total_demand(self) -> float:
        return float(self.demand.sum())

    @property
    def coverage_pct(self) -> float:
        d = self.total_demand
        return 100.0 if d <= 0 else 100.0 * (1.0 - self.total_unmet / d)


def roll_inventory(initial: np.ndarray, arrivals: np.ndarray, demand: np.ndarray):
    """Vectorised inventory recursion for fixed arrivals. Works on (..., n, H) arrays."""
    H = demand.shape[-1]
    inv = np.empty_like(demand)
    unmet = np.empty_like(demand)
    level = np.array(initial, dtype=float, copy=True)
    for t in range(H):
        avail = level + arrivals[..., t]
        consumed = np.minimum(avail, demand[..., t])
        unmet[..., t] = demand[..., t] - consumed
        level = avail - consumed
        inv[..., t] = level
    return inv, unmet


def simulate(scn: Scenario, policy: Policy, delay_hours: int, mode: str, demand: np.ndarray | None = None) -> SimulationResult:
    """Run one policy closed-loop on the realised trajectory. ``demand`` can override the realised demand (tests)."""
    n, H = scn.n, scn.horizon
    demand = scn.demand if demand is None else demand
    mask = dispatch_mask(scn, delay_hours)
    transit = scn.transit
    policy.reset(scn, delay_hours, mode)

    inv_level = scn.initial_inventory.astype(float).copy()
    depot = float(scn.depot_initial_stock)
    pipeline = np.zeros((n, H))
    inventory = np.zeros((n, H))
    unmet = np.zeros((n, H))
    dispatch = np.zeros((n, H))
    depot_trace = np.zeros(H)
    clipped = 0

    for t in range(H):
        avail = inv_level + pipeline[:, t]
        consumed = np.minimum(avail, demand[:, t])
        unmet[:, t] = demand[:, t] - consumed
        inv_level = avail - consumed
        depot += scn.depot_inflow[t]

        if t >= delay_hours and mask[:, t].any():
            state = DecisionState(scn, t, delay_hours, mode, inv_level.copy(), pipeline.copy(), depot, float(scn.capacity[t]), mask)
            y = np.clip(np.asarray(policy.decide(state), dtype=float), 0.0, None)
            y[~mask[:, t]] = 0.0
            y[y < 1e-9] = 0.0
            limit = max(0.0, min(scn.capacity[t], depot))
            total = y.sum()
            if total > limit + 1e-6:
                y *= limit / total
                clipped += 1
            depot -= y.sum()
            depot = max(depot, 0.0)
            dispatch[:, t] = y
            for i in np.nonzero(y)[0]:
                pipeline[i, t + transit[i]] += y[i]
        inventory[:, t] = inv_level
        depot_trace[t] = depot

    return SimulationResult(
        scenario_id=scn.id,
        policy=policy.name,
        delay_hours=delay_hours,
        mode=mode,
        population=scn.population,
        demand=demand,
        inventory=inventory,
        arrivals=pipeline,
        unmet=unmet,
        dispatch=dispatch,
        depot_stock=depot_trace,
        weights=scn.weights,
        clipped_hours=clipped,
    )
