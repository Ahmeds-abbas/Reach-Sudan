# Final historical evidence verification — The Cost of Waiting

**Audit snapshot notice:** this report records the provenance-audit state before the planning-prior fix. Its source dates and verification findings remain valid. The zero-forecast fallback, numerical results and test counts below describe that earlier state; current behaviour and figures are in [planning-prior-review.md](planning-prior-review.md). The new hypothetical prior does not make the retrospective March report available in April.

Audit date: **25 October 2026**. Branch: **frontend**. Scope: source provenance, information dates, loader/forecast boundaries, model labels, derived outputs and regression coverage. No deployment, merge or commit performed.

## Decision summary

The audit is complete, but **primary-document verification is not complete**. This is an illustrative, retrospective replay with simulated operations, not a verified reconstruction of historical aid delivery or all information available to actual planners.

A material hindsight leak was corrected: the March stock of **238,084** came from a snapshot listed by IOM as published **29 October 2025**, but the CSV had assigned **1 April**. It now remains a retrospective scoring input and is excluded from April decision-time forecasts. No synthetic contemporaneous baseline has been invented to preserve the old results.

**Results change materially; review the changes below before any commit or deployment decision.** At delay 24, optimized unmet person-days increase from **297,052.3 to 388,248.5**. The numerical population observations, realised population/demand arrays, operational coefficients and optimization mathematics are unchanged.

The separate IOM Update 008 publication correction **29 → 28 April** changes availability **336 → 312 h**, both beyond the 168-hour horizon. It has **no April simulation-result effect**.

## Verification levels and access record

The registry and observation CSV now use specific levels:

- **verified_primary_webpage**: MSF webpages opened and read directly on the audit date. This verifies displayed content, not an archived original version.
- **corroborated_primary_index**: indexed text of an IOM-owned webpage/listing, not a directly opened original PDF.
- **verified_secondary_document**: ACAPS PDF directly opened; it supports ACAPS's attribution to IOM, not direct verification of IOM's PDF.
- **corroborated_secondary**: attributed reports/excerpts with unresolved source details.
- **model_assumption_with_primary_event_date**: a supported event date attached to an assumed numerical anchor, not an observed zero.
- **inaccessible_primary_document / unverified_location_reference**: original content could not be checked directly.

Direct IOM Update 007 and 008 report pages, the Tawila snapshot page/PDF and the OHCHR PDF returned HTTP 403. The Mobility Update 20 PDF and CCAPS location page could not be accessed. The OCHA ORP returned 403; original OCHA document checks remain outstanding. The MSF pages and ACAPS PDF were accessible, so the old blanket statement that all primary documents were inaccessible was inaccurate.

Repeated quotations of the same IOM estimate are **not independent measurements**. No downloaded/hashed archival source copies were created; indexed webpages can change. These limits must remain visible.

## Figure-by-figure evidence ledger

All dates below are in 2025. Availability is a simulation convention, not the publication timestamp or proof of actual receipt by historical planners.

### Offensive onset / zero anchor

