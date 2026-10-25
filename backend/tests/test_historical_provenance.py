"""Evidence dates must not leak retrospective knowledge into April planning.

Numerical fixtures change only because the unsupported April publication of
the March stock is corrected to October. No observed counts or LP math change.
"""

import csv
import dataclasses
import hashlib
import json
from math import isinf

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.briefing import briefing
from app.data_loader import DATA_DIR, _load_observations, get_scenario
from app.evaluation import POLICIES, run
from app.forecasting import available_observations, forecast_population, forecast_vintages
from app.gemini import build_grounding, deterministic_explanation
from app.main import app
from app.scenario_params import Params, variant
from app.simulation import simulate

SID = "tawila_2025"
POPULATION_HASH = "7739b28017e8b35f2584d191e58b81c7f5fbbecb7a24b5c9e482097b81786f7b"
DEMAND_HASH = "627c406fe3441594edfaad80d9f77dcb2fb04dc3705b91bbaf4e4d70dd370128"
HINDSIGHT_RESULTS = [[0,56759.65745192309],[24,220148.5780448718],[48,473781.68096955155],[72,916406.9288862182]]


def observations():
    return {o.id: o for o in get_scenario(SID).observations}


def test_observation_publication_and_availability_are_distinct():
    obs = observations()
    expected = {
        "onset_2025_04_11": ("2025-04-15", -120, 0),
        "msf_2025_04_13": ("2025-04-15", -60, 0),
        "msf_2025_04_15": ("2025-04-18", -12, 72),
        "dtm_007_2025_04_17": ("2025-04-17", 36, 48),
        "dtm_sr_2025_04_27": ("2025-04-28", 276, 312),
        "dtm_2025_03_tawila": ("2025-10-29", -372, 4728),
    }
    for oid, (publication, observed, available) in expected.items():
        assert obs[oid].publication_date == publication
        assert obs[oid].hour == observed
        assert obs[oid].available_hour == available
    assert obs["msf_2025_04_13"].verification_status == "verified_primary_webpage"
    assert obs["dtm_sr_2025_04_27"].verification_status == "verified_secondary_document"
    assert obs["dtm_2025_07_09"].publication_date == ""
    assert isinf(obs["dtm_2025_07_09"].available_hour)


def test_registry_agrees_with_rows_without_claiming_original_iom_pdf_verification():
    registry = json.loads((DATA_DIR / "raw/sources.json").read_text(encoding="utf-8"))["sources"]
    for o in observations().values():
        source = registry[o.source_id]
        assert o.publication_date == (source["publication_date"] or "")
        if o.source_id.startswith("iom_"):
            assert source["verification_level"] != "verified_primary_document"
    source = registry["iom_dtm_ffa_008"]
    assert "dtm.iom.int/reports/" in source["url"]
    assert source["publication_date"] == "2025-04-28"
    assert registry["acaps_zamzam_2025"]["publication_date"] == "2025-04-29"


def test_unknown_publication_fails_closed_at_loader_boundary(tmp_path):
    # Synthetic file tests the general rule, not just a hard-coded observation ID.
    path = tmp_path / "undated.csv"
    with (DATA_DIR / "raw/tawila_2025_observations.csv").open(encoding="utf-8", newline="") as f:
        rows = list(csv.DictReader(f))
    row = dict(rows[1], publication_date="")
    with path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=row.keys())
        writer.writeheader()
        writer.writerow(row)
    loaded = _load_observations(path, get_scenario(SID).start_time)
    assert isinf(loaded[0].available_hour)


@pytest.mark.parametrize("lead", [0, 12, 72])
def test_retrospective_and_undated_reports_never_enter_april_forecasts(lead):
    scn = variant(SID, Params(information_lead_hours=lead).key())
    for t in range(scn.horizon):
        ids = {o.id for g in scn.groups for o in available_observations(scn, g, t)}
        assert "dtm_2025_03_tawila" not in ids
        assert "dtm_2025_07_09" not in ids
        assert "dtm_sr_2025_04_27" not in ids
    for t in (0, 36, 48, 72, 167):
        np.testing.assert_array_equal(forecast_population(scn, t)[0], 200000)
        assert scn.population[0, t] == 238084
    assert {v["available_from_hour"] for v in forecast_vintages(get_scenario(SID))} == {0, 48, 72}


def test_retrospective_values_cannot_change_earlier_forecasts():
    scn = get_scenario(SID)
    changed = dataclasses.replace(scn, observations=[
        dataclasses.replace(o, value=o.value * 1.7)
        if o.available_hour >= scn.horizon else o for o in scn.observations
    ], forecast_cache={})
    for t in (0, 47, 48, 71, 72, 167):
        np.testing.assert_array_equal(forecast_population(scn, t), forecast_population(changed, t))


@pytest.mark.parametrize("policy", list(POLICIES))
@pytest.mark.parametrize("delay", [0, 24, 48, 72])
def test_update_008_publication_correction_has_no_april_result_effect(policy, delay):
    scn = get_scenario(SID)
    old_date = dataclasses.replace(scn, observations=[
        dataclasses.replace(o, available_hour=336) if o.id == "dtm_sr_2025_04_27" else o
        for o in scn.observations
    ], forecast_cache={})
    before = simulate(old_date, POLICIES[policy](), delay, "decision_time")
    after = run(SID, policy, delay)
    np.testing.assert_array_equal(before.dispatch, after.dispatch)
    assert before.total_unmet == after.total_unmet


