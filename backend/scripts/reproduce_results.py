"""Reproduce and validate the allocation comparison for the demo.

Runs every policy at every delay (0-72 h) under decision-time information,
plus the perfect-information LP benchmark. Checks the model invariants on
every run and checks optimality where the LP's objective and information
apply. Also runs a supply/capacity sensitivity check. Writes:

    data/processed/tawila_2025_delay_results.csv
    docs/results.md

Usage (from backend/):  python -m scripts.reproduce_results
The simulation is deterministic: re-running gives identical numbers.
"""

from __future__ import annotations

import csv
import dataclasses
import subprocess
import sys
import time
from pathlib import Path

import numpy as np

from app.data_loader import DATA_DIR, get_scenario
from app.evaluation import MAX_DELAY_HOURS, POLICIES, make_policy, run
from app.forecasting import DECISION_TIME, PERFECT
from app.simulation import dispatch_mask, simulate

SCENARIO = "tawila_2025"
DOCS = Path(__file__).resolve().parents[2] / "docs"
TOL = 1e-6


def check_invariants(scn, res) -> list[str]:
    errs = []
    prev = np.concatenate([scn.initial_inventory[:, None], res.inventory[:, :-1]], axis=1)
    if not np.allclose(res.inventory, prev + res.arrivals - res.demand + res.unmet, atol=1e-6):
        errs.append("inventory balance")
    if (res.inventory < -TOL).any() or (res.unmet < -TOL).any() or (res.dispatch < -TOL).any():
        errs.append("negative quantity")
    if ((res.unmet > TOL) & (res.inventory > TOL)).any():
        errs.append("unmet demand while stock available")
    if (res.dispatch.sum(axis=0) > scn.capacity + TOL).any():
        errs.append("capacity exceeded")
    if res.dispatch.sum() > scn.depot_initial_stock + scn.depot_inflow.sum() + TOL:
        errs.append("supply exceeded")
    if res.dispatch[:, : res.delay_hours].sum() > 0:
        errs.append("dispatch before delay")
    if (res.dispatch[~dispatch_mask(scn, res.delay_hours)] > TOL).any():
        errs.append("dispatch outside delivery window")
    if not np.isclose(res.arrivals.sum(), res.dispatch.sum(), atol=1e-6):
        errs.append("food lost in transit")
    if res.clipped_hours:
        errs.append(f"policy decisions clipped in {res.clipped_hours} hours")
    return errs


def sensitivity(scn) -> list[dict]:
    rows = []
    variants = {
        "baseline": {},
        "capacity -20%": {"capacity": scn.capacity * 0.8},
        "capacity +20%": {"capacity": scn.capacity * 1.2},
        "depot stock -20%": {"depot_initial_stock": scn.depot_initial_stock * 0.8},
        "depot stock +20%": {"depot_initial_stock": scn.depot_initial_stock * 1.2},
    }
    for label, changes in variants.items():
        v = dataclasses.replace(scn, **changes, forecast_cache={})
        for delay in (0, 24, 48):
            res = {p: simulate(v, make_policy(p), delay, DECISION_TIME) for p in POLICIES}
            bench = simulate(v, make_policy("optimized"), delay, PERFECT)
            rows.append(
                {
                    "variant": label,
                    "delay": delay,
                    **{p: r.total_unmet for p, r in res.items()},
                    "benchmark": bench.total_unmet,
                    "best": min(res, key=lambda p: res[p].total_unmet),
                }
            )
    return rows


def fmt(x: float) -> str:
    return f"{x:,.0f}"


