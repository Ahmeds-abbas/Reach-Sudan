"""'What would help most?': rank operational interventions by modelled effect.

Each candidate changes one or more operational parameters relative to the
user's scenario. The candidate is then re-simulated with the same policy,
information mode and evaluation horizon, and compared with that scenario.
Every number comes from a full simulation run (including the LP for the
optimized policy).

This ranks *modelled effectiveness* (unmet person-days avoided in the model).
It is not a cost-effectiveness ranking: the interventions have no costs
attached, and a reduction in modelled unmet need is not verified real-world
impact.
"""

from __future__ import annotations

from .evaluation import MAX_DELAY_HOURS, diagnostics, run
from .forecasting import DECISION_TIME
from .scenario_params import MULT_MAX, MULT_MIN, Params, effective_parameters, variant

DEFAULT_INTERVENTIONS = [
    {"id": "earlier_delivery", "label": "Deliver aid 12 hours earlier", "delay_change_hours": -12},
    {"id": "faster_data", "label": "Displacement reports reach planners 12 hours sooner", "information_lead_change_hours": 12},
    {"id": "more_food", "label": "Increase available food by 20%", "food_supply_factor": 1.2},
    {"id": "more_transport", "label": "Increase hourly transport capacity by 20%", "transport_capacity_factor": 1.2},
]
MAX_INFO_LEAD = 72


def _clamp(x, lo, hi):
    return min(max(x, lo), hi)


def _apply(base: Params, delay: int, spec: dict) -> tuple[Params, int, list[str]]:
    """Apply one intervention to the user's scenario. Returns (params, delay, notes about clamping)."""
    notes = []
    new_delay = delay + int(spec.get("delay_change_hours", 0))
    if not 0 <= new_delay <= MAX_DELAY_HOURS:
        notes.append(f"Delay limited to the supported 0-{MAX_DELAY_HOURS} h range.")
        new_delay = _clamp(new_delay, 0, MAX_DELAY_HOURS)

    def scaled(value: float, factor_key: str, label: str) -> float:
        new = value * float(spec.get(factor_key, 1.0))
        if not MULT_MIN <= new <= MULT_MAX:
            notes.append(f"{label} limited to the supported {MULT_MIN:g}-{MULT_MAX:g}x range.")
            new = _clamp(new, MULT_MIN, MULT_MAX)
        return new

    lead = base.information_lead_hours + int(spec.get("information_lead_change_hours", 0))
    if not 0 <= lead <= MAX_INFO_LEAD:
        notes.append(f"Information lead limited to 0-{MAX_INFO_LEAD} h.")
        lead = _clamp(lead, 0, MAX_INFO_LEAD)
    params = Params(
        food_supply_multiplier=scaled(base.food_supply_multiplier, "food_supply_factor", "Food supply"),
        demand_multiplier=base.demand_multiplier,
        transport_capacity_multiplier=scaled(base.transport_capacity_multiplier, "transport_capacity_factor", "Transport capacity"),
        information_lead_hours=lead,
    )
    return params, new_delay, notes


def _tradeoffs(spec: dict, base_diag: dict, cand_diag: dict, reduction: float) -> list[str]:
    """Plain statements derived from computed diagnostics, explaining why an intervention did or did not help."""
    out = []
    if spec.get("food_supply_factor", 1.0) > 1.0:
        if base_diag["depot_empty_share_pct"] < 1.0:
            out.append(
                "The depot never ran out of food in the current scenario, so extra food cannot be delivered any faster: "
                f"transport capacity was fully used in {base_diag['capacity_binding_share_pct']:.0f}% of dispatch hours."
            )
        else:
            out.append(f"Food ran out at the depot in {base_diag['depot_empty_share_pct']:.0f}% of dispatch hours, so more food helps.")
    if spec.get("transport_capacity_factor", 1.0) > 1.0:
        out.append(
            f"Transport capacity was fully used in {base_diag['capacity_binding_share_pct']:.0f}% of dispatch hours in the "
            f"current scenario (and {cand_diag['capacity_binding_share_pct']:.0f}% with the extra capacity)."
        )
        if reduction <= 0:
            out.append("Extra trucks help little here: the binding limits are elsewhere (timing, forecasts or food stock).")
    if spec.get("delay_change_hours", 0) < 0:
        out.append("Earlier delivery adds dispatch hours before demand peaks; its value depends on how long initial stocks last.")
    if spec.get("information_lead_change_hours", 0) > 0:
        out.append(
            "Faster reporting changes only when planners learn the displacement counts, not the counts themselves. "
            "Its value depends on the forecasting rule and can be negative when a new report shifts a naive forecast."
        )
    return out


