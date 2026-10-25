# The Cost of Waiting — API Contract v1

**Frontend:** React + TypeScript  
**Backend:** Python + FastAPI  
**Repository:** `Ahmeds-abbas/oxhack-26`

## 1. Shared configuration

- Base URL: `http://localhost:8000/api`
- JSON request and response bodies
- Scenario ID: `tawila_2025`
- Delay: integer from 0 to 72 hours
- Planning horizon: initially 168 hours
- Food unit: one person's daily food requirement
- Unmet demand: measured in person-days
- Percentage values: 0–100

Policy values:

- `proportional`
- `greedy`
- `optimized`

Community status values:

- `adequate`
- `warning`
- `critical`

## 2. Required endpoints

### GET /api/scenarios

Returns available scenarios.

```json
{
  "scenarios": [
    {
      "id": "tawila_2025",
      "name": "Tawila Displacement Replay",
      "description": "Historical context with simulated operational assumptions."
    }
  ]
}
```

### POST /api/simulate

Request:

```json
{
  "scenario_id": "tawila_2025",
  "delay_hours": 24,
  "policy": "optimized"
}
```

Response:

```json
{
  "scenario_id": "tawila_2025",
  "delay_hours": 24,
  "policy": "optimized",
  "total_unmet_person_days": 700,
  "marginal_delay_cost_per_hour": 35,
  "demand_coverage_pct": 90,
  "remaining_stock_units": 0,
  "horizon_hours": 168,
  "communities": [
    {
      "id": "community_a",
      "name": "Community A",
      "latitude": null,
      "longitude": null,
      "population": 6400,
      "inventory_units": 3200,
      "time_to_shortage_hours": 12,
      "status": "critical",
      "allocated_units": 5000,
      "arrival_hour": 30,
      "unmet_person_days": 700,
      "projected_demand_units": 44800
    }
  ]
}
```

All values above are illustrative, not actual optimizer results.

Definitions:

- `total_unmet_person_days`: Cumulative unmet food demand over the planning horizon.
- `marginal_delay_cost_per_hour`: Change in unmet person-days for one additional hour of delay, holding the policy and evaluation horizon fixed.
- `demand_coverage_pct`: Percentage of total modelled demand fulfilled.
- `inventory_units`: Inventory remaining at the selected evaluation time, to be agreed with the frontend.
- `time_to_shortage_hours`: First simulated shortage time relative to the scenario start, or null if none.
- `allocated_units`: Total assistance assigned to the community.
- `arrival_hour`: Delivery arrival hour relative to the scenario start.
- `status`: Community shortage state at the selected evaluation time.

For the MVP, the backend may use a single delivery per community.

A future extension can support multiple deliveries and detailed inventory trajectories.

### POST /api/compare

Request:

```json
{
  "scenario_id": "tawila_2025",
  "delay_hours": 24
}
```

Response:

```json
{
  "strategies": [
    {
      "policy": "proportional",
      "total_unmet_person_days": 1200,
      "demand_coverage_pct": 82.5
    },
    {
      "policy": "greedy",
      "total_unmet_person_days": 950,
      "demand_coverage_pct": 86.2
    },
    {
      "policy": "optimized",
      "total_unmet_person_days": 700,
      "demand_coverage_pct": 90
    }
  ]
}
```

Each policy must use the same underlying resources, demand trajectory, time horizon and delivery constraints.

### POST /api/explain

Request:

```json
{
  "scenario_id": "tawila_2025",
  "delay_hours": 24,
  "policy": "optimized"
}
```

Response:

```json
{
  "explanation": "The allocation prioritizes communities facing earlier projected shortages...",
  "source": "gemini"
}
```

The explanation must be grounded in backend-calculated results.

Allowed sources: `gemini`, `fallback`, `demo`.

### GET /health

```json
{
  "status": "ok"
}
```

## 3. Critical modelling agreements

