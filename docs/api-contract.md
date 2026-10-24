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

### CORS

The allowlist is the `ALLOWED_ORIGINS` environment variable. It defaults to `http://localhost:5173,http://127.0.0.1:5173`. Add the deployed frontend origin there.
