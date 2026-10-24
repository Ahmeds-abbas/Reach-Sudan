"""Heuristic allocation baselines: proportional and greedy urgency.

Both make hourly decisions from the same DecisionState as the optimiser:
inventories, in-transit shipments, depot stock and the decision-time demand
forecast. Each shipment is capped at the community's projected net need over
a cover window, so neither heuristic ships food a community is not forecast
to use.
"""

from __future__ import annotations

import numpy as np

from .simulation import DecisionState


def projected_need(state: DecisionState, cover_hours: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Per community: (net need for a shipment sent now, projected shortage hour, forecast demand in the cover window).

    A shipment sent at t arrives at a = t + L. The stock projected to remain at a
    is carry = max(0, I_t + arrivals[t+1..a-1] - D[t+1..a-1]). The shipment must
    cover D[a..h*] - carry - arrivals[a..h*], where h* = min(a + cover, H - 1).
    The projected shortage hour is the first hour at which cumulative forecast
    demand exceeds stock plus in-transit arrivals (H if there is none).
    """
    scn, t = state.scn, state.t
    H = scn.horizon
    D = state.demand_forecast
    A = state.pipeline
    n = scn.n
    need = np.zeros(n)
    window_demand = np.zeros(n)
    shortage_hour = np.full(n, H, dtype=int)
    for i, L in enumerate(scn.transit):
        if t + 1 < H:
            proj = state.inventory[i] + np.cumsum(A[i, t + 1 :] - D[i, t + 1 :])
            short = np.nonzero(proj < -1e-9)[0]
            if short.size:
                shortage_hour[i] = t + 1 + int(short[0])
        a = t + L
        if a >= H:
            continue
        h_end = min(a + cover_hours, H - 1)
        carry = max(0.0, state.inventory[i] + A[i, t + 1 : a].sum() - D[i, t + 1 : a].sum())
        window_demand[i] = D[i, a : h_end + 1].sum()
        need[i] = max(0.0, window_demand[i] - carry - A[i, a : h_end + 1].sum())
    return need, shortage_hour, window_demand


class ProportionalPolicy:
    """Split each hour's dispatch budget in proportion to projected demand, capped at need (water-filling)."""

    name = "proportional"

    def __init__(self, cover_hours: int | None = None):
        self._cover = cover_hours

    def reset(self, scn, delay_hours, mode):
        self.cover = int(self._cover or scn.operations.get("heuristic_cover_hours", 48))

    def decide(self, state: DecisionState) -> np.ndarray:
        need, _, demand = projected_need(state, self.cover)
        eligible = state.mask[:, state.t] & (need > 1e-9)
        return water_fill(state.budget, need, demand, eligible)


def water_fill(budget: float, cap: np.ndarray, share: np.ndarray, eligible: np.ndarray) -> np.ndarray:
    """Allocate ``budget`` in proportion to ``share``, capped at ``cap``, redistributing leftovers."""
    alloc = np.zeros_like(cap, dtype=float)
    active = eligible.copy()
    remaining = budget
    while remaining > 1e-9 and active.any():
        s = np.where(active, np.maximum(share, 0.0), 0.0)
        if s.sum() <= 0:  # no demand signal: split equally
            s = active.astype(float)
        give = remaining * s / s.sum()
        room = cap - alloc
        give = np.minimum(give, room)
        alloc += give
        remaining -= give.sum()
        active &= (cap - alloc) > 1e-9
        if give.sum() <= 1e-12:
            break
    return alloc


class GreedyUrgencyPolicy:
    """Serve communities in order of projected shortage hour (ties: higher weight, then list order) up to need."""

    name = "greedy"

    def __init__(self, cover_hours: int | None = None):
        self._cover = cover_hours

    def reset(self, scn, delay_hours, mode):
        self.cover = int(self._cover or scn.operations.get("heuristic_cover_hours", 48))

    def decide(self, state: DecisionState) -> np.ndarray:
        need, shortage_hour, _ = projected_need(state, self.cover)
        weights = state.scn.weights
        order = sorted(range(len(need)), key=lambda i: (shortage_hour[i], -weights[i], i))
        alloc = np.zeros(len(need))
        budget = state.budget
        for i in order:
            if budget <= 1e-9:
                break
            if not state.mask[i, state.t] or need[i] <= 1e-9:
                continue
            alloc[i] = min(need[i], budget)
            budget -= alloc[i]
        return alloc