1. The slider represents additional delivery delay, not a change in the current calendar time.
2. The seven-day evaluation horizon remains fixed for comparisons.
3. Community shortage colours must reflect the simulated state, including deliveries.
4. Historical displacement observations and synthetic operational assumptions must remain explicitly distinguishable.
5. The optimized strategy must use a real mathematical solver.
6. The backend must not return fabricated metrics.
7. No API keys should be exposed in the frontend.
8. The backend must return validation errors for invalid scenarios, delays and policies.

## 4. Local integration

The React developer sets:

```env
VITE_USE_MOCK_API=false
VITE_API_BASE_URL=http://localhost:8000/api
```

The backend developer enables CORS for the Vite development server and starts FastAPI locally.

We test `/api/simulate` first, followed by `/api/compare` and `/api/explain`.

## 5. Changes requiring coordination

Before integration, agree on:

- Whether `arrival_hour` may be null when no delivery is scheduled.
- The exact evaluation time used for community status and inventory.
- Whether detailed hourly timelines are needed for the UI.
- How to represent communities with no projected shortage.

Once agreed, update both the TypeScript interfaces and Pydantic models together.

**Contract principle:** The frontend displays results; the backend owns the calculations.

---

## Backend implementation notes (v1)

These notes describe how the backend implements this contract today. Pydantic models are in `backend/app/schemas.py` and tests are in `backend/tests/test_api.py`. The items under section 5 are **proposals** until the frontend agrees to them.

### Proposed answers to section 5

| Question | Current backend behaviour |
|---|---|
| `arrival_hour` when nothing is delivered | `null` |
| Evaluation time for `inventory_units` and `population` | **Agreed: hour 72** (`snapshot_hour`). `inventory_units` is the stock at the start of hour 72, after that hour's arrivals and before its demand. End-of-horizon values are in `final_inventory_units` and `final_population` |
| Evaluation basis for `status` | **Agreed, matching `frontend/README.md`:** `critical` if there is unmet demand in hour [72, 73); otherwise `warning` if any hour 73–96 has unmet demand (scheduled deliveries included); otherwise `adequate`. Deficits below 1e-6 food units count as numerical noise. A community can recover and be `adequate` at hour 72 while still having cumulative unmet person-days. The parameters are returned in `status_thresholds` |
| Hourly timelines | Each community has an optional `trajectory` array sampled every 6 hours (population, demand, inventory, cumulative deliveries, cumulative unmet). The UI can ignore it |
| Communities with no shortage | `time_to_shortage_hours: null`, `unmet_person_days: 0` |

### Field definitions as implemented

- `remaining_stock_units`: undispatched stock left in the supply depot at the end of the horizon.
- `projected_demand_units`: the community's modelled food demand over the horizon (units, equal to person-days). `demand_coverage_pct` is calculated against the total of these.
- Hour order: in each hour, deliveries arrive first, then demand is consumed, then new shipments are dispatched.
- Delay: no shipment leaves before hour `delay_hours`, so every arrival is pushed back by the delay.
- `allocated_units`: units **delivered** (arrived) to the community within the horizon.
- `arrival_hour`: the hour of the **first** delivery. The backend makes multiple deliveries per community, and the trajectory shows the cumulative amount.
- `marginal_delay_cost_per_hour`: `cost(d+1) − cost(d)`, except at d = 72, where it is `cost(72) − cost(71)`. The response field `marginal_delay_convention` says which was used. Under decision-time information the value can occasionally be negative (see `docs/methodology.md`).
- `latitude`/`longitude`: `null` for the hypothetical reception sites. The existing-caseload community uses the Tawila locality point.

### Validation

| Input | Response |
|---|---|
| Unknown `scenario_id` | `404` |
| `delay_hours` outside 0–72 or not an integer | `422` |
| Invalid `policy` | `422` |
| Malformed `scenario_id` (pattern `^[a-z0-9_]{1,64}$`) | `422` |

