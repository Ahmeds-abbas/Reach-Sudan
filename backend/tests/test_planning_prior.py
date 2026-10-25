"""Hypothetical priors fill missing information, never invent reports or force aid."""

import dataclasses
import json

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.data_loader import DATA_DIR, _validate, get_scenario
from app.baselines import projected_need
from app.evaluation import POLICIES, community_metrics, diagnostics, run
from app.forecasting import forecast_demand, forecast_information, forecast_population
from app.main import app
from app.scenario_params import Params, effective_parameters, variant
from app.simulation import DecisionState, dispatch_mask, simulate

SID = "tawila_2025"
GROUP = "tawila_existing_idps"


def with_prior(scn, population):
    return dataclasses.replace(scn, groups={
        group: {**config, "planning_prior": {
            "population": population, "classification": "hypothetical_planning_assumption",
            "rationale": "Explicit synthetic unit-test planning assumption, not an observation.",
        }} for group, config in scn.groups.items()
    }, forecast={"method": "damped_trend"}, forecast_cache={})


def test_missing_report_uses_separate_prior_without_hindsight():
    scn = get_scenario(SID)
    assert not [o for o in scn.observations if o.group == GROUP and o.available_hour <= 167]
    for t in (0, 48, 68, 72, 167):
        np.testing.assert_array_equal(forecast_population(scn, t)[0], 200000)
        np.testing.assert_allclose(forecast_demand(scn, t)[0], 200000 / 24)
        info = forecast_information(scn, t)[GROUP]
        assert info["basis"] == "hypothetical_planning_prior" and info["observation_ids"] == []
    # Perturb both unavailable evidence AND realised scoring demand. Neither
    # can alter the population prior available to planners.
    changed = dataclasses.replace(scn, observations=[
        dataclasses.replace(o, value=o.value * 3) if o.group == GROUP else o for o in scn.observations
    ], population=scn.population * 7, demand=scn.demand * 7, forecast_cache={})
    np.testing.assert_array_equal(forecast_population(scn, 68), forecast_population(changed, 68))
    assert forecast_population(scn, 68, "perfect_information")[0, 0] == 238084


@pytest.mark.parametrize("population", [0, 120000, 350000])
def test_eligible_report_replaces_not_adds_to_prior(population):
    scn = get_scenario(SID)
    report = next(o for o in scn.observations if o.group == GROUP)
    report = dataclasses.replace(report, id="synthetic_current_report", hour=12, available_hour=24, value=population)
    changed = dataclasses.replace(scn, observations=[report], forecast_cache={})
    np.testing.assert_array_equal(forecast_population(changed, 23)[0], 200000)
    np.testing.assert_array_equal(forecast_population(changed, 24)[0], population)
    info = forecast_information(changed, 24)[GROUP]
    assert info["basis"] == "eligible_reports" and info["observation_ids"] == [report.id]
    assert "population" not in info  # does not claim a still-active prior


@pytest.mark.parametrize("multiplier", [0.25, 0.5, 1.0, 2.0, 0.5])
def test_prior_scales_once_with_demand_and_never_mutates_baseline(multiplier):
    scn = variant(SID, Params(demand_multiplier=multiplier, information_lead_hours=72).key())
    np.testing.assert_array_equal(forecast_population(scn, 68)[0], 200000 * multiplier)
    assert get_scenario(SID).groups[GROUP]["planning_prior"]["population"] == 200000
    assert any(f"{200000 * multiplier:,.0f}" in note for note in scn.validation_warnings)
    assert forecast_information(scn, 68)[GROUP]["observation_ids"] == []


@pytest.mark.parametrize("policy", list(POLICIES))
def test_every_strategy_considers_a_prior_without_any_reports(scenario_factory, policy):
    scn = with_prior(scenario_factory([10], depot=1000), 10)
    result = simulate(scn, POLICIES[policy](), 0, "decision_time")
    assert result.arrivals.sum() > 0
    assert result.unmet.sum() < scn.demand.sum()


@pytest.mark.parametrize("policy", list(POLICIES))
@pytest.mark.parametrize("constraint", ["no_stock", "no_capacity", "closed_windows", "too_late"])
def test_prior_cannot_force_shipments_past_operational_constraints(scenario_factory, policy, constraint):
    scn = with_prior(scenario_factory([10], depot=1000), 10)
    if constraint == "no_stock":
        scn.depot_initial_stock = 0
    elif constraint == "no_capacity":
        scn.capacity = np.zeros(scn.horizon)
    elif constraint == "closed_windows":
        scn.arrival_open = np.zeros_like(scn.arrival_open)
    else:
        scn.communities = [dataclasses.replace(c, transit_hours=scn.horizon) for c in scn.communities]
    result = simulate(scn, POLICIES[policy](), 0, "decision_time")
    assert result.dispatch.sum() == 0
    assert result.unmet.sum() == pytest.approx(scn.demand.sum())


@pytest.mark.parametrize("policy", list(POLICIES))
def test_genuinely_empty_group_is_not_given_invented_demand(scenario_factory, policy):
    scn = with_prior(scenario_factory([0]), 0)
    result = simulate(scn, POLICIES[policy](), 0, "decision_time")
    assert not forecast_population(scn, 0).any()
    assert result.unmet.sum() == 0 and result.dispatch.sum() == 0
    # An unknown group without a prior is explicitly labelled unknown, not empty.
    unknown = dataclasses.replace(scn, groups={"g0": {}}, forecast_cache={})
    assert forecast_information(unknown, 0)["g0"]["basis"] == "unknown"


@pytest.mark.parametrize("bad", [-1, float("nan"), float("inf"), True, "200000"])
def test_invalid_prior_rejected(scenario_factory, bad):
    with pytest.raises(ValueError, match="planning prior population"):
        _validate(with_prior(scenario_factory([10]), bad))


