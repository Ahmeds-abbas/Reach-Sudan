# Sources

The machine-readable registry is `data/raw/sources.json`, and every observation row cites a `source_id`.

| source_id | What we use | Observation date | Publication date | URL |
|---|---|---|---|---|
| `ohchr_zamzam_2025` | Offensive dates 11–13 April 2025 (onset convention) | 11–13 Apr 2025 | — | https://www.ohchr.org/sites/default/files/documents/countries/sudan/ohchr-sudan-rapid-support-forces-zamzam-idp-camp-north-darfur-3-days-safe-refuge-offensive-april-terror-1-en.pdf |
| `msf_tawila_2025` | >10,000 seen 12–13 Apr; >25,000 seen 12–15 Apr (lower bounds) | 12–15 Apr | ~15–16 Apr (uncertain) | https://www.doctorswithoutborders.org/latest/sudans-largest-displacement-camp-under-attack |
| `iom_dtm_ffa_007` | 36,187 households in Tawila locality (→ 180,935 individuals, derived) | 17 Apr | 17 Apr | https://dtm.iom.int/reports/dtm-sudan-focused-flash-alert-al-fasher-zamzam-idp-camp-north-darfur-update-007 |
| `acaps_zamzam_2025` | Tawila 303,300 individuals (DTM, as of 27 Apr) | 27 Apr | 29 Apr | https://www.acaps.org/fileadmin/Data_Product/Main_media/2025029_ACAPS_Sudan_Attack_on_Zamzam_camp_.pdf |
| `ocha_flash_3` | Cross-check: about 406,300 displaced from Zamzam, most to Tawila | 2 May | 2 May | https://www.unocha.org/publications/report/sudan/sudan-displacement-zamzam-camp-north-darfur-state-flash-update-no-3-2-may-2025 |
| `ocha_tawila_orp_2025` | About 327,000 new arrivals in Tawila since April (DTM, 9 July) | 9 Jul | ~Aug 2025 | https://www.unocha.org/publications/report/sudan/sudan-tawila-operational-response-plan-orp-august-october-2025 |
| `iom_dtm_tawila_snapshot` | 238,084 IDPs in Tawila, March 2025 | Mar 2025 | later 2025 | https://dtm.iom.int/sites/g/files/tmzbdl1461/files/reports/DTM%20Sudan%20Displacement%20and%20Humanitarian%20Needs%20Snapshot-%20Tawila.pdf |
| `iom_dtm_mobility_20` | Revision 498,955 → 436,685 (Monte Carlo σ) | Apr–May 2025 | 25 Aug 2025 | https://dtm.iom.int/sites/g/files/tmzbdl1461/files/reports/DTM%20Sudan%20Mobility%20Update%2020.pdf |
| `ccaps_tawila_location` | Tawila point 13.51573 N, 24.86526 E | — | — | https://strauss.tacc.utexas.edu/ccaps/armedConflictLocation/show/5876279 |

## Handling cumulative reports

DTM and OCHA figures are **cumulative stocks**: the number of people displaced to a place since the onset. We interpolate between them as stock levels. We never add successive reports together as if they were new arrivals.

## Verification status

Every row is `search_excerpt_needs_primary_check`, except the event dates. Before the demo, someone should open each primary document and confirm the figure and its date. Correct the CSV if needed; the trajectory rebuilds automatically.
