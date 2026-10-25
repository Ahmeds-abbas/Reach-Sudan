import numpy as np
import pytest

from app.allocation import OptimizedPolicy
from app.baselines import GreedyUrgencyPolicy, ProportionalPolicy, water_fill
from app.data_loader import get_scenario
from app.evaluation import marginal_delay_cost, monte_carlo, run
from app.forecasting import available_observations, forecast_population
from app.simulation import dispatch_mask, simulate

POLICIES = [ProportionalPolicy, GreedyUrgencyPolicy, OptimizedPolicy]


def check_invariants(scn, res):
    # Inventory balance: I_t = I_{t-1} + x_t - d_t + u_t
    prev = np.concatenate([scn.initial_inventory[:, None], res.inventory[:, :-1]], axis=1)
    np.testing.assert_allclose(res.inventory, prev + res.arrivals - res.demand + res.unmet, atol=1e-6)
    assert (res.inventory >= -1e-9).all()
    assert (res.unmet >= -1e-9).all()
    assert (res.dispatch >= 0).all()
    # Unmet demand only when the community has no stock left
    assert not ((res.unmet > 1e-6) & (res.inventory > 1e-6)).any()
    # Capacity and supply
    assert (res.dispatch.sum(axis=0) <= scn.capacity + 1e-6).all()
    assert res.dispatch.sum() <= scn.depot_initial_stock + scn.depot_inflow.sum() + 1e-6
    # Food conservation: everything dispatched either arrived or is in transit past H (never, by mask)
    np.testing.assert_allclose(res.arrivals.sum(), res.dispatch.sum(), rtol=1e-9, atol=1e-6)


@pytest.mark.parametrize("policy", POLICIES)
@pytest.mark.parametrize("delay", [0, 7, 30])
def test_invariants_synthetic(scenario_factory, policy, delay):
    scn = scenario_factory([10, 20, 5], transit=(2, 5, 9), weights=[1, 2, 1], initial_days=[0.2, 0.0, 1.0],
                           depot=600, inflow_per_day=240, capacity_per_day=480, windows=[None, (6, 18), None])
    res = simulate(scn, policy(), delay, "perfect_information")
    check_invariants(scn, res)
    assert res.clipped_hours == 0
    # No dispatch before the delay
    assert res.dispatch[:, :delay].sum() == 0


@pytest.mark.parametrize("policy", ["proportional", "greedy", "optimized"])
def test_invariants_historical(policy):
    scn = get_scenario("tawila_2025")
    res = run("tawila_2025", policy, 24)
    check_invariants(scn, res)


@pytest.mark.parametrize("policy", POLICIES)
def test_zero_supply(scenario_factory, policy):
    scn = scenario_factory([10, 10], depot=0.0)
    res = simulate(scn, policy(), 0, "perfect_information")
    assert res.dispatch.sum() == 0
    np.testing.assert_allclose(res.total_unmet, scn.demand.sum())
    assert res.coverage_pct == pytest.approx(0.0)


@pytest.mark.parametrize("policy", POLICIES)
def test_zero_demand(scenario_factory, policy):
    scn = scenario_factory([0, 0], depot=500)
    res = simulate(scn, policy(), 0, "perfect_information")
    assert res.total_unmet == 0
    assert res.coverage_pct == 100.0
    assert res.dispatch.sum() == pytest.approx(0.0, abs=1e-6)


def test_delivery_delay_shifts_arrivals(scenario_factory):
    scn = scenario_factory([10], transit=(5,), depot=1e6)
    res = simulate(scn, GreedyUrgencyPolicy(), 3, "perfect_information")
    first_dispatch = np.nonzero(res.dispatch[0])[0][0]
    first_arrival = np.nonzero(res.arrivals[0])[0][0]
    assert first_dispatch == 3
    assert first_arrival == 3 + 5
    # Hours 0..7 have no food (no initial stock): unmet = 8 hours * 10 units
    assert res.unmet[0, :8].sum() == pytest.approx(80.0)
    assert res.unmet[0, 8:].sum() == pytest.approx(0.0)