@pytest.mark.parametrize("policy,expected", [
    ("proportional", [1399234.1, 1497019.9, 1610762.7, 1809921.4]),
    ("greedy", [1419814.3, 1516731.9, 1633003.6, 1833032.6]),
    ("optimized", [371751.3, 388248.5, 499498.3, 987851.8]),
])
def test_corrected_information_timing_regression(policy, expected):
    # Historical audit fixture: explicitly disable the NEW hypothetical prior
    # to preserve the before-fix comparison, not as the operational default.
    scn = get_scenario(SID)
    old = dataclasses.replace(scn, groups={
        group: {k: v for k, v in config.items() if k != "planning_prior"}
        for group, config in scn.groups.items()
    }, forecast_cache={})
    assert [simulate(old, POLICIES[policy](), d, "decision_time").total_unmet for d in (0, 24, 48, 72)] == pytest.approx(expected, abs=0.051)


@pytest.mark.parametrize("policy,expected", [
    ("proportional", [332401.2, 514335.3, 636718.0, 1049352.5]),
    ("greedy", [229394.3, 330117.8, 612938.0, 1097908.2]),
    ("optimized", [198628.2, 297052.3, 502132.0, 964266.0]),
])
def test_backdating_alone_reproduces_superseded_results(policy, expected):
    scn = get_scenario(SID)
    old = dataclasses.replace(scn, observations=[
        dataclasses.replace(o, available_hour=-336) if o.id == "dtm_2025_03_tawila" else o
        for o in scn.observations
    ], forecast_cache={})
    assert [simulate(old, POLICIES[policy](), d, "decision_time").total_unmet for d in (0, 24, 48, 72)] == pytest.approx(expected, abs=0.051)


def test_observed_inputs_scoring_trajectory_and_hindsight_benchmark_unchanged():
    scn = get_scenario(SID)
    assert {o.id: o.value for o in scn.observations} == {
        "onset_2025_04_11": 0, "msf_2025_04_13": 10000, "msf_2025_04_15": 25000,
        "dtm_007_2025_04_17": 180935, "dtm_sr_2025_04_27": 303300,
        "dtm_2025_07_09": 327000, "dtm_2025_03_tawila": 238084,
    }
    # Hashes captured BEFORE the provenance edit; same float64 scoring arrays.
    assert hashlib.sha256(scn.population.tobytes()).hexdigest() == POPULATION_HASH
    assert hashlib.sha256(scn.demand.tobytes()).hexdigest() == DEMAND_HASH
    for delay, expected in HINDSIGHT_RESULTS:
        assert run(SID, "optimized", delay, "perfect_information").total_unmet == pytest.approx(expected, abs=1e-6)
    assert scn.observations[0].value == 238084
    assert all(c.latitude is None and c.longitude is None for c in scn.communities if "site_" in c.id)
    assert observations()["dtm_007_2025_04_17"].value == 36187 * 5
    assert "ESTIMATE" in observations()["dtm_007_2025_04_17"].derivation
    assert scn.group_value_type["tawila_new_arrivals"][36] == "derived_point_estimate"


def test_unknown_publication_serializes_as_null_and_briefing_keeps_provenance():
    with TestClient(app) as client:
        response = client.get(f"/api/scenarios/{SID}/provenance")
    assert response.status_code == 200
    obs = {o["id"]: o for o in response.json()["observations"]}
    assert obs["dtm_2025_07_09"]["available_to_planners_from_hour"] is None
    assert obs["dtm_2025_07_09"]["availability_basis"] == "unknown_publication_excluded"
    for params in (Params(), Params(food_supply_multiplier=0.5, information_lead_hours=72)):
        doc = briefing(SID, 24, "optimized", params, include_uncertainty=False)
        published = {o["id"]: o["published"] for o in doc["observations"]}
        assert published["dtm_2025_03_tawila"] == "2025-10-29"
        assert "Unknown" in published["dtm_2025_07_09"]
        assert "excluded from April" in doc["markdown"]


def test_explanation_preserves_missing_information_limitation():
    grounding = build_grounding(SID, 24, "optimized")
    assert any("retrospective" in note for note in grounding["provenance_notes"])
    explanation = deterministic_explanation(grounding)
    assert "Missing information is not zero population" in explanation
    assert "Hypothetical planning prior" in explanation


def test_processed_result_fixture_matches_all_current_runs():
    with (DATA_DIR / "processed/tawila_2025_delay_results.csv").open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert [int(row["delay_hours"]) for row in rows] == list(range(73))
    for row in rows:
        delay = int(row["delay_hours"])
        for policy in POLICIES:
            result = run(SID, policy, delay)
            assert float(row[f"{policy}_unmet"]) == pytest.approx(result.total_unmet, abs=0.051)
            assert float(row[f"{policy}_weighted_unmet"]) == pytest.approx(result.weighted_unmet, abs=0.051)
            assert float(row[f"{policy}_coverage_pct"]) == pytest.approx(result.coverage_pct, abs=0.00051)
        hindsight = run(SID, "optimized", delay, "perfect_information")
        assert float(row["hindsight_bound_unmet"]) == pytest.approx(hindsight.total_unmet, abs=0.051)


def test_processed_population_retains_derived_provenance():
    scn = get_scenario(SID)
    with (DATA_DIR / "processed/tawila_2025_population_hourly.csv").open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            group, hour = row["group"], int(row["hour"])
            assert float(row["population"]) == pytest.approx(scn.group_population[group][hour], abs=0.051)
            assert row["value_type"] == scn.group_value_type[group][hour]
