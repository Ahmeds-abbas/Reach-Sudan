"""Offline SDK failures, bounded retries, safe logs and parser intent regression."""
import json
import threading
from types import SimpleNamespace

import pytest

from app import gemini, gemini_retry, scenario_parser
from app.evaluation import simulate_payload
from app.scenario_params import Params

TEXT = "Deliveries are delayed by 24 hours, and transport capacity has fallen by 30%. Which allocation strategy should we use?"
QUESTION = "Which allocation strategy should we use?"


@pytest.fixture(autouse=True)
def retry_budget(monkeypatch):
    monkeypatch.setattr(gemini_retry, "_cooldown_until", 0)
    monkeypatch.setattr(gemini_retry, "_slots", threading.BoundedSemaphore(2))
    waits = []
    monkeypatch.setattr(gemini_retry.time, "sleep", waits.append)
    monkeypatch.setattr(gemini_retry.random, "uniform", lambda lo, hi: hi)
    return waits


class TransientError(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__("private-test-key personal-name complete-user-request")


def mock_sdk(monkeypatch, outcomes):
    from google import genai
    calls, options = [], []

    class Client:
        def __init__(self, **kwargs):
            options.append(kwargs)
            self.models = SimpleNamespace(generate_content=self.generate)

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def generate(self, **kwargs):
            calls.append(kwargs)
            outcome = outcomes[min(len(calls) - 1, len(outcomes) - 1)]
            if isinstance(outcome, Exception):
                raise outcome
            return SimpleNamespace(text=outcome)

    monkeypatch.setattr(genai, "Client", Client)
    monkeypatch.setenv("GEMINI_API_KEY", "private-test-key")
    monkeypatch.setenv("GEMINI_MODEL", "configured-test-model")
    return calls, options


def test_exact_prompt_rules_and_backwards_compatible_defaults():
    r = scenario_parser.parse_scenario("tawila_2025", TEXT)
    assert r["extracted_parameters"]["delay_hours"] == 24
    assert r["extracted_parameters"]["transport_capacity_multiplier"] == .7
    assert r["extracted_parameters"]["policy"] is None
    assert r["proposed_request"]["policy"] == "optimized"  # labelled default, not inferred choice
    assert "policy" in r["missing_fields"] and "food_supply" in r["missing_fields"]
    assert r["unsupported"] == [] and r["ambiguities"] == []
    assert r["answerable_questions"] == [QUESTION]
    assert all(quote in TEXT for quote in r["evidence"].values())


def test_gemini_misclassification_corrected_without_hiding_real_unsupported_inputs(monkeypatch):
    ex = scenario_parser.Extraction(delay_hours=24, delay_quote="delayed by 24 hours",
        transport_capacity_change_pct=-30, transport_quote="transport capacity has fallen by 30%",
        unsupported_requests=[QUESTION, "Medical supplies cannot be allocated"],
        policy="greedy", policy_quote=QUESTION)
    monkeypatch.setattr(scenario_parser, "gemini_extract", lambda text: (ex, "ok"))
    r = scenario_parser.parse_scenario("tawila_2025", TEXT)
    assert r["source"] == "gemini"
    assert r["unsupported"] == ["Medical supplies cannot be allocated"]
    assert r["extracted_parameters"]["policy"] is None and "policy" not in r["evidence"]
    assert r["evidence"]["transport capacity"] == ex.transport_quote


@pytest.mark.parametrize("text", ["Should we use greedy or proportional?", "Which is best: optimized or greedy?"])
def test_named_policy_in_a_question_is_not_a_choice(text):
    assert scenario_parser.rules_extract(text).policy is None


def test_explicit_policy_choice_is_retained_even_if_also_questioned():
    ex = scenario_parser.rules_extract("Use greedy. Is greedy better than proportional?")
    assert ex.policy == "greedy" and ex.policy_quote == "greedy"


def test_exact_prompt_endpoint_preserves_v1_v2_fields_and_adds_question_context():
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as client:
        response = client.post("/api/parse-scenario", json={"scenario_id": "tawila_2025", "text": TEXT})
    assert response.status_code == 200
    result = response.json()
    for field in ["extracted_parameters", "evidence", "missing_fields", "assumptions", "ambiguities", "unsupported", "proposed_request", "requires_confirmation", "source", "gemini_status"]:
        assert field in result
    assert result["answerable_questions"] == [QUESTION]
    assert result["extracted_parameters"]["policy"] is None


def test_mixed_unsupported_question_is_not_suppressed():
    text = "Which allocation strategy minimizes deaths and medical costs?"
    r = scenario_parser.postprocess("tawila_2025", text, scenario_parser.Extraction(unsupported_requests=[text]))
    assert r["unsupported"] == [text] and r["answerable_questions"] == []
    vague = scenario_parser.postprocess("tawila_2025", "We have a few trucks.", scenario_parser.rules_extract("We have a few trucks."))
    assert vague["ambiguities"] and vague["missing_fields"]
    location_question = "Which allocation strategy should we use in Khartoum?"
    r = scenario_parser.postprocess("tawila_2025", location_question,
        scenario_parser.Extraction(mentioned_locations=["Khartoum"], unsupported_requests=[location_question]))
    assert location_question in r["unsupported"] and r["answerable_questions"] == []
    cash_question = "Which allocation strategy should we use for cash transfers?"
    r = scenario_parser.postprocess("tawila_2025", cash_question, scenario_parser.Extraction(unsupported_requests=[cash_question]))
    assert r["unsupported"] == [cash_question] and r["answerable_questions"] == []


@pytest.mark.parametrize("code", [429, 503, 504])
@pytest.mark.parametrize("operation", ["parse", "explain"])
def test_transient_outages_have_bounded_retry_and_real_fallback(monkeypatch, caplog, retry_budget, code, operation):
    calls, options = mock_sdk(monkeypatch, [TransientError(code)])
    if operation == "parse":
        r = scenario_parser.parse_scenario("tawila_2025", TEXT)
        assert r["source"] == "rules" and r["gemini_status"] == "failed"
        assert r["extracted_parameters"]["transport_capacity_multiplier"] == .7
    else:
        r = gemini.explain("tawila_2025", 24, "optimized")
        assert r["source"] == "fallback" and r["grounding_check"] == "gemini_failed"
    assert len(calls) == 3 and retry_budget == [.25, .5]
    assert all(c["model"] == "configured-test-model" for c in calls)
    assert all(o["http_options"].retry_options.attempts == 1 for o in options)
    assert all(o["http_options"].timeout == 20000 for o in options)
    assert f"status={code}" in caplog.text
    for private in ["private-test-key", "personal-name", "complete-user-request", TEXT]:
        assert private not in caplog.text
    with pytest.raises(gemini_retry.GeminiBusy):
        gemini_retry.generate_with_retry(operation, lambda: pytest.fail("outage cooldown bypassed"))


@pytest.mark.parametrize("operation", ["parse", "explain"])
def test_transient_recovery_uses_success_not_fabricated_fallback(monkeypatch, retry_budget, operation):
    text = json.dumps({"delay_hours": 24, "delay_quote": "delayed by 24 hours"}) if operation == "parse" else "These are simulation outcomes, not measured deliveries."
    calls, _ = mock_sdk(monkeypatch, [TransientError(503), TransientError(504), text])
    if operation == "parse":
        r = scenario_parser.parse_scenario("tawila_2025", TEXT)
        assert r["source"] == "gemini" and r["extracted_parameters"]["delay_hours"] == 24
    else:
        r = gemini.explain("tawila_2025", 24, "optimized")
        assert r["source"] == "gemini" and r["grounding_check"] == "passed"
    assert len(calls) == 3


@pytest.mark.parametrize("code", [400, 401, 403, 404])
def test_permanent_errors_are_not_retried(monkeypatch, retry_budget, code):
    calls, _ = mock_sdk(monkeypatch, [TransientError(code)])
    assert scenario_parser.parse_scenario("tawila_2025", TEXT)["source"] == "rules"
    assert len(calls) == 1 and retry_budget == []


def test_invalid_output_does_not_trigger_more_paid_calls(monkeypatch, retry_budget):
    calls, _ = mock_sdk(monkeypatch, ["not JSON"])
    assert scenario_parser.parse_scenario("tawila_2025", TEXT)["gemini_status"] == "invalid_output"
    assert len(calls) == 1 and retry_budget == []


def test_busy_worker_fails_fast_without_queueing():
    gemini_retry._slots.acquire()
    gemini_retry._slots.acquire()
    try:
        with pytest.raises(gemini_retry.GeminiBusy):
            gemini_retry.generate_with_retry("parse", lambda: pytest.fail("extra concurrent request"))
    finally:
        gemini_retry._slots.release()
        gemini_retry._slots.release()


def test_long_retry_after_uses_fallback_without_sleeping_or_retrying(monkeypatch, retry_budget):
    error = TransientError(429)
    error.response = SimpleNamespace(headers={"retry-after": "120"})
    calls, _ = mock_sdk(monkeypatch, [error])
    assert scenario_parser.parse_scenario("tawila_2025", TEXT)["source"] == "rules"
    assert len(calls) == 1 and retry_budget == []


def test_http_date_retry_after_is_honored(monkeypatch):
    from email.utils import formatdate
    monkeypatch.setattr(gemini_retry.time, "time", lambda: 1000)
    error = TransientError(503)
    error.response = SimpleNamespace(headers={"retry-after": formatdate(1120, usegmt=True)})
    assert gemini_retry.retry_after_seconds(error) == 120


def test_weighted_objective_and_recovered_community_are_not_unweighted_totals():
    sim = simulate_payload("tawila_2025", 24, "optimized", params=Params(1, 1, .7))
    assert sim["weighted_unmet_person_days"] != sim["total_unmet_person_days"]
    recovered = simulate_payload("tawila_2025", 36, "optimized")
    assert any(c["status"] == "adequate" and c["unmet_person_days"] > 0 and c["time_to_shortage_hours"] < 72 for c in recovered["communities"])