def test_delivery_windows_respected(scenario_factory):
    scn = scenario_factory([10], transit=(3,), depot=1e6, windows=[(6, 18)])
    res = simulate(scn, ProportionalPolicy(), 0, "perfect_information")
    arrived = np.nonzero(res.arrivals[0] > 0)[0]
    assert arrived.size and all(6 <= h % 24 < 18 for h in arrived)


def test_shortage_community(scenario_factory):
    # Capacity 2 units/h vs demand 10/h: a shortage is unavoidable
    scn = scenario_factory([10], depot=1e6, capacity_per_day=48)
    res = simulate(scn, OptimizedPolicy(), 0, "perfect_information")
    assert res.total_unmet > 0
    assert res.dispatch.sum(axis=0).max() <= 2 + 1e-9


def test_proportional_consistency(scenario_factory):
    # Identical communities get identical allocations; double demand gets double the share while capacity binds
    scn = scenario_factory([10, 10, 20], depot=1e6, capacity_per_day=24 * 8)
    res = simulate(scn, ProportionalPolicy(), 0, "perfect_information")
    np.testing.assert_allclose(res.dispatch[0], res.dispatch[1])
    t = 0
    assert res.dispatch[2, t] == pytest.approx(2 * res.dispatch[0, t])
    assert res.dispatch[:, t].sum() == pytest.approx(8)


def test_water_fill_caps_and_redistributes():
    alloc = water_fill(100, np.array([10.0, 1000, 1000]), np.array([1.0, 1, 2]), np.array([True, True, True]))
    assert alloc[0] == pytest.approx(10)
    assert alloc.sum() == pytest.approx(100)
    assert alloc[2] == pytest.approx(2 * alloc[1])


def test_greedy_prioritises_earliest_shortage(scenario_factory):
    # c1 has no stock (shortage now), c0 has 2 days of stock; capacity only serves one at a time
    scn = scenario_factory([10, 10], initial_days=[2.0, 0.0], depot=1e6, capacity_per_day=24 * 10)
    res = simulate(scn, GreedyUrgencyPolicy(), 0, "perfect_information")
    assert res.dispatch[1, 0] == pytest.approx(10)
    assert res.dispatch[0, 0] == 0


def test_greedy_tie_break_deterministic(scenario_factory):
    scn = scenario_factory([10, 10], weights=[1.0, 2.0], depot=1e6, capacity_per_day=24 * 10)
    r1 = simulate(scn, GreedyUrgencyPolicy(), 0, "perfect_information")
    r2 = simulate(scn, GreedyUrgencyPolicy(), 0, "perfect_information")
    np.testing.assert_array_equal(r1.dispatch, r2.dispatch)
    assert r1.dispatch[1, 0] > 0 and r1.dispatch[0, 0] == 0  # higher weight wins the tie


def test_dispatch_mask(scenario_factory):
    scn = scenario_factory([1, 1], horizon=30, transit=(4, 10), windows=[None, (6, 18)])
    m = dispatch_mask(scn, 5)
    assert not m[:, :5].any()
    assert not m[0, 26:].any() and m[0, 25]
    assert all(6 <= (s + 10) % 24 < 18 for s in np.nonzero(m[1])[0])


def test_delay_changes_outcome_historical():
    base = run("tawila_2025", "optimized", 0).total_unmet
    late = run("tawila_2025", "optimized", 72).total_unmet
    assert late > base


def test_marginal_cost_conventions():
    m0, conv0 = marginal_delay_cost("tawila_2025", "greedy", 10)
    assert conv0 == "forward"
    assert m0 == pytest.approx(run("tawila_2025", "greedy", 11).total_unmet - run("tawila_2025", "greedy", 10).total_unmet)
    m72, conv72 = marginal_delay_cost("tawila_2025", "greedy", 72)
    assert conv72 == "backward"
    assert m72 == pytest.approx(run("tawila_2025", "greedy", 72).total_unmet - run("tawila_2025", "greedy", 71).total_unmet)


