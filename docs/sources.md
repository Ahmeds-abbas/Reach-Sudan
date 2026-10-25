# Sources

The machine-readable registry is [sources.json](../data/raw/sources.json). Each row in [the observation CSV](../data/raw/tawila_2025_observations.csv) cites a registry ID. The full dated audit, numerical consequences and outstanding access limitations are in [historical-verification-final.md](historical-verification-final.md).

## Verification, checked 25 October 2026

Verification is claim-specific, not a blanket assertion that all original reports were opened:

- `verified_primary_webpage`: the MSF webpages were opened directly; their displayed dates and arrival figures were read.
- `corroborated_primary_index`: indexed text of an IOM-owned report/listing supports the claim. Direct IOM access returned HTTP 403. This is not direct verification of an original PDF.
- `verified_secondary_document`: the ACAPS PDF was opened directly. It verifies what ACAPS reports, citing IOM; it does not verify the original IOM PDF.
- `corroborated_secondary`: attributed evidence in prior excerpts or other publishers' reports; unresolved details remain explicit.
- `model_assumption_with_primary_event_date`: the event date is supported, but the numerical anchor is a modelling convention.
- `inaccessible_primary_document` / `unverified_location_reference`: retained references whose original content could not be checked directly.

Multiple reports citing IOM are not independent measurements. Current webpages can be updated; no archived April version of the developing MSF article was inspected.

## Evidence used

