# Planning-prior fix and numerical review

Date: **25 October 2026**. Branch: **fix/planning-demand-prior**. Status: implemented and tested locally; **not deployed, merged or committed**. Numerical changes require review before release.

## What changed

The historical audit correctly excluded the retrospectively published March caseload from April forecasts. However, a missing eligible report then became numerical zero demand, leaving the proportional and greedy policies unable to schedule food to the existing Tawila group.

A configurable group-level `planning_prior` now supplies **200,000 people** for that group only when no eligible report exists. It is explicitly classified `hypothetical_planning_assumption`, with rationale stored beside the value in `data/scenarios/tawila_2025.json`. It is held constant across the forecast horizon, not added to a count or represented as a fake observation.

**Value and rationale:** 200,000 is a round illustrative scenario-design assumption for a substantial existing caseload. No contemporaneous publication supporting that exact number was verified. It is not a source-derived estimate, not the retrospective 238,084 figure, not a calibrated statistical prior, and not selected to make the optimizer outperform other policies. Sensitivity is deliberately broad: **100,000 / 200,000 / 300,000**, or ±50%. These alternatives are not confidence bounds.

The raw observations and publication dates are unchanged. The March count remains available only at hour **4728**, not during April. Hypothetical reception sites still have no coordinates.

## Information semantics

- **Eligible reports:** the existing damped-trend forecast uses only reports available by that decision time. An eligible report replaces the entire group prior, including if it reports zero. The prior is never added to a report.
- **Hypothetical planning prior:** a separate configured estimate used only in the absence of eligible reports. Its observation-ID list is empty.
- **Unknown:** a group with neither reports nor a configured prior is labelled unknown. The numerical placeholder is not evidence that the population is empty. New scenarios with unknown nonempty groups must configure an assumption explicitly.
- **Genuinely empty:** an explicit zero prior or eligible zero report can yield zero demand. The fix does not manufacture demand for every group.
- **Perfect-information benchmark:** uses the retrospective scoring trajectory, ignores planning priors, and remains labelled hindsight.

Demand overrides scale the prior **once**, along with scenario demand and eligible report values. Information lead never changes the prior's value or allows future/undated reports into April. Scenario copies have independent forecast caches and prior dictionaries; baseline data is not mutated.

The prior is visible through existing frontend `effective_parameters.notes`, including its effective scaled value. Structured provenance is available in `diagnostics.forecast_information_at_first_decision`, forecast-vintage `group_information` and the existing provenance endpoint's group configuration. Briefing Markdown and Gemini grounding/fallbacks identify it as hypothetical. No request fields, endpoints, or existing JSON names were renamed; this is scenario configuration, **not a new API resource override**.

## 68-hour results: all three policies

Both sides use identical scoring demand, supply, transit windows, weights and horizon. “Before” is the old no-prior/zero-forecast behaviour, not an alternative verified demand observation. All quantities below are model outputs, not measured deliveries or actual people reached.

- **proportional**: first delivery not scheduled → **+72 h**; allocated rations **0.0 → 924,466.0**; existing-group unmet person-days **1,190,420.0 → 265,954.0**; remaining depot stock **3,583,228.0 → 2,900,958.0**. Total unweighted unmet need: 1,766,801.8 → 963,161.9; weighted: 2,054,992.6 → 1,311,765.8.
- **greedy**: first delivery not scheduled → **+84 h**; allocated rations **0.0 → 782,062.2**; existing-group unmet person-days **1,190,420.0 → 408,357.8**; remaining depot stock **3,616,483.7 → 2,939,710.4**. Total unweighted unmet need: 1,805,955.0 → 1,036,692.3; weighted: 2,113,722.6 → 1,350,859.6.
- **optimized**: first delivery +72 h → **+72 h**; allocated rations **938,915.5 → 746,358.1**; existing-group unmet person-days **315,960.0 → 444,061.9**; remaining depot stock **2,733,874.5 → 2,716,537.1**. Total unweighted unmet need: 885,204.8 → 1,013,306.7; weighted: 1,169,827.2 → 1,297,929.1.

**Proportional explanation:** the existing group now has positive forecast demand and participates in proportional water-filling, subject to projected net need and the same shared capacity. At delay 68, a shipment to Tawila can first arrive at hour **72** because its simulated transit is **4 h**. Its original two-day stock runs out at hour 48, so even the first possible delivery cannot erase the preceding shortage.

