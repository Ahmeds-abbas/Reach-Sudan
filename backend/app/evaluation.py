"""Metrics, the cost-of-delay engine, policy comparison and Monte Carlo evaluation.

All three policies are evaluated by the same simulator, with the same supply,
capacity, delivery windows, delay and information.
"""

from __future__ import annotations

from functools import lru_cache

import numpy as np

from .allocation import OptimizedPolicy
from .baselines import GreedyUrgencyPolicy, ProportionalPolicy
from .data_loader import Scenario
from .forecasting import DECISION_TIME, PERFECT, forecast_information, forecast_population
from .scenario_params import BASELINE, BASELINE_KEY, Params, effective_parameters, variant
from .simulation import SimulationResult, dispatch_mask, roll_inventory, simulate

MAX_DELAY_HOURS = 72
SNAPSHOT_HOUR = 72  # community status / inventory / population are reported at this hour (contract convention)
WARNING_WINDOW_HOURS = 24
SHORTAGE_TOLERANCE = 1e-6  # deficits below this many food units are numerical noise, not shortages
POLICIES = {
    "proportional": ProportionalPolicy,
    "greedy": GreedyUrgencyPolicy,
    "optimized": OptimizedPolicy,
}


def make_policy(name: str):
    return POLICIES[name]()


@lru_cache(maxsize=4096)
def run(
    scenario_id: str, policy: str, delay_hours: int, mode: str = DECISION_TIME, params_key: tuple = BASELINE_KEY
) -> SimulationResult:
    """Deterministic, cached simulation. Results are reproducible (no randomness).

    ``params_key`` (from ``Params.key()``) is part of the cache key, so a modified
    scenario never reuses a baseline result.
    """
    if not 0 <= delay_hours <= MAX_DELAY_HOURS + 1:
        raise ValueError("delay_hours out of range")
    scn = variant(scenario_id, params_key)
    pol = make_policy(policy)
    res = simulate(scn, pol, delay_hours, mode)
    if isinstance(pol, OptimizedPolicy):
        res.extras["lp_solves"] = pol.solves
    return res


def marginal_delay_cost(
    scenario_id: str, policy: str, delay_hours: int, mode: str = DECISION_TIME, params_key: tuple = BASELINE_KEY
) -> tuple[float, str]:
    """One-hour finite difference of total unmet person-days.

    Forward difference cost(d+1) - cost(d) for d < 72. At d = 72 we use the
    backward difference cost(72) - cost(71), so the slider never asks for a delay
    outside 0..72.
    """
    if delay_hours < MAX_DELAY_HOURS:
        hi, lo, conv = delay_hours + 1, delay_hours, "forward"
    else:
        hi, lo, conv = delay_hours, delay_hours - 1, "backward"
    cost = lambda d: run(scenario_id, policy, d, mode, params_key).total_unmet  # noqa: E731
    return cost(hi) - cost(lo), conv


def snapshot_hour(scn: Scenario) -> int:
    return min(int(scn.thresholds.get("snapshot_hour", SNAPSHOT_HOUR)), scn.horizon - 1)


def shortage_tolerance(scn: Scenario) -> float:
    return float(scn.thresholds.get("shortage_tolerance_units", SHORTAGE_TOLERANCE))


def snapshot_status(unmet: np.ndarray, snap: int, window: int, tol: float) -> np.ndarray:
    """Status at the snapshot hour (shared convention with frontend/README.md).

    critical: unmet demand in hour [snap, snap+1);
    warning:  otherwise, unmet demand in any hour snap+1 .. snap+window (scheduled deliveries included);
    adequate: otherwise.
    ``unmet`` has hours on the last axis; returns 0/1/2 codes for adequate/warning/critical.
    """
    critical = unmet[..., snap] > tol
    warning = (unmet[..., snap + 1 : snap + 1 + window] > tol).any(axis=-1)
    return np.where(critical, 2, np.where(warning, 1, 0))


STATUS_NAMES = ("adequate", "warning", "critical")


