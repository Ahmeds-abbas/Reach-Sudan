# Guided demo (about 2 minutes)

`GET /api/demo` supplies ready-to-send requests and live-computed highlights. The reference values below were recomputed on 25 October 2026 after the **hypothetical planning-prior fix**. Older backdated-baseline and zero-forecast headlines are superseded. The existing caseload uses a configurable **200,000-person hypothetical planning assumption**, not the retrospectively published March count. See [the review and sensitivity](planning-prior-review.md).

## Demonstration sequence

1. Act immediately: `POST /api/simulate`, scenario `tawila_2025`, policy `optimized`, delay 0. Reference: **349,472.3** unmet person-days over 168 hours.
2. Wait one day: same request, delay 24. Reference: **482,343.3**, an increase of **132,871.0**. The forward one-hour marginal change at delay 24 is **6,397.7** person-days; it is not a constant slope for the whole curve.
3. Describe a situation: `POST /api/parse-scenario` with “Deliveries may be delayed by 24 hours and we have 30% less transport capacity than usual.” Review delay 24 and transport ×0.70 with their evidence. Require confirmation before running.
4. Rank interventions: `POST /api/interventions`, delay 24, optimized. Use the returned ranking, parameters and disclaimers rather than a fixed script. At the current baseline **12-hour earlier aid** reduces unmet need by **32,413.3 person-days (6.72%)** and ranks first. This is conditional on the hypothetical prior, restricted report set and simulated operations, not a historical effectiveness claim.
5. Compare plans: `POST /api/scenario-compare`, scenario A delay 36; B delay 12 with transport ×1.20. The live demo comparison gives approximately **141,602** fewer unmet person-days for B (**24.0%**). Keep both parameter sets visible.

At delay 24, the optimized unweighted result is only **2,748.7** below proportional (**0.57%**); **greedy is better on unweighted need**, at **336,589.6**. The perfect-information LP benchmark remains **220,148.6**. These are conditional model outputs, not humanitarian effectiveness estimates. Do not claim the prior improves every strategy or that optimization always wins.

## Urgent regression demonstration: proportional, 68 hours

Confirm delay **68 h** and policy **proportional**. Tawila's existing group should show **first delivery +72h**, **924,466 rations allocated**, and **265,954 unmet person-days**, not zero rations / Not scheduled. Remaining depot stock is **2,900,958**: at least **2,680,000** cannot fit through the remaining legal dispatch hours. The balance reflects forecast-window need caps and delivery timing, not exhausted food. No forced shipments were added.

## Essential interpretation

- The March stock of 238,084 was retrospectively published in October. It remains scoring evidence only. With no eligible report, the existing group uses a separate **hypothetical 200,000-person prior**; eligible reports replace it rather than being added. The value is an assumption, with 100,000–300,000 sensitivity—not a calibrated confidence interval or verified historical count.
- The restricted report set is **not** a reconstruction of everything historical planners knew. Physical initial inventory is still a simulated assumption.
- Community status is the +72-hour snapshot; coverage and unmet person-days cover all 168 hours.
- The optimizer minimizes priority-weighted unmet need, not necessarily the lowest unweighted total. Perfect-information guarantees are for its weighted objective only.
- Unmet person-days are modelled food-gap units, not actual people reached, deliveries, deaths, or lives saved. Any person-day-to-person equivalence is arithmetic, not measured assistance.
- Historical evidence has mixed verification levels: directly read MSF webpages and ACAPS PDF, indexed IOM content; the original IOM PDFs remain unverified. See [sources](sources.md) and [the final audit](historical-verification-final.md).
- Without a Gemini key, explanations and parsing use labelled fallbacks. Live demo highlights are recomputed by the backend; verify them before presenting.

No historical impact or policy recommendation should be claimed from this illustrative replay alone.
