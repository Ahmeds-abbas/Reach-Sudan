# The Cost of Waiting — frontend

React + TypeScript + Vite + Tailwind CSS, React Leaflet, Recharts and Lucide icons.

```sh
npm install
npm run dev
npm run build
npm run lint
npm test
npm run test:e2e
```

On Windows with PowerShell script restrictions, use `npm.cmd` in place of `npm`.

The simulator tests require Node.js 22.18+ (native TypeScript stripping). Browser checks use installed Google Chrome, start two isolated Vite servers (demo and API mode), and exercise desktop/mobile layouts, rapid slider changes, null coordinates, HTTP failures and explanation fallback. They do not require a Python backend; API-mode tests intercept the agreed endpoints. To use bundled Chromium instead, remove `channel: 'chrome'` from `playwright.config.ts` and run `npx playwright install chromium`.

## Demo model and provenance

Demo mode is enabled by default. Every operational output is synthetic; this is not a calibrated humanitarian model. The April 2025 Tawila displacement context informs the narrative, not the numeric fixtures. The application labels the replay, demo outputs and illustrative marker positions visibly.

`src/data/mockScenario.ts` is the only source of mock inputs and calculations. Four anonymous community fixtures have populations of 6,400 / 4,200 / 7,800 / 5,600, initial inventories of 3,200 / 4,200 / 19,500 / 21,000 rations, and delivery lead times of 6 / 12 / 18 / 24 hours. One ration serves one person for one day. Population and demand remain constant; food does not expire. The horizon is 168 hours (seven days), starting at hour zero.

The model advances hourly over the fixed intervals `[0, 1)` through `[167, 168)`: aid arrives at `delay_hours + lead time`, before demand of `population / 24` is served in that hour. Changing `delay_hours` only shifts delivery arrivals; it never shifts the scenario start, evaluation time or 168-hour horizon. Unserved demand accumulates as unmet person-days, including partial rations. Stock cannot be negative. Demand coverage is the fraction of total horizon demand served. Floating-point deficits below `1e-8` ration are ignored to prevent false shortages.

The demo's current-state snapshot is fixed at **+72 hours**, regardless of delay. `inventory_units` is simulated inventory at the start of hour 72, after any arrival at hour 72 and before that hour's demand. Status is **critical** if there is unmet demand in `[72, 73)`; otherwise **warning** if any simulated hour 73 through 96 has unmet demand; otherwise **adequate**. This lookahead includes scheduled deliveries. A community can recover after an earlier shortage and be adequate at the snapshot while still retaining cumulative unmet person-days. Adequate does not promise coverage over the entire remaining horizon. The map explains the evaluation time and status definitions explicitly.

`time_to_shortage_hours` is the first actual hourly interval with unmet demand in the full projection, relative to scenario start, or `null` if none occurs. It is not a remaining-hours countdown, and recovery never erases the first shortage. A delivery exactly at initial stock exhaustion prevents a gap if it covers that hour's demand. The UI rounds numbers only for display.

A fixed 150,000-ration central budget is shared using these **illustrative recipes**, not an optimization engine. This exceeds the net seven-day requirement in aggregate, deliberately isolating how late deliveries can still leave demand unserved despite available food:

- Proportional: population shares.
- Greedy urgency: 42% / 30% / 18% / 10%, prioritizing the earliest baseline inventory exhaustion.
- Optimized allocation: fixed demo weights of 34% / 23% / 26% / 17%. This is a placeholder for the backend solver, not an optimum or evidence of superiority.

Every policy uses the same budget and accounting model. No ranking is hardcoded. A later delivery can leave food unused at the end of the horizon while earlier demand goes unmet. Marginal delay cost is the difference between adjacent simulated hours; at 72 hours it uses 71→72 rather than extrapolating beyond the slider. Flat regions are possible and intentional.

All API fixture coordinates are null. Null-coordinate communities are shown in the non-geographic schematic in both modes, never as fabricated map markers or at (0, 0). The geographic view centres on Tawila's verified backend coordinate as context; only supplied coordinate pairs receive community markers. Community selection is available through keyboard-accessible schematic cards and custom map markers. Basemap tiles need internet access; if tiles fail, the UI reports this and retains all community information.

