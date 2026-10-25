"""Linear-programming allocation (scipy.optimize.linprog / HiGHS).

At planning hour t0 (after consumption in t0), solve over s in [t0, H) and
t in [t0+1, H):

    min   sum_{i,t} w_i (1 + eps_t (H - t) / H) u_{i,t}  +  eps_y sum y_{i,s}
    s.t.  I_{i,t} - I_{i,t-1} - y_{i,t-L_i} - u_{i,t} = A_{i,t} - D_{i,t}   (inventory balance)
          S_s - S_{s-1} + sum_i y_{i,s} = inflow_s                         (depot stock, S_{t0-1} = stock)
          sum_i y_{i,s} <= C_s                                             (dispatch capacity)
          y >= 0 only where dispatch is allowed (after the delay, arrival in an open window before H)
          I >= 0, S >= 0, 0 <= u <= D

D is the forecast demand available to the planner at t0, and A is the set of
shipments already in transit. The eps terms are tie-breakers. eps_t prefers
serving earlier hours when the weighted cost is otherwise equal. eps_y avoids
shipping food that will never be eaten. With eps_t = 1e-4, the optimum of the
perturbed problem is within a factor (1 + 1e-4) of the true weighted optimum.
"""

from __future__ import annotations

import numpy as np
from scipy.optimize import linprog
from scipy.sparse import coo_matrix

from .data_loader import Scenario
from .simulation import DecisionState

EPS_TIME = 1e-4
EPS_SHIP = 1e-7


class LPResult:
    def __init__(self, plan: np.ndarray, objective: float, status: int, message: str):
        self.plan = plan  # (n, H) dispatch by hour
        self.objective = objective  # true weighted unmet over [t0+1, H), without tie-breakers
        self.status = status
        self.message = message


def solve_allocation_lp(
    scn: Scenario,
    t0: int,
    inventory: np.ndarray,
    pipeline: np.ndarray,
    depot_stock: float,
    demand: np.ndarray,
    mask: np.ndarray,
) -> LPResult:
    n, H = scn.n, scn.horizon
    L = scn.transit
    w = scn.weights
    plan = np.zeros((n, H))
    T = H - t0 - 1  # consumption periods t0+1 .. H-1
    if T <= 0:
        return LPResult(plan, 0.0, 0, "empty horizon")
    if not np.any(demand[:, t0 + 1 : H] > 0):
        # Exact optimum of the existing objective: future unmet need is zero
        # and every shipment has a positive cost. Avoid solver tolerance-level
        # indifference producing unused shipments for genuinely empty forecasts.
        return LPResult(plan, 0.0, 0, "zero future forecast demand")

    ys = [(i, s) for i in range(n) for s in range(t0, H) if mask[i, s]]
    ny = len(ys)
    nI = n * T
    nS = H - t0
    off_I, off_u, off_S = ny, ny + nI, ny + 2 * nI
    nvar = off_S + nS

    def idx_I(i, t):
        return off_I + i * T + (t - t0 - 1)

    def idx_u(i, t):
        return off_u + i * T + (t - t0 - 1)

    rows, cols, vals = [], [], []
    b_eq = np.zeros(n * T + nS)
    # Inventory balance rows: r = i*T + (t - t0 - 1)
    for i in range(n):
        for t in range(t0 + 1, H):
            r = i * T + (t - t0 - 1)
            rows += [r, r]
            cols += [idx_I(i, t), idx_u(i, t)]
            vals += [1.0, -1.0]
            if t > t0 + 1:
                rows.append(r)
                cols.append(idx_I(i, t - 1))
                vals.append(-1.0)
            b_eq[r] = pipeline[i, t] - demand[i, t] + (inventory[i] if t == t0 + 1 else 0.0)
    # Depot rows: r = n*T + (s - t0)
    for s in range(t0, H):
        r = n * T + (s - t0)
        rows.append(r)
        cols.append(off_S + (s - t0))
        vals.append(1.0)
        if s > t0:
            rows.append(r)
            cols.append(off_S + (s - t0 - 1))
            vals.append(-1.0)
            b_eq[r] = scn.depot_inflow[s]
        else:
            b_eq[r] = depot_stock
    # Shipment columns: arrival term in balance, outflow term in depot.
    cap_rows, cap_cols = [], []
    for k, (i, s) in enumerate(ys):
        rows.append(i * T + (s + L[i] - t0 - 1))
        cols.append(k)
        vals.append(-1.0)
        rows.append(n * T + (s - t0))
        cols.append(k)
        vals.append(1.0)
        cap_rows.append(s - t0)
        cap_cols.append(k)

    A_eq = coo_matrix((vals, (rows, cols)), shape=(n * T + nS, nvar)).tocsr()
    A_ub = coo_matrix((np.ones(ny), (cap_rows, cap_cols)), shape=(nS, nvar)).tocsr()
    b_ub = scn.capacity[t0:H].astype(float)

    c = np.zeros(nvar)
    c[:ny] = EPS_SHIP
    hours = np.arange(t0 + 1, H)
    for i in range(n):
        c[off_u + i * T : off_u + (i + 1) * T] = w[i] * (1.0 + EPS_TIME * (H - hours) / H)

    bounds = np.zeros((nvar, 2))
    bounds[:, 1] = np.inf
    for i in range(n):
        bounds[off_u + i * T : off_u + (i + 1) * T, 1] = np.maximum(demand[i, t0 + 1 : H], 0.0)

    res = linprog(c, A_ub=A_ub, b_ub=b_ub, A_eq=A_eq, b_eq=b_eq, bounds=bounds, method="highs")
    if res.status != 0:
        return LPResult(plan, float("nan"), res.status, res.message)
    x = res.x
    for k, (i, s) in enumerate(ys):
        plan[i, s] = max(0.0, x[k])
    u = x[off_u : off_u + nI].reshape(n, T)
    objective = float((u.sum(axis=1) * w).sum())
    return LPResult(plan, objective, res.status, res.message)


class OptimizedPolicy:
    """Rolling-horizon LP. Replans at the first dispatch hour, every ``replan_interval`` hours after that,
    and whenever new observations become available. Between replans it follows the latest plan."""

    name = "optimized"

    def __init__(self, replan_interval: int | None = None):
        self._replan = replan_interval
        self.solves: list[dict] = []

    def reset(self, scn, delay_hours, mode):
        self.replan = int(self._replan or scn.operations.get("replan_interval_hours", 24))
        self.plan = None
        self.last_plan_hour = None
        self.last_signature = None
        self.solves = []

    def decide(self, state: DecisionState) -> np.ndarray:
        sig = state.info_signature
        due = (
            self.plan is None
            or state.t - self.last_plan_hour >= self.replan
            or sig != self.last_signature
        )
        if due:
            res = solve_allocation_lp(
                state.scn, state.t, state.inventory, state.pipeline, state.depot_stock, state.demand_forecast, state.mask
            )
            if res.status == 0:
                self.plan = res.plan
            elif self.plan is None:
                self.plan = np.zeros_like(state.pipeline)
            self.last_plan_hour = state.t
            self.last_signature = sig
            self.solves.append({"hour": state.t, "status": res.status, "planned_weighted_unmet": res.objective})
        return self.plan[:, state.t].copy()