Greedy's first delivery is later (**84 h**), reflecting the unchanged shortage-priority/tie rules and shared dispatch capacity. The fix gives the group a demand signal; it does not guarantee equal allocations, immediate dispatch, or the same first delivery under every policy.

The optimized strategy already allocated food before this fix, unlike the two heuristics. Do not describe all pre-fix strategies as having sent zero. The explicit prior changes its forecast and shared plan; it need not increase this group's allocation or improve realised outcomes in every run.

## Why depot food remains at 68 hours

Depot supply is **4,600,000 rations** over the seven days, separate from initial community inventories. With delay 68 and shortest transit 4, only dispatch hours **68–163** can deliver within the horizon: **96 h × 20,000 rations/h = 1,920,000** maximum dispatch. Therefore at least **2,680,000** must remain undispatched even before more restrictive site delivery windows or forecast caps are considered.

For proportional with the 200,000 prior:

- Dispatched/delivered: **1,699,042.0**; depot end stock: **2,900,958.0**.
- Capacity lower bound on undispatched stock: **2,680,000.0**.
- Additional unused deliverable capacity: **220,958.0**.
- Dispatch uses full capacity in hours 68–151. In hours **152–163**, replaying each actual decision shows eligible projected window need of **1,586.8333 rations**, versus a **20,000** budget. Dispatch equals that eligible need each hour. The difference totals **220,958**.
- Depot stock never binds: minimum after delay is **2,720,000**; the recorded empty-depot share is zero.
- Thus leftovers combine **late-start/arrival-deadline capacity limits** with **eligible forecast-window need caps and delivery timing**, not an exhausted food supply. The prior remains uncertain, and underestimating actual scoring demand can leave shortages even with depot stock.

These new diagnostics are descriptive bounds, not extra solver constraints: `deliverable_dispatch_hours`, `dispatch_capacity_before_arrival_deadlines_units`, `unused_deliverable_dispatch_capacity_units`, `depot_stock_lower_bound_from_capacity_units`. The bound is not a claim that every theoretically available slot can serve every site.

**No forced shipments were added.** Zero depot supply, zero capacity, closed windows and transit beyond the horizon still prevent dispatch under all three strategies.

## 24-hour results and important trade-off

- **proportional**: first delivery not scheduled → **+28 h**; allocated rations **0.0 → 1,184,072.7**; existing-group unmet person-days **1,190,420.0 → 6,347.3**; remaining depot stock **3,306,342.9 → 2,343,578.1**. Total unweighted unmet need: 1,497,019.9 → 485,092.0; weighted: 1,650,319.9 → 724,464.4.
- **greedy**: first delivery not scheduled → **+29 h**; allocated rations **0.0 → 1,184,072.7**; existing-group unmet person-days **1,190,420.0 → 6,347.3**; remaining depot stock **3,320,825.2 → 2,230,807.6**. Total unweighted unmet need: 1,516,731.9 → 336,589.6; weighted: 1,679,887.8 → 501,710.7.
- **optimized**: first delivery +28 h → **+36 h**; allocated rations **1,637,919.1 → 1,007,077.7**; existing-group unmet person-days **0.0 → 183,342.3**; remaining depot stock **1,853,874.5 → 1,823,333.3**. Total unweighted unmet need: 388,248.5 → 482,343.3; weighted: 582,372.7 → 631,843.8.

At delay 24, the hypothetical prior improves the two heuristic outcomes but **increases optimized total unmet need by 94,094.9 person-days** (388,248.5 → 482,343.3). The weighted outcome also worsens in that comparison. This is disclosed, not hidden or “fixed” by choosing a more favourable prior.

A forecast-driven LP optimizes against the supplied forecast, not the retrospective realised path. Changing that estimate changes the plan. The prior is not guaranteed accurate, and higher priority weights for the reception sites remain unchanged. Do not claim that filling the missing-demand signal must improve every policy's realised outcome.

At delay 68, optimized leaves more unweighted unmet need than proportional, but less **priority-weighted** unmet need. Distinguish these two metrics; neither is a humanitarian effectiveness measurement.

## Sensitivity at 68 hours

All three policies run at each prior value with the **same** retrospective scoring path and operational assumptions:

