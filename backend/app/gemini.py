"""Plain-English explanations, grounded in server-side simulation results.

Gemini sees only a JSON bundle of numbers that the backend computed itself.
The client cannot supply numbers. Every number in Gemini's answer is checked
against that bundle (``unsupported_numbers``); if any figure cannot be matched,
or if GEMINI_API_KEY is missing, or the call fails or times out, we return a
template explanation (source "fallback") built from the same bundle.
"""

from __future__ import annotations

import json
import logging
import os
import re

from .evaluation import compare_payload, simulate_payload, snapshot_hour
from .interventions import evaluate_interventions
from .scenario_params import BASELINE, Params, variant
from .gemini_retry import HTTP_TIMEOUT_MS, generate_with_retry

log = logging.getLogger("uvicorn.error")

DEFAULT_MODEL = "gemini-flash-latest"

SYSTEM_INSTRUCTION = """You explain the output of a humanitarian food-allocation simulation to staff of aid organisations.
Rules:
- Use ONLY the facts and numbers in the provided JSON. Do not add statistics, places, organisations, dates, causes or events that are not in it.
- Do not do your own arithmetic. Quote numbers as given (you may round them, e.g. 297,052 -> about 297,000).
- Never claim lives saved, deaths, or real-world impact. These are simulation outcomes, not measured aid deliveries.
- Population figures are partly observed and partly interpolated or split by assumption. Supply, capacity, logistics and any parameter overrides are SIMULATED or hypothetical assumptions. Say so briefly.
- Respect provenance_notes and forecast_information_at_first_decision. Retrospective scoring evidence is not contemporaneous planner knowledge. A hypothetical planning prior estimates demand when eligible reports are absent; it is NOT a measured or verified population count, and reports replace it rather than being added. Missing eligible reports do NOT mean zero people. Never describe this restricted model information set as everything historical planners actually knew.
- Units: one food unit = one person's daily ration, so unmet units = unmet person-days.
- The optimizer minimises priority-weighted unmet need, not necessarily the unweighted total. Label both distinctly. A person-day equivalence is NOT a count of actual people reached. Adequate status at hour 72 does not erase shortages earlier in the 168-hour horizon.
- TEMPORAL SCOPES ARE DISTINCT: whenever you mention a community's adequate/warning/critical status, explicitly say "at hour 72" (or "at the +72-hour snapshot") in that sentence. Status never describes the entire week. Coverage percentages and unmet person-days are cumulative across the full 168 hours (seven days), NOT hour-72 coverage or shortage. Say "cumulative seven-day demand coverage" or "unmet person-days over 168 hours" alongside these quantities. A community can recover by hour 72 after earlier shortages, or face shortages later. For example, use computed values in this form: "[Community] is classified as adequate at hour 72, although its cumulative seven-day demand coverage is [computed coverage]%, reflecting shortages at other times." Never invent or copy example numbers. Do not say only "adequate with X% coverage" or imply adequate for the whole week.
Answer, in this order, in short plain paragraphs (no headings, no bullet lists, under 300 words):
1) what happened in this simulation; 2) which communities face the greatest shortages; 3) why food was allocated this way;
4) how the chosen strategy compares with the alternatives; 5) which constraints limit the response, using the intervention comparison;
6) the key assumptions and uncertainties.
If the JSON contains a "user_question", answer that question first in 2-4 sentences using only the JSON, then give the summary."""


def build_grounding(scenario_id: str, delay_hours: int, policy: str, params: Params = BASELINE) -> dict:
    scn = variant(scenario_id, params.key())
    sim = simulate_payload(scenario_id, delay_hours, policy, params=params)
    cmp = compare_payload(scenario_id, delay_hours, params=params)
    ivs = evaluate_interventions(scenario_id, delay_hours, policy, params)
    return {
        "scenario": {
            "id": scn.id,
            "name": scn.name,
            "data_type": scn.data_type,
            "description": scn.description,
            "horizon_hours": scn.horizon,
            "horizon_days": scn.horizon / 24,
            "start_time": scn.start_time.isoformat(),
            "operations_label": scn.operations.get("_label", ""),
        },
        "selected_policy": policy,
        "delay_hours": delay_hours,
        "effective_parameters": sim["effective_parameters"],
        "information_mode": "decision_time (planners only see observations published before each decision)",
        "provenance_notes": list(scn.validation_warnings),
        "time_scopes": {
            "status_snapshot_hour": snapshot_hour(scn),
            "cumulative_start_hour": 0,
            "cumulative_end_hour": scn.horizon,
            "status_scope": "Community classification at the snapshot only; never a whole-week classification.",
            "coverage_scope": "coverage_pct and demand_coverage_pct are cumulative demand coverage over the full horizon.",
            "unmet_scope": "unmet_person_days accumulates all hourly deficits over the full horizon, before and after the snapshot.",
        },
        "result": {
            "total_unmet_person_days": sim["total_unmet_person_days"],
            "weighted_unmet_person_days": sim["weighted_unmet_person_days"],
            "marginal_delay_cost_per_hour": sim["marginal_delay_cost_per_hour"],
            "marginal_delay_convention": sim["marginal_delay_convention"],
            "demand_coverage_pct": sim["demand_coverage_pct"],
            "remaining_stock_units": sim["remaining_stock_units"],
            "diagnostics": sim["diagnostics"],
        },
        "communities": [
            {
                **{k: c[k] for k in (
                    "name", "status", "priority_weight", "transit_hours", "population", "allocated_units",
                    "arrival_hour", "time_to_shortage_hours", "unmet_person_days", "coverage_pct", "data_label",
                )},
                "status_snapshot_hour": c["snapshot_hour"],
                "coverage_horizon_hours": scn.horizon,
                "unmet_horizon_hours": scn.horizon,
            }
            for c in sim["communities"]
        ],
        "policy_comparison": cmp["strategies"],
        "impact_summary": cmp["impact_summary"],
        "perfect_information_benchmark": cmp["perfect_information_benchmark"],
        "interventions": [
            {k: i[k] for k in ("label", "status", "total_unmet_person_days", "unmet_person_days_reduced", "improvement_pct", "tradeoffs")}
            for i in ivs["interventions"]
        ],
        "intervention_headline": ivs["headline"],
        "status_rule": "critical = unmet demand at hour 72; warning = unmet demand in hours 73-96; adequate = neither",
    }