def community_metrics(scn: Scenario, res: SimulationResult, trajectory_step: int = 6) -> list[dict]:
    """Per-community results.

    ``population``, ``inventory_units`` and ``status`` describe the state at the
    snapshot hour (72). ``inventory_units`` is the stock at the start of hour 72,
    after that hour's arrivals and before its demand. ``status`` follows
    ``snapshot_status``. ``unmet_person_days``, ``allocated_units`` and ``projected_demand_units``
    are totals over the full horizon.
    """
    out = []
    H = scn.horizon
    snap = snapshot_hour(scn)
    tol = shortage_tolerance(scn)
    window = int(scn.thresholds.get("warning_window_hours", WARNING_WINDOW_HOURS))
    status = snapshot_status(res.unmet, snap, window, tol)
    prev_inventory = scn.initial_inventory if snap == 0 else res.inventory[:, snap - 1]
    snap_inventory = prev_inventory + res.arrivals[:, snap]
    for i, c in enumerate(scn.communities):
        demand = float(res.demand[i].sum())
        unmet = float(res.unmet[i].sum())
        coverage = 100.0 if demand <= 0 else 100.0 * (1 - unmet / demand)
        short = np.nonzero(res.unmet[i] > tol)[0]
        arrived = np.nonzero(res.arrivals[i] > 1e-6)[0]
        dispatched = np.nonzero(res.dispatch[i] > 1e-6)[0]
        hours = list(range(0, H, trajectory_step)) + ([H - 1] if (H - 1) % trajectory_step else [])
        cum_unmet = np.cumsum(res.unmet[i])
        cum_arr = np.cumsum(res.arrivals[i])
        out.append(
            {
                "id": c.id,
                "name": c.name,
                "latitude": c.latitude,
                "longitude": c.longitude,
                "population": int(round(res.population[i, snap])),
                "inventory_units": round(max(float(snap_inventory[i]), 0.0), 1),
                "time_to_shortage_hours": int(short[0]) if short.size else None,
                "status": STATUS_NAMES[int(status[i])],
                "allocated_units": round(float(res.arrivals[i].sum()), 1),
                "arrival_hour": int(arrived[0]) if arrived.size else None,
                "unmet_person_days": round(unmet, 1),
                "projected_demand_units": round(demand, 1),
                # optional fields
                "priority_weight": c.weight,
                "transit_hours": int(c.transit_hours),
                "initial_population": int(round(res.population[i, 0])),
                "initial_inventory_units": round(float(scn.initial_inventory[i]), 1),
                "demand_person_days": round(demand, 1),
                "coverage_pct": round(coverage, 2),
                "snapshot_hour": snap,
                "final_population": int(round(res.population[i, H - 1])),
                "final_inventory_units": round(float(res.inventory[i, H - 1]), 1),
                "first_dispatch_hour": int(dispatched[0]) if dispatched.size else None,
                "shortage_hours": int((res.unmet[i] > tol).sum()),
                "data_label": c.data_label,
                "trajectory": [
                    {
                        "hour": h,
                        "population": round(float(res.population[i, h]), 1),
                        "demand_units": round(float(res.demand[i, h]), 2),
                        "inventory_units": round(float(res.inventory[i, h]), 1),
                        "cumulative_delivered_units": round(float(cum_arr[h]), 1),
                        "cumulative_unmet_person_days": round(float(cum_unmet[h]), 1),
                    }
                    for h in hours
                ],
            }
        )
    return out


def diagnostics(scn: Scenario, res: SimulationResult) -> dict:
    """Which constraints bind? Every number here is computed from the simulation."""
    d = res.delay_hours
    after = slice(d, scn.horizon)
    disp_total = res.dispatch.sum(axis=0)
    cap_bound = disp_total[after] >= scn.capacity[after] * 0.999
    depot_empty = res.depot_stock[after] < 1.0
    fc = forecast_population(scn, d, res.mode).sum(axis=0)
    real = res.population.sum(axis=0)
    deliverable = dispatch_mask(scn, d).any(axis=0)
    feasible_capacity = float(scn.capacity[deliverable].sum())
    depot_supply = float(scn.depot_initial_stock + scn.depot_inflow.sum())
    return {
        "dispatch_hours_available": int(scn.horizon - d),
        "capacity_binding_share_pct": round(100.0 * float(cap_bound.mean()) if cap_bound.size else 0.0, 1),
        "depot_empty_share_pct": round(100.0 * float(depot_empty.mean()) if depot_empty.size else 0.0, 1),
        "total_dispatched_units": round(float(res.dispatch.sum()), 1),
        "total_delivered_units": round(float(res.arrivals.sum()), 1),
        "depot_stock_end_units": round(float(res.depot_stock[-1]), 1),
        "inventory_end_units": round(float(res.inventory[:, -1].sum()), 1),
        "total_supply_available_units": round(
            float(scn.depot_initial_stock + scn.depot_inflow.sum() + scn.initial_inventory.sum()), 1
        ),
        "forecast_population_at_first_decision": round(float(fc[min(d, scn.horizon - 1)]), 0),
        "realised_population_at_first_decision": round(float(real[min(d, scn.horizon - 1)]), 0),
        "first_decision_forecast_population_at_horizon_end": round(float(fc[-1]), 0),
        "realised_population_at_horizon_end": round(float(real[-1]), 0),
        "forecast_information_at_first_decision": forecast_information(scn, d, res.mode),
        "deliverable_dispatch_hours": int(deliverable.sum()),
        "dispatch_capacity_before_arrival_deadlines_units": round(feasible_capacity, 1),
        "unused_deliverable_dispatch_capacity_units": round(max(0.0, feasible_capacity - res.dispatch.sum()), 1),
        "depot_stock_lower_bound_from_capacity_units": round(max(0.0, depot_supply - feasible_capacity), 1),
    }


