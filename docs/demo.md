# Guided demo (about 2 minutes)

`GET /api/demo` supplies ready-to-send requests and live-computed highlights. The reference values below were recomputed on 25 October 2026 after the historical-provenance correction. Do not use the old 198,628 / 297,052 headlines: they used a retrospectively sourced March count backdated into April.

## Demonstration sequence

1. Act immediately: `POST /api/simulate`, scenario `tawila_2025`, policy `optimized`, delay 0. Reference: **371,751.3** unmet person-days over 168 hours.
2. Wait one day: same request, delay 24. Reference: **388,248.5**, an increase of **16,497.2**. The forward one-hour marginal change at delay 24 is **702.2** person-days; it is not a constant slope for the whole curve.
3. Describe a situation: `POST /api/parse-scenario` with “Deliveries may be delayed by 24 hours and we have 30% less transport capacity than usual.” Review delay 24 and transport ×0.70 with their evidence. Require confirmation before running.
4. Rank interventions: `POST /api/interventions`, delay 24, optimized. Use the returned ranking, parameters and disclaimers rather than a fixed script. At the audited baseline the 12-hour reporting improvement reduces unmet need by approximately **62,889** person-days (**16.2%**). This is conditional on the model's restricted information set and simulated operations, not proof that reporting was the real historical bottleneck.
5. Compare plans: `POST /api/scenario-compare`, scenario A delay 36; B delay 12 with transport ×1.20. The live demo comparison gives approximately **16,900** fewer unmet person-days for B (**4.2%**). Keep both parameter sets visible.

At delay 24, the optimized unweighted result is **1,108,771.5** below proportional (**74.07%**). The perfect-information LP benchmark remains **220,148.6**. These large differences are conditional model outputs, not humanitarian effectiveness estimates.

## Essential interpretation

- The March stock of 238,084 was retrospectively published in October. It remains in scoring demand but is excluded from April forecasts. Missing reports produce zero forecasts in the existing algorithm, not evidence of zero people. Heuristics and LP respond differently; this limitation materially affects the comparison.
- The restricted report set is **not** a reconstruction of everything historical planners knew. Physical initial inventory is still a simulated assumption.
- Community status is the +72-hour snapshot; coverage and unmet person-days cover all 168 hours.
- The optimizer minimizes priority-weighted unmet need, not necessarily the lowest unweighted total. Perfect-information guarantees are for its weighted objective only.
- Unmet person-days are modelled food-gap units, not actual people reached, deliveries, deaths, or lives saved. Any person-day-to-person equivalence is arithmetic, not measured assistance.
- Historical evidence has mixed verification levels: directly read MSF webpages and ACAPS PDF, indexed IOM content; the original IOM PDFs remain unverified. See [sources](sources.md) and [the final audit](historical-verification-final.md).
- Without a Gemini key, explanations and parsing use labelled fallbacks. Live demo highlights are recomputed by the backend; verify them before presenting.

No historical impact or policy recommendation should be claimed from this illustrative replay alone.
