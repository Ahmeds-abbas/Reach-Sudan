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

`src/types/api.ts` matches the agreed JSON field names and policy values. `src/services/api.ts` exposes `getScenarios`, `simulate`, `compare` and `explain`, using GET `/scenarios` and POST `/simulate`, `/compare`, `/explain`. The optimized action requests `/simulate` with `policy: "optimized"`; there is no separate agreed optimization endpoint. Optional extensions are `horizon_hours`, `remaining_stock_units` and community `projected_demand_units`. Missing optional values are shown as unavailable rather than fabricated. No uncertainty charts are shown until an uncertainty contract exists.

`arrival_hour` accepts a number or `null` (no delivery), and the allocation table renders null as "Not scheduled". It is labelled **First delivery** because the backend can schedule multiple deliveries. No JSON field or endpoint has been renamed. Both modes use the agreed +72h evaluation convention, after arrivals and before that hour's demand. The map states "Community conditions shown at +72 hours." Four prominent selectable cards show every community's full name, population, status and modelled supply, including hypothetical reception sites with null coordinates. All food quantities are modelled person-day rations, not verified inventory measurements.

## Interactive delay curve

The full-width delay chart uses the existing `GET /api/delay-curve?scenario_id=tawila_2025&policy=proportional` endpoint. Its actual response was inspected before integration: `scenario_id`, `policy`, `information_mode` (default `decision_time`), and `points` with 73 ordered entries for hours 0–72. Each point contains `delay_hours`, `total_unmet_person_days`, `demand_coverage_pct`, and `marginal_delay_cost_per_hour`. The service validates these fields and bounds while permitting additional backend fields. No request or response field has been renamed.

`useDelayCurve` caches by scenario and policy and cancels obsolete requests. Slider changes select an existing curve point without re-fetching the entire curve. Clicking the plotted chart or a preset updates the existing delay slider and recalculates community results through the existing service; a focusable chart also supports Left/Right and Home/End keys. The selected-point metric and marker update immediately, while the existing simulation loading/previous-results labels distinguish pending community results. Curve failures have an independent retry and do not remove other dashboard results. Mock curves are generated from the same documented simulator for all 73 hours, remain explicitly labelled demo, and never imply a real mathematical optimum. Curve points measure the full fixed 168-hour horizon, not demand accumulated before response time.

The service reports typed `ApiError` failures (`http`, `connection`, `invalid_response`) with HTTP status where available. It distinguishes server errors from transport failures, unreadable bodies, non-JSON responses, malformed or empty JSON, and missing/invalid stable response fields. Unknown extra backend fields are allowed. Bounded string `message`/`detail` error text is retained, but HTML error pages and object dumps are not displayed. JSON content types, including `application/*+json`, are accepted. Abort signals and their original cancellation reasons are preserved through fetch and body reads. No failed request silently uses demo outputs.

`useDashboard` debounces delay changes by 180ms, caches successful delay/policy results, aborts obsolete requests and guards response generations. Simulation and comparisons commit together. While updating or on failure, prior results keep their original delay label. A visible Retry action clears the cache. No backend failure silently switches to mocks. Explanation requests are separate, cancellable, and cleared when the scenario changes. Mock explanations are explicitly deterministic summaries; real Gemini output comes only from the backend and its source field is shown. An unavailable explanation does not remove computed results.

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