def delay_impact(scn: Scenario, marginal: float) -> dict:
    """Plain-language reading of the marginal delay cost (model units only)."""
    return {
        "unmet_person_days_per_extra_hour": round(marginal, 1),
        "people_missing_a_full_day_of_food_per_extra_hour": round(marginal),
        "note": "One unmet person-day is one person without one day's food ration in the model. "
        "This is a simulated food gap, not a mortality or health-outcome estimate.",
    }


def impact_summary(scn: Scenario, results: dict[str, SimulationResult]) -> dict:
    """How much the optimizer changes the modelled food gap relative to each baseline policy."""
    days = scn.horizon / 24.0
    opt = results["optimized"]
    comparisons = []
    for ref in ("proportional", "greedy"):
        r = results[ref].total_unmet
        avoided = r - opt.total_unmet
        w_avoided = results[ref].weighted_unmet - opt.weighted_unmet
        comparisons.append(
            {
                "policy": "optimized",
                "reference_policy": ref,
                "unmet_person_days_avoided": round(avoided, 1),
                "pct_reduction": round(100.0 * avoided / r, 2) if r > 0 else 0.0,
                "equivalent_people_fully_fed_for_horizon": round(avoided / days),
                "weighted_unmet_person_days_avoided": round(w_avoided, 1),
            }
        )
    return {
        "horizon_days": days,
        "comparisons": comparisons,
        "note": f"Equivalence: X person-days avoided = X/{days:g} people receiving every daily ration for the whole "
        f"{days:g}-day horizon. Negative values mean the optimizer did worse. The optimizer minimises priority-weighted "
        "unmet need (new arrivals weigh 1.5x), so it can trade a small rise in the unweighted total for a larger fall "
        "in the weighted one. These are simulation outcomes under "
        "simulated logistics, not measured deliveries or lives saved.",
    }


def simulate_payload(
    scenario_id: str, delay_hours: int, policy: str, mode: str = DECISION_TIME, params: Params = BASELINE
) -> dict:
    key = params.key()
    scn = variant(scenario_id, key)
    res = run(scenario_id, policy, delay_hours, mode, key)
    marginal, convention = marginal_delay_cost(scenario_id, policy, delay_hours, mode, key)
    return {
        "scenario_id": scenario_id,
        "delay_hours": delay_hours,
        "policy": policy,
        "total_unmet_person_days": round(res.total_unmet, 1),
        "marginal_delay_cost_per_hour": round(marginal, 1),
        "demand_coverage_pct": round(res.coverage_pct, 2),
        "remaining_stock_units": round(float(res.depot_stock[-1]), 1),
        "horizon_hours": scn.horizon,
        "communities": community_metrics(scn, res),
        "information_mode": mode,
        "weighted_unmet_person_days": round(res.weighted_unmet, 1),
        "total_demand_person_days": round(res.total_demand, 1),
        "marginal_delay_convention": convention,
        "time_step_hours": 1,
        "scenario_start": scn.start_time.isoformat(),
        "diagnostics": diagnostics(scn, res),
        "status_thresholds": scn.thresholds,
        "data_type": scn.data_type,
        "effective_parameters": effective_parameters(scenario_id, params, delay_hours, policy),
        "delay_impact": delay_impact(scn, marginal),
    }


