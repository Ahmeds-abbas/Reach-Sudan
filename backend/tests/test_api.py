import os

import pytest

os.environ["WARM_CACHE"] = "0"
os.environ.pop("GEMINI_API_KEY", None)

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

CONTRACT_COMMUNITY_FIELDS = {
    "id", "name", "latitude", "longitude", "population", "inventory_units", "time_to_shortage_hours",
    "status", "allocated_units", "arrival_hour", "unmet_person_days", "projected_demand_units",
}
CONTRACT_SIMULATE_FIELDS = {
    "scenario_id", "delay_hours", "policy", "total_unmet_person_days", "marginal_delay_cost_per_hour",
    "demand_coverage_pct", "remaining_stock_units", "horizon_hours", "communities",
}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


@pytest.mark.parametrize("path", ["/health", "/api/health"])
def test_health(client, path):
    r = client.get(path)
    assert r.status_code == 200 and r.json() == {"status": "ok"}


def test_scenarios(client):
    body = client.get("/api/scenarios").json()
    ids = {s["id"] for s in body["scenarios"]}
    assert "tawila_2025" in ids
    for s in body["scenarios"]:
        assert {"id", "name", "description"} <= s.keys()


@pytest.mark.parametrize("policy", ["proportional", "greedy", "optimized"])
def test_simulate_contract(client, policy):
    r = client.post("/api/simulate", json={"scenario_id": "tawila_2025", "delay_hours": 24, "policy": policy})
    assert r.status_code == 200
    b = r.json()
    assert CONTRACT_SIMULATE_FIELDS <= b.keys()
    assert b["horizon_hours"] == 168
    assert b["remaining_stock_units"] >= 0
    assert b["scenario_id"] == "tawila_2025" and b["delay_hours"] == 24 and b["policy"] == policy
    for k in ("total_unmet_person_days", "marginal_delay_cost_per_hour", "demand_coverage_pct"):
        assert isinstance(b[k], (int, float))
    assert 0 <= b["demand_coverage_pct"] <= 100
    for c in b["communities"]:
        assert CONTRACT_COMMUNITY_FIELDS <= c.keys()
        assert c["status"] in {"adequate", "warning", "critical"}
        assert c["projected_demand_units"] >= c["unmet_person_days"]
    assert sum(c["unmet_person_days"] for c in b["communities"]) == pytest.approx(b["total_unmet_person_days"], abs=1)


def test_snapshot_convention(client):
    from app.evaluation import run

    b = client.post("/api/simulate", json={"scenario_id": "tawila_2025", "delay_hours": 10, "policy": "greedy"}).json()
    res = run("tawila_2025", "greedy", 10)
    for i, c in enumerate(b["communities"]):
        assert c["snapshot_hour"] == 72
        assert c["inventory_units"] == pytest.approx(res.inventory[i, 71] + res.arrivals[i, 72], abs=0.1)
        expected = "critical" if res.unmet[i, 72] > 1e-6 else ("warning" if (res.unmet[i, 73:97] > 1e-6).any() else "adequate")
        assert c["status"] == expected
        assert c["population"] == round(res.population[i, 72])
        if c["time_to_shortage_hours"] is None:
            assert c["unmet_person_days"] == 0
        if c["arrival_hour"] is not None:
            assert c["arrival_hour"] >= 10 + c["transit_hours"]


def test_compare_contract(client):
    b = client.post("/api/compare", json={"scenario_id": "tawila_2025", "delay_hours": 24}).json()
    assert [s["policy"] for s in b["strategies"]] == ["proportional", "greedy", "optimized"]
    for s in b["strategies"]:
        assert {"policy", "total_unmet_person_days", "demand_coverage_pct"} <= s.keys()


def test_explain_fallback(client):
    b = client.post("/api/explain", json={"scenario_id": "tawila_2025", "delay_hours": 24, "policy": "optimized"}).json()
    assert b["source"] == "fallback"
    assert "person-days" in b["explanation"]


@pytest.mark.parametrize(
    "payload,code",
    [
        ({"scenario_id": "tawila_2025", "delay_hours": 73, "policy": "greedy"}, 422),
        ({"scenario_id": "tawila_2025", "delay_hours": -1, "policy": "greedy"}, 422),
        ({"scenario_id": "tawila_2025", "delay_hours": 5, "policy": "magic"}, 422),
        ({"scenario_id": "unknown", "delay_hours": 5, "policy": "greedy"}, 404),
        ({"scenario_id": "../etc", "delay_hours": 5, "policy": "greedy"}, 422),
    ],
)
def test_invalid_inputs(client, payload, code):
    assert client.post("/api/simulate", json=payload).status_code == code


def test_montecarlo_limits(client):
    r = client.post("/api/montecarlo", json={"scenario_id": "example_hypothetical", "delay_hours": 0, "n_samples": 100000})
    assert r.status_code == 422
    r = client.post("/api/montecarlo", json={"scenario_id": "example_hypothetical", "delay_hours": 0, "n_samples": 20, "seed": 1})
    assert r.status_code == 200 and len(r.json()["results"]) == 3


def test_delay_curve(client):
    r = client.get("/api/delay-curve", params={"scenario_id": "example_hypothetical", "policy": "greedy"})
    pts = r.json()["points"]
    assert [p["delay_hours"] for p in pts] == list(range(73))


def test_provenance(client):
    b = client.get("/api/scenarios/tawila_2025/provenance").json()
    for o in b["observations"]:
        available = o["available_to_planners_from_hour"]
        if available is None:
            assert o["publication_date"] == ""
            assert o["availability_basis"] == "unknown_publication_excluded"
        else:
            assert available >= o["observation_hour"]
    assert "SIMULATED" in b["simulated_operations"]["_label"]
