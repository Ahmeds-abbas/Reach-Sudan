"""Reporting lead-time and explanation time-scope regressions; no live SDK calls."""
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

from app import gemini, scenario_parser
from app.main import app
from app.scenario_parser import Extraction, postprocess, rules_extract

SID = "tawila_2025"
REPORT = "Displacement reports could reach planners 12 hours earlier."
# Full combined extreme fixture: all quantities are explicit, within API bounds.
EXTREME = (
    "We have 150,000 daily food rations, deliveries are delayed by 72 hours, "
    "demand has increased by 100%, and transport capacity has fallen by 75%. "
    "Displacement reports could reach planners 12 hours earlier. "
    "Which allocation strategy should we use?"
)


@pytest.mark.parametrize("text,hours", [
    (REPORT, 12), ("Reports arrive 12 hours earlier.", 12),
    ("Displacement data reaches planners 6 hours sooner.", 6),
    ("We receive displacement reports 24 hours earlier.", 24),
    ("Reports arrive 0 hours earlier.", 0), ("Reports arrive 72 hours earlier.", 72),
])
def test_reporting_variations_preserve_evidence_without_changing_delivery_delay(text, hours):
    r = postprocess(SID, text, rules_extract(text))
    assert r["extracted_parameters"]["information_lead_hours"] == hours
    assert r["proposed_request"]["overrides"]["information_lead_hours"] == hours
    assert r["proposed_request"]["delay_hours"] == 0
    assert r["extracted_parameters"]["delay_hours"] is None
    assert r["evidence"]["information lead time"] == text.rstrip(".")
    assert "information_lead_hours" not in r["missing_fields"]
    assert r["requires_confirmation"] is True and r["unsupported"] == []


@pytest.mark.parametrize("text", [
    "Aid deliveries arrive 12 hours earlier.", "Trucks reach communities 12 hours sooner.",
    "Displacement reports could reach planners earlier.", "Reports arrive 12 hours later.",
    "Reports do not arrive 12 hours earlier.", "Do not assume reports arrive 12 hours earlier.",
])
def test_no_invented_or_physical_delivery_information_lead(text):
    r = postprocess(SID, text, rules_extract(text))
    assert r["extracted_parameters"]["information_lead_hours"] is None
    assert "information_lead_hours" not in r["proposed_request"]["overrides"]


@pytest.mark.parametrize("value", [-1, 73, 1.5])
def test_reporting_bounds_and_whole_hours(value):
    text = f"Reports arrive {value} hours earlier."
    r = postprocess(SID, text, rules_extract(text))
    assert r["extracted_parameters"]["information_lead_hours"] is None
    assert "information_lead_hours" not in r["proposed_request"]["overrides"]
    assert r["unsupported"] or r["ambiguities"]


def test_multiple_reporting_values_need_review_not_an_arbitrary_first_choice():
    text = "Reports arrive 12 hours earlier. Displacement data reaches planners 6 hours sooner."
    r = postprocess(SID, text, rules_extract(text))
    assert r["extracted_parameters"]["information_lead_hours"] is None
    assert r["ambiguities"] and "information lead time" not in r["evidence"]
    assert not any("up to 12 hours" in note for note in r["assumptions"])


def test_gemini_evidence_and_wrong_temporal_role_are_validated(monkeypatch):
    ex = Extraction(information_lead_hours=12, information_lead_quote=REPORT,
                    delay_hours=12, delay_quote=REPORT, unsupported_requests=[REPORT])
    monkeypatch.setattr(scenario_parser, "gemini_extract", lambda text: (ex, "ok"))
    r = scenario_parser.parse_scenario(SID, REPORT)
    assert r["source"] == "gemini" and r["extracted_parameters"]["information_lead_hours"] == 12
    assert r["proposed_request"]["delay_hours"] == 0 and r["unsupported"] == []
    assert r["evidence"]["information lead time"] in REPORT
    bad = postprocess(SID, "Aid deliveries arrive 12 hours earlier.", ex)
    assert bad["extracted_parameters"]["information_lead_hours"] is None
    assert bad["ambiguities"]


def test_no_verbatim_reporting_evidence_means_no_override():
    r = postprocess(SID, REPORT, Extraction(information_lead_hours=12, information_lead_quote="a made-up quote"))
    assert r["extracted_parameters"]["information_lead_hours"] is None and r["ambiguities"]