def compare_payload(
    scenario_id: str, delay_hours: int, mode: str = DECISION_TIME, params: Params = BASELINE
) -> dict:
    key = params.key()
    scn = variant(scenario_id, key)
    strategies = []
    results = {}
    for name in POLICIES:
        res = results[name] = run(scenario_id, name, delay_hours, mode, key)
        marginal, _ = marginal_delay_cost(scenario_id, name, delay_hours, mode, key)
        strategies.append(
            {
                "policy": name,
                "total_unmet_person_days": round(res.total_unmet, 1),
                "demand_coverage_pct": round(res.coverage_pct, 2),
                "weighted_unmet_person_days": round(res.weighted_unmet, 1),
                "marginal_delay_cost_per_hour": round(marginal, 1),
            }
        )
    bench = run(scenario_id, "optimized", delay_hours, PERFECT, key)
    return {
        "scenario_id": scenario_id,
        "delay_hours": delay_hours,
        "information_mode": mode,
        "strategies": strategies,
        "perfect_information_benchmark": {
            "label": "Hindsight lower bound: the LP given the realised demand. Not achievable in practice.",
            "total_unmet_person_days": round(bench.total_unmet, 1),
            "demand_coverage_pct": round(bench.coverage_pct, 2),
            "weighted_unmet_person_days": round(bench.weighted_unmet, 1),
        },
        "effective_parameters": effective_parameters(scenario_id, params, delay_hours, None),
        "impact_summary": impact_summary(scn, results),
    }


@lru_cache(maxsize=256)
def delay_curve(
    scenario_id: str, policy: str, mode: str = DECISION_TIME, params_key: tuple = BASELINE_KEY, step_hours: int = 1
) -> tuple[tuple[int, float, float], ...]:
    """(delay, unmet, coverage) for delays 0, step, 2*step, ... and always 72."""
    delays = sorted(set(range(0, MAX_DELAY_HOURS + 1, step_hours)) | {MAX_DELAY_HOURS})
    rows = []
    for d in delays:
        r = run(scenario_id, policy, d, mode, params_key)
        rows.append((d, r.total_unmet, r.coverage_pct))
    return tuple(rows)


# ---------------------------------------------------------------- Monte Carlo


def _next_open(open_mask: np.ndarray) -> np.ndarray:
    """next_open[i, h] = first hour >= h with open delivery window (H if none)."""
    n, H = open_mask.shape
    out = np.full((n, H + 1), H, dtype=int)
    for h in range(H - 1, -1, -1):
        out[:, h] = np.where(open_mask[:, h], h, out[:, h + 1])
    return out