# ------------------------------------------------------------ number checking

_NUM_RE = re.compile(r"(?<![\w.])(\d[\d,]*(?:\.\d+)?)\s*(k\b|thousand|million|m\b)?", re.IGNORECASE)
_SCALE = {"k": 1e3, "thousand": 1e3, "m": 1e6, "million": 1e6}


def _collect(obj, out: list[float]) -> None:
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        out.append(abs(float(obj)))
    elif isinstance(obj, str):
        out.extend(abs(float(m.group(1).replace(",", ""))) for m in _NUM_RE.finditer(obj))
    elif isinstance(obj, dict):
        for v in obj.values():
            _collect(v, out)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            _collect(v, out)


def unsupported_numbers(text: str, grounding: dict) -> list[str]:
    """Numbers in ``text`` that match no computed value (within 2% or rounding). Small counts (<= 12) are allowed."""
    known: list[float] = []
    _collect(grounding, known)
    bad = []
    for m in _NUM_RE.finditer(text):
        v = float(m.group(1).replace(",", "")) * _SCALE.get((m.group(2) or "").lower(), 1.0)
        if v <= 12:
            continue
        if not any(abs(v - g) <= max(0.6, 0.02 * g) for g in known):
            bad.append(m.group(0).strip())
    return bad


# ------------------------------------------------------------ explanations


def _fmt(x: float) -> str:
    return f"{x:,.0f}"


def ambiguous_time_scope(text: str) -> bool:
    """Reject unscoped status claims, even when all their numbers are grounded.

    This conservative language guard is not a general semantic verifier. Fail
    closed to the deterministic explanation instead of silently rewriting Gemini.
    """
    status = r"\b(?:adequate|critical|warning|at[- ]risk)\b"
    at_snapshot = r"\b(?:hour\s*72|72\s*[- ]?\s*(?:hours?|h))\b"
    horizon = r"\b(?:168\s*[- ]?\s*(?:hours?|h)|(?:seven|7)[- ]day(?:s)?|week)\b"
    for sentence in re.split(r"(?<=[.!?])\s+|\n+", text):
        if not re.search(status, sentence, re.I):
            continue
        if not re.search(at_snapshot, sentence, re.I):
            return True
        if re.search(rf"{status}\s+(?:(?:for|throughout|across|over)\s+)?(?:the\s+)?(?:whole|entire|full|all)[- ]*(?:week|168\s*hours)", sentence, re.I):
            return True
        if re.search(rf"{status}\s+(?:for|throughout|across|over)\s+(?:(?:the|whole|entire|full|all)\s+)*(?:week|(?:seven|7)[- ]days|168\s*hours)", sentence, re.I):
            return True
        if re.search(r"\b(?:coverage|unmet|person-days)\b|%", sentence, re.I) and not re.search(horizon, sentence, re.I):
            return True
    return False