- CSV ID: `onset_2025_04_11`; value **0**, type `event_onset_assumption`.
- Event: **11 April** onset; broader offensive period **11–13 April**.
- [MSF article](https://www.doctorswithoutborders.org/latest/sudans-largest-displacement-camp-under-attack), published **15 April**, directly supports the onset date. The [OHCHR title](https://www.ohchr.org/sites/default/files/documents/countries/sudan/ohchr-sudan-rapid-support-forces-zamzam-idp-camp-north-darfur-3-days-safe-refuge-offensive-april-terror-1-en.pdf) is contextual corroboration only; that PDF's publication date remains unverified.
- Zero arrivals at onset is **a modelling anchor**, not a measured observation. The CSV now cites the accessible MSF evidence and its publication date, rather than assigning the event date as an OHCHR publication.
- Model observation hour **−120**; availability **0** (16 April 00:00). This availability adjustment does not alter any decision within the replay.

### More than 10,000 arrivals

- CSV ID: `msf_2025_04_13`; stored **10,000**, `lower_bound`.
- Observation interval **12–13 April**; [MSF publication](https://www.doctorswithoutborders.org/latest/sudans-largest-displacement-camp-under-attack) **15 April**, now confirmed from the directly read webpage.
- Verification: **verified_primary_webpage**. One team's observations include Zamzam **and nearby areas**; not a complete registration or a Zamzam-only stock.
- Model observation hour **−60**; availability **0**. The lower bound is used as a point only by the existing forecast approximation, never as a realised scoring anchor.
- The page is a developing story and now contains later contextual content; no archived April version was verified. No additional numbers from its current text were imported.

### More than 25,000 arrivals

- CSV ID: `msf_2025_04_15`; stored **25,000**, `lower_bound`.
- Observation interval **12–15 April**; [MSF press release](https://www.msf.org/desperate-situation-people-fleeing-zamzam-camp-sudan) published **18 April**, directly confirmed.
- Verification: **verified_primary_webpage**. Includes nearby areas. This interval overlaps the earlier count; the reports must not be summed.
- Model observation hour **−12**; availability **72** (19 April 00:00). The previous correction to 18 April was retained; no new timing change for this row.

### 36,187 households / estimated 180,935 people

- CSV ID: `dtm_007_2025_04_17`; stored **180,935**, `derived_point_estimate`.
- [IOM Update 007 indexed report text](https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-zamzam-idp-camp-north-darfur-update-007?close=true) gives **36,187 households** in Tawila as of **17 April**.
- [Indexed IOM Sudan listing](https://dtm.iom.int/sudan?field_summary_value=&page=2&sort_by=field_published_date_value&sort_order=DESC&title=) gives publication **17 April**, removing the earlier claim that publication was merely assumed equal to observation.
- Verification: **corroborated_primary_index**; original PDF not directly checked.
- **36,187 × 5 = 180,935 is an estimate**, using the report's aggregate ratio **332,025 / 66,405 = 5**. This is not an independently measured Tawila person count.
- Model observation hour **36** (noon convention), availability **48** (18 April 00:00).
- The indexed locality household counts **30,060 + 36,187 + 61 + 37 + 23 + 19 + 18 = 66,405** are an arithmetic cross-check only. Exported hour-36 trajectory provenance is now `derived_point_estimate`, not unqualified `observed`.

### 303,300 in Tawila

- CSV ID: `dtm_sr_2025_04_27`; stored **303,300**, `point_estimate`.
- Observation/as-of date **27 April**. [ACAPS PDF, page 1](https://www.acaps.org/fileadmin/Data_Product/Main_media/2025029_ACAPS_Sudan_Attack_on_Zamzam_camp_.pdf), published **29 April**, directly reports the figure and attributes it to IOM.
- The [IOM listing](https://dtm.iom.int/sudan?field_summary_value=&page=2&sort_by=field_published_date_value&sort_order=DESC&title=) dates [Update 008](https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-zamzam-idp-camp-north-darfur-update-008) publication to **28 April**. The registry now points to IOM's actual report page rather than an OHCHR URL masquerading as the IOM source.
- Numerical verification: **verified_secondary_document**; publication verification: **corroborated_primary_index**. This is **not** original-IOM-PDF verification.
- Model observation hour **276**; availability **312** (29 April 00:00), previously **336** using ACAPS's different publication date.
- This later stock anchor shapes the retrospective scoring interpolation during 16–22 April, but is excluded from all April planning forecasts, including the 72-hour lead counterfactual.

### Approximately 327,000 arrivals since April

- CSV ID: `dtm_2025_07_09`; stored **327,000**, `point_estimate` retained for compatibility.
- Source attribution: DTM **9 July** update cited in prior excerpts of the [OCHA Tawila ORP](https://www.unocha.org/publications/report/sudan/sudan-tawila-operational-response-plan-orp-august-october-2025). The [indexed UNFPA July situation report](https://www.unfpa.org/sites/default/files/resource-pdf/UNFPA%20Sudan%20SitRep%20%28July%202025%29%20-%20FA.pdf) repeats the approximate arrival figure and cites ORP.
- Verification: **corroborated_secondary**, not directly verified OCHA text. The precise 9 July attribution still depends on prior excerpts.
- This is cumulative arrival context, **not interchangeable with a point-in-time locality stock**.
- **Publication day unknown.** The August–October plan period does not establish 1 August publication. That assumed date was removed; no replacement day was invented.
- Model observation hour **2028**; availability **unknown / excluded**. This point is outside the 168-hour horizon and cannot affect its realised interpolation or forecasts.

### 238,084 existing displaced people in March

- CSV ID: `dtm_2025_03_tawila`; stored **238,084**, `point_estimate`.
- Reference period **1–31 March**; the model assigns noon on **31 March**, hour **−372**, not an exact measured survey timestamp.
- [Indexed IOM Tawila snapshot text](https://dtm.iom.int/reports/sudan-displacement-and-humanitarian-needs-snapshot-tawila) retrospectively gives the March stock; [IOM's listing](https://dtm.iom.int/regions/middle-east-and-north-africa?page=12) dates publication **29 October**. The snapshot's September reporting period is not its publication date.
- Verification: **corroborated_primary_index**; direct page/PDF access returned 403.
- Availability is **4728** (30 October 00:00), replacing the unsupported **−336** (2 April 00:00 from a fabricated 1 April publication).
- The stock remains constant in realised scoring as an explicit assumption. It is **not** an available April report. No contemporaneous publication supporting this exact prior has been verified.
- The snapshot's **652,079** September figure is contextual evidence of retrospective scope, not a new simulation input. A previously cited **575,958** September estimate was not reconciled; neither is used in April demand. Their different vintages/scopes must not be silently harmonised.

## Contextual figures, location and uncertainty

- **303,300 Tawila / 83,890 El Fasher / 406,265 across destinations**: ACAPS page 1 attributes these as-of-27-April figures to IOM. Only Tawila enters the replay. Approximately **406,300** in [OCHA Flash Update 3, 2 May](https://www.unocha.org/publications/report/sudan/sudan-displacement-zamzam-camp-north-darfur-state-flash-update-no-3-2-may-2025) is contextual rounding across destinations, not a Tawila count; direct OCHA verification remains outstanding.
- Legacy household comparison: Tawila **36,187 → 60,660**, Al Fasher **30,060 → 16,778**, all destinations **66,405 → 81,252**. The Update 008 household table was **not directly re-verified**. The differences (**+24,473**, **−13,282**, **+14,847**) do not establish individual origin–destination movements. No measured Al Fasher-to-Tawila flow is added.
- **60,660 ×5 = 303,300**, **16,778 ×5 = 83,890**, but **81,252 ×5 = 406,260**, five below the attributed **406,265**. This unresolved arithmetic discrepancy does not enter the Tawila model and cannot prove every source used a fixed household conversion.
- **238,084 + 327,000 = 565,084**, near an approximate **560,000** total cited in later reporting, does **not** verify cohort disjointness or person-level deduplication. The model's separate groups are bookkeeping assumptions.
- [Indexed IOM Update 009](https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-north-darfur-update-009) gives **498,955** displaced in April–May and **436,685** recorded within Sudan as of **29 June**. Its **6 July** publication is corroborated by the [IPC July alert references](https://www.ipcinfo.org/fileadmin/user_upload/ipcinfo/docs/IPC_Alert_Sudan_July2025.pdf). Movement across borders explains part of the change; this is not purely a counting-error correction.
- Monte Carlo sigma **0.133 ≈ |ln(498955/436685)|** is retained as an **ex-post, uncalibrated sensitivity assumption**, never fed into April dispatch decisions. Existing-caseload sigma **0.05** is assumed. The earlier exclusive attribution to [Mobility Update 20, 25 August](https://dtm.iom.int/sites/g/files/tmzbdl1461/files/reports/DTM%20Sudan%20Mobility%20Update%2020.pdf) was not directly verified; that document remains a legacy contextual reference, not the verified origin.
- Approximate locality coordinate **13.51573 N, 24.86526 E** is retained from [CCAPS](https://strauss.tacc.utexas.edu/ccaps/armedConflictLocation/show/5876279), whose page was inaccessible. It is an **unverified contextual locality point**, not a camp boundary. Sites A/B/C have **null coordinates**.
- Site shares **45/35/20%**, priority weights **1/1.5/1.5/1.5**, transit **4/6/10/16 h**, two-day initial stock for the existing caseload, ration **1 unit/person/day**, depot **2,500,000 units**, inflow **300,000/day**, transport **480,000/day**, daylight windows **06:00–18:00**, daily replanning, 48-hour heuristic cover and damping, and Gamma transit noise (**shape 2, mean 6 h**) are **simulated assumptions**, unchanged. None are represented as measured partner food/transport records.

## Information firewall and modelling consequences

Scenario start is **16 April 00:00 +02:00**; horizon **168 h**, intervals **0–167**, ending **23 April 00:00**. Observation times are noon on the final reference day except the midnight onset anchor. Publication day D makes a report usable at local midnight on D+1, not at its observation time.

The loader now fails closed for an unknown publication day: infinite internal availability, represented as **null** in the provenance API; the existing `publication_date` field is an empty string when unknown. An additive `availability_basis` explains this case. No simulation request fields, endpoints or optimizer contracts were renamed.

The existing forecaster still returns zero for a group without eligible reports. This means **missing information, not zero people**. Excluding the October snapshot exposes this serious limitation, especially for heuristic allocation. No prior was silently invented. Initial physical stock is still a simulated input scaled to retrospective scoring population, so the replay is **not a fully blind reconstruction of historical operations**.

Hourly scoring demand is retrospectively interpolated, including future anchors; it is not measured hourly demand. Only perfect-information benchmarking reads this trajectory as a forecast. Information-lead variants shift eligible report availability by at most 72 h, never before observation; unknown publications stay unavailable and the October report remains outside April.

Forecast vintages remain at **0, 48, 72 h**, but each now excludes the March report. Total-population mean absolute percentage errors after each vintage change from **41.78 → 96.05%**, **5.36 → 46.99%**, **17.58 → 34.05%**. These are errors against the assumed retrospective scoring path, not external forecast-validation measurements.

## Exact numerical result effects

Compared before and after for **219 decision-time runs** (three policies × every integer delay 0–72). Figures below are person-days at the API's one-decimal precision; weighted objective units are listed separately. A negative change means a lower modelled gap, not a negative population.

### proportional

- Delay 0 h: unweighted **332,401.2 → 1,399,234.1** (change +1,066,832.9); weighted **498,601.9 → 1,503,641.2**.
- Delay 24 h: unweighted **514,335.3 → 1,497,019.9** (change +982,684.7); weighted **771,502.9 → 1,650,319.9**.
- Delay 48 h: unweighted **636,718.0 → 1,610,762.7** (change +974,044.7); weighted **935,236.7 → 1,820,934.1**.
- Delay 72 h: unweighted **1,049,352.5 → 1,809,921.4** (change +760,568.8); weighted **1,434,095.3 → 2,119,672.1**.

Across all 73 delays, all 73 outcomes change. Unweighted changes range from +760,568.8 at delay 72 to +1,066,832.9 at delay 0.

### greedy

- Delay 0 h: unweighted **229,394.3 → 1,419,814.3** (change +1,190,420.0); weighted **344,091.4 → 1,534,511.4**.
- Delay 24 h: unweighted **330,117.8 → 1,516,731.9** (change +1,186,614.1); weighted **495,176.7 → 1,679,887.8**.
- Delay 48 h: unweighted **612,938.0 → 1,633,003.6** (change +1,020,065.6); weighted **840,931.2 → 1,854,295.4**.
- Delay 72 h: unweighted **1,097,908.2 → 1,833,032.6** (change +735,124.4); weighted **1,450,817.2 → 2,154,338.9**.

Across all 73 delays, all 73 outcomes change. Unweighted changes range from +735,124.4 at delay 72 to +1,190,486.6 at delay 17.

### optimized

- Delay 0 h: unweighted **198,628.2 → 371,751.3** (change +173,123.1); weighted **297,942.3 → 557,627.0**.
- Delay 24 h: unweighted **297,052.3 → 388,248.5** (change +91,196.2); weighted **445,578.4 → 582,372.7**.
- Delay 48 h: unweighted **502,132.0 → 499,498.3** (change -2,633.7); weighted **704,800.5 → 702,166.8**.
- Delay 72 h: unweighted **964,266.0 → 987,851.8** (change +23,585.8); weighted **1,267,243.0 → 1,290,828.9**.

Across all 73 delays, all 73 outcomes change. Unweighted changes range from -12,062.4 at delay 53 to +173,123.1 at delay 0.

These are consequences of correcting information eligibility, not changes to observed population values or optimization equations. Backdating only the March report in a test reproduces the superseded 12 reference results, isolating the cause.

The realised population and demand arrays are **byte-for-byte unchanged**:

- Population SHA-256: `7739b28017e8b35f2584d191e58b81c7f5fbbecb7a24b5c9e482097b81786f7b`.
- Demand SHA-256: `627c406fe3441594edfaad80d9f77dcb2fb04dc3705b91bbaf4e4d70dd370128`.

Sampled perfect-information optimized unmet totals are unchanged: 0 h = 56,759.7; 24 h = 220,148.6; 48 h = 473,781.7; 72 h = 916,406.9. Full reproduction rechecks perfect-information weighted optimality and monotonicity for all delays.

Derived deterministic comparisons, marginal costs, intervention ranks/deltas, explanations, Monte Carlo outcomes and exports consequently recompute from the corrected runs. The assumed uncertainty distributions themselves are unchanged. At baseline delay 24, the 12-hour reporting intervention now reduces unweighted unmet need by **62,888.9 (16.2%)**, versus the old **35,576.1 (11.98%)**. These values are conditional model outcomes, **not measured humanitarian effectiveness**.

The 73-row delay-results CSV, generated results report, demo reference values, contract example and regression fixtures have been refreshed; old headlines are not presented as current.

## Tests and reproduction

- `.venv/Scripts/python.exe -m pytest backend/tests -q`: **233 passed**, two dependency deprecation warnings (Starlette/httpx and google-genai/Python typing). No Gemini network calls in unit tests.
- From `backend/`: `../.venv/Scripts/python.exe -m scripts.reproduce_results`: **0 problems**. Checks all **438** policy/information-mode/delay combinations, plus uncached determinism and supply/capacity sensitivity runs. Generated outputs are refreshed.
- From `frontend/`: `npm.cmd test`: **18 passed**; no frontend code changed.
- New regressions cover exact dates and hours, registry consistency, unknown-publication exclusion and JSON serialization, maximum information lead, retrospective-value perturbations, Update 008's no-effect correction, before/after reference totals, unchanged raw values/scoring hashes/hindsight results, derived-estimate labels, null site coordinates, briefing provenance and explanation limitations.
- API checks use FastAPI TestClient (in-process actual routes); this audit did not restart the user's server or claim a newly deployed/live-browser verification.

## Changed files

- Evidence and configuration: `data/raw/sources.json`, `data/raw/tawila_2025_observations.csv`, `data/scenarios/tawila_2025.json`.
- Loader, API metadata and explanation/export caveats: `backend/app/data_loader.py`, `backend/app/main.py`, `backend/app/gemini.py`, `backend/app/briefing.py`.
- Regression coverage: `backend/tests/test_historical_provenance.py` (new), `backend/tests/test_api.py`, `backend/tests/test_simulation.py`.
- Reproduction and derived fixtures: `backend/scripts/reproduce_results.py`, `data/processed/tawila_2025_delay_results.csv`, `data/processed/tawila_2025_population_hourly.csv` (provenance label only; population values unchanged).
- Documentation: `docs/sources.md`, `docs/methodology.md`, `docs/demo.md`, `docs/results.md`, `docs/api-contract.md`, this new `docs/historical-verification-final.md`.

No frontend implementation, solver, simulation equations, or forecasting formula was changed. The existing forecast algorithm now receives corrected publication eligibility from the evidence loader.

## Remaining uncertainty and follow-up

1. Obtain and archive original IOM Updates 007/008 and the Tawila snapshot, plus OCHA ORP/Flash Update 3 and OHCHR. Confirm original publication metadata and table scopes without upgrading secondary evidence prematurely.
2. Establish the exact ORP publication date; until then it remains unavailable to planners. The 9 July attribution is not newly directly verified.
3. Seek a contemporaneous March/early-April source for the exact existing caseload. Only evidence can justify making that prior available in an April replay; inventing an assumed historical publication to preserve attractive results is not acceptable.
4. Resolve cohort overlap, departures and locality-versus-site geography if moving beyond an illustrative replay. Aggregate tables cannot establish deduplication or individual flows.
5. Review the material changes and missing-information limitation before deployment. A successful test suite does not establish historical, operational or humanitarian validity.

No observed numerical population count, allocation equation or solver objective was changed. Publication dates and provenance labels were corrected as detailed above. No deployment, merge or commit was performed.
