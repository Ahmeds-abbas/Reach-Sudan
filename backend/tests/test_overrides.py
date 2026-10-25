"""Stage 1: customisable operational parameters (food supply, demand, transport capacity, delay)."""

import os

import numpy as np
import pytest

os.environ["WARM_CACHE"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app.data_loader import get_scenario  # noqa: E402
from app.evaluation import POLICIES, compare_payload, run  # noqa: E402
from app.forecasting import DECISION_TIME, PERFECT  # noqa: E402
from app.main import app  # noqa: E402
from app.scenario_params import BASELINE_KEY, Params, baseline_food_supply_units, resolve, variant  # noqa: E402
from tests.test_simulation import check_invariants  # noqa: E402

SID = "tawila_2025"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def sim(client, **body):
    body = {"scenario_id": SID, "delay_hours": 24, "policy": "optimized", **body}
    return client.post("/api/simulate", json=body)


@pytest.mark.parametrize("policy", list(POLICIES))
@pytest.mark.parametrize("params", [Params(0.5, 1, 1), Params(1, 1.3, 1), Params(1, 1, 0.6), Params(0.8, 1.2, 0.7)])
def test_invariants_hold_under_overrides(policy, params):
    scn = variant(SID, params.key())
    res = run(SID, policy, 24, DECISION_TIME, params.key())
    check_invariants(scn, res)


@pytest.mark.parametrize("policy", list(POLICIES))
def test_reduced_supply_limits_dispatch(policy):
    base_supply = baseline_food_supply_units(get_scenario(SID))
    for m in (0.25, 0.5):
        res = run(SID, policy, 0, DECISION_TIME, Params(m, 1, 1).key())
        assert res.dispatch.sum() <= m * base_supply + 1e-6
        assert (res.depot_stock >= -1e-6).all()


def test_zero_absolute_supply_dispatches_nothing():
    scn = get_scenario(SID)
    params = resolve(scn, {"food_supply_units": 0})
    res = run(SID, "greedy", 0, DECISION_TIME, params.key())
    assert res.dispatch.sum() == 0


def test_absolute_supply_converts_to_multiplier():
    scn = get_scenario(SID)
    base = baseline_food_supply_units(scn)
    p = resolve(scn, {"food_supply_units": base / 2})
    assert p.food_supply_multiplier == pytest.approx(0.5)
    v = variant(SID, p.key())
    assert v.depot_initial_stock + v.depot_inflow.sum() == pytest.approx(base / 2)


def test_demand_multiplier_scales_requirement_without_touching_history():
    base = get_scenario(SID)
    original_obs = [o.value for o in base.observations]
    v = variant(SID, Params(1, 1.2, 1).key())
    assert v.demand.sum() == pytest.approx(1.2 * base.demand.sum())
    assert [o.value for o in base.observations] == original_obs  # history untouched
    assert v.observations[3].value == pytest.approx(1.2 * base.observations[3].value)
    assert v is not base and v.forecast_cache is not base.forecast_cache


@pytest.mark.parametrize("policy", list(POLICIES))
def test_reduced_capacity_never_exceeded(policy):
    base = get_scenario(SID)
    res = run(SID, policy, 0, DECISION_TIME, Params(1, 1, 0.5).key())
    hourly = res.dispatch.sum(axis=0)
    assert (hourly <= 0.5 * base.capacity + 1e-6).all()
    assert (hourly >= 0.5 * base.capacity * 0.999).any()  # the new limit actually binds


@pytest.mark.parametrize("delay", [0, 13, 36, 72])
def test_delay_respected_with_overrides(delay):
    for policy in POLICIES:
        res = run(SID, policy, delay, DECISION_TIME, Params(0.8, 1.2, 0.7).key())
        assert res.dispatch[:, :delay].sum() == 0


def test_all_policies_share_identical_assumptions():
    key = Params(0.8, 1.2, 0.7).key()
    scn = variant(SID, key)
    results = [run(SID, p, 24, DECISION_TIME, key) for p in POLICIES]
    for r in results:
        np.testing.assert_array_equal(r.demand, scn.demand)
        assert r.dispatch.sum() <= scn.depot_initial_stock + scn.depot_inflow.sum() + 1e-6
        assert (r.dispatch.sum(axis=0) <= scn.capacity + 1e-6).all()


@pytest.mark.parametrize("params", [Params(0.5, 1, 1), Params(1, 1.2, 1), Params(1, 1, 0.7)])
def test_perfect_information_optimum_beats_baselines_under_overrides(params):
    key = params.key()
    lp = run(SID, "optimized", 24, PERFECT, key).weighted_unmet
    for p in ("proportional", "greedy"):
        assert lp <= run(SID, p, 24, PERFECT, key).weighted_unmet * (1 + 1e-4) + 1e-6


def test_perfect_information_optimum_monotone_in_resources():
    """Less capacity or less food shrinks the LP's feasible set, so its optimum cannot improve."""
    w = lambda p: run(SID, "optimized", 24, PERFECT, p.key()).weighted_unmet  # noqa: E731
    assert w(Params(1, 1, 0.7)) >= w(Params()) * (1 - 1e-4)
    assert w(Params(0.5, 1, 1)) >= w(Params()) * (1 - 1e-4)


# ------------------------------------------------------------------ API level


def test_default_requests_unchanged(client):
    plain = sim(client).json()
    ones = sim(client, overrides={"food_supply_multiplier": 1, "demand_multiplier": 1, "transport_capacity_multiplier": 1}).json()
    empty = sim(client, overrides={}).json()
    assert plain["total_unmet_person_days"] == ones["total_unmet_person_days"] == empty["total_unmet_person_days"]
    assert plain["total_unmet_person_days"] == pytest.approx(run(SID, "optimized", 24).total_unmet, abs=0.1)
    assert plain["effective_parameters"]["is_baseline"] is True


def test_effective_parameters_echoed(client):
    b = sim(client, overrides={"food_supply_multiplier": 0.8, "demand_multiplier": 1.2, "transport_capacity_multiplier": 0.7}).json()
    ep = b["effective_parameters"]
    assert ep["is_baseline"] is False
    assert ep["food_supply_multiplier"] == 0.8 and ep["demand_multiplier"] == 1.2 and ep["transport_capacity_multiplier"] == 0.7
    assert ep["food_supply_units"] == pytest.approx(0.8 * ep["baseline_food_supply_units"], rel=1e-6)
    assert ep["transport_capacity_units_per_day"] == pytest.approx(0.7 * ep["baseline_transport_capacity_units_per_day"], rel=1e-6)
    assert ep["delay_hours"] == 24 and ep["policy"] == "optimized"
    assert len(ep["notes"]) == 4
    assert any("Hypothetical planning prior" in note and "240,000" in note for note in ep["notes"])


def test_custom_results_not_baseline_cache(client):
    base = sim(client).json()["total_unmet_person_days"]
    custom = sim(client, overrides={"transport_capacity_multiplier": 0.5}).json()["total_unmet_person_days"]
    again = sim(client).json()["total_unmet_person_days"]
    assert custom > base
    assert again == base


def test_repeatable(client):
    body = {"overrides": {"food_supply_units": 3_000_000, "demand_multiplier": 1.1}}
    a, b = sim(client, **body).json(), sim(client, **body).json()
    assert a == b


@pytest.mark.parametrize(
    "overrides",
    [
        {"food_supply_multiplier": 0.1},
        {"demand_multiplier": 3},
        {"transport_capacity_multiplier": -1},
        {"food_supply_multiplier": 1.0, "food_supply_units": 100},
        {"food_supply_units": 1e8},  # above 2x baseline
        {"trucks": 5},  # unknown field
    ],
)
def test_invalid_overrides_rejected(client, overrides):
    r = sim(client, overrides=overrides)
    assert r.status_code == 422
    assert r.json()["detail"]


@pytest.mark.parametrize("path", ["/api/compare", "/api/explain", "/api/montecarlo"])
def test_overrides_accepted_by_other_endpoints(client, path):
    body = {"scenario_id": SID, "delay_hours": 24, "overrides": {"transport_capacity_multiplier": 0.7}}
    if path == "/api/explain":
        body["policy"] = "optimized"
    if path == "/api/montecarlo":
        body.update(n_samples=30, seed=3)
    r = client.post(path, json=body)
    assert r.status_code == 200
    assert r.json().get("effective_parameters", r.json().get("grounding", {}).get("effective_parameters")) is not None


def test_compare_with_overrides_and_impact(client):
    b = client.post("/api/compare", json={"scenario_id": SID, "delay_hours": 24, "overrides": {"demand_multiplier": 1.2}}).json()
    assert b["effective_parameters"]["demand_multiplier"] == 1.2
    imp = {c["reference_policy"]: c for c in b["impact_summary"]["comparisons"]}
    by = {s["policy"]: s for s in b["strategies"]}
    assert imp["proportional"]["unmet_person_days_avoided"] == pytest.approx(
        by["proportional"]["total_unmet_person_days"] - by["optimized"]["total_unmet_person_days"], abs=0.2
    )
    assert "not measured" in b["impact_summary"]["note"]


def test_delay_curve_post(client):
    r = client.post("/api/delay-curve", json={"scenario_id": SID, "policy": "greedy", "step_hours": 12, "overrides": {"transport_capacity_multiplier": 0.8}})
    pts = r.json()["points"]
    assert [p["delay_hours"] for p in pts] == [0, 12, 24, 36, 48, 60, 72]
    assert r.json()["effective_parameters"]["transport_capacity_multiplier"] == 0.8
    legacy = client.get("/api/delay-curve", params={"scenario_id": "example_hypothetical", "policy": "greedy"}).json()
    assert len(legacy["points"]) == 73


def test_montecarlo_percentiles_and_histogram(client):
    b = client.post("/api/montecarlo", json={"scenario_id": SID, "delay_hours": 24, "n_samples": 50, "seed": 9, "overrides": {"food_supply_multiplier": 0.9}}).json()
    edges = b["histogram_bin_edges"]
    for r in b["results"]:
        assert r["p10_unmet_person_days"] <= r["p50_unmet_person_days"] <= r["p90_unmet_person_days"]
        assert sum(r["histogram_counts"]) == 50 and len(r["histogram_counts"]) == len(edges) - 1
    assert b["seed"] == 9 and "not calibrated" in b["interval_note"]