### Additional optional fields and endpoints (not required by the frontend)

- Responses may contain extra fields, such as `information_mode`, `weighted_unmet_person_days`, `diagnostics`, `perfect_information_benchmark` (in `/compare`), and `model`/`grounding` (in `/explain`). The frontend should ignore fields it doesn't use.
- `GET /api/health` is an alias of `/health`, so the health check also works under the `/api` base URL.
- Also available: `GET /api/delay-curve`, `POST /api/montecarlo`, `GET /api/scenarios/{id}/provenance`, `GET /api/scenarios/{id}/forecasts`. See `backend/README.md`.
- Provenance metadata: `publication_date` is an ISO date or an empty string when unverified; `available_to_planners_from_hour` is a number or `null` when publication timing is unknown. `availability_basis` is `publication_day_plus_one` or `unknown_publication_excluded`. Unknown publications never enter decision-time forecasts, including information-lead variants. This does not change simulation request fields or endpoints.
- Planning priors are configured per group in scenario JSON, not a new request override. `effective_parameters.notes` labels the hypothetical prior and its scaled population; `diagnostics.forecast_information_at_first_decision` and forecast-vintage `group_information` distinguish `hypothetical_planning_prior`, `eligible_reports`, `unknown`, and `perfect_information_benchmark`. Prior entries have no observation IDs. Eligible reports replace the prior; no JSON request fields or endpoints are renamed.

### CORS

The allowlist is the `ALLOWED_ORIGINS` environment variable. It defaults to `http://localhost:5173,http://127.0.0.1:5173`. Add the deployed frontend origin there.

---

## v2: Humanitarian Scenario Lab

All v2 additions are **optional**. A request without the new fields behaves exactly as in v1.

### Scenario overrides (Stage 1)

`POST /api/simulate`, `/api/compare`, `/api/explain`, `/api/montecarlo` and the new `POST /api/delay-curve` accept an optional `overrides` object:

```json
{
  "scenario_id": "tawila_2025",
  "delay_hours": 36,
  "policy": "optimized",
  "overrides": {
    "food_supply_multiplier": 0.8,
    "demand_multiplier": 1.2,
    "transport_capacity_multiplier": 0.7
  }
}
```

