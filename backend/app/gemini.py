"""Plain-English explanations, grounded in server-side simulation results.

Gemini sees only a JSON bundle of numbers that the backend computed itself.
The client cannot supply numbers. If GEMINI_API_KEY is missing, or the call
fails or times out, we return a template explanation (source "fallback") built from
the same bundle.
"""

from __future__ import annotations

import json
import logging
import os

from .data_loader import get_scenario
from .evaluation import compare_payload, simulate_payload
from .scenario_params import BASELINE, Params

log = logging.getLogger(__name__)

DEFAULT_MODEL = "gemini-flash-latest"

SYSTEM_INSTRUCTION = """You explain the output of a humanitarian food-allocation simulation to non-specialists.
Rules:
- Use ONLY the facts in the provided JSON. Do not add statistics, places, organisations, dates or events that are not in it.
- Never claim lives saved, deaths, or real-world impact. These are simulation outcomes, not measured aid deliveries.
- The population figures are partly observed and partly interpolated or split by assumption. Supply, capacity and logistics are SIMULATED assumptions. Say so.
- Explain: why the allocations differ between policies, which constraints bind, how the response delay changes outcomes, and the main assumptions and uncertainties.
- Units: one food unit = one person's daily food requirement, so unmet units = unmet person-days.
- About 200-280 words, plain prose, no headings, no bullet lists."""


def build_grounding(scenario_id: str, delay_hours: int, policy: str, params: Params = BASELINE) -> dict:
    scn = get_scenario(scenario_id)
    sim = simulate_payload(scenario_id, delay_hours, policy, params=params)
    cmp = compare_payload(scenario_id, delay_hours, params=params)
    return {
        "scenario": {
            "id": scn.id,
            "name": scn.name,
            "data_type": scn.data_type,
            "description": scn.description,
            "horizon_hours": scn.horizon,
            "start_time": scn.start_time.isoformat(),
            "operations_label": scn.operations.get("_label", ""),
        },
        "selected_policy": policy,
        "delay_hours": delay_hours,
        "effective_parameters": sim["effective_parameters"],
        "information_mode": "decision_time (planners only see observations published before each decision)",
        "result": {
            "total_unmet_person_days": sim["total_unmet_person_days"],
            "marginal_delay_cost_per_hour": sim["marginal_delay_cost_per_hour"],
            "marginal_delay_convention": sim["marginal_delay_convention"],
            "demand_coverage_pct": sim["demand_coverage_pct"],
            "diagnostics": sim["diagnostics"],
        },
        "communities": [
            {
                k: c[k]
                for k in (
                    "name", "status", "priority_weight", "transit_hours", "population", "allocated_units",
                    "arrival_hour", "time_to_shortage_hours", "unmet_person_days", "coverage_pct", "data_label",
                )
            }
            for c in sim["communities"]
        ],
        "policy_comparison": cmp["strategies"],
        "perfect_information_benchmark": cmp["perfect_information_benchmark"],
        "status_thresholds": sim["status_thresholds"],
    }


def _fmt(x: float) -> str:
    return f"{x:,.0f}"


def deterministic_explanation(g: dict) -> str:
    r, d = g["result"], g["result"]["diagnostics"]
    comps = sorted(g["policy_comparison"], key=lambda s: s["total_unmet_person_days"])
    best, worst = comps[0], comps[-1]
    crit = [c["name"] for c in g["communities"] if c["status"] == "critical"]
    late = max(g["communities"], key=lambda c: c["unmet_person_days"])
    bench = g["perfect_information_benchmark"]
    parts = [
        f"With an additional response delay of {g['delay_hours']} hours, the {g['selected_policy']} policy leaves "
        f"{_fmt(r['total_unmet_person_days'])} unmet person-days over the {g['scenario']['horizon_hours']}-hour horizon "
        f"({r['demand_coverage_pct']:.1f}% of demand covered).",
        f"Each extra hour of delay at this point changes unmet need by {_fmt(r['marginal_delay_cost_per_hour'])} "
        f"person-days ({r['marginal_delay_convention']} one-hour difference).",
        f"Across policies under identical supply and capacity, {best['policy']} performs best here "
        f"({_fmt(best['total_unmet_person_days'])} unmet person-days) and {worst['policy']} worst "
        f"({_fmt(worst['total_unmet_person_days'])}). With perfect hindsight the LP could reach "
        f"{_fmt(bench['total_unmet_person_days'])}; the gap reflects both policy design and forecast error.",
        f"Dispatch capacity was fully used in {d['capacity_binding_share_pct']:.0f}% of the hours after the response "
        f"started, and the depot was empty in {d['depot_empty_share_pct']:.0f}% of them.",
        f"At the first decision hour, planners' forecast population was {_fmt(d['forecast_population_at_first_decision'])} "
        f"against a realised {_fmt(d['realised_population_at_first_decision'])}.",
        f"The largest shortfall is at {late['name']} ({_fmt(late['unmet_person_days'])} person-days).",
    ]
    if crit:
        parts.append(f"Communities in critical status at hour {g['status_thresholds']['snapshot_hour']} "
                     f"(unmet demand in that hour): {', '.join(crit)}.")
    parts.append(
        "Population figures combine dated observations with interpolation and an assumed split across sites; supply, "
        "capacity and transit times are simulated assumptions. These are simulation outcomes, not measured deliveries."
    )
    return " ".join(parts)


def gemini_explanation(grounding: dict) -> tuple[str, str] | None:
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        return None
    model = os.getenv("GEMINI_MODEL", DEFAULT_MODEL)
    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=key, http_options=types.HttpOptions(timeout=20_000))
        resp = client.models.generate_content(
            model=model,
            contents="Explain these computed results:\n" + json.dumps(grounding, indent=1),
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_INSTRUCTION, temperature=0.2, max_output_tokens=1024
            ),
        )
        text = (resp.text or "").strip()
        return (text, model) if text else None
    except Exception as exc:  # network, quota, model retirement: degrade gracefully
        log.warning("Gemini explanation failed: %s", exc)
        return None


def explain(scenario_id: str, delay_hours: int, policy: str, params: Params = BASELINE) -> dict:
    grounding = build_grounding(scenario_id, delay_hours, policy, params)
    got = gemini_explanation(grounding)
    if got:
        text, model = got
        return {"explanation": text, "source": "gemini", "model": model, "grounding": grounding}
    return {"explanation": deterministic_explanation(grounding), "source": "fallback", "model": None, "grounding": grounding}
