# Methodology

The question: **when food is limited and displaced populations change, how should assistance be allocated to minimise unmet need over time, and what does each hour of delay cost?**

All results are outcomes of a simulation driven by historical data. They are **not** measured aid deliveries, and they make no claims about lives saved.

## Units and time

- **One food unit = one person's daily food requirement.** Demand, inventory and shipments are all in food units. A shortfall of one unit is one unmet person-day.
- **The time step is 1 hour.** Hour `t` covers `[start + t, start + t + 1)`. All hours are relative to the scenario start (`tawila_2025`: 2025-04-16 00:00, UTC+2). The evaluation horizon `H` is 168 h (7 days), fixed for every comparison (API contract v1).
- Hourly demand is `d[i,t] = P[i,t] * r / 24`, where `r` = 1 unit per person per day (configurable).
- The delay slider takes whole hours from 0 to 72. Because the model steps hourly, each hour of the slider is a real change to the model inputs. That does **not** mean the outcome is known to 1-hour accuracy: the inputs (population timing, logistics) are far less precise than that.

## State and dynamics (per community `i`, hour `t`)

1. Shipments arrive: `x[i,t]`.
2. Consumption: `available = I[i,t-1] + x[i,t]`, `consumed = min(available, d[i,t])`, `u[i,t] = d[i,t] - consumed`, `I[i,t] = available - consumed`.
   This satisfies `I[t] = I[t-1] + x[t] - d[t] + u[t]` with `I >= 0` and `u >= 0`. Because `u` is the smallest feasible shortfall, food is never held back while there is unmet demand (tested).
3. The depot receives its inflow. If `t >= delay_hours`, the policy dispatches `y[i,t]`, which arrives at `t + L_i`.
   Dispatch is limited by the depot stock and the hourly capacity `C_t` (the daily capacity divided by 24). It is allowed only if the arrival hour falls in an open delivery window before `H`.

Population: `P[i,t+1] = P[i,t] + A[i,t] - D[i,t]`. DTM figures are estimates of how many Zamzam IDPs are present in a locality at a date (a stock), so we interpolate `P` directly between them. With no departure data for Tawila, `D = 0` (an assumption).

## Policies (identical constraints and information)

All three policies run in the same simulator. They share the same supply, capacity, windows, delay and information set. Each decides from a `DecisionState`: current inventories, shipments in transit, depot stock, and the **decision-time forecast**.

| Policy | Rule |
|---|---|
| `proportional` | Each hour, the dispatch budget `min(C_t, depot)` is split in proportion to each community's forecast demand over its cover window. Each share is capped at the community's projected net need, and leftovers are redistributed (water-filling). |
| `greedy` | Communities are ranked by projected shortage hour. Ties go to higher priority weight, then list order. Each is served up to its projected net need until the budget runs out. |
| `optimized` | A rolling-horizon LP (below). It replans at the first dispatch hour, every 24 h, and whenever a new observation is published. Between replans it follows the latest plan. |

Projected net need for a shipment sent at `t` arriving at `a = t + L` is `D[a..a+cover] - carry(a) - in_transit[a..a+cover]`, with cover = 48 h.

## Linear program (`app/allocation.py`)

At planning hour `t0`:

```
min  Σ_i Σ_t w_i (1 + ε_t (H - t)/H) u[i,t]  +  ε_y Σ y
s.t. I[i,t] - I[i,t-1] - y[i,t-L_i] - u[i,t] = A_known[i,t] - D̂[i,t]
     S[s] - S[s-1] + Σ_i y[i,s] = inflow[s]               (S[t0-1] = depot stock)
     Σ_i y[i,s] <= C_s
     y >= 0 only where dispatch is allowed; I, S >= 0; 0 <= u <= D̂
```

Here `D̂` is the forecast available at `t0`. `ε_t = 1e-4` breaks ties in favour of serving earlier hours, which keeps the optimum within a factor (1 + 1e-4) of the true weighted optimum. `ε_y = 1e-7` avoids shipping food that would never be eaten. The solver is `scipy.optimize.linprog(method="highs")`, with about 5,000 variables per solve.

**Optimality claims.** Tests check that the LP plan is optimal only for its own objective, weighted unmet demand, under perfect information:

- the simulated outcome equals the LP optimum;
- it is no worse than either baseline under identical constraints;
- weighted unmet demand does not decrease as the delay grows.

We do **not** claim the optimizer beats the baselines on every metric. Under decision-time information, it plans against a forecast that can be wrong, and in some runs `greedy` does better.

## Avoiding hindsight leakage

Each observation has an `observation_hour` and an `available_hour`. The convention is that data published on day D can be used from 00:00 on day D+1. A planner deciding at hour `t` sees only observations with `available_hour <= t` (`app/forecasting.py`). The realised trajectory `Scenario.population` is used only to:

1. score outcomes, and
2. build the `perfect_information` benchmark, which is always labelled as a hindsight bound.

