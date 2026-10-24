# Guided demo (about 2 minutes)

`GET /api/demo` returns these steps as ready-to-send requests, plus the headline numbers computed live. All numbers below come from the deterministic engine (scenario `tawila_2025`, optimizer, decision-time information) and are reproducible.

| # | What to show | Request | What the judges see |
|---|---|---|---|
| 1 | Act immediately | `POST /api/simulate` delay 0 | **198,628** unmet person-days over 7 days |
| 2 | Wait one day | `POST /api/simulate` delay 24 | **297,052** (+98,424). Each further hour costs about **8,600** person-days |
| 3 | Describe a situation in words | `POST /api/parse-scenario` "Deliveries may be delayed by 24 hours and we have 30% less transport capacity than usual." | Delay 24 h and transport ×0.70, each with its supporting quote. The user confirms, then the model runs |
| 4 | What would help most? | `POST /api/interventions` delay 24 | 1. Reports 12 h sooner: **−35,576 (12%)**. 2. Aid 12 h earlier: −18,314 (6%). 3–4. +20% food or trucks: **0** |
| 5 | Two plans side by side | `POST /api/scenario-compare` | "12 h delay + 20% more trucks" leaves **123,166** fewer unmet person-days than "36 h delay" (31%) |

Supporting numbers at 24 h:
- **Optimizer vs proportional:** 217,283 fewer unmet person-days (42%).
- **Perfect-hindsight benchmark:** 220,149. That's 77,000 fewer than the optimizer achieves with the information planners actually had.

## How to talk about impact (and what not to say)

The model measures **unmet person-days**: one person without one day's food ration. That's a concrete, understandable unit. It is **not** a count of deaths or lives saved; we have no health or mortality model, so claiming lives would be fabricated. Translate it honestly instead:

- "Every hour of waiting costs about **8,600 person-days**, as if 8,600 people went a whole day without food, for each hour of delay."
- "Waiting one day adds 98,424 person-days of unmet need. That's the same as **about 14,000 people getting no food for the entire week**."
- "Compared with a simple proportional split, our optimizer closes a gap equivalent to **31,040 people fed for the whole week** (42% less unmet need)."
- "In this crisis, getting the displacement count to planners **12 hours sooner** helps more than **20% more food** or **20% more trucks**. The bottleneck was information, not supplies."

Always add: *simulated logistics and historical displacement data; modelled food gaps, not measured deliveries.*

## Things to know before presenting

- **The best intervention depends on the situation.** At 48 h delay, earlier delivery wins by 20%. At half the food supply, more food wins by 42%. That's the point of the tool: it shows which lever matters *now*.
- **The optimizer is not always best on unweighted totals.** It minimises *priority-weighted* unmet need (new arrivals weigh 1.5×). With scarce supply, its forecast-driven plan can strand food. With perfect information it is always best. Both are in `docs/methodology.md`.
- **The displacement figures are corroborated, not verified against primary PDFs** (see `docs/sources.md`).
- **Without a Gemini key,** explanations and parsing use the built-in fallbacks (`source: "fallback"` / `"rules"`), so the demo still works.
