# Homepage and typography review

25 October 2026 · branch `fix/planning-demand-prior` · local review only.

## Changes

The main “The Cost of Waiting.” heading, Sudan-inspired palette and editorial serif headings are preserved. The right hero column now presents **From Crisis to Decision** as three restrained, numbered steps: Understand, Optimize and Evaluate. It has no decorative cards, icons, gradients or animation. Its footer distinguishes historical displacement data, simulated logistics and transparent assumptions.

The original Sudanese students' motivation remains intact in a dedicated **Our Story / Rooted in Sudan.** section above the footer. Header/footer links now navigate to the appropriate story or homepage anchor. The flag, Sudan context and rooted-in-Sudan footer remain.

The old stylesheet mixed many 6–12px declarations, including smaller mobile overrides. Those declarations were migrated to shared semantic, rem-based tokens **in the existing rules**, rather than layered behind a collection of arbitrary font overrides:

- Body and form inputs: **16px**; introductory prose: **16.5px**.
- Form labels and compact content: **15px**.
- Secondary descriptions: **14px**.
- Helper text, footnotes and chart labels: **13px**.
- Eyebrows and metadata: **12px**.

Large display-heading sizes are unchanged. The existing muted and green text colours are preserved. Textareas and keyboard-focus indicators participate in the same typography/accessibility rules. The new browser regressions verify the actual computed sizes of key selectors.

Responsive refinements allow longer labels to wrap: mobile allocation tables retain all four columns without cropping quantities; A/B cards and strategy summaries stack on narrow screens; chart axes have enough space for larger labels. Map tooltips are opaque and displayed below the marker so they no longer collide with the location heading. Marker positions, coordinates and data are unchanged.

## Verification

- Frontend unit tests: **18 passed**.
- Browser/API tests: **49 passed**, including six new desktop/mobile hero and typography regressions.
- Live FastAPI/React integration: **10 passed**, desktop and mobile, including the forecasting fix's 68-hour case.
- TypeScript, ESLint and production build: **passed**.
- Explicit overflow checks at **320, 390, 768, 1024 and 1440px**, plus **125% text-only zoom**, passed. Table, input and strategy-chart labels are checked as well as page width.
- Visually inspected desktop/mobile homepage, Scenario Lab, maps, strategy/allocation comparison, ranked interventions, A/B comparison and uncertainty histograms. Also inspected the new story section and mobile navigation.

Screenshots use the real local FastAPI backend, with external Gemini calls disabled. Values are backend-computed simulated outcomes, not screenshots populated with fabricated metrics. Source/fallback labels and scientific disclaimers remain visible. No calculations, historical inputs, request bodies or backend contracts were changed for this UI task.

## Before / after screenshots

These are local generated review artifacts in `frontend/test-results/ui-review/`, intentionally ignored by Git rather than shipped as application assets. “Before” images were captured before editing the UI; “after” images show the final design. Open the original PNGs to inspect the full-resolution text.

### Homepage

- Desktop: [before](../test-results/ui-review/before/desktop-homepage.png) · [after](../test-results/ui-review/after/desktop-homepage.png).
- Mobile: [before](../test-results/ui-review/before/mobile-homepage.png) · [after](../test-results/ui-review/after/mobile-homepage.png).

### Scenario Lab

- Desktop: [before](../test-results/ui-review/before/desktop-scenario-lab.png) · [after](../test-results/ui-review/after/desktop-scenario-lab.png).
- Mobile: [before](../test-results/ui-review/before/mobile-scenario-lab.png) · [after](../test-results/ui-review/after/mobile-scenario-lab.png).

### Maps and community details

- Desktop: [before](../test-results/ui-review/before/desktop-map.png) · [after](../test-results/ui-review/after/desktop-map.png).
- Mobile: [before](../test-results/ui-review/before/mobile-map.png) · [after](../test-results/ui-review/after/mobile-map.png).

### Strategy comparison and allocation table

- Desktop: [before](../test-results/ui-review/before/desktop-strategy-comparison.png) · [after](../test-results/ui-review/after/desktop-strategy-comparison.png).
- Mobile: [before](../test-results/ui-review/before/mobile-strategy-comparison.png) · [after](../test-results/ui-review/after/mobile-strategy-comparison.png).

### Intervention ranking

- Desktop: [before](../test-results/ui-review/before/desktop-interventions.png) · [after](../test-results/ui-review/after/desktop-interventions.png).
- Mobile: [before](../test-results/ui-review/before/mobile-interventions.png) · [after](../test-results/ui-review/after/mobile-interventions.png).

### A/B comparison

- Desktop: [before](../test-results/ui-review/before/desktop-scenario-comparison.png) · [after](../test-results/ui-review/after/desktop-scenario-comparison.png).
- Mobile: [before](../test-results/ui-review/before/mobile-scenario-comparison.png) · [after](../test-results/ui-review/after/mobile-scenario-comparison.png).

### Uncertainty

- Desktop: [before](../test-results/ui-review/before/desktop-uncertainty.png) · [after](../test-results/ui-review/after/desktop-uncertainty.png).
- Mobile: [before](../test-results/ui-review/before/mobile-uncertainty.png) · [after](../test-results/ui-review/after/mobile-uncertainty.png).

Additional final screenshots: [desktop story](../test-results/ui-review/after/desktop-our-story.png), [mobile story](../test-results/ui-review/after/mobile-our-story.png), [desktop navigation](../test-results/ui-review/after/desktop-navigation.png), [mobile navigation](../test-results/ui-review/after/mobile-navigation.png). Computed typography/width audits are saved beside the screenshots as JSON.

`node scripts/capture-ui-review.mjs after` refreshes screenshots against `LIVE_FRONTEND_URL` (default `http://127.0.0.1:5175`). It requires the live-mode frontend and a running backend. The phase argument is only a folder label: it does not restore old source or reconstruct before images.

## Files changed for this UI task

- `src/App.tsx`: technical overview, dedicated story section, navigation anchors.
- `src/index.css`: shared type scale and responsive wrapping/layout refinements.
- `src/components/Charts/DelayCurve.tsx` and `PolicyComparison.tsx`: consistent chart-label sizes and axis spacing.
- `src/components/ScenarioLab/ScenarioComparison.tsx` and `Uncertainty.tsx`: consistent chart labels and histogram axis space.
- `src/components/Map/CommunityMap.tsx`: tooltip placement and opacity only.
- `tests/browser/typography.spec.ts`: content, computed sizing, navigation, text zoom and responsive overflow regressions.
- `scripts/capture-ui-review.mjs`: repeatable screenshot capture using actual backend results.
- This `docs/UX_REVIEW.md`: handoff and screenshot index.

The earlier forecasting changes and their live regression test are preserved on the same branch; see [planning-prior-review.md](../../docs/planning-prior-review.md). They are separate from this frontend-only task.

Nothing deployed, committed or merged. Review the forecasting assumptions/numerical changes and these visual changes together before release.