- [MSF, 15 April 2025](https://www.doctorswithoutborders.org/latest/sudans-largest-displacement-camp-under-attack): more than 10,000 people seen arriving on 12–13 April, from Zamzam **and nearby areas**. The publication date is confirmed, not merely assumed. It also supports offensive onset on 11 April; the model's zero-arrival onset anchor is not an observed count.
- [MSF, 18 April 2025](https://www.msf.org/desperate-situation-people-fleeing-zamzam-camp-sudan): more than 25,000 arrivals observed on 12–15 April. This report overlaps the earlier one; do not sum them. Both are team-observed lower bounds, not complete registrations.
- [IOM Update 007](https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-zamzam-idp-camp-north-darfur-update-007): indexed report text gives 36,187 households in Tawila as of 17 April. **180,935 people is an estimate derived by multiplying by five**, using the report's aggregate household/person ratio, not an independently measured individual count. The [indexed IOM listing](https://dtm.iom.int/sudan?field_summary_value=&page=2&sort_by=field_published_date_value&sort_order=DESC&title=) dates publication to 17 April.
- [IOM Update 008](https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-zamzam-idp-camp-north-darfur-update-008): the IOM listing dates publication to **28 April**, not 29 April. [ACAPS, 29 April, page 1](https://www.acaps.org/fileadmin/Data_Product/Main_media/2025029_ACAPS_Sudan_Attack_on_Zamzam_camp_.pdf), directly inspected, reports **303,300** displaced people in Tawila as of **27 April**, citing IOM. Original IOM PDF verification remains outstanding.
- [IOM Tawila snapshot](https://dtm.iom.int/reports/sudan-displacement-and-humanitarian-needs-snapshot-tawila): indexed IOM text retrospectively gives **238,084** existing IDPs in **March**. The [IOM listing](https://dtm.iom.int/regions/middle-east-and-north-africa?page=12) dates this September-period snapshot to **29 October 2025**. Its earlier CSV publication date of 1 April was unsupported and has been removed. It anchors retrospective scoring, not April planning forecasts.
- [OCHA Tawila ORP, August–October plan period](https://www.unocha.org/publications/report/sudan/sudan-tawila-operational-response-plan-orp-august-october-2025): approximately **327,000 arrivals since April**, attributed to DTM's 9 July update in prior excerpts. The [UNFPA July report](https://www.unfpa.org/sites/default/files/resource-pdf/UNFPA%20Sudan%20SitRep%20%28July%202025%29%20-%20FA.pdf) also repeats the approximate figure and cites ORP. The exact ORP publication date remains unverified; **1 August was a plan-period assumption, not evidence**. The CSV date is now blank and excluded from planning. This later point does not influence the April scoring horizon.
- [OCHA Flash Update 3, 2 May](https://www.unocha.org/publications/report/sudan/sudan-displacement-zamzam-camp-north-darfur-state-flash-update-no-3-2-may-2025): contextual corroboration only; approximately 406,300 displaced from Zamzam **across destinations**, not the population of Tawila.
- [IOM Update 009](https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-north-darfur-update-009): indexed text gives 498,955 displaced in April–May and 436,685 recorded within Sudan as of 29 June. The decrease primarily reflects cross-border movement, not necessarily counting error. July publication is corroborated in the [IPC July alert references](https://www.ipcinfo.org/fileadmin/user_upload/ipcinfo/docs/IPC_Alert_Sudan_July2025.pdf). The retained sigma **0.133** is an approximate, retrospective sensitivity assumption, not a calibrated uncertainty estimate or information known in April. The earlier attribution exclusively to Mobility Update 20 was not directly verified.
- [CCAPS Tawila location reference](https://strauss.tacc.utexas.edu/ccaps/armedConflictLocation/show/5876279): retained approximate locality point **13.51573 N, 24.86526 E**, not independently verified in this audit. This is not a camp boundary or reception-site location. Sites A, B and C remain hypothetical with **null coordinates**.

## Three different dates

Observation date describes what period a count refers to. Publication date describes when the cited source was released. Model availability is a separate convention: publication day D becomes usable at **00:00 local time on D+1**, relative to **16 April 2025 00:00 +02:00**. Noon observation timestamps are conventions, not measured survey times.

Thus MSF reports become available at hours **0** and **72**, Update 007 at **48**, Update 008 at **312**, and the retrospective March baseline at **4728**. Unknown publication dates fail closed: no planning availability is assigned. The provenance API represents unknown availability as null, never a fabricated date. The seven-day horizon is hours 0–167 (ending 23 April 00:00).

Correcting Update 008 moves availability from 336 to 312, both outside the horizon, so it has no result effect. Correcting the retrospective baseline **does change decision-time results**; see the audit report. Faster-information counterfactuals never bypass these rules or make unknown publications available.

## Stocks, arrivals, and double-counting limits

April DTM destination estimates are treated as dated locality stocks, never summed as separate arrival flows. MSF observations are interval arrival lower bounds with a broader origin scope. July's cumulative arrivals are not interchangeable with a stock estimate. The scoring path is retrospectively interpolated, including a future 27 April anchor; it is **not measured hourly population** and is never supplied to decision-time forecasts.

The model assumes separate pre-surge and new-displacement groups. Site shares (45%, 35%, 20%) sum to one, preventing arithmetic duplication within that split. This **does not establish person-level deduplication in historical reports**. Similarity of 238,084 + 327,000 to an approximate 560,000 total is not proof that cohorts do not overlap.

The earlier locality household comparison (Al Fasher 30,060 → 16,778; Tawila 36,187 → 60,660; all destinations 66,405 → 81,252) is an attributed comparison, not measured origin–destination flows. Onward movement is a possible explanation alongside changed coverage and revisions; no specific transfer is inserted as an observation. Household ×5 arithmetic is an estimate and cannot establish that every source used that conversion. The reported 406,265 total differs from 81,252 ×5 = 406,260 by five; this unresolved discrepancy does not enter the Tawila model.

## Simulated assumptions and limitations

Food supply, ration units, depot replenishment, transport capacity, transit times, delivery windows, two-day initial stock, priority weights, the site split, zero-onset anchor, damping and uncertainty distributions are **simulated assumptions**, not WFP/partner operational measurements. The constant March stock and no-departure simplification are scoring assumptions. Actual movement, overlap, departures and counts remain uncertain.

The existing Tawila group now has a separate **hypothetical 200,000-person planning prior**, used only when no eligible report exists. It is not a historical observation or the retrospective 238,084 count; eligible reports replace it without addition. See [the prior review and sensitivity analysis](planning-prior-review.md). A group without a report or configured prior remains explicitly labelled unknown; numerical zero is not evidence of an empty population. Initial physical inventories remain simulated inputs scaled to scoring population; this is not a reconstruction of everything historical planners knew. Perfect-information results remain labelled hindsight benchmarks. Outputs are modelled food gaps, not actual people reached, deliveries, lives saved or measured humanitarian impact.