## Backend handoff

Copy `.env.example` to `.env.local`, set `VITE_USE_MOCK_API=false`, and set `VITE_API_BASE_URL` to the backend's `/api` base URL (for example `http://localhost:8000/api`). Restart Vite after environment changes. For a separate origin, the backend must enable CORS; alternatively route `/api` to the backend through your hosting reverse proxy. Browser environment variables are public: never place Gemini secrets here.

`src/types/api.ts` matches the agreed JSON field names and policy values. `src/services/api.ts` exposes `getScenarios`, `simulate`, `compare` and `explain`, using GET `/scenarios` and POST `/simulate`, `/compare`, `/explain`. The optimized action requests `/simulate` with `policy: "optimized"`; there is no separate agreed optimization endpoint. Optional extensions are `horizon_hours`, `remaining_stock_units` and community `projected_demand_units`. Missing optional values are shown as unavailable rather than fabricated. The Scenario Lab additionally integrates the v2 `/montecarlo` and `/scenarios/{id}/provenance` responses.

`arrival_hour` accepts a number or `null` (no delivery), and the allocation table renders null as "Not scheduled". It is labelled **First delivery** because the backend can schedule multiple deliveries. No JSON field or endpoint has been renamed. Both modes use the agreed +72h evaluation convention, after arrivals and before that hour's demand. The map states "Community conditions shown at +72 hours." Four prominent selectable cards show every community's full name, population, status and modelled supply, including hypothetical reception sites with null coordinates. All food quantities are modelled person-day rations, not verified inventory measurements.

## Interactive delay curve

The full-width delay chart now uses customized `POST /api/delay-curve`, including confirmed overrides and the default 6-hour spacing (13 points, 0–72 inclusive). The original GET service remains compatible. The original GET response was inspected before integration: `scenario_id`, `policy`, `information_mode` (default `decision_time`), and `points` with 73 ordered entries for hours 0–72. Each point contains `delay_hours`, `total_unmet_person_days`, `demand_coverage_pct`, and `marginal_delay_cost_per_hour`. The service validates these fields and bounds while permitting additional backend fields. No request or response field has been renamed.

`useDelayCurve` caches by scenario, policy and overrides and cancels obsolete requests. Slider changes do not re-fetch the entire curve. Between sampled delays, selected totals come only from the exact `/simulate` result; no interpolated metric is presented as computed. Clicking the plotted chart or a preset updates the existing delay slider and recalculates community results through the existing service; a focusable chart also supports Left/Right and Home/End keys. The selected-point metric and marker update immediately, while the existing simulation loading/previous-results labels distinguish pending community results. Curve failures have an independent retry and do not remove other dashboard results. Mock curves are generated from the same documented simulator for all 73 hours, remain explicitly labelled demo, and never imply a real mathematical optimum. Curve points measure the full fixed 168-hour horizon, not demand accumulated before response time.

The service reports typed `ApiError` failures (`http`, `connection`, `invalid_response`) with HTTP status where available. It distinguishes server errors from transport failures, unreadable bodies, non-JSON responses, malformed or empty JSON, and missing/invalid stable response fields. Unknown extra backend fields are allowed. Bounded string `message`/`detail` error text is retained, but HTML error pages and object dumps are not displayed. JSON content types, including `application/*+json`, are accepted. Abort signals and their original cancellation reasons are preserved through fetch and body reads. No failed request silently uses demo outputs.

`useDashboard` debounces delay changes by 180ms, caches successful delay/policy/override results, aborts obsolete requests and guards response generations. Simulation and comparisons commit together. While updating or on failure, prior results keep their original delay label. A visible Retry action clears the cache. No backend failure silently switches to mocks. Explanation requests are separate, cancellable, and cleared when the scenario changes. Mock explanations are explicitly deterministic summaries; real Gemini output comes only from the backend and its source field is shown. An unavailable explanation does not remove computed results.

## Implementation map

