# Final robustness and UX hardening

## Scope and compatibility

Focused changes only: no optimizer, simulation, allocation, forecasting or historical-data files were modified. No deployment, merge or commit was performed. The existing Sudan-inspired layout, live/mock modes, numerical response fields, effective parameters, source labels and disclaimers remain intact.

The parser retains all existing response fields. `answerable_questions` is an optional additive list (default `[]`); its entries are verbatim questions, not generated answers or selected policies. An omitted policy remains `null` in `extracted_parameters` and is listed in `missing_fields`; `proposed_request.policy` still uses the documented `optimized` proposal default. User confirmation remains mandatory. The frontend labels that distinction explicitly.

The exact reported prompt was tested through real Gemini on desktop and mobile: delay 24, transport ×0.7, no extracted policy, no unsupported/ambiguous classification, and the strategy-comparison question preserved. Conservative postprocessing corrects only exact plain comparison questions. Mixed requests involving unsupported operations, unknown places, cash or medical allocation are not silently suppressed. Rule-based extraction now also recognizes “has fallen by 30%”.

## Gemini reliability and privacy

- Both clients honor `GEMINI_MODEL`. No availability claim or alternative model is hardcoded.
- Retry only HTTP 429, 503 and 504: at most three attempts, each with a configured 20-second HTTP timeout. SDK retries are explicitly disabled, preventing nested retries.
- Exponential backoff with jitter: 0.125–0.25 seconds, then 0.25–0.5 seconds. No retries for permanent errors, invalid JSON, failed numeric grounding or generic transport timeouts.
- Two in-flight operations per backend worker; no admission queue. Exhausted transient errors trigger a shared five-second cooldown. Longer provider `Retry-After` values (seconds or HTTP-date) cause immediate fallback and a non-sleeping cooldown, capped at five minutes. Concurrent failures cannot shorten an existing cooldown.
- Logs contain only internal operation names, numeric HTTP status, attempt counts, retry delay and fallback event. No API keys, prompts, personal details, raw SDK exception messages or complete request bodies are logged by these clients.
- Rule-based parsing and deterministic explanation fallbacks remain unchanged in role and source labeling. Regression tests suppress local `.env` keys and explicitly mock SDK calls, avoiding accidental paid test traffic.
- The pre-existing local parser edit increased the timeout to 60 seconds and logged raw exception text. This task replaces those overlapping lines with the shared bounded retry policy and status-only diagnostics; unrelated work is preserved.

## Interpretation and navigation

Negative reductions are presented as an absolute amount of **increased unmet need**, including the percentage increase. Positive and zero outcomes remain explicit. The original signed numbers and solver ordering are unchanged. Weighted outcomes are identified separately from unweighted unmet person-days in charts, explanations and Markdown exports.

Community details explain that adequate status at +72h can coexist with cumulative shortages across the 168-hour horizon. A recovered community has a contextual explanation with its actual cumulative value. Person-day equivalences are explicitly not actual people reached or lives saved. Existing backend notes, tradeoffs and disclaimers remain visible.

After a confirmed run finishes, six in-page links lead to results, interventions, A/B comparison, Gemini, uncertainty and briefing export. Navigation never initiates calculations. Explanations show a complete opening paragraph/sentence first; the full original explanation, grounding check and technical limitations are available in a disclosure. No frontend-generated explanation or numeric narrative replaces backend text.

## Verification

- Backend: `python -m pytest backend/tests -q` — **175 passed**. Includes 429/503/504 exhaustion, recovery, configured-model use, permanent errors, SDK retry disabling, redaction, capacity/cooldown and Retry-After behavior, exact parser intent, additive API compatibility, objective distinctions, recovered shortages and baseline/customized briefing identity.
- Frontend: `npm test` — **18 passed**; TypeScript and lint passed.
- Browser/API regressions: `npm run test:e2e` — **41 passed**. Includes exact prompt UX, optional defaults versus unsupported/ambiguous fields, negative and weighted outcomes, recovery messaging, disclosure behavior, cancelled explanations/uncertainty, rapid override changes and navigation without extra simulations.
- Production: `npm run build` — passed.
- Real services: `npm run test:live` — **6 passed** across desktop/mobile. Includes all Phase 2 integrations, real solver controls, parser provenance, judging demo, source/grounding labels, uncertainty/histograms, customized briefing and the exact reported question. The exact-question runs returned `source=gemini`, `gemini_status=ok` on both platforms.
- Desktop/mobile interpretation screenshots were inspected. No layout overflow was observed.