def deterministic_explanation(g: dict) -> str:
    r, d = g["result"], g["result"]["diagnostics"]
    comps = sorted(g["policy_comparison"], key=lambda s: s["total_unmet_person_days"])
    best, worst = comps[0], comps[-1]
    worst_comm = sorted(g["communities"], key=lambda c: -c["unmet_person_days"])
    crit = [c["name"] for c in g["communities"] if c["status"] == "critical"]
    days = g["scenario"]["horizon_days"]
    ep = g["effective_parameters"]
    paras = [
        f"With a {g['delay_hours']}-hour response delay, the {g['selected_policy']} strategy leaves "
        f"{_fmt(r['total_unmet_person_days'])} unmet person-days over {days:g} days ({r['demand_coverage_pct']:.1f}% of "
        f"food needs met). The marginal change for an extra hour of delay is {_fmt(r['marginal_delay_cost_per_hour'])} person-days.",
        f"The largest shortfalls are at {worst_comm[0]['name']} ({_fmt(worst_comm[0]['unmet_person_days'])} person-days) "
        f"and {worst_comm[1]['name']} ({_fmt(worst_comm[1]['unmet_person_days'])})."
        + (f" At hour 72, {', '.join(crit)} {'is' if len(crit) == 1 else 'are'} critical." if crit else ""),
        "Community classifications are snapshots at hour 72; coverage and unmet person-days are cumulative over all 168 hours. "
        + " ".join(
            f"{c['name']} is classified as {c['status']} at hour 72, "
            f"while its cumulative seven-day demand coverage is {c['coverage_pct']:.2f}% "
            f"({_fmt(c['unmet_person_days'])} unmet person-days over 168 hours)."
            + (" Adequate at hour 72 does not erase shortages at other times." if c["status"] == "adequate" and c["unmet_person_days"] > 0 else "")
            for c in g["communities"]
        ),
        f"The priority-weighted objective is {_fmt(r['weighted_unmet_person_days'])} weighted person-days, distinct from the unweighted food gap. "
        "The optimizer minimizes that weighted objective with linear programming, giving new arrivals 1.5x priority, sending food "
        "ahead of need while trucks are free, and replanning daily or when new displacement reports arrive. It only "
        "uses reports already published at each decision.",
        f"Across strategies with identical resources, {best['policy']} has the lowest unweighted unmet need here ({_fmt(best['total_unmet_person_days'])}) "
        f"and {worst['policy']} the highest ({_fmt(worst['total_unmet_person_days'])}). This ranking can differ from the weighted objective. With perfect hindsight, the planner "
        f"could reach {_fmt(g['perfect_information_benchmark']['total_unmet_person_days'])}: the gap is the cost of not knowing.",
        f"Transport capacity was fully used in {d['capacity_binding_share_pct']:.0f}% of dispatch hours and the depot "
        f"was empty in {d['depot_empty_share_pct']:.0f}% of them. {g['intervention_headline']}",
        "Population figures combine dated IOM DTM and MSF reports with interpolation and an assumed split across "
        "hypothetical reception sites; supply, capacity and transit times are simulated"
        + ("" if ep["is_baseline"] else ", and this run uses hypothetical parameter changes")
        + ". " + " ".join(g.get("provenance_notes", []))
        + " Adequate status at hour 72 does not erase earlier shortages accumulated over the full horizon. Person-day equivalents are not counts of actual people reached. These are simulation outcomes, not measured deliveries or lives saved.",
    ]
    return "\n\n".join(paras)


def _generate(key: str, model: str, contents: str) -> str:
    from google import genai
    from google.genai import types

    with genai.Client(api_key=key, http_options=types.HttpOptions(
        timeout=HTTP_TIMEOUT_MS, retry_options=types.HttpRetryOptions(attempts=1)
    )) as client:
        resp = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(system_instruction=SYSTEM_INSTRUCTION, temperature=0.2, max_output_tokens=1200),
        )
    return (resp.text or "").strip()


def gemini_explanation(grounding: dict) -> tuple[str | None, str | None, str]:
    """Returns (text, model, check). ``check`` is 'passed' or the reason Gemini's text was not used."""
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return None, None, "gemini_not_configured"
    model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL)
    try:
        text = generate_with_retry("explain", lambda: _generate(key, model, "Explain these computed results:\n" + json.dumps(grounding, indent=1)))
    except Exception:  # Retry helper emits status-only diagnostics; never log contents.
        return None, None, "gemini_failed"
    if not text:
        return None, None, "gemini_empty"
    bad = unsupported_numbers(text, grounding)
    if bad:
        log.warning("Gemini explanation contained %d unsupported number(s); using fallback", len(bad))
        return None, None, "failed: unsupported numbers " + ", ".join(bad[:5])
    if ambiguous_time_scope(text):
        log.warning("Gemini explanation contained ambiguous temporal scope; using fallback")
        return None, None, "failed: ambiguous time scope"
    return text, model, "passed"


def explain(scenario_id: str, delay_hours: int, policy: str, params: Params = BASELINE, question: str | None = None) -> dict:
    grounding = build_grounding(scenario_id, delay_hours, policy, params)
    if question:
        grounding["user_question"] = question
    text, model, check = gemini_explanation(grounding)
    if text:
        return {"explanation": text, "source": "gemini", "model": model, "grounding": grounding,
                "question": question, "grounding_check": check}
    fallback = deterministic_explanation(grounding)
    if question:
        fallback = (
            "Gemini is not available, so this question cannot be answered in free text. The computed results "
            "relevant to most questions are summarised below.\n\n" + fallback
        )
    return {"explanation": fallback, "source": "fallback", "model": None, "grounding": grounding,
            "question": question, "grounding_check": check}