def test_unlabelled_prior_rejected(scenario_factory):
    scn = with_prior(scenario_factory([10]), 10)
    scn.groups["g0"]["planning_prior"]["classification"] = "historical_observation"
    with pytest.raises(ValueError, match="hypothetical classification"):
        _validate(scn)


@pytest.mark.parametrize("policy,first,allocation,unmet,total", [
    ("proportional", 72, 924466.0, 265954.0, 963161.9),
    ("greedy", 84, 782062.2, 408357.8, 1036692.3),
    ("optimized", 72, 746358.1, 444061.9, 1013306.7),
])
def test_68_hour_regression_and_remaining_stock_constraints(policy, first, allocation, unmet, total):
    scn = get_scenario(SID)
    result = run(SID, policy, 68)
    community = community_metrics(scn, result)[0]
    assert community["arrival_hour"] == first
    assert community["allocated_units"] == pytest.approx(allocation, abs=0.051)
    assert community["unmet_person_days"] == pytest.approx(unmet, abs=0.051)
    assert result.total_unmet == pytest.approx(total, abs=0.051)
    diag = diagnostics(scn, result)
    assert diag["deliverable_dispatch_hours"] == 96
    assert diag["dispatch_capacity_before_arrival_deadlines_units"] == 1920000
    assert diag["depot_stock_lower_bound_from_capacity_units"] == 2680000
    assert result.depot_stock[-1] >= 2680000  # remaining stock cannot all be delivered


def test_api_and_briefing_expose_assumed_prior_without_rewriting_observations():
    with TestClient(app) as client:
        simulation = client.post("/api/simulate", json={"scenario_id": SID, "delay_hours": 68, "policy": "proportional"})
        assert simulation.status_code == 200
        body = simulation.json()
        assert any("Hypothetical planning prior" in note for note in body["effective_parameters"]["notes"])
        info = body["diagnostics"]["forecast_information_at_first_decision"][GROUP]
        assert info["population"] == 200000 and info["observation_ids"] == []
        assert body["communities"][0]["arrival_hour"] == 72
        provenance = client.get(f"/api/scenarios/{SID}/provenance").json()
        assert provenance["groups"][GROUP]["planning_prior"]["classification"] == "hypothetical_planning_assumption"
        historical = next(o for o in provenance["observations"] if o["id"] == "dtm_2025_03_tawila")
        assert historical["value"] == 238084 and historical["available_to_planners_from_hour"] == 4728
        briefing = client.post("/api/briefing", json={"scenario_id": SID, "delay_hours": 68,
                               "policy": "proportional", "include_uncertainty": False}).json()
        assert "Hypothetical planning prior" in briefing["markdown"]
        assert "200,000" in briefing["markdown"]
        assert briefing["results"]["total_unmet_person_days"] == body["total_unmet_person_days"]


def test_review_fixture_matches_before_after_and_sensitivity_runs():
    fixture = json.loads((DATA_DIR / "processed/tawila_2025_planning_prior_review.json").read_text(encoding="utf-8"))
    scn = get_scenario(SID)
    old = dataclasses.replace(scn, groups={
        group: {k: v for k, v in config.items() if k != "planning_prior"}
        for group, config in scn.groups.items()
    }, forecast_cache={})

    def check(result, expected):
        community = community_metrics(scn, result)[0]
        assert community["arrival_hour"] == expected["first_delivery_hour"]
        assert community["allocated_units"] == pytest.approx(expected["allocated_rations"], abs=0.051)
        assert community["unmet_person_days"] == pytest.approx(expected["existing_unmet_person_days"], abs=0.051)
        assert result.total_unmet == pytest.approx(expected["total_unmet_person_days"], abs=0.051)
        assert result.weighted_unmet == pytest.approx(expected["weighted_unmet_person_days"], abs=0.051)
        assert result.depot_stock[-1] == pytest.approx(expected["remaining_depot_stock"], abs=0.051)

    for case in fixture["cases"]:
        policy, delay = case["policy"], case["delay_hours"]
        check(simulate(old, POLICIES[policy](), delay, "decision_time"), case["before"])
        check(run(SID, policy, delay), case["after"])
    for case in fixture["sensitivity"]:
        groups = {group: dict(config) for group, config in scn.groups.items()}
        groups[GROUP]["planning_prior"] = {**groups[GROUP]["planning_prior"], "population": case["prior_population"]}
        sensitivity = dataclasses.replace(scn, groups=groups, forecast_cache={})
        check(simulate(sensitivity, POLICIES[case["policy"]](), case["delay_hours"], "decision_time"), case)


def test_68_hour_unused_capacity_is_capped_by_eligible_forecast_need_not_food():
    scn = get_scenario(SID)
    result = run(SID, "proportional", 68)
    mask = dispatch_mask(scn, 68)
    unused_hours = []
    for t in range(68, scn.horizon):
        sent = float(result.dispatch[:, t].sum())
        if not mask[:, t].any() or sent >= scn.capacity[t] - 1e-6:
            continue
        pipeline = result.arrivals.copy()
        for i, transit in enumerate(scn.transit):
            pipeline[i, t + transit:] = 0  # only shipments already sent BEFORE this decision
        state = DecisionState(scn, t, 68, "decision_time", result.inventory[:, t], pipeline,
                              float(result.depot_stock[t] + sent), float(scn.capacity[t]), mask)
        need, _, _ = projected_need(state, 48)
        assert state.budget == 20000  # depot has enough stock at every such hour
        assert need[mask[:, t]].sum() == pytest.approx(sent)
        unused_hours.append(t)
    assert unused_hours == list(range(152, 164))
