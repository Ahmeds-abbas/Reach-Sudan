# Sources

The machine-readable registry is `data/raw/sources.json`, and every observation row cites a `source_id`.

| source_id | What we use | Observation date | Publication date | URL |
|---|---|---|---|---|
| `ohchr_zamzam_2025` | Offensive dates 11–13 April 2025 (onset convention) | 11–13 Apr 2025 | — | https://www.ohchr.org/sites/default/files/documents/countries/sudan/ohchr-sudan-rapid-support-forces-zamzam-idp-camp-north-darfur-3-days-safe-refuge-offensive-april-terror-1-en.pdf |
| `msf_tawila_voicenote_2025` | >10,000 seen 12–13 Apr (lower bound) | 12–13 Apr | ~15 Apr (**not confirmed**) | https://www.doctorswithoutborders.org/latest/sudans-largest-displacement-camp-under-attack |
| `msf_press_2025_04_18` | >25,000 seen 12–15 Apr (lower bound) | 12–15 Apr | **18 Apr** (corrected from an assumed 16 Apr) | https://www.msf.org/desperate-situation-people-fleeing-zamzam-camp-sudan |
| `iom_dtm_ffa_007` | 36,187 households in Tawila locality (→ 180,935 individuals, derived) | 17 Apr | 17 Apr | https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-zamzam-idp-camp-north-darfur-update-007 |
| `iom_dtm_ffa_008` | Tawila 303,300 individuals (DTM Update 008, as of 27 Apr; reported by OHCHR, OCHA, ACAPS) | 27 Apr | 29 Apr (ACAPS, earliest confirmed) | https://www.acaps.org/fileadmin/Data_Product/Main_media/2025029_ACAPS_Sudan_Attack_on_Zamzam_camp_.pdf |
| `ocha_flash_3` | Cross-check: about 406,300 displaced from Zamzam, most to Tawila | 2 May | 2 May | https://www.unocha.org/publications/report/sudan/sudan-displacement-zamzam-camp-north-darfur-state-flash-update-no-3-2-may-2025 |
| `ocha_tawila_orp_2025` | About 327,000 new arrivals in Tawila since April (DTM, 9 July) | 9 Jul | ~Aug 2025 | https://www.unocha.org/publications/report/sudan/sudan-tawila-operational-response-plan-orp-august-october-2025 |
| `iom_dtm_tawila_snapshot` | 238,084 IDPs in Tawila, March 2025 | Mar 2025 | later 2025 | https://dtm.iom.int/sites/g/files/tmzbdl1461/files/reports/DTM%20Sudan%20Displacement%20and%20Humanitarian%20Needs%20Snapshot-%20Tawila.pdf |
| `iom_dtm_mobility_20` | Revision 498,955 → 436,685 (Monte Carlo σ) | Apr–May 2025 | 25 Aug 2025 | https://dtm.iom.int/sites/g/files/tmzbdl1461/files/reports/DTM%20Sudan%20Mobility%20Update%2020.pdf |
| `ccaps_tawila_location` | Tawila point 13.51573 N, 24.86526 E | — | — | https://strauss.tacc.utexas.edu/ccaps/armedConflictLocation/show/5876279 |

## Handling cumulative reports

DTM and OCHA figures are **cumulative stocks**: the number of people displaced to a place since the onset. We interpolate between them as stock levels. We never add successive reports together as if they were new arrivals.

## Verification status (checked 2026-10-24)

The primary documents could not be opened from the build environment, because egress to dtm.iom.int, unocha.org, reliefweb.int, msf.org and acaps.org is blocked. Each figure was instead cross-checked against independent web-search excerpts. The CSV records the results in `verification_status`, `checked_against` and `check_notes`.

| Observation | Value | Result |
|---|---|---|
| Onset 11 Apr | 0 (convention) | Date corroborated (OHCHR, MSF) |
| MSF 12–13 Apr | >10,000 | Figure corroborated by two excerpts. **Publication date not confirmed** → `unverified_publication_date` |
| MSF 12–15 Apr | >25,000 | Corroborated. **Publication date corrected to 18 Apr 2025** |
| DTM Update 007, 17 Apr | 36,187 HH → 180,935 (derived ×5) | Corroborated. Internal check: locality households sum exactly to the 66,405 total. Publication date assumed equal to the as-of date |
| DTM Update 008, 27 Apr | 303,300 | Corroborated by OHCHR, OCHA Flash Update 3 and ACAPS |
| DTM, 9 Jul | 327,000 | Corroborated (OCHA ORP). Outside the horizon |
| DTM, March 2025 | 238,084 | Corroborated by two DTM pages |

`corroborated_secondary` means the figure and date match across independent secondary excerpts. It does **not** mean a person has opened the primary PDF. Before presenting any figure as verified, someone with normal internet access should open each linked document and change the status to `verified_primary`.

The correction to the MSF publication date changes what planners know and when. They can now use the 25,000 figure from hour 72 instead of hour 24. Simulation results changed accordingly.

## Double counting

- **Cumulative reports are never summed.** Each DTM or MSF figure is a running total of arrivals since the onset. The realised trajectory interpolates between these totals as stock levels (tested: the trajectory never exceeds the largest point estimate).
- **The two population groups don't overlap.** The pre-surge caseload (238,084, March 2025) and the post-13 April Zamzam arrivals are separate groups. DTM's own July figures support this: 238,084 + 327,000 = 565,084, close to OCHA's stated total of about 560,000 IDPs in Tawila.
- **Each person is counted once.** Every community belongs to exactly one group, and the reception-site shares sum to 1 (validated on load).
- **MSF counts are lower bounds only.** They include people from "nearby areas", not just Zamzam, and come from one team's observations. They feed planners' early information and validation checks, never the realised trajectory.
- **Known overestimate risk:** departures are assumed to be zero. DTM attributes its later downward revision of the Zamzam total partly to onward movement to Chad, so the real population present in Tawila may be lower than the cumulative arrival counts.
- **Not modelled:** Al Fasher (83,890) and the smaller localities are excluded, so nobody is counted in both Tawila and Al Fasher.