| Field | Range | What it changes in the optimisation |
|---|---|---|
| `food_supply_multiplier` | 0.25–2.0 | The depot's initial stock and its inflow schedule are both scaled, so total food available to dispatch changes by this factor (the LP's stock constraint). Food already in communities at hour 0 is not scaled |
| `food_supply_units` | 0 to 2× baseline | The same, given as an absolute total over the 7 days in **person-day food units** (1 unit = one person's daily ration, not kg, trucks or packages). Converted to the equivalent multiplier. Use this **or** the multiplier, not both |
| `demand_multiplier` | 0.25–2.0 | **Hypothetical** scaling of population-driven demand, and of the counts planners observe. The historical observation files are never modified |
| `transport_capacity_multiplier` | 0.25–2.0 | Hourly dispatch (truck) capacity |

`delay_hours` (the earliest dispatch hour) and `policy` stay top-level fields as in v1. The horizon is always 168 hours.

**Validation** returns `422` with a readable `detail` when:
- a value is out of range,
- an override field is unknown (e.g. `"trucks"`),
- both supply forms are given, or
- the absolute supply exceeds 2× the baseline.

Every response now includes **`effective_parameters`**, the values actually used:

```json
"effective_parameters": {
  "delay_hours": 36, "policy": "optimized",
  "food_supply_multiplier": 0.8, "food_supply_units": 3680000.0, "baseline_food_supply_units": 4600000.0,
  "demand_multiplier": 1.2, "demand_units": 3701546.9, "baseline_demand_units": 3084622.4,
  "transport_capacity_multiplier": 0.7, "transport_capacity_units_per_day": 336000.0,
  "baseline_transport_capacity_units_per_day": 480000.0,
  "is_baseline": false,
  "notes": ["Food supply differs from the baseline: a hypothetical operational assumption.", "..."]
}
```

Results are cached per (scenario, policy, delay, information mode, effective parameters), so customised runs never reuse baseline results. A cold customised request takes about 0.2–0.3 s.

### New response fields

- **`/api/simulate` → `delay_impact`:** `unmet_person_days_per_extra_hour` and `people_missing_a_full_day_of_food_per_extra_hour` (the same number, phrased for audiences), plus a note that this is a modelled food gap, not a mortality estimate.
- **`/api/compare` → `impact_summary`:** for the optimizer against proportional and against greedy, it gives:
  - `unmet_person_days_avoided` (can be negative)
  - `pct_reduction`
  - `equivalent_people_fully_fed_for_horizon` (person-days ÷ 7)
  - `weighted_unmet_person_days_avoided`
  - a `note`. Display it next to the numbers.
- **`/api/montecarlo`:** adds `p10_unmet_person_days`, `p90_unmet_person_days` and `histogram_counts` to each result. The top level adds `histogram_bin_edges` (bins shared across policies), `interval_note` and `effective_parameters`.

### `POST /api/delay-curve`

This is the delay curve for a customised scenario. The `GET` version is unchanged.

```json
{"scenario_id": "tawila_2025", "policy": "optimized", "step_hours": 6,
 "overrides": {"transport_capacity_multiplier": 0.8}}
```

It returns points at delays 0, 6, …, 72 (72 is always included), each with `marginal_delay_cost_per_hour` averaged over the step. `step_hours` ranges from 1 to 24, defaulting to 6, which takes about 1.5 s for a new custom scenario. A step of 1 gives all 73 points but takes about 20 s cold for the optimizer.

### Reading the results honestly

- The optimizer minimises **priority-weighted** unmet need (new arrivals weigh 1.5×). Under some overrides, such as capacity at 0.7, it lowers the weighted total while the unweighted total ends up slightly above greedy's. Show both numbers.
- Under scarce supply with decision-time information, the optimizer can do worse than greedy. It commits food based on a forecast that overshoots after DTM's 17 April count, so food gets stranded at reception sites. With perfect information it is always best. This is a finding about the value of timely data, not a bug (see `docs/methodology.md`).

### `POST /api/parse-scenario` (Stage 2)

This turns plain language into **proposed** parameters. It never runs the model: the user reviews and edits the proposal, and the frontend then sends `proposed_request` to `/api/simulate`.

Request (`text` is 3–1000 characters):
```json
{"scenario_id": "tawila_2025",
 "text": "We have 150,000 daily food rations, deliveries may be delayed by 36 hours, and we have 30% less transport capacity than usual."}
```

Response:
```json
{
  "scenario_id": "tawila_2025",
  "extracted_parameters": {"delay_hours": 36, "food_supply_units": 150000.0, "food_supply_multiplier": null,
                           "demand_multiplier": null, "transport_capacity_multiplier": 0.7, "policy": null},
  "evidence": {"delay": "delayed by 36 hours", "food supply": "150,000 daily food rations",
               "transport capacity": "30% less transport capacity"},
  "missing_fields": ["demand_multiplier", "policy"],
  "assumptions": ["150,000 rations interpreted as the TOTAL food available over the 7-day horizon ...",
                  "That is 3.3% of the baseline supply (4,600,000 units).", "..."],
  "ambiguities": [],
  "unsupported": [],
  "requires_confirmation": true,
  "proposed_request": {"scenario_id": "tawila_2025", "delay_hours": 36, "policy": "optimized",
                       "overrides": {"food_supply_units": 150000.0, "transport_capacity_multiplier": 0.7}},
  "source": "gemini",
  "gemini_status": "ok"
}
```

- **`source`:** `"gemini"`, or `"rules"` (the built-in parser for simple phrasings, used when Gemini is not configured or fails). `gemini_status` gives the reason: `ok`, `not_configured`, `failed` or `invalid_output`.
- **Safeguards:**
  - Every value needs a verbatim quote from the text (`evidence`). Values Gemini suggests without one are dropped and listed in `ambiguities`.
  - All conversions are done by the backend and listed in `assumptions`: percentages become multipliers, days become hours, and "N rations per day" becomes N × 7.
  - Out-of-range values are not applied and are listed in `unsupported`.
  - Vague phrases ("a few trucks") are never turned into numbers.
  - Places other than Tawila are reported in `unsupported`.
- **Missing fields** fall back to the baseline (delay 0, policy `optimized`), and each fallback is listed in `assumptions`.
- **Units:** "N daily food rations" means N rations in total (one ration = one person-day). Only an explicit "per day" multiplies by 7.

- **Reporting improvements:** optional `extracted_parameters.information_lead_hours` is a whole number 0–72 or null. Explicit phrases such as "Displacement reports could reach planners 12 hours earlier" populate `proposed_request.overrides.information_lead_hours` and retain verbatim reporting evidence in `evidence`. This is report availability, never physical aid arrival or `delay_hours`. Missing values retain the 0-hour baseline, and proposals still require user confirmation. Existing response fields are unchanged.

### `GET /api/gemini/status`

Returns `{"sdk_installed": true, "api_key_configured": false, "model": "gemini-flash-latest", "fallbacks": "..."}`. It never returns the key.

### `POST /api/interventions`: "What would help most?" (Stage 3)

Each candidate intervention is re-simulated with the same policy and horizon, then compared with the user's own scenario, including any `overrides`. Every number comes from a solver run.

Request (`interventions` is optional; omit it for the four defaults):
```json
{"scenario_id": "tawila_2025", "delay_hours": 24, "policy": "optimized",
 "overrides": {},
 "interventions": [{"id": "both", "label": "6 h earlier and 10% more trucks",
                    "delay_change_hours": -6, "transport_capacity_factor": 1.1}]}
```

Custom intervention fields:

| Field | Range |
|---|---|
| `delay_change_hours` | −72 to 72 |
| `food_supply_factor` | 0.25 to 4 |
| `transport_capacity_factor` | 0.25 to 4 |
| `information_lead_change_hours` | 0 to 72 |

You can send up to 6 interventions, and their ids must be unique. Results are clamped to the supported parameter ranges.

The four default interventions:

| id | Meaning |
|---|---|
| `earlier_delivery` | Delay − 12 h (never below 0) |
| `faster_data` | Displacement reports reach planners up to 12 h sooner, never before they were observed |
| `more_food` | Food supply × 1.2 |
| `more_transport` | Transport capacity × 1.2 |

Response excerpt (24 h, baseline parameters, after the 25 October 2026 planning-prior fix; nested parameter objects abbreviated):
```json
{
  "baseline": {"total_unmet_person_days": 482343.3, "demand_coverage_pct": 84.36, "effective_parameters": {}, "diagnostics": {}},
  "interventions": [
    {"id": "earlier_delivery", "label": "Deliver aid 12 hours earlier", "rank": 1, "status": "ok",
     "total_unmet_person_days": 449930.0, "unmet_person_days_reduced": 32413.3, "improvement_pct": 6.72,
     "weighted_unmet_person_days_reduced": 43032.0, "equivalent_people_fully_fed_for_horizon": 4630,
     "demand_coverage_pct": 85.41, "parameter_change": {"delay_hours": {"from": 24, "to": 12}},
     "effective_parameters": {}, "tradeoffs": ["..."]}
  ],
  "most_effective": "earlier_delivery",
  "headline": "In this model, 'Deliver aid 12 hours earlier' avoids the most unmet need: 32,413 person-days (6.7%), equivalent to 4,630 people fed for all 7 days.",
  "note": "Ranks modelled effectiveness only ... not cost-effectiveness ... not verified real-world impact or lives saved."
}
```

- **`status`:** `ok`, `clamped` (limited to a supported range), or `no_change` (the intervention cannot change anything, e.g. earlier delivery when the delay is already 0).
- **Ordering:** interventions are ranked by `unmet_person_days_reduced`, which can be negative.
- **`tradeoffs`:** plain statements derived from the computed diagnostics, such as "the depot never ran out, so extra food cannot help".

`information_lead_hours` (0–72) is also accepted in `overrides`, for the "faster data" counterfactual.

### `/api/explain` upgrades (Stage 3)

The request adds optional `overrides` and `question` (at most 300 characters, e.g. "Why does transport matter more than food here?"). The response adds `question` and `grounding_check`.

- **What Gemini receives:** the computed simulation, the policy comparison, `impact_summary`, the intervention ranking and `effective_parameters`.
- **What it answers, in order:**
  1. What happened in this simulation
  2. Which communities face the greatest shortages
  3. Why the food was allocated this way
  4. How the chosen strategy compares with the alternatives
  5. Which constraints limit the response
  6. The key assumptions and uncertainties

  If a `question` was asked, it answers that first.
- **Number check:** every number in Gemini's text must match a computed value (within 2% or ordinary rounding). Numbers of 12 or less are allowed.
- **`grounding_check` values:**
  - `passed`
  - `failed: unsupported numbers …`: the text was replaced with the template
  - `gemini_not_configured`
  - `gemini_failed`
  - `gemini_empty`
  - `failed: ambiguous time scope`: unscoped community-status wording was replaced with the deterministic explanation. Community status applies at +72h only; coverage percentages and unmet person-days are cumulative over the fixed 168-hour horizon. The grounding bundle explicitly supplies these scopes, and community status must never be described as a whole-week classification.

### Stage 4: comparison, uncertainty, briefing, demo

**`POST /api/scenario-compare`** compares two parameter sets with the same policy and horizon:
```json
{"scenario_id": "tawila_2025", "policy": "optimized",
 "a": {"label": "36 h delay, current trucks", "delay_hours": 36},
 "b": {"label": "12 h delay, 20% more trucks", "delay_hours": 12, "overrides": {"transport_capacity_multiplier": 1.2}}}
```
It returns `a` and `b`, each with `effective_parameters`, totals, coverage and per-community results. It also returns:
- `difference`: `unmet_person_days_b_minus_a`, `pct_change_b_vs_a`, coverage points, and per-community deltas with the status in each scenario;
- `headline`.

Each side equals an ordinary `/api/simulate` call with the same parameters.

**`POST /api/montecarlo`** accepts `overrides`. Per policy it returns:
- `p10`, `p50`, `p90` (plus `p5` and `p95`), `cvar95`, and `histogram_counts`;
- at the top level, the shared `histogram_bin_edges`, `seed`, `assumptions`, `interval_note` ("not calibrated confidence intervals") and `scope` ("selected delay and parameters only").

It costs about 0.1 s for 500 samples.

**`POST /api/briefing`** builds an export-ready briefing. Request: `{scenario_id, delay_hours, policy, overrides?, include_uncertainty: true, n_samples: 50–500 (default 200), seed}`. The response contains:
- `confirmed_parameters`, `strategy`, `results`, `key_community_outcomes`;
- `policy_comparison`, `impact_summary`, `perfect_information_benchmark`;
- `interventions`, `uncertainty`;
- `data_labels` (historical / interpolated / hypothetical / simulated), `observations` (with verification status), `sources` and `disclaimers`;
- **`markdown`**, a ready-to-download rendering.

**`GET /api/demo`** returns the guided demo: five ready-made requests (`steps`), plus `computed_highlights` calculated live by the engine. It is deterministic. See `docs/demo.md`.