**Forecast:** a damped trend. The slope between the last two available observations is extrapolated as `P(h) = v_last + slope * τ (1 - e^{-(h - h_last)/τ})`, with τ = 48 h. Treating MSF lower bounds as points is a modelling assumption, not evidence that these were all the figures historical planners had. Unknown publication dates are excluded. The March stock is retrospectively reported in October and remains unavailable to April forecasts. In the absence of eligible reports, the existing Tawila group uses a **hypothetical constant 200,000-person planning prior**, configured in its group definition, never inserted into the observations. Eligible reports, including a reported zero, replace the prior entirely. Demand overrides scale the prior once; information lead does not change its value. Unknown inputs, hypothetical priors and eligible reports are distinguished in forecast-vintage `group_information` and simulation diagnostics. Initial physical inventory is still a simulated assumption scaled to retrospective scoring population. See [the prior review](planning-prior-review.md) for 100,000/200,000/300,000 sensitivity, outcomes and limitations, and [the historical audit](historical-verification-final.md) for source verification.

## Cost of delay

`delay_hours` holds back the first dispatch: no shipment leaves before hour `delay_hours`.

- **Marginal cost:** `cost(d+1) - cost(d)` in unmet person-days per hour, where cost = total unmet person-days and both runs are full simulations. At d = 72 we use the backward difference `cost(72) - cost(71)`. The response field `marginal_delay_convention` says which was used.
- The cost curve is **non-linear**. Initial stocks absorb short delays. Once capacity binds, each lost dispatch hour costs roughly one hour of throughput. Daylight-only delivery windows add steps.
- With **perfect information**, the cost is non-decreasing in delay (tested). Under **decision-time information**, a heuristic or forecast-driven plan can occasionally do slightly better with a short delay, because it avoids committing capacity before better data arrives. The marginal cost can then be negative. We report this as it is.

## Community status

`status` describes the state at the snapshot hour 72, using the same rule as `frontend/README.md`: `critical` if there is unmet demand in hour [72, 73); otherwise `warning` if any hour 73–96 has unmet demand (scheduled deliveries included); otherwise `adequate`. Deficits below 1e-6 food units count as numerical noise. The parameters are in each scenario file (`status_thresholds`).

A community can recover from an earlier shortage and be `adequate` at hour 72 while still having cumulative unmet person-days. `time_to_shortage_hours` is the first simulated hour with unmet demand, which is separate from status. `inventory_units` is the stock at the start of hour 72, after that hour's arrivals and before its demand.

## Scenario overrides (what-if parameters)

`backend/app/scenario_params.py` is the single place where overrides are applied. A customised run uses a **copy** of the scenario. Its depot stock and inflow are scaled by `food_supply_multiplier`, and its hourly capacity by `transport_capacity_multiplier`. Its population, demand and the observation values planners see are scaled by `demand_multiplier`. The copy also gets its own forecast cache. The original scenario and the files in `data/raw` are never modified. All three policies run on the same copy.

Genuine invariants, tested in `tests/test_overrides.py`:
- dispatch never exceeds the scaled supply or the scaled hourly capacity;
- nothing is dispatched before the delay;
- inventory balance holds;
- with perfect information, the LP is no worse than either baseline on its weighted objective;
- with perfect information, the optimum cannot improve when capacity or supply is reduced.

Outcomes under **decision-time** information are not guaranteed to be monotone in the parameters, because decisions depend on forecasts.

**Faster-data counterfactual (`information_lead_hours`).** Each dated report becomes available up to N hours sooner, but never before its observation time. Report values are unchanged; unknown publication dates remain unavailable. The DTM 17 April report is timestamped at hour 36 (noon convention), published on 17 April, and becomes usable at hour 48 (18 April 00:00). Thus 12 hours is the most this report can gain. Availability is not publication. The retrospective October baseline cannot enter April forecasts even at the maximum 72-hour lead. Previously quoted intervention percentages used the incorrectly backdated baseline and are superseded; use the live intervention endpoint for current results. The value of information depends on how it is used.

**Forecast limitation (scarce supply).** Forecasts and priors can under- or over-estimate need and commit food to the wrong community or time. The LP's weighted-objective guarantee applies to its supplied forecast, not to realised outcomes under incomplete information. Earlier quantitative examples relied on a backdated March report or the later zero-forecast fallback and are superseded by the prior review. The hypothetical prior is openly labelled as a planning assumption, not fabricated contemporaneous evidence. When the entire future forecast is genuinely zero, the LP returns its exact zero-dispatch optimum directly, avoiding numerical tie tolerance producing unused shipments; its objective and constraints are unchanged.

## Monte Carlo (`/api/montecarlo`)

This is an open-loop evaluation of each policy's deterministic dispatch plan under sampled uncertainty, using common random numbers across policies (seeded `numpy.random.default_rng`, 500 samples by default, at most 2,000).

- **Population:** each group's realised trajectory is multiplied by `exp(σZ)`. For new arrivals, σ = 0.133 approximately equals |ln(498,955 / 436,685)|, figures corroborated in indexed IOM Update 009. This retrospective change partly reflects departures from Sudan, not solely measurement error; using it as uncertainty is an uncalibrated sensitivity assumption, not April planning information. For the existing caseload, σ = 0.05 (assumed).
- **Transit:** each community and dispatch day draws extra hours from Gamma(k = 2, mean = 6 h), rounded to whole hours. Late convoys wait for the next delivery window. Arrivals after `H` are lost to the horizon.
- **Outputs:** the mean, standard deviation, 5th/50th/95th percentiles, CVaR95 (the mean of the worst 5% of samples), and the probability that any community is critical at hour 72.

**This is not robust optimisation.** The plans are not optimised against these samples. A natural next step is sample-average approximation (SAA) or a CVaR-constrained LP.