def evaluate_interventions(
    scenario_id: str, delay_hours: int, policy: str, base_params: Params, custom: list[dict] | None = None,
    mode: str = DECISION_TIME,
) -> dict:
    scn = variant(scenario_id, base_params.key())
    base = run(scenario_id, policy, delay_hours, mode, base_params.key())
    base_diag = diagnostics(scn, base)
    days = scn.horizon / 24.0
    candidates = []
    for spec in custom or DEFAULT_INTERVENTIONS:
        params, delay, notes = _apply(base_params, delay_hours, spec)
        unchanged = params.key() == base_params.key() and delay == delay_hours
        res = run(scenario_id, policy, delay, mode, params.key())
        reduction = base.total_unmet - res.total_unmet
        cand_diag = diagnostics(variant(scenario_id, params.key()), res)
        candidates.append(
            {
                "id": spec["id"],
                "label": spec["label"],
                "status": "no_change" if unchanged else ("clamped" if notes else "ok"),
                "total_unmet_person_days": round(res.total_unmet, 1),
                "unmet_person_days_reduced": round(reduction, 1),
                "improvement_pct": round(100.0 * reduction / base.total_unmet, 2) if base.total_unmet > 0 else 0.0,
                "weighted_unmet_person_days_reduced": round(base.weighted_unmet - res.weighted_unmet, 1),
                "equivalent_people_fully_fed_for_horizon": round(reduction / days),
                "demand_coverage_pct": round(res.coverage_pct, 2),
                "parameter_change": _describe_change(base_params, delay_hours, params, delay),
                "effective_parameters": effective_parameters(scenario_id, params, delay, policy),
                "tradeoffs": _tradeoffs(spec, base_diag, cand_diag, reduction) + notes,
            }
        )
    ranked = sorted(candidates, key=lambda c: (-c["unmet_person_days_reduced"], c["id"]))
    for i, c in enumerate(ranked, 1):
        c["rank"] = i
    best = ranked[0] if ranked and ranked[0]["unmet_person_days_reduced"] > 0 else None
    return {
        "scenario_id": scenario_id,
        "policy": policy,
        "delay_hours": delay_hours,
        "information_mode": mode,
        "baseline": {
            "label": "Current scenario (your parameters)",
            "total_unmet_person_days": round(base.total_unmet, 1),
            "weighted_unmet_person_days": round(base.weighted_unmet, 1),
            "demand_coverage_pct": round(base.coverage_pct, 2),
            "effective_parameters": effective_parameters(scenario_id, base_params, delay_hours, policy),
            "diagnostics": base_diag,
        },
        "interventions": ranked,
        "most_effective": best["id"] if best else None,
        "headline": (
            f"In this model, '{best['label']}' avoids the most unmet need: {best['unmet_person_days_reduced']:,.0f} "
            f"person-days ({best['improvement_pct']:.1f}%), equivalent to {best['equivalent_people_fully_fed_for_horizon']:,} "
            f"people fed for all {days:g} days."
            if best
            else "None of the candidate interventions reduces modelled unmet need in this scenario."
        ),
        "note": "Ranks modelled effectiveness only (unmet person-days avoided in the simulation), not cost-effectiveness: "
        "no intervention costs are included. Results are simulation outcomes under simulated logistics, not verified "
        "real-world impact or lives saved.",
    }


def _describe_change(before: Params, d0: int, after: Params, d1: int) -> dict:
    change = {}
    if d1 != d0:
        change["delay_hours"] = {"from": d0, "to": d1}
    for field in ("food_supply_multiplier", "transport_capacity_multiplier", "information_lead_hours"):
        a, b = getattr(before, field), getattr(after, field)
        if round(a, 9) != round(b, 9):
            change[field] = {"from": round(a, 6), "to": round(b, 6)}
    return change