def main() -> int:
    t0 = time.time()
    scn = get_scenario(SCENARIO)
    problems = []
    rows = []
    for d in range(MAX_DELAY_HOURS + 1):
        row = {"delay_hours": d}
        weighted = {}
        for mode in (DECISION_TIME, PERFECT):
            for p in POLICIES:
                res = run(SCENARIO, p, d, mode)
                for e in check_invariants(scn, res):
                    problems.append(f"{p}/{mode}/delay {d}: {e}")
                weighted[(p, mode)] = res.weighted_unmet
                if mode == DECISION_TIME:
                    row[f"{p}_unmet"] = round(res.total_unmet, 1)
                    row[f"{p}_coverage_pct"] = round(res.coverage_pct, 3)
                    row[f"{p}_weighted_unmet"] = round(res.weighted_unmet, 1)
                elif p == "optimized":
                    row["hindsight_bound_unmet"] = round(res.total_unmet, 1)
                    row["hindsight_bound_weighted"] = round(res.weighted_unmet, 1)
        # Optimality, where it applies: perfect information, the LP's own weighted objective.
        lp = weighted[("optimized", PERFECT)]
        for p in ("proportional", "greedy"):
            if lp > weighted[(p, PERFECT)] * (1 + 1e-4) + 1e-6:
                problems.append(f"delay {d}: LP weighted {lp:.1f} worse than {p} {weighted[(p, PERFECT)]:.1f} (perfect info)")
        for p in POLICIES:
            if lp > weighted[(p, DECISION_TIME)] * (1 + 1e-4) + 1e-6:
                problems.append(f"delay {d}: hindsight bound above {p} under decision-time info")
        rows.append(row)

    bounds = [r["hindsight_bound_weighted"] for r in rows]
    for a, b in zip(bounds, bounds[1:]):
        if b < a * (1 - 1e-4) - 1e-6:
            problems.append("perfect-information optimum decreased with more delay")
            break

    # Determinism: a fresh, uncached run must reproduce the cached numbers.
    for p in POLICIES:
        fresh = simulate(scn, make_policy(p), 24, DECISION_TIME).total_unmet
        if abs(fresh - run(SCENARIO, p, 24).total_unmet) > 1e-6:
            problems.append(f"{p}: non-deterministic result at delay 24")

    out_csv = DATA_DIR / "processed" / f"{SCENARIO}_delay_results.csv"
    with out_csv.open("w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)

    sens = sensitivity(scn)
    write_report(scn, rows, sens, problems, time.time() - t0)
    print(f"wrote {out_csv} and docs/results.md in {time.time() - t0:.0f}s; problems: {len(problems)}")
    for p in problems:
        print("  -", p)
    return 1 if problems else 0


def write_report(scn, rows, sens, problems, seconds):
    by = {r["delay_hours"]: r for r in rows}
    pol = list(POLICIES)

    def wins(a, b):
        return sum(1 for r in rows if r[f"{a}_unmet"] < r[f"{b}_unmet"] - 1e-6)

    def mean_red(a, b):
        return 100 * np.mean([1 - r[f"{a}_unmet"] / r[f"{b}_unmet"] for r in rows])

    commit = subprocess.run(["git", "rev-parse", "--short", "HEAD"], capture_output=True, text=True).stdout.strip()
    lines = [
        "# Reproduced results: `tawila_2025`",
        "",
        f"Generated by `backend/scripts/reproduce_results.py` (base commit `{commit}`, working-tree inputs, {seconds:.0f} s). The simulation is deterministic, "
        "so re-running reproduces these numbers exactly. Full per-delay data: `data/processed/tawila_2025_delay_results.csv`.",
        "",
        "These are outcomes of a simulation driven by historical data, with **simulated** supply, capacity and logistics. "
        "They are not measured aid deliveries.",
        "",
        "Historical provenance was corrected on 25 October 2026. These results supersede the backdated-baseline results; "
        "see [the final audit](historical-verification-final.md). Retrospective scoring population is not contemporaneous planner knowledge.",
        "Current forecasts also include explicitly hypothetical configured planning priors; "
        "see [the planning-prior review](planning-prior-review.md). This supersedes the audit's missing-information-as-zero fallback results.",
        "",
        *[f"- Information limitation: {warning}" for warning in scn.validation_warnings],
        "",
        "The restricted information set and simulated initial inventories do not reconstruct everything historical planners knew. "
        "Policy differences are conditional model outcomes, not measured humanitarian effectiveness.",
        "",
        "## Validation",
        "",
        f"- {len(rows) * 6} simulation runs (3 policies under both decision-time and perfect information, delays 0–72 h). "
        "Each was checked for: inventory balance, no negative quantities, no unmet demand while stock was available, "
        "capacity, total supply, no dispatch before the delay, delivery windows, no food lost in transit, and no clipped decisions.",
        "- Optimality is checked only where it applies: with perfect information, the LP's weighted unmet demand is no worse "
        "than either baseline at every delay. The perfect-information optimum never improves with more delay.",
        "- Determinism: an uncached re-run reproduces the cached results exactly.",
        f"- **Result: {'all checks passed' if not problems else f'{len(problems)} problem(s): ' + '; '.join(problems[:5])}.**",
        "",
        "## Unmet person-days by delay (decision-time information)",
        "",
        "| Delay | Proportional | Greedy | Optimized | Hindsight bound | Optimized vs proportional | Optimized vs greedy |",
        "|---|---|---|---|---|---|---|",
    ]
    for d in (0, 6, 12, 24, 36, 48, 60, 72):
        r = by[d]

        def vs(b, r=r):
            return f"{100 * (r['optimized_unmet'] / r[f'{b}_unmet'] - 1):+.1f}%"

        lines.append(
            f"| {d} h | {fmt(r['proportional_unmet'])} | {fmt(r['greedy_unmet'])} | {fmt(r['optimized_unmet'])} | "
            f"{fmt(r['hindsight_bound_unmet'])} | {vs('proportional')} | {vs('greedy')} |"
        )
    r0, r24, r72 = by[0], by[24], by[72]
    lines += [
        "",
        "In the last two columns, a minus sign means the optimizer leaves fewer unmet person-days.",
        "",
        "## Model outcomes",
        "",
        f"- **Across all 73 delays**, the optimizer has fewer unmet person-days than proportional at {wins('optimized', 'proportional')}/73 "
        f"and fewer than greedy at {wins('optimized', 'greedy')}/73. The average reduction is {mean_red('optimized', 'proportional'):.1f}% "
        f"vs proportional and {mean_red('optimized', 'greedy'):.1f}% vs greedy.",
        f"- **Cost of waiting (optimizer):** {fmt(r0['optimized_unmet'])} unmet person-days at 0 h, {fmt(r24['optimized_unmet'])} at 24 h, "
        f"{fmt(r72['optimized_unmet'])} at 72 h. Each hour of delay adds {fmt((r72['optimized_unmet'] - r0['optimized_unmet']) / 72)} "
        "person-days on average.",
        f"- **Value of information:** at 0 h, the hindsight LP reaches {fmt(r0['hindsight_bound_unmet'])}, versus "
        f"{fmt(r0['optimized_unmet'])} for the optimizer using this model's restricted eligible report set. "
        "The gap is conditional on the forecasting assumptions and missing reports, not an estimate of what historical planners could have achieved.",
        "",
        "## Sensitivity to simulated operations (decision-time information)",
        "",
        "Operational inputs are assumptions, so we check whether the ranking survives ±20% changes.",
        "",
        "| Variant | Delay | Proportional | Greedy | Optimized | Hindsight | Best |",
        "|---|---|---|---|---|---|---|",
    ]
    for s in sens:
        lines.append(
            f"| {s['variant']} | {s['delay']} h | {fmt(s['proportional'])} | {fmt(s['greedy'])} | {fmt(s['optimized'])} | "
            f"{fmt(s['benchmark'])} | {s['best']} |"
        )
    best_counts = {p: sum(1 for s in sens if s["best"] == p) for p in pol}
    base = {s["delay"]: s for s in sens if s["variant"] == "baseline"}
    for label in ("depot stock -20%", "depot stock +20%"):
        same = all(abs(s[p] - base[s["delay"]][p]) < 1e-6 for s in sens if s["variant"] == label for p in pol)
        if same:
            lines += ["", f"*{label}: identical outcomes to baseline in these runs. This sensitivity alone does not identify the binding constraint; inspect simulation diagnostics.*"]
    lines += [
        "",
        f"Best policy across the {len(sens)} sensitivity runs: "
        + ", ".join(f"{p} {n}" for p, n in best_counts.items())
        + ". The optimizer's advantage is not guaranteed: it plans against forecasts, and when early forecasts are poor "
        "a simple urgency rule can do as well or better. Present the results as measured in this model, not as a general claim.",
        "",
    ]
    (DOCS / "results.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    sys.exit(main())
