"""Stage 3: intervention ranking, faster-data counterfactual and grounded explanations."""

import os

import pytest

os.environ["WARM_CACHE"] = "0"

from fastapi.testclient import TestClient  # noqa: E402

from app import gemini  # noqa: E402
from app.data_loader import get_scenario  # noqa: E402
from app.evaluation import run  # noqa: E402
from app.forecasting import DECISION_TIME  # noqa: E402
from app.interventions import evaluate_interventions  # noqa: E402
from app.main import app  # noqa: E402
from app.scenario_params import BASELINE, Params, variant  # noqa: E402

SID = "tawila_2025"


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def test_intervention_numbers_come_from_solver_runs():
    out = evaluate_interventions(SID, 24, "optimized", BASELINE)
    base = run(SID, "optimized", 24).total_unmet
    assert out["baseline"]["total_unmet_person_days"] == pytest.approx(base, abs=0.1)
    by = {i["id"]: i for i in out["interventions"]}
    assert by["earlier_delivery"]["total_unmet_person_days"] == pytest.approx(run(SID, "optimized", 12).total_unmet, abs=0.1)
    more_t = run(SID, "optimized", 24, DECISION_TIME, Params(1, 1, 1.2).key()).total_unmet
    assert by["more_transport"]["total_unmet_person_days"] == pytest.approx(more_t, abs=0.1)
    for i in out["interventions"]:
        assert i["unmet_person_days_reduced"] == pytest.approx(base - i["total_unmet_person_days"], abs=0.2)


def test_ranked_by_reduction():
    out = evaluate_interventions(SID, 48, "optimized", BASELINE)
    reductions = [i["unmet_person_days_reduced"] for i in out["interventions"]]
    assert reductions == sorted(reductions, reverse=True)
    assert [i["rank"] for i in out["interventions"]] == [1, 2, 3, 4]
    assert out["most_effective"] == out["interventions"][0]["id"]
    assert "not cost-effectiveness" in out["note"]


def test_earlier_delivery_floored_at_zero():
    out = evaluate_interventions(SID, 0, "optimized", BASELINE)
    ed = next(i for i in out["interventions"] if i["id"] == "earlier_delivery")
    assert ed["status"] == "no_change"
    assert any("Delay limited" in t for t in ed["tradeoffs"])
    assert ed["effective_parameters"]["delay_hours"] == 0
    assert ed["unmet_person_days_reduced"] == 0


def test_intervention_clamped_at_supported_range():
    out = evaluate_interventions(SID, 24, "greedy", Params(1, 1, 1.9))
    mt = next(i for i in out["interventions"] if i["id"] == "more_transport")
    assert mt["status"] == "clamped"
    assert mt["effective_parameters"]["transport_capacity_multiplier"] == 2.0


def test_faster_data_never_precedes_observation():
    v = variant(SID, Params(information_lead_hours=72).key())
    base = get_scenario(SID)
    for o, b in zip(v.observations, base.observations):
        assert o.available_hour >= o.hour
        assert o.value == b.value
        assert o.available_hour <= b.available_hour


def test_faster_data_changes_planner_information_only():
    key = Params(information_lead_hours=12).key()
    a = run(SID, "optimized", 24, DECISION_TIME, key)
    b = run(SID, "optimized", 24)
    assert (a.demand == b.demand).all()  # same realised world
    assert a.total_unmet != b.total_unmet  # different decisions


def test_custom_interventions_endpoint(client):
    body = {
        "scenario_id": SID, "delay_hours": 36, "policy": "greedy",
        "interventions": [
            {"id": "both", "label": "6 h earlier and 10% more trucks", "delay_change_hours": -6, "transport_capacity_factor": 1.1},
            {"id": "nothing", "label": "No change"},
        ],
    }
    b = client.post("/api/interventions", json=body).json()
    by = {i["id"]: i for i in b["interventions"]}
    assert by["nothing"]["status"] == "no_change" and by["nothing"]["unmet_person_days_reduced"] == 0
    assert by["both"]["parameter_change"]["delay_hours"] == {"from": 36, "to": 30}


@pytest.mark.parametrize(
    "interventions",
    [
        [{"id": "a", "label": "x"}, {"id": "a", "label": "y"}],  # duplicate ids
        [{"id": "a", "label": "x", "food_supply_factor": 10}],  # out of range
        [{"id": "a", "label": "x", "budget": 5}],  # unknown field
    ],
)
def test_invalid_interventions(client, interventions):
    r = client.post("/api/interventions", json={"scenario_id": SID, "delay_hours": 24, "interventions": interventions})
    assert r.status_code == 422


def test_interventions_with_overrides(client):
    b = client.post("/api/interventions", json={"scenario_id": SID, "delay_hours": 24, "overrides": {"food_supply_multiplier": 0.5}}).json()
    assert b["baseline"]["effective_parameters"]["food_supply_multiplier"] == 0.5
    assert b["most_effective"] == "more_food"


# ------------------------------------------------------------ explanations


def test_number_check():
    g = {"a": 297052.4, "b": 12.0, "c": "about 4,600,000 units", "d": [35576.1]}
    assert gemini.unsupported_numbers("About 297,000 person-days; 35,576 avoided; 4.6 million units; 3 policies.", g) == []
    assert gemini.unsupported_numbers("This saved 1,200 lives.", g) == ["1,200"]
    assert gemini.unsupported_numbers("roughly 300k", g) == []


def test_gemini_answer_used_when_grounded(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini, "_generate", lambda key, model, contents: "Faster data helps most here.")
    b = client.post("/api/explain", json={"scenario_id": SID, "delay_hours": 24, "policy": "optimized"}).json()
    assert b["source"] == "gemini" and b["grounding_check"] == "passed"


def test_gemini_answer_rejected_when_it_invents_numbers(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(gemini, "_generate", lambda key, model, contents: "Our plan saves 48,213 lives.")
    b = client.post("/api/explain", json={"scenario_id": SID, "delay_hours": 24, "policy": "optimized"}).json()
    assert b["source"] == "fallback"
    assert b["grounding_check"].startswith("failed: unsupported numbers")


def test_gemini_outage_falls_back(client, monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "test-key")

    def boom(*a):
        raise TimeoutError

    monkeypatch.setattr(gemini, "_generate", boom)
    b = client.post("/api/explain", json={"scenario_id": SID, "delay_hours": 24, "policy": "optimized"}).json()
    assert b["source"] == "fallback" and b["grounding_check"] == "gemini_failed"


def test_explain_reflects_overrides_and_question(client):
    b = client.post("/api/explain", json={
        "scenario_id": SID, "delay_hours": 24, "policy": "optimized",
        "overrides": {"transport_capacity_multiplier": 0.7}, "question": "Why does transport matter?",
    }).json()
    g = b["grounding"]
    assert g["effective_parameters"]["transport_capacity_multiplier"] == 0.7
    assert g["user_question"] == "Why does transport matter?"
    assert len(g["interventions"]) == 4
    assert "hypothetical parameter changes" in b["explanation"]
    assert "not measured deliveries or lives saved" in b["explanation"]


def test_explain_question_length_limited(client):
    r = client.post("/api/explain", json={"scenario_id": SID, "delay_hours": 24, "policy": "optimized", "question": "x" * 301})
    assert r.status_code == 422
