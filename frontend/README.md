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

The model advances hourly: aid arrives at `delay_hours + lead time`, then demand of `population / 24` is served from stock. Unserved demand accumulates as unmet person-days, including partial rations. Stock cannot be negative. Demand coverage is the fraction of total horizon demand served. Inventory shown is remaining stock at response time, before deliveries. Shortage status at response time is critical when initial inventory has run out, warning when it covers at most another 24 hours, and adequate otherwise. First shortage is the first hour of unserved demand in the full projection, relative to scenario start; it can precede the selected delay or occur after an initial adequate state. It is null if no shortage occurs during the horizon. The UI rounds numbers only for display.

A fixed 150,000-ration central budget is shared using these **illustrative recipes**, not an optimization engine. This exceeds the net seven-day requirement in aggregate, deliberately isolating how late deliveries can still leave demand unserved despite available food:

- Proportional: population shares.
- Greedy urgency: 42% / 30% / 18% / 10%, prioritizing the earliest baseline inventory exhaustion.
- Time-aware optimized: fixed demo weights of 34% / 23% / 26% / 17%. This is a placeholder for the backend solver, not an optimum or evidence of superiority.

Every policy uses the same budget and accounting model. No ranking is hardcoded. A later delivery can leave food unused at the end of the horizon while earlier demand goes unmet. Marginal delay cost is the difference between adjacent simulated hours; at 72 hours it uses 71→72 rather than extrapolating beyond the slider. Flat regions are possible and intentional.

All API fixture coordinates are null. Demo-only schematic marker positions are separate from API data, around an approximate Tawila map centre. They are labelled illustrative and do not identify actual communities. Real mode omits markers with missing coordinates instead of substituting (0, 0). Community selection is available through keyboard-accessible buttons as well as map markers. Basemap tiles need internet access; if tiles fail, the UI reports this and retains all community information.

## Backend handoff

Copy `.env.example` to `.env.local`, set `VITE_USE_MOCK_API=false`, and set `VITE_API_BASE_URL` to the backend's `/api` base URL (for example `http://localhost:8000/api`). Restart Vite after environment changes. For a separate origin, the backend must enable CORS; alternatively route `/api` to the backend through your hosting reverse proxy. Browser environment variables are public: never place Gemini secrets here.

`src/types/api.ts` matches the agreed JSON field names and policy values. `src/services/api.ts` exposes `getScenarios`, `simulate`, `compare` and `explain`, using GET `/scenarios` and POST `/simulate`, `/compare`, `/explain`. The optimized action requests `/simulate` with `policy: "optimized"`; there is no separate agreed optimization endpoint. Optional extensions are `horizon_hours`, `remaining_stock_units` and community `projected_demand_units`. Missing optional values are shown as unavailable rather than fabricated. No uncertainty charts are shown until an uncertainty contract exists.

`useDashboard` debounces delay changes by 180ms, caches successful delay/policy results, aborts obsolete requests and guards response generations. Simulation and comparisons commit together. While updating or on failure, prior results keep their original delay label. A visible Retry action clears the cache. No backend failure silently switches to mocks. Explanation requests are separate, cancellable, and cleared when the scenario changes. Mock explanations are explicitly deterministic summaries; real Gemini output comes only from the backend and its source field is shown. An unavailable explanation does not remove computed results.

## Implementation map

- `components/Map/CommunityMap.tsx`: interactive regional map, selection, status legend and community details.
- `components/Controls/DelayControl.tsx`: accessible 0–72h range input and reset.
- `components/Charts/PolicyComparison.tsx`: policy chart with equivalent text metrics.
- `components/Dashboard/AllocationPanel.tsx`: allocations, arrivals and remaining stock.
- `components/Gemini/ExplanationPanel.tsx`: explanation placeholder, source and fallback state.
- `App.tsx` / `index.css`: responsive dashboard composition and visual styling.

Library references: [React Leaflet](https://react-leaflet.js.org/docs/api-components/), [Leaflet](https://leafletjs.com/reference), [Recharts](https://recharts.github.io/api/ResponsiveContainer/). Standard OpenStreetMap tiles need no API key; their attribution is retained. A CSS filter on the tile pane adapts them to the dark interface without recolouring status markers. For larger deployments, use an appropriate tile provider and review its usage terms. Context link: [OCHA Sudan](https://www.unocha.org/sudan).