def test_no_hindsight_leakage():
    scn = get_scenario("tawila_2025")
    for t in (0, 30, 60, 200):
        for g in scn.group_population:
            assert all(o.available_hour <= t for o in available_observations(scn, g, t))
    # The 17 April DTM count only becomes usable at hour 48: forecasts before then cannot depend on it
    f0 = forecast_population(scn, 0)
    f47 = forecast_population(scn, 47)
    f48 = forecast_population(scn, 48)
    assert not np.allclose(f47, f48)
    assert not np.allclose(f0, scn.population)


def test_lower_bounds_respected_by_interpolation():
    scn = get_scenario("tawila_2025")
    for o in scn.observations:
        if o.value_type == "lower_bound" and 0 <= o.hour < scn.horizon:
            assert scn.group_population[o.group][int(o.hour)] >= o.value


def test_monte_carlo_reproducible():
    a = monte_carlo("example_hypothetical", 12, ["greedy", "optimized"], n_samples=50, seed=7)
    b = monte_carlo("example_hypothetical", 12, ["greedy", "optimized"], n_samples=50, seed=7)
    c = monte_carlo("example_hypothetical", 12, ["greedy", "optimized"], n_samples=50, seed=8)
    assert a == b
    assert a["results"][0]["mean_unmet_person_days"] != c["results"][0]["mean_unmet_person_days"]
    for r in a["results"]:
        assert r["p5_unmet_person_days"] <= r["p50_unmet_person_days"] <= r["p95_unmet_person_days"] <= r["cvar95_unmet_person_days"] + 1e-6


def test_snapshot_status_rules():
    from app.evaluation import snapshot_status

    def status_for(hours):
        u = np.zeros(168)
        u[list(hours)] = 1.0
        return int(snapshot_status(u, 72, 24, 1e-6))

    assert status_for([]) == 0  # adequate
    assert status_for([10, 50]) == 0  # recovered before the snapshot: adequate, cumulative unmet kept elsewhere
    assert status_for([72]) == 2  # critical: unmet in [72, 73)
    assert status_for([73]) == 1 and status_for([96]) == 1  # warning window is hours 73..96
    assert status_for([97]) == 0
    u = np.zeros(168)
    u[72] = 1e-9  # numerical noise below tolerance
    assert int(snapshot_status(u, 72, 24, 1e-6)) == 0


def test_arrival_before_consumption(scenario_factory):
    # No initial stock; a delivery arriving at hour 5 must feed hour 5 itself.
    scn = scenario_factory([10], transit=(5,), depot=1e6)
    res = simulate(scn, GreedyUrgencyPolicy(), 0, "perfect_information")
    assert res.arrivals[0, 5] > 0
    assert res.unmet[0, 5] == pytest.approx(0.0)
    assert res.unmet[0, :5].sum() == pytest.approx(50.0)


def test_observation_sources_registered():
    import json

    from app.data_loader import DATA_DIR

    registry = json.loads((DATA_DIR / "raw" / "sources.json").read_text())["sources"]
    scn = get_scenario("tawila_2025")
    assert scn.observations
    for o in scn.observations:
        assert o.source_id in registry, o.id
        assert o.verification_status
        assert o.checked_against


def test_cumulative_reports_not_summed():
    """Cumulative DTM/MSF reports are interpolated as stock levels, never added together as new arrivals."""
    scn = get_scenario("tawila_2025")
    for g, series in scn.group_population.items():
        points = [o.value for o in scn.observations if o.group == g and o.value_type != "lower_bound"]
        assert series.max() <= max(points) + 1e-6
    # The model assumes disjoint groups; this arithmetic does NOT verify historical person-level deduplication.
    new = scn.group_population["tawila_new_arrivals"]
    total = sum(scn.population[i] for i, c in enumerate(scn.communities) if c.group == "tawila_new_arrivals")
    np.testing.assert_allclose(total, new)
