"""Stage 4: scenario comparison, Monte Carlo with overrides, briefing export and demo configuration."""

import os

import pytest

os.environ["WARM_CACHE"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

SID = "tawila_2025"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_scenario_compare(client):
    body = {
        "scenario_id": SID, "policy": "optimized",
        "a": {"label": "A", "delay_hours": 36},
        "b": {"label": "B", "delay_hours": 12, "overrides": {"transport_capacity_multiplier": 1.2}},
    }
    r = client.post("/api/scenario-compare", json=body).json()
    diff = r["difference"]
    assert diff["unmet_person_days_b_minus_a"] == pytest.approx(r["b"]["total_unmet_person_days"] - r["a"]["total_unmet_person_days"], abs=0.2)
    assert sum(c["unmet_person_days_b_minus_a"] for c in diff["communities"]) == pytest.approx(diff["unmet_person_days_b_minus_a"], abs=1)
    assert r["b"]["effective_parameters"]["transport_capacity_multiplier"] == 1.2
    assert r["a"]["effective_parameters"]["is_baseline"] is True
    # Each side matches an ordinary /api/simulate request with the same parameters.
    sim_b = client.post("/api/simulate", json={"scenario_id": SID, "delay_hours": 12, "policy": "optimized",
                                               "overrides": {"transport_capacity_multiplier": 1.2}}).json()
    assert r["b"]["total_unmet_person_days"] == sim_b["total_unmet_person_days"]


def test_scenario_compare_validation(client):
    assert client.post("/api/scenario-compare", json={"scenario_id": SID, "a": {"delay_hours": 1}}).status_code == 422
    bad = {"scenario_id": SID, "a": {"delay_hours": 1}, "b": {"delay_hours": 1, "overrides": {"demand_multiplier": 9}}}
    assert client.post("/api/scenario-compare", json=bad).status_code == 422


def test_montecarlo_reproducible_with_overrides(client):
    body = {"scenario_id": SID, "delay_hours": 24, "n_samples": 40, "seed": 5, "overrides": {"transport_capacity_multiplier": 0.8}}
    a = client.post("/api/montecarlo", json=body).json()
    b = client.post("/api/montecarlo", json=body).json()
    c = client.post("/api/montecarlo", json={**body, "seed": 6}).json()
    assert a == b
    assert a["results"][0]["p50_unmet_person_days"] != c["results"][0]["p50_unmet_person_days"]
    assert "selected delay" in a["scope"]


def test_briefing_export(client):
    b = client.post("/api/briefing", json={"scenario_id": SID, "delay_hours": 24, "overrides": {"food_supply_multiplier": 0.9}}).json()
    for key in ("confirmed_parameters", "strategy", "results", "key_community_outcomes", "interventions",
                "uncertainty", "data_labels", "observations", "sources", "disclaimers", "markdown"):
        assert b[key], key
    assert b["confirmed_parameters"]["food_supply_multiplier"] == 0.9
    assert any("not measured aid deliveries" in d for d in b["disclaimers"])
    assert "## Sources" in b["markdown"] and "## Limitations" in b["markdown"]
    sim = client.post("/api/simulate", json={"scenario_id": SID, "delay_hours": 24, "policy": "optimized",
                                             "overrides": {"food_supply_multiplier": 0.9}}).json()
    assert b["results"]["total_unmet_person_days"] == sim["total_unmet_person_days"]


def test_briefing_without_uncertainty(client):
    b = client.post("/api/briefing", json={"scenario_id": SID, "delay_hours": 0, "include_uncertainty": False}).json()
    assert b["uncertainty"] is None and "## Uncertainty" not in b["markdown"]


@pytest.mark.parametrize("overrides", [None, {"transport_capacity_multiplier": .7}, {"food_supply_units": 150000}])
def test_briefing_preserves_confirmed_baseline_or_custom_results_and_honest_labels(client, overrides):
    request = {"scenario_id": SID, "delay_hours": 36, "policy": "optimized", "overrides": overrides}
    sim = client.post("/api/simulate", json=request).json()
    b = client.post("/api/briefing", json={**request, "include_uncertainty": False}).json()
    assert b["confirmed_parameters"] == sim["effective_parameters"]
    assert b["results"]["total_unmet_person_days"] == sim["total_unmet_person_days"]
    assert b["results"]["weighted_unmet_person_days"] == sim["weighted_unmet_person_days"]
    assert "Priority-weighted objective" in b["markdown"]
    assert "Adequate status does not erase earlier shortages" in b["markdown"]
    assert "not actual people reached or lives saved" in b["markdown"]
    for item in b["interventions"]:
        if item["unmet_person_days_reduced"] < 0:
            assert f"{abs(item['unmet_person_days_reduced']):,.0f} person-days increased unmet need" in b["markdown"]
    assert b["sources"] and b["disclaimers"]


def test_demo_config_runs_end_to_end(client):
    d = client.get("/api/demo").json()
    assert d["scenario_id"] == SID
    for step in d["steps"]:
        method, path = step["endpoint"].split()
        assert client.post(path, json=step["request"]).status_code == 200, step["title"]
    h = d["computed_highlights"]
    assert h["unmet_person_days_at_24h"] > h["unmet_person_days_at_0h"]
    assert d == client.get("/api/demo").json()  # deterministic
