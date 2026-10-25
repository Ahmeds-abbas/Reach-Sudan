"""Side-by-side scenario comparison, export-ready briefings and the guided demo configuration.

Everything here is assembled from the same deterministic simulation runs as the
other endpoints; nothing is hard-coded.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone

from .data_loader import DATA_DIR, get_scenario
from .evaluation import compare_payload, monte_carlo, simulate_payload
from .interventions import evaluate_interventions
from .scenario_params import Params

DISCLAIMERS = [
    "Results are outcomes of a simulation, not measured aid deliveries.",
    "One food unit is one person's daily ration; unmet person-days measure a modelled food gap, not deaths or health outcomes.",
    "Displacement evidence has mixed verification levels (MSF primary webpages, indexed IOM webpages, and secondary reports); "
    "the hourly trajectory is interpolated and the split across reception sites is hypothetical.",
    "The March Tawila caseload is retrospective evidence published in October, excluded from April decision-time forecasts. "
    "Missing planner information is not zero population: configured hypothetical planning priors are separate assumptions, "
    "superseded by eligible reports. See effective-parameter notes and source verification dates.",
    "Food supply, transport capacity, transit times, delivery windows and priority weights are simulated assumptions.",
    "Monte Carlo percentiles describe spread under assumed distributions; they are not calibrated confidence intervals.",
    "Intervention rankings compare modelled effectiveness only; no costs are included.",
]


def _summary(scenario_id: str, delay_hours: int, policy: str, params: Params) -> dict:
    sim = simulate_payload(scenario_id, delay_hours, policy, params=params)
    return {
        "effective_parameters": sim["effective_parameters"],
        "total_unmet_person_days": sim["total_unmet_person_days"],
        "weighted_unmet_person_days": sim["weighted_unmet_person_days"],
        "demand_coverage_pct": sim["demand_coverage_pct"],
        "marginal_delay_cost_per_hour": sim["marginal_delay_cost_per_hour"],
        "remaining_stock_units": sim["remaining_stock_units"],
        "communities": [
            {k: c[k] for k in ("id", "name", "status", "unmet_person_days", "allocated_units", "coverage_pct", "arrival_hour")}
            for c in sim["communities"]
        ],
    }


def compare_scenarios(scenario_id: str, policy: str, a: dict, b: dict) -> dict:
    """a/b: {"label", "delay_hours", "params": Params}."""
    sa = _summary(scenario_id, a["delay_hours"], policy, a["params"])
    sb = _summary(scenario_id, b["delay_hours"], policy, b["params"])
    sa["label"], sb["label"] = a["label"], b["label"]
    diff = sb["total_unmet_person_days"] - sa["total_unmet_person_days"]
    pct = 100.0 * diff / sa["total_unmet_person_days"] if sa["total_unmet_person_days"] > 0 else 0.0
    ca = {c["id"]: c for c in sa["communities"]}
    days = get_scenario(scenario_id).horizon / 24.0
    better = b["label"] if diff < 0 else a["label"] if diff > 0 else None
    return {
        "scenario_id": scenario_id,
        "policy": policy,
        "a": sa,
        "b": sb,
        "difference": {
            "unmet_person_days_b_minus_a": round(diff, 1),
            "pct_change_b_vs_a": round(pct, 2),
            "demand_coverage_pct_points_b_minus_a": round(sb["demand_coverage_pct"] - sa["demand_coverage_pct"], 2),
            "equivalent_people_fully_fed_for_horizon": round(abs(diff) / days),
            "communities": [
                {
                    "id": c["id"],
                    "name": c["name"],
                    "status_a": ca[c["id"]]["status"],
                    "status_b": c["status"],
                    "unmet_person_days_b_minus_a": round(c["unmet_person_days"] - ca[c["id"]]["unmet_person_days"], 1),
                }
                for c in sb["communities"]
            ],
        },
        "headline": (
            f"'{better}' leaves {abs(diff):,.0f} fewer unmet person-days ({abs(pct):.1f}%), equivalent to "
            f"{round(abs(diff) / days):,} people fed for all {days:g} days."
            if better
            else "Both scenarios give the same modelled outcome."
        ),
    }


def _sources() -> list[dict]:
    registry = json.loads((DATA_DIR / "raw" / "sources.json").read_text(encoding="utf-8"))["sources"]
    return [{"id": k, "publisher": v["publisher"], "title": v["title"], "url": v["url"]} for k, v in registry.items()]


def briefing(
    scenario_id: str, delay_hours: int, policy: str, params: Params,
    include_uncertainty: bool = True, n_samples: int = 200, seed: int = 42,
) -> dict:
    scn = get_scenario(scenario_id)
    sim = simulate_payload(scenario_id, delay_hours, policy, params=params)
    cmp = compare_payload(scenario_id, delay_hours, params=params)
    ivs = evaluate_interventions(scenario_id, delay_hours, policy, params)
    unc = None
    if include_uncertainty:
        mc = monte_carlo(scenario_id, delay_hours, [policy], n_samples, seed, params=params)
        r = mc["results"][0]
        unc = {
            "n_samples": n_samples, "seed": seed,
            "p10_unmet_person_days": r["p10_unmet_person_days"],
            "p50_unmet_person_days": r["p50_unmet_person_days"],
            "p90_unmet_person_days": r["p90_unmet_person_days"],
            "prob_any_community_critical": r["prob_any_community_critical"],
            "assumptions": mc["assumptions"],
            "note": mc["interval_note"],
        }
    observations = [
        {"id": o.id, "value": o.value, "value_type": o.value_type, "observed": o.observed_end,
         "published": o.publication_date or "Unknown (excluded from planner information)",
         "source_id": o.source_id, "verification_status": o.verification_status}
        for o in scn.observations
    ]
    doc = {
        "title": f"Operational briefing: {scn.name}",
        "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "scenario": {"id": scn.id, "name": scn.name, "data_type": scn.data_type,
                     "start_time": scn.start_time.isoformat(), "horizon_hours": scn.horizon},
        "confirmed_parameters": sim["effective_parameters"],
        "strategy": policy,
        "results": {k: sim[k] for k in ("total_unmet_person_days", "weighted_unmet_person_days", "demand_coverage_pct",
                                        "marginal_delay_cost_per_hour", "remaining_stock_units")},
        "key_community_outcomes": [
            {k: c[k] for k in ("name", "status", "unmet_person_days", "allocated_units", "coverage_pct", "arrival_hour", "data_label")}
            for c in sim["communities"]
        ],
        "policy_comparison": cmp["strategies"],
        "impact_summary": cmp["impact_summary"],
        "perfect_information_benchmark": cmp["perfect_information_benchmark"],
        "interventions": [{k: i[k] for k in ("rank", "label", "unmet_person_days_reduced", "improvement_pct", "status")}
                          for i in ivs["interventions"]],
        "intervention_headline": ivs["headline"],
        "uncertainty": unc,
        "data_labels": {
            "historical": "Displacement observations (IOM DTM, MSF, OCHA/ACAPS): see observations below",
            "interpolated": "Hourly population between observations",
            "hypothetical": "Reception-site split; any parameter overrides",
            "simulated": scn.operations.get("_label", "Operational assumptions"),
        },
        "observations": observations,
        "sources": _sources(),
        "disclaimers": DISCLAIMERS,
    }
    doc["markdown"] = _markdown(doc)
    return doc


def _rel(m: float, hypothetical: bool = False) -> str:
    if abs(m - 1.0) < 1e-9:
        return "baseline"
    return f"{m:.2f}x baseline" + (", hypothetical" if hypothetical else "")


def _markdown(d: dict) -> str:
    p, r = d["confirmed_parameters"], d["results"]
    lines = [
        f"# {d['title']}",
        f"_Generated {d['generated_at']} · {d['scenario']['data_type'].replace('_', ' ')} · {d['scenario']['horizon_hours']} h horizon_",
        "",
        "## Scenario parameters",
        f"- Response delay: {p['delay_hours']} h · Strategy: {d['strategy']}",
        f"- Food supply: {p['food_supply_units']:,.0f} units ({_rel(p['food_supply_multiplier'])})",
        f"- Demand: {p['demand_units']:,.0f} units ({_rel(p['demand_multiplier'], hypothetical=True)})",
        f"- Transport capacity: {p['transport_capacity_units_per_day']:,.0f} units/day ({_rel(p['transport_capacity_multiplier'])})",
    ] + [f"- {note}" for note in p.get("notes", [])] + ([f"- Displacement reports available up to {p['information_lead_hours']} h sooner (counterfactual)"]
         if p.get("information_lead_hours") else []) + [
        "",
        "## Results",
        f"- Unmet need: **{r['total_unmet_person_days']:,.0f} person-days** ({r['demand_coverage_pct']:.1f}% of food needs met)",
        f"- Priority-weighted objective: {r['weighted_unmet_person_days']:,.0f} weighted person-days (distinct from unweighted unmet need).",
        "- The optimizer minimizes priority-weighted unmet need; it need not minimize the unweighted total under decision-time forecasts.",
        f"- Each extra hour of delay: about {r['marginal_delay_cost_per_hour']:,.0f} person-days",
        "- Community status is a +72-hour snapshot. Adequate status does not erase earlier shortages; unmet person-days accumulate over all 168 hours.",
        "- Person-day equivalents are not actual people reached or lives saved.",
        "",
        "| Community | Status at 72 h | Unmet person-days | Food delivered |",
        "|---|---|---|---|",
    ]
    lines += [f"| {c['name']} | {c['status']} | {c['unmet_person_days']:,.0f} | {c['allocated_units']:,.0f} |"
              for c in d["key_community_outcomes"]]
    lines += ["", "## Strategy comparison"]
    lines += [f"- {s['policy']}: {s['total_unmet_person_days']:,.0f} person-days ({s['demand_coverage_pct']:.1f}% met)"
              for s in d["policy_comparison"]]
    lines += ["", "## What would help most", d["intervention_headline"]]
    lines += [f"{i['rank']}. {i['label']}: {abs(i['unmet_person_days_reduced']):,.0f} person-days "
              f"{'increased unmet need' if i['unmet_person_days_reduced'] < 0 else 'reduced unmet need' if i['unmet_person_days_reduced'] > 0 else 'change in unmet need'} "
              f"({abs(i['improvement_pct']):.1f}% {'increase' if i['unmet_person_days_reduced'] < 0 else 'reduction'})"
              for i in d["interventions"]]
    if d["uncertainty"]:
        u = d["uncertainty"]
        lines += ["", "## Uncertainty",
                  f"- {u['n_samples']} simulated variations (seed {u['seed']}): 10th–90th percentile "
                  f"{u['p10_unmet_person_days']:,.0f}–{u['p90_unmet_person_days']:,.0f} person-days (median {u['p50_unmet_person_days']:,.0f}).",
                  f"- {u['note']}"]
    lines += ["", "## Sources"] + [f"- {s['publisher']}: {s['title']} ({s['url']})" for s in d["sources"]]
    lines += ["", "## Limitations"] + [f"- {x}" for x in d["disclaimers"]]
    return "\n".join(lines)


DEMO_STEPS = [
    {"step": 1, "title": "The crisis, acting immediately", "endpoint": "POST /api/simulate",
     "request": {"scenario_id": "tawila_2025", "delay_hours": 0, "policy": "optimized"}},
    {"step": 2, "title": "The cost of waiting one day", "endpoint": "POST /api/simulate",
     "request": {"scenario_id": "tawila_2025", "delay_hours": 24, "policy": "optimized"}},
    {"step": 3, "title": "Describe a situation in plain language", "endpoint": "POST /api/parse-scenario",
     "request": {"scenario_id": "tawila_2025",
                 "text": "Deliveries may be delayed by 24 hours and we have 30% less transport capacity than usual."}},
    {"step": 4, "title": "What would help most?", "endpoint": "POST /api/interventions",
     "request": {"scenario_id": "tawila_2025", "delay_hours": 24, "policy": "optimized"}},
    {"step": 5, "title": "Two plans side by side", "endpoint": "POST /api/scenario-compare",
     "request": {"scenario_id": "tawila_2025", "policy": "optimized",
                 "a": {"label": "36 h delay, current trucks", "delay_hours": 36},
                 "b": {"label": "12 h delay, 20% more trucks", "delay_hours": 12,
                       "overrides": {"transport_capacity_multiplier": 1.2}}}},
]


def demo_config() -> dict:
    """The guided demo, with key numbers computed live from the deterministic engine."""
    base = Params()
    s0 = simulate_payload("tawila_2025", 0, "optimized", params=base)
    s24 = simulate_payload("tawila_2025", 24, "optimized", params=base)
    cmp = compare_payload("tawila_2025", 24, params=base)
    ivs = evaluate_interventions("tawila_2025", 24, "optimized", base)
    ab = compare_scenarios("tawila_2025", "optimized",
                           {"label": "36 h delay, current trucks", "delay_hours": 36, "params": base},
                           {"label": "12 h delay, 20% more trucks", "delay_hours": 12, "params": Params(1, 1, 1.2)})
    return {
        "scenario_id": "tawila_2025",
        "steps": DEMO_STEPS,
        "computed_highlights": {
            "unmet_person_days_at_0h": s0["total_unmet_person_days"],
            "unmet_person_days_at_24h": s24["total_unmet_person_days"],
            "extra_unmet_person_days_from_24h_wait": round(s24["total_unmet_person_days"] - s0["total_unmet_person_days"], 1),
            "marginal_cost_per_hour_at_24h": s24["marginal_delay_cost_per_hour"],
            "optimizer_vs_proportional_at_24h": next(c for c in cmp["impact_summary"]["comparisons"] if c["reference_policy"] == "proportional"),
            "hindsight_benchmark_at_24h": cmp["perfect_information_benchmark"]["total_unmet_person_days"],
            "intervention_headline_at_24h": ivs["headline"],
            "scenario_compare_headline": ab["headline"],
        },
        "note": "All highlights are computed live by the deterministic engine; re-running gives identical values.",
    }