def test_gemini_missing_reporting_field_is_recovered_transparently(monkeypatch):
    monkeypatch.setattr(scenario_parser, "gemini_extract", lambda text: (Extraction(unsupported_requests=[REPORT]), "ok"))
    r = scenario_parser.parse_scenario(SID, REPORT)
    assert r["extracted_parameters"]["information_lead_hours"] == 12
    assert r["unsupported"] == []
    assert any("deterministic reporting-phrase check" in note for note in r["assumptions"])


def test_complete_extreme_prompt_survives_response_schema_and_requires_confirmation():
    with TestClient(app) as client:
        response = client.post("/api/parse-scenario", json={"scenario_id": SID, "text": EXTREME})
        assert response.status_code == 200
        r = response.json()
        p = r["extracted_parameters"]
        assert p["information_lead_hours"] == 12 and p["delay_hours"] == 72
        assert p["food_supply_units"] == 150000 and p["demand_multiplier"] == 2
        assert p["transport_capacity_multiplier"] == .25 and p["policy"] is None
        assert r["requires_confirmation"] and r["unsupported"] == []
        assert r["evidence"]["information lead time"] in EXTREME
        # Parsing only proposes; a separate explicit simulation applies the override.
        sim = client.post("/api/simulate", json=r["proposed_request"])
        assert sim.status_code == 200
        assert sim.json()["effective_parameters"]["information_lead_hours"] == 12


def test_legacy_extractions_still_have_safe_defaults():
    r = postprocess(SID, "Aid is delayed by 24 hours.", Extraction(delay_hours=24, delay_quote="delayed by 24 hours"))
    assert r["proposed_request"]["delay_hours"] == 24
    assert r["extracted_parameters"]["information_lead_hours"] is None
    assert "information_lead_hours" not in r["proposed_request"]["overrides"]


def test_grounding_and_fallback_separate_snapshot_and_full_horizon():
    g = gemini.build_grounding(SID, 36, "optimized")
    assert g["time_scopes"]["status_snapshot_hour"] == 72
    assert g["time_scopes"]["cumulative_end_hour"] == 168
    for c in g["communities"]:
        assert c["status_snapshot_hour"] == 72
        assert c["coverage_horizon_hours"] == c["unmet_horizon_hours"] == 168
    text = gemini.deterministic_explanation(g)
    for c in g["communities"]:
        assert f"{c['name']} is classified as {c['status']} at hour 72" in text
        assert f"cumulative seven-day demand coverage is {c['coverage_pct']:.2f}%" in text
    assert "all 168 hours" in text and "shortages at other times" in text


@pytest.mark.parametrize("text", [
    "Reception site A is adequate with 73.33% coverage.",
    "Reception site A is adequate at hour 72 with 73.33% coverage.",
    "Reception site A is adequate for the whole week, based on hour 72.",
    "Reception site A is adequate throughout the week, including hour 72.",
    "Reception site A is adequate for all seven days, starting at hour 72.",
])
def test_numerically_grounded_but_temporally_ambiguous_explanation_is_not_used(monkeypatch, text):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-test-key")
    g = deepcopy(gemini.build_grounding(SID, 36, "optimized"))
    g["communities"][1]["coverage_pct"] = 73.33  # Explicit guard fixture, not a solver result.
    monkeypatch.setattr(gemini, "_generate", lambda *args: text)
    assert gemini.unsupported_numbers(text, g) == []
    result, _, check = gemini.gemini_explanation(g)
    assert result is None and check == "failed: ambiguous time scope"


def test_preferred_scoped_wording_is_preserved_exactly(monkeypatch):
    monkeypatch.setenv("GEMINI_API_KEY", "fake-test-key")
    g = gemini.build_grounding(SID, 36, "optimized")
    c = next(c for c in g["communities"] if c["status"] == "adequate")
    text = (f"{c['name']} is classified as adequate at hour 72, although its cumulative seven-day demand coverage "
            f"is {c['coverage_pct']:.2f}%, reflecting shortages at other times.")
    monkeypatch.setattr(gemini, "_generate", lambda *args: text)
    result, _, check = gemini.gemini_explanation(g)
    assert result == text and check == "passed"