## Remaining operational limits

No failing checks or unresolved functional blocker. Two pre-existing dependency deprecation warnings remain: Starlette's httpx TestClient integration and google-genai's Python typing compatibility. Dependency upgrades were intentionally outside this focused pass.

Retries, admission limits and cooldown are per worker, not a distributed quota manager. Configured SDK HTTP timeouts are not a separate end-to-end process deadline. A browser abort prevents stale UI updates but does not forcibly terminate an already-admitted synchronous server inference; that inference is subject to the bounded HTTP/retry policy. Provider availability and factual quality are not guaranteed by numeric grounding checks, and deterministic fallbacks remain essential. This prototype remains non-operational humanitarian decision support.

## Every changed file

Backend application:

- `backend/app/scenario_parser.py` — supported-question intent, explicit-choice safeguards, retained evidence/defaults, “fallen” fallback phrasing, shared retry integration and safe diagnostics.
- `backend/app/gemini_retry.py` (new) — bounded retries, jitter, SDK timeout constants, admission/cooldown, Retry-After and redacted status diagnostics.
- `backend/app/gemini.py` — shared retry integration, closed SDK clients, distinct optimization-objective wording and complete fallback limitations.
- `backend/app/schemas.py` — optional additive `answerable_questions` field.
- `backend/app/briefing.py` — weighted/unweighted, shortage-history and equivalence clarification; sign-aware Markdown intervention descriptions. Numeric JSON unchanged.

Backend tests:

- `backend/tests/conftest.py` — offline Gemini default, with explicit test overrides permitted.
- `backend/tests/test_gemini_hardening.py` (new) — intent, provenance, compatibility, retry, privacy, admission, recovery and objective regressions.
- `backend/tests/test_stage4.py` — baseline/custom briefing results and truthful Markdown labels.

Frontend:

- `frontend/src/App.tsx` — results navigation anchor.
- `frontend/src/components/ScenarioLab/ScenarioBuilder.tsx` — defaults/ambiguities/unsupported/question grouping and six contextual links.
- `frontend/src/components/ScenarioLab/Interventions.tsx` — increased/reduced need labels, separate weighted interpretation and equivalence disclaimer.
- `frontend/src/components/Charts/PolicyComparison.tsx` — unweighted chart versus weighted objective, sign-aware policy differences.
- `frontend/src/components/Dashboard/format.ts` — shared signed-reduction display helper (no model calculation).
- `frontend/src/components/Map/CommunityMap.tsx` — snapshot-versus-cumulative and recovered-shortage explanation.
- `frontend/src/components/Gemini/ExplanationPanel.tsx` — concise exact excerpt, full detail disclosure, retained source/grounding/context.
- `frontend/src/services/api.ts` — runtime validation of optional question metadata.
- `frontend/src/types/api.ts` — backward-compatible optional question type.
- `frontend/src/index.css` — small responsive contextual-navigation and recovery-note styles.

Frontend tests and documentation:

- `frontend/tests/lab.test.mjs` — signed/weighted display unit regression.
- `frontend/tests/browser/backend-mode.spec.ts` — interpretation, negative outcomes, recovery, disclosure, rapid overrides/cancellation and navigation regressions.
- `frontend/tests/live/backend.spec.ts` — real negative-outcome labels and exact reported prompt on desktop/mobile.
- `frontend/README.md` — removes a stale assumption that the local server has no Gemini key; points to this review.
- `docs/robustness-review.md` (new) — this complete implementation, verification, limitations and file manifest.
