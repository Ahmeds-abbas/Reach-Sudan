# The Cost of Waiting: backend

FastAPI service that runs the simulation, forecasting, optimisation and cost-of-delay engine for the Tawila (April 2025) displacement replay.

## Run locally

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r backend/requirements-dev.txt
cd backend
uvicorn app.main:app --reload --port 8000     # http://localhost:8000/docs
pytest -q
```

On startup the server precomputes all 73 delays × 3 policies (about 1 minute in the background), after which slider requests return in about 20 ms. Before that, an uncached `optimized` request takes about 1 s. Set `WARM_CACHE=0` to skip precomputing.

Environment variables (see `.env.example`):

- `GEMINI_API_KEY`: optional. Without it, `/api/explain` returns a template explanation with `source: "fallback"`.
- `GEMINI_MODEL`
- `ALLOWED_ORIGINS`: the CORS allowlist.
- `WARM_CACHE`

## Deploy

```bash
docker build -f backend/Dockerfile -t cost-of-waiting-api .   # from repo root
docker run -p 8000:8000 -e ALLOWED_ORIGINS=https://<frontend-origin> -e GEMINI_API_KEY=... cost-of-waiting-api
```

The container listens on `$PORT`, so it works on Render, Railway, Fly or Cloud Run. Add the deployed frontend origin to `ALLOWED_ORIGINS`.

## API (contract fields first; all other fields are optional additions)

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | `{"status": "ok"}`. Also served at `/api/health` |
| GET | `/api/scenarios` | Returns `{ "scenarios": [...] }`: an object, **not** a bare array |
| POST | `/api/simulate` | `{scenario_id, delay_hours (0–72 int), policy}`. Optional `information_mode`: `decision_time` (default) or `perfect_information` |
| POST | `/api/compare` | `{scenario_id, delay_hours}`. Also returns `perfect_information_benchmark` (hindsight bound) |
| POST | `/api/explain` | `{scenario_id, delay_hours, policy}`. Recomputes server-side and returns `source` = `gemini` or `fallback` (`demo` is reserved) |
| GET | `/api/delay-curve?scenario_id=&policy=` | Unmet person-days and marginal cost for every delay 0–72 (for a chart) |
| POST | `/api/montecarlo` | `{scenario_id, delay_hours, policies?, n_samples<=2000, seed}` |
| GET | `/api/scenarios/{id}/provenance` | Observations, sources and simulated assumptions, kept separate |
| GET | `/api/scenarios/{id}/forecasts` | Forecast vintages against the realised population |

Top-level: `remaining_stock_units` is undispatched depot stock at the end of the horizon. `horizon_hours` is 168.

Field semantics in `/api/simulate` `communities[]`:

- `population`: the realised population at hour 72 (the snapshot hour).
- `inventory_units`: stock at the start of hour 72, after that hour's arrivals and before its demand.
- `time_to_shortage_hours`: the first hour with unmet demand, or `null`.
- `allocated_units`: units delivered over the horizon.
- `projected_demand_units`: modelled demand over the horizon.
- `arrival_hour`: the first delivery arrival.
- `status` (same rule as `frontend/README.md`): `critical` if there is unmet demand in hour [72, 73); otherwise `warning` if any hour 73–96 has unmet demand (scheduled deliveries included); otherwise `adequate`. Deficits below 1e-6 food units count as numerical noise.
- `unmet_person_days`, `allocated_units`, `projected_demand_units`: totals over the full 168 hours.

Each community also has a `trajectory` array (every 6 h) with population, inventory, cumulative deliveries and cumulative unmet demand. Hours are always relative to `scenario_start`, and percentages are on a 0–100 scale. Some communities have `latitude`/`longitude` = `null`, because those sites are hypothetical.

## Layout

```
app/
  data_loader.py   observed data plus simulated assumptions -> Scenario
  forecasting.py   decision-time forecasts (no hindsight leakage)
  simulation.py    hourly inventory simulator shared by all policies
  baselines.py     proportional and greedy urgency
  allocation.py    rolling-horizon LP (scipy linprog / HiGHS)
  evaluation.py    metrics, cost of delay, compare, Monte Carlo
  gemini.py        grounded explanations with a template fallback
  schemas.py       Pydantic API contract
  main.py          FastAPI app
```

The full contract is in `docs/api-contract.md`. See also `docs/methodology.md`, `docs/assumptions.md` and `docs/sources.md`.