def monte_carlo(
    scenario_id: str,
    delay_hours: int,
    policies: list[str],
    n_samples: int = 500,
    seed: int = 42,
    mode: str = DECISION_TIME,
    params: Params = BASELINE,
) -> dict:
    """Evaluate each policy's deterministic dispatch plan (open loop) under sampled uncertainty.

    Uncertainty sources (common random numbers across policies):
    * population: each group's realised trajectory times exp(sigma * Z), Z ~ N(0, 1)
      (median-unbiased; sigma per group from the scenario file);
    * transit: each (community, dispatch day) gets extra hours ~ Gamma(k, mean/k),
      rounded to whole hours. Late convoys wait for the next delivery window,
      and a convoy arriving after the horizon is not delivered.

    This evaluates plans under uncertainty. It is not robust or stochastic
    optimisation, because the plans were not optimised against these scenarios.
    """
    key = params.key()
    scn = variant(scenario_id, key)
    n, H = scn.n, scn.horizon
    ops = scn.operations
    rng = np.random.default_rng(seed)
    groups = list(scn.group_population)
    sigma = np.array([float(scn.groups[g].get("monte_carlo_sigma", 0.0)) for g in groups])
    z = rng.standard_normal((n_samples, len(groups)))
    group_mult = np.exp(z * sigma)
    gidx = np.array([groups.index(c.group) for c in scn.communities])
    mult = group_mult[:, gidx]  # (S, n)
    n_days = (H + 23) // 24
    k = float(ops.get("monte_carlo_transit_delay_shape", 2.0))
    mean = float(ops.get("monte_carlo_transit_delay_mean_hours", 0.0))
    extra = np.rint(rng.gamma(k, mean / k, size=(n_samples, n, n_days))).astype(int) if mean > 0 else np.zeros((n_samples, n, n_days), dtype=int)
    demand = scn.demand[None, :, :] * mult[:, :, None]
    next_open = _next_open(scn.arrival_open)
    sample_idx = np.arange(n_samples)

    results = []
    all_totals = {}
    for name in policies:
        det = run(scenario_id, name, delay_hours, mode, key)
        arrivals = np.zeros((n_samples, n, H))
        for i in range(n):
            for s in np.nonzero(det.dispatch[i] > 1e-9)[0]:
                arr = np.minimum(s + scn.transit[i] + extra[:, i, s // 24], H)
                arr = next_open[i, arr]
                ok = arr < H
                np.add.at(arrivals, (sample_idx[ok], i, arr[ok]), det.dispatch[i, s])
        init = np.broadcast_to(scn.initial_inventory, (n_samples, n))
        _, unmet = roll_inventory(init, arrivals, demand)
        per_comm_unmet = unmet.sum(axis=2)
        per_comm_dem = demand.sum(axis=2)
        totals = per_comm_unmet.sum(axis=1)
        weighted = (per_comm_unmet * scn.weights).sum(axis=1)
        status = snapshot_status(unmet, snapshot_hour(scn), int(scn.thresholds.get("warning_window_hours", WARNING_WINDOW_HOURS)), shortage_tolerance(scn))
        critical = status == 2
        worst = np.sort(totals)[-max(1, int(np.ceil(0.05 * n_samples))):]
        all_totals[name] = totals
        results.append(
            {
                "policy": name,
                "deterministic_unmet_person_days": round(det.total_unmet, 1),
                "mean_unmet_person_days": round(float(totals.mean()), 1),
                "std_unmet_person_days": round(float(totals.std(ddof=1)) if n_samples > 1 else 0.0, 1),
                "p5_unmet_person_days": round(float(np.percentile(totals, 5)), 1),
                "p10_unmet_person_days": round(float(np.percentile(totals, 10)), 1),
                "p90_unmet_person_days": round(float(np.percentile(totals, 90)), 1),
                "p50_unmet_person_days": round(float(np.percentile(totals, 50)), 1),
                "p95_unmet_person_days": round(float(np.percentile(totals, 95)), 1),
                "cvar95_unmet_person_days": round(float(worst.mean()), 1),
                "mean_weighted_unmet_person_days": round(float(weighted.mean()), 1),
                "mean_demand_coverage_pct": round(float(100 * (1 - totals / demand.sum(axis=(1, 2))).mean()), 2),
                "prob_any_community_critical": round(float(critical.any(axis=1).mean()), 4),
                "communities": [
                    {
                        "id": c.id,
                        "mean_unmet_person_days": round(float(per_comm_unmet[:, i].mean()), 1),
                        "p95_unmet_person_days": round(float(np.percentile(per_comm_unmet[:, i], 95)), 1),
                        "prob_critical": round(float(critical[:, i].mean()), 4),
                    }
                    for i, c in enumerate(scn.communities)
                ],
            }
        )
    # Chart-ready histogram with bins shared across policies so distributions overlay directly.
    edges = np.histogram_bin_edges(np.concatenate(list(all_totals.values())), bins=20)
    for r in results:
        counts, _ = np.histogram(all_totals[r["policy"]], bins=edges)
        r["histogram_counts"] = counts.tolist()
    return {
        "scenario_id": scenario_id,
        "delay_hours": delay_hours,
        "n_samples": n_samples,
        "seed": seed,
        "information_mode": mode,
        "method": "Open-loop evaluation of each policy's deterministic dispatch plan under sampled population "
        "and transit-delay uncertainty, with common random numbers across policies. This is not robust optimisation.",
        "assumptions": {
            "population_sigma_by_group": {g: float(s) for g, s in zip(groups, sigma)},
            "transit_delay_mean_hours": mean,
            "transit_delay_gamma_shape": k,
        },
        "histogram_bin_edges": [round(float(e), 1) for e in edges],
        "interval_note": "Percentiles describe the spread of simulated outcomes under the assumed distributions. "
        "They are not calibrated confidence intervals.",
        "scope": "Uncertainty is evaluated at the selected delay and parameters only, not across the whole delay curve.",
        "effective_parameters": effective_parameters(scenario_id, params, delay_hours, None),
        "results": results,
    }
