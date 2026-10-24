# Assumptions

Each input belongs to exactly one of these categories.

| Category | Examples | Where |
|---|---|---|
| **Observed** (documented figures) | DTM counts of Zamzam arrivals in Tawila; the March 2025 Tawila IDP caseload | `data/raw/tawila_2025_observations.csv` |
| **Derived** (arithmetic on observations) | Households × 5.0 → individuals (the ratio implied by DTM's own totals) | `derivation` column |
| **Estimated/interpolated** | The hourly population between observations, held constant after the last one in the data | `data/processed/*_population_hourly.csv` (`value_type`) |
| **Modelling conventions** | Onset = 0 arrivals at 11 Apr 00:00. Observation time = 12:00 local. Data usable from 00:00 the day after publication | scenario JSON |
| **Simulated operations** (not real data) | Depot stock, inflow, dispatch capacity, transit times, delivery windows, initial community stock, split of arrivals across reception sites, priority weights | scenario JSON `operations` and `communities` |
| **Forecasts** | Damped trend from data available at each decision time | `app/forecasting.py` |
| **Realised outcomes** | Simulated unmet person-days, coverage and status | API responses |

## Simulated operational values (`tawila_2025`)

| Parameter | Value | Why |
|---|---|---|
| Ration | 1 unit / person / day | Defines the unit |
| Depot stock at start | 2,500,000 units | About 5 days of total demand. Stress-test value |
| Depot inflow | 300,000 units/day | A steady convoy pipeline. Total supply is roughly enough for the horizon, so timing and throughput decide the outcome |
| Dispatch capacity | 480,000 units/day (20,000/h) | Just below peak demand in the 7-day window (about 490,000/day). With no early dispatch it binds almost continuously |
| Transit hours | 4 / 6 / 10 / 16 | Increasing remoteness |
| Delivery windows | Sites B and C: 06:00–18:00 local only | Daylight-only movement on insecure routes |
| Initial stock | Existing caseload: 2 days. New sites: 0 | New arrivals arrive with nothing |
| Site split of new arrivals | A 45%, B 35%, C 20% | **Hypothetical.** No site-level data was used |
| Priority weights | New arrivals 1.5, existing 1.0 | A policy choice, not a measured quantity. Configurable |
| Departures | 0 | No departure data in the observations used |
| Existing caseload | 238,084 held constant | March 2025 DTM figure. The caseload was assumed not to change during the 7 days |

## Known limitations

- The primary documents could not be opened from the build environment. Figures were cross-checked against independent secondary excerpts (status `corroborated_secondary`; see `docs/sources.md`), but nobody has yet confirmed them in the original PDFs.
- MSF figures are counts of people seen by one team ("more than ..."). They are used as lower bounds for validation and as early planner information, not as the trajectory. The publication date of the 10,000 figure is not confirmed.
- The reception sites, their split and their logistics are hypothetical. Only the Tawila locality totals are observed.
- Al Fasher (about 83,890 Zamzam IDPs as of 27 Apr) is not modelled. There is no observation of it inside the horizon that planners could have used.
- Each hour of delay is a real change to the model inputs, but the inputs are coarse (daily or worse), so hourly differences should be read as model sensitivities, not precise predictions.
