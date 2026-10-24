import numpy as np
import pytest

from app.allocation import OptimizedPolicy, solve_allocation_lp
from app.baselines import GreedyUrgencyPolicy, ProportionalPolicy
from app.evaluation import POLICIES, compare_payload, run
from app.simulation import dispatch_mask, simulate


def _scn(factory):
    return factory([10, 20, 5], transit=(2, 5, 9), weights=[1, 2, 1.5], initial_days=[0.3, 0.0, 1.0],
                   depot=900, inflow_per_day=200, capacity_per_day=500, windows=[None, (6, 18), None], horizon=72)


def test_lp_feasible_and_respects_constraints(scenario_factory):
    scn = _scn(scenario_factory)
    mask = dispatch_mask(scn, 5)
    inv0 = np.maximum(scn.initial_inventory - scn.demand[:, 0], 0)
    res = solve_allocation_lp(scn, 0, inv0, np.zeros((3, 72)), scn.depot_initial_stock + scn.depot_inflow[0], scn.demand, mask)
    assert res.status == 0
    assert (res.plan >= 0).all()
    assert not res.plan[~mask].any()
    assert (res.plan.sum(axis=0) <= scn.capacity + 1e-6).all()
    cum_disp = np.cumsum(res.plan.sum(axis=0))
    cum_supply = scn.depot_initial_stock + np.cumsum(scn.depot_inflow)
    assert (cum_disp <= cum_supply + 1e-6).all()


def test_lp_objective_matches_simulation(scenario_factory):
    """With perfect information, the simulated weighted unmet of the LP plan equals the LP optimum."""
    scn = _scn(scenario_factory)
    mask = dispatch_mask(scn, 0)
    inv0 = np.maximum(scn.initial_inventory - scn.demand[:, 0], 0)
    lp = solve_allocation_lp(scn, 0, inv0, np.zeros((3, 72)), scn.depot_initial_stock + scn.depot_inflow[0], scn.demand, mask)
    sim = simulate(scn, OptimizedPolicy(replan_interval=10_000), 0, "perfect_information")
    hour0 = (np.maximum(scn.demand[:, 0] - scn.initial_inventory, 0) * scn.weights).sum()
    assert sim.weighted_unmet == pytest.approx(lp.objective + hour0, rel=1e-4, abs=1e-3)


@pytest.mark.parametrize("delay", [0, 6, 20])
def test_lp_weighted_optimal_vs_baselines(scenario_factory, delay):
    """Optimality is checked only on the LP's own objective (weighted unmet) with perfect information."""
    scn = _scn(scenario_factory)
    opt = simulate(scn, OptimizedPolicy(), delay, "perfect_information").weighted_unmet
    for P in (ProportionalPolicy, GreedyUrgencyPolicy):
        other = simulate(scn, P(), delay, "perfect_information").weighted_unmet
        assert opt <= other * (1 + 1e-4) + 1e-6


def test_perfect_information_delay_monotone():
    """Delaying shrinks the feasible set, so the perfect-information optimum cannot improve."""
    vals = [run("example_hypothetical", "optimized", d, "perfect_information").weighted_unmet for d in range(0, 73, 12)]
    assert all(b >= a * (1 - 1e-4) - 1e-6 for a, b in zip(vals, vals[1:]))


def test_equal_policy_conditions():
    """Every policy faces the same demand, supply, capacity and initial stock."""
    results = [run("tawila_2025", p, 24) for p in POLICIES]
    for r in results[1:]:
        np.testing.assert_array_equal(r.demand, results[0].demand)
        assert r.delay_hours == results[0].delay_hours
    payload = compare_payload("tawila_2025", 24)
    assert [s["policy"] for s in payload["strategies"]] == ["proportional", "greedy", "optimized"]
    bench = payload["perfect_information_benchmark"]["weighted_unmet_person_days"]
    assert all(bench <= s["weighted_unmet_person_days"] * (1 + 1e-4) + 1e-6 for s in payload["strategies"])
