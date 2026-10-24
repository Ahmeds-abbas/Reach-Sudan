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

On startup the server precomputes all 73 delays × 3 policies in the background (about 30 s), after which requests return in about 5–30 ms. Before that, an uncached `optimized` request takes about 0.3 s. The log line `cache warm complete` marks the end. Set `WARM_CACHE=0` to skip precomputing.

Reproduce and validate the published results (writes `docs/results.md` and `data/processed/tawila_2025_delay_results.csv`, exits non-zero on any failed check):

```bash
cd backend && python -m scripts.reproduce_results
```

Environment variables (see `.env.example`). For local development, put them in `backend/.env`, which is loaded automatically at startup. Real environment variables take precedence. `.env` is git-ignored. Check the setup with `GET /api/gemini/status`, which never reveals the key.

- `GEMINI_API_KEY`: optional. Without it, `/api/explain` returns a template explanation with `source: "fallback"`.
- `GEMINI_MODEL`
- `ALLOWED_ORIGINS`: the CORS allowlist.
- `WARM_CACHE`

## Deploy

The image builds from the **repository root**, because it needs both `backend/` and `data/`:

```bash
docker build -f backend/Dockerfile -t cost-of-waiting-api .
docker run -p 8000:8000 -e ALLOWED_ORIGINS=https://<frontend-origin> cost-of-waiting-api
```

Tested: the image builds, runs as a non-root user, uses about 90 MB of memory, warms its cache in about 30 s, and serves `/health` and all endpoints. CORS allows only the origins in `ALLOWED_ORIGINS`.

On any Docker host (Render, Railway, Fly.io, Cloud Run):

| Setting | Value |
|---|---|
| Dockerfile path | `backend/Dockerfile` |
| Build context | repository root |
| Port | the platform's `$PORT` (the container reads it; default 8000) |
| Health check path | `/health` |
| Instances / workers | 1 is enough. Results are cached in memory per process |
| Memory | 512 MB is plenty |

Environment variables:

| Variable | Required | Value |
|---|---|---|
| `ALLOWED_ORIGINS` | **yes** | The deployed frontend origin, for example `https://cost-of-waiting.vercel.app` (comma-separated, no trailing slash) |
| `GEMINI_API_KEY` | no | Without it `/api/explain` returns `source: "fallback"` |
| `GEMINI_MODEL` | no | Default `gemini-flash-latest` |
| `WARM_CACHE` | no | Default `1` |

The frontend then sets `VITE_USE_MOCK_API=false` and `VITE_API_BASE_URL=https://<backend-host>/api`.

Free tiers that sleep when idle need about 30 s after waking before slider requests are instant. Open `/health` a minute before the demo.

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
| POST | `/api/parse-scenario` | Plain language → proposed parameters (needs confirmation; Gemini or rule-based) |
| POST | `/api/interventions` | "What would help most?" Re-runs the solver per intervention and ranks them |
| POST | `/api/scenario-compare` | Two parameter sets side by side |
| POST | `/api/delay-curve` | Delay curve for a customised scenario |
| POST | `/api/briefing` | Export-ready briefing (JSON + Markdown) |
| GET | `/api/demo` | Guided demo steps with live-computed highlights (see `docs/demo.md`) |
| GET | `/api/gemini/status` | Whether Gemini is configured (never reveals the key) |

Most POST endpoints accept optional `overrides` (food supply, demand, transport capacity, information lead). See the v2 section of `docs/api-contract.md`.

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
  gemini.py        grounded explanations with number checking and a template fallback
  scenario_params.py  what-if overrides, applied in one place to a copy of the scenario
  scenario_parser.py  natural-language scenario builder (Gemini + rule-based fallback)
  interventions.py    intervention ranking
  briefing.py         scenario comparison, briefing export, demo configuration
  schemas.py       Pydantic API contract
  main.py          FastAPI app
```

The full contract is in `docs/api-contract.md`. See also `docs/methodology.md`, `docs/assumptions.md` and `docs/sources.md`.