- **100,000 people**: proportional: existing unmet 457,478.1, total unmet 1,063,840.1, allocation 732,941.9; greedy: existing unmet 449,775.1, total unmet 1,065,310.1, allocation 740,644.9; optimized: existing unmet 786,437.2, total unmet 1,355,682.0, allocation 403,982.8.
- **200,000 people**: proportional: existing unmet 265,954.0, total unmet 963,161.9, allocation 924,466.0; greedy: existing unmet 408,357.8, total unmet 1,036,692.3, allocation 782,062.2; optimized: existing unmet 444,061.9, total unmet 1,013,306.7, allocation 746,358.1.
- **300,000 people**: proportional: existing unmet 238,084.0, total unmet 1,000,291.2, allocation 993,613.3; greedy: existing unmet 402,010.4, total unmet 1,030,345.0, allocation 827,107.1; optimized: existing unmet 316,718.8, total unmet 885,963.7, allocation 933,037.3.

The complete machine-readable review fixture also includes sensitivity at **24 h**, plus before/after outcomes at delays **0, 24, 68 and 72**:
[data/processed/tawila_2025_planning_prior_review.json](../data/processed/tawila_2025_planning_prior_review.json).

Policy rankings and unmet need change with the assumed value; the results do not establish an empirically optimal prior. For example, the 100,000 prior gives optimized total unmet need of **912,051.1** at 24 h, while the 300,000 prior gives **302,532.9**. This sensitivity is why the default must remain explicitly hypothetical.

## Zero-demand numerical edge case

A new test found that the existing LP could dispatch unused food when the **entire future forecast was zero**, because the tiny shipment-cost tie-breaker was within numerical tolerance. The solver now returns the exact **zero-dispatch, zero-unmet** solution immediately for that case. With nonnegative stock/inflow, no storage upper bounds, zero future demand and positive shipment cost, this is a feasible mathematical optimum of the existing objective.

No objective coefficient, priority weight, constraint, solver tolerance or positive-demand optimization equation was changed. This fast path is limited to the all-zero future forecast; it is not a rule suppressing legitimate shipments to a community with a nonzero configured prior.

## Verification

- Backend: **272 passed**, two existing dependency deprecation warnings. Tests disable real Gemini network calls.
- Frontend unit tests: **18 passed**.
- Browser/API suite: **43 passed**.
- Live FastAPI + React integration: **10 passed** across desktop/mobile, including the new 68-hour test for all three policies, prior labels, real allocated quantities, first deliveries and remaining stock. The final run used an isolated backend at port 8001 and frontend at 5175, with Gemini disabled **after** environment loading; parser/explanation fallbacks were accurately labelled. No external Gemini-success claim is made.
- TypeScript, ESLint and production build: **passed**.
- Full numerical reproduction: **0 problems**, all **438** policy/information-mode/delay combinations, plus sensitivity and determinism checks. The full 73-point result fixture and generated results report are refreshed.
- Regression coverage checks future-data exclusion, prior/observation separation, eligible-zero supersession, all strategies, genuine empty groups, invalid priors, scaled/cached overrides, constraints preventing shipments, stored before/after/sensitivity figures, the 68-hour capacity explanation and briefing/API provenance.
- Historical counts, realised population/demand hashes and perfect-information benchmark fixtures remain unchanged.

No deployed endpoint or environment was modified. Test-server restarts affected only isolated local test processes.

## Files changed

- Planning and diagnostics: `backend/app/forecasting.py`, `data/scenarios/tawila_2025.json`, `backend/app/data_loader.py`, `backend/app/scenario_params.py`, `backend/app/evaluation.py`.
- Explanations/export and zero-demand optimum: `backend/app/gemini.py`, `backend/app/briefing.py`, `backend/app/allocation.py`.
- Regression coverage: `backend/tests/test_planning_prior.py` (new), `backend/tests/test_historical_provenance.py`, `backend/tests/test_overrides.py`, `frontend/tests/live/backend.spec.ts`.
- Numerical outputs: `backend/scripts/reproduce_results.py`, `data/processed/tawila_2025_delay_results.csv`, `data/processed/tawila_2025_planning_prior_review.json` (new).
- Documentation: `docs/sources.md`, `docs/methodology.md`, `docs/results.md`, `docs/demo.md`, `docs/api-contract.md`, a supersession notice in `docs/historical-verification-final.md`, and this new report.

## Review required before release

Confirm acceptance of the **200,000 hypothetical prior**, its broad sensitivity and changed policy rankings. An evidence-backed contemporaneous prior would be preferable if a dated source can be verified; none was invented here. Forecast error and initial-inventory assumptions remain modelling limitations. Passing tests do not establish historical accuracy or humanitarian validity.

**Do not deploy or merge these changes before numerical review.**