- `components/Map/CommunityMap.tsx`: interactive regional map, selection, status legend and community details.
- `components/Controls/DelayControl.tsx`: accessible 0–72h range input and reset.
- `components/Charts/PolicyComparison.tsx`: policy chart with equivalent text metrics.
- `components/Charts/DelayCurve.tsx` / `hooks/useDelayCurve.ts`: interactive response-delay chart and independent cached fetching.
- `components/Dashboard/AllocationPanel.tsx`: allocations, arrivals and remaining stock.
- `components/Gemini/ExplanationPanel.tsx`: explanation placeholder, source and fallback state.
- `App.tsx` / `index.css`: responsive dashboard composition and visual styling.

Library references: [React Leaflet](https://react-leaflet.js.org/docs/api-components/), [Leaflet](https://leafletjs.com/reference), [Recharts](https://recharts.github.io/api/ResponsiveContainer/). Context link: [OCHA Sudan](https://www.unocha.org/sudan).

## Editorial redesign and mapping decision

The interface uses Sudanese red (#CE1126), green (#007A3D), black (#111111) and warm white (#F8F9F6). System Georgia and sans-serif fonts avoid an external font service. Personal copy is supplied by the project's creators; no additional personal history or impact claims are inferred. Scientific limitations remain visible, and policy enum values stay unchanged even though the optimized policy's display label is now "Optimized allocation".

MapLibre was considered for vector styling, but a suitable production vector style/provider/key was not configured. MapLibre's [demo tiles](https://github.com/maplibre/demotiles) are a testing/demo resource; switching libraries alone would not establish detailed Tawila cartography or terrain. Leaflet preserves the existing integration and uses light OpenStreetMap Carto tiles with readable place/road labels where contributed data exists. The previous inversion/dark filter has been removed. Relief, routes and population flows are not invented. Custom numbered status markers correspond to the adjacent four-community schematic and have hover, keyboard and selected states. The fixed Tawila centre is the verified coordinate returned by the backend; it does not locate hypothetical communities.

The [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/) was checked. Standard tiles require no API token but are community-funded, best-effort infrastructure, not an unlimited hosted service or SLA. Attribution stays visible, browser caching/referrer defaults are preserved, and no offline download or prefetch is implemented. Before substantial public traffic, choose an appropriate hosted provider or self-hosted service under its terms. Tile failure retains the schematic, community details and all model controls.

`npm run test:live` runs a separate desktop/mobile integration suite against an already-running live-mode frontend (default `http://localhost:5174`, configurable with `LIVE_FRONTEND_URL`) and its configured backend. It verifies actual curve/simulation consistency, all four communities, the single located marker, keyboard selection, source attribution and map tile loading. Unlike `test:e2e`, this suite requires the real services. Screenshots use CSS resolution to avoid device-scale full-page image limits on long mobile pages.

## Phase 2 Scenario Lab — integrated v2

The v2 contract, Pydantic schemas and FastAPI implementations were inspected directly. No backend code or shared documentation is changed by this integration.

- **Parsing:** POST `/api/parse-scenario`, 3–1,000 characters. Displays source (`gemini` or `rules`), Gemini status, verbatim evidence, assumptions, ambiguities, unsupported statements and missing fields. Populates editable proposed parameters without running a simulation. Confirmation is always separate.
- **Overrides:** `scenarioRequest` maps reviewed frontend fields into documented snake_case `overrides`. Demand and transport multipliers are 0.25–2; information lead is a counterfactual integer 0–72 hours (reports never arrive before observation). Supply uses either absolute units or a parsed multiplier, never both. Entering an absolute total replaces the parsed multiplier.
- **Food units:** one unit = one person’s daily ration. Absolute supply is the TOTAL depot stock plus scheduled inflows over 168 hours, not initial stock alone, kilograms or trucks. The baseline is read from `effective_parameters.baseline_food_supply_units` (currently 4,600,000), not guessed from initial provenance stock (2,500,000). Absolute supply accepts 0 through 2× baseline. The parser owns conversions: “N daily rations” means N total; explicit “N rations per day” means N×7. We never multiply the backend proposal again.
- **Consistent analyses:** confirmed overrides are included in `/simulate`, `/compare`, `/explain`, `/montecarlo`, customized POST `/delay-curve`, `/interventions` and `/briefing`. Cache keys include overrides. Edited drafts disable dependent actions; obsolete requests are aborted and cannot overwrite fresh results. Live responses that omit/ignore requested effective overrides are rejected instead of silently displaying baseline metrics.
- **Interventions:** POST `/api/interventions` re-simulates the four backend defaults: earlier delivery, faster data, more food and more transport. The ranked chart preserves negative/zero reductions, backend statuses (`ok`, `clamped`, `no_change`), weighted reductions, tradeoffs and the supplied disclaimer. It ranks modelled effectiveness, NOT financial cost-effectiveness or lives saved.
- **A/B:** immutable snapshots remain visible. Comparing B invokes POST `/api/scenario-compare` with both parameter sets, a shared policy and fixed horizon. Different snapshot policies produce an actionable error rather than being silently changed. Live charts, community deltas and the headline use the server response; no failed comparison falls back to frontend-generated results.
- **Uncertainty:** explicit cancellable POST `/api/montecarlo`; default 200 samples, seed 42. Displays p10/p50/p90 and shared-bin histogram sample counts. Runtime validation checks ordered percentiles/edges and counts summing to the sample size. Legacy v1-only responses retain explicitly labelled p5–p95 rather than invented p10/p90. These are simulated ranges under assumed distributions, not calibrated confidence intervals, robust optimization or uncertainty bands on the entire delay curve.
- **Explanations:** POST `/api/explain` carries the confirmed overrides and an optional contextual question (max 300 characters). Source and `grounding_check` are visible. A numeric grounding check is not independent scientific verification. Python computes allocations; Gemini or a labelled backend fallback explains them.
- **Briefing:** live mode downloads the `markdown` returned by POST `/api/briefing` as a `.md` file, including backend sources, scientific limitations, interventions and uncertainty (200 samples, seed 42). It exports only a current confirmed calculation. Mock mode retains the explicitly synthetic, escaped HTML report.
- **Judging demo:** GET `/api/demo` supplies all five steps, exact requests and live-computed highlights. Buttons dispatch only the documented endpoint actions, not arbitrary server-provided URLs. Loading a parsing demo fills the input for review; it never auto-confirms. Demo highlights are labelled separately from current customized results.
- **Delay curve:** customized POST defaults to 13 actual solver points (6-hour spacing), always including 72. GET remains available. The slider remains integer 0–72; intermediate selected totals come from actual simulation results, not interpolation. Baseline/custom cache entries are separate.

### Scientific interpretation and modes

The horizon remains 168 hours and all community states are evaluated at +72h. Delay changes earliest dispatch, not calendar time. Food/demand/transport overrides are hypothetical assumptions, not changes to historical files. Effective parameters and their backend notes are displayed alongside both weighted and unweighted unmet need. The optimizer minimizes priority-weighted unmet demand; it can perform worse than greedy on unweighted totals or under imperfect forecasts. No policy is declared universally best.

Mock mode preserves its original deterministic simulator, maps, delay controls, comparisons and HTML briefing. New backend-only analyses and overrides remain clearly unavailable in mock mode; no fake parsing, uncertainty or intervention results are supplied. API errors never silently switch to fixtures. Gemini keys remain server-only.

### Checks and local testing

Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `npm run test:e2e`. With the live-mode frontend at localhost:5174 and the merged FastAPI v2 server at port 8000, run `npm run test:live`.

The live desktop/mobile suite verifies every override changes an actual model result, parser per-day conversions and confirmation, customized 13-point curves, genuine shared-policy A/B, all four ranked interventions, contextual explanation grounding/source, p10/p90 and histogram counts, Markdown contents, demo execution, null-coordinate communities and unchanged map behavior. API regression tests cover ignored overrides, malformed histogram/percentile responses, readable Pydantic 422 arrays and cancellation.

If an old FastAPI process is still serving v1, restart it after merging; a source-code merge does not reload an existing non-reload server. Backend regression tests deliberately disable local `.env` keys and mock Gemini failures/successes, so tests never make accidental paid requests. Live tests use the server’s configured `GEMINI_MODEL` and report the actual source; both Gemini success and deterministic fallbacks remain supported. See `docs/robustness-review.md` for the focused retry, parser UX and interpretation hardening report.
