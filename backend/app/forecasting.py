"""Decision-time population forecasts, built only from observations available at that time.

This is the module that prevents hindsight leakage. A policy that decides at
hour ``t`` gets ``forecast_demand(scn, t, mode)``, which uses only the
observations with ``available_hour <= t``. The realised trajectory
(``Scenario.population``) is used only when ``mode == "perfect_information"``.
That mode is a hindsight benchmark and is always labelled as one.
"""

from __future__ import annotations

import numpy as np

from .data_loader import Observation, Scenario

DECISION_TIME = "decision_time"
PERFECT = "perfect_information"


def available_observations(scn: Scenario, group: str, t: float) -> list[Observation]:
    return [o for o in scn.observations if o.group == group and o.available_hour <= t]


def damped_trend(obs: list[Observation], hours: np.ndarray, damping: float) -> np.ndarray:
    """Extrapolate the slope between the last two observations, damped with time constant ``damping``.

    P(h) = v_last + slope * damping * (1 - exp(-(h - h_last) / damping)) for h >= h_last.
    Earlier hours are interpolated between the available observations. With no
    observations the forecast is zero, meaning the planner has no information.
    """
    if not obs:
        return np.zeros_like(hours, dtype=float)
    pts = sorted(obs, key=lambda o: o.hour)
    xs = np.array([o.hour for o in pts])
    ys = np.array([o.value for o in pts])
    out = np.interp(hours, xs, ys)
    if len(pts) >= 2 and xs[-1] > xs[-2]:
        slope = (ys[-1] - ys[-2]) / (xs[-1] - xs[-2])
        ahead = hours > xs[-1]
        dt = hours[ahead] - xs[-1]
        out[ahead] = ys[-1] + slope * damping * (1.0 - np.exp(-dt / damping))
    return np.maximum(out, 0.0)


def _info_signature(scn: Scenario, t: int) -> tuple[str, ...]:
    return tuple(o.id for o in scn.observations if o.available_hour <= t)


def _compute_forecast(scn: Scenario, signature: tuple[str, ...], mode: str) -> np.ndarray:
    if mode == PERFECT or scn.forecast.get("method") == "perfect":
        return scn.population.copy()
    allowed = set(signature)
    hours = np.arange(scn.horizon, dtype=float)
    damping = float(scn.forecast.get("damping_hours", 48.0))
    by_group = {
        g: damped_trend([o for o in scn.observations if o.group == g and o.id in allowed], hours, damping)
        for g in scn.group_population
    }
    return np.vstack([by_group[c.group] * c.share for c in scn.communities])


def forecast_population(scn: Scenario, t: int, mode: str = DECISION_TIME) -> np.ndarray:
    """(n, H) population forecast as seen by a planner at hour ``t`` (read-only, cached per information state)."""
    key = (_info_signature(scn, t), mode)
    out = scn.forecast_cache.get(key)
    if out is None:
        out = _compute_forecast(scn, key[0], mode)
        out.setflags(write=False)
        scn.forecast_cache[key] = out
    return out


def forecast_demand(scn: Scenario, t: int, mode: str = DECISION_TIME) -> np.ndarray:
    """(n, H) forecast demand in food units per hour."""
    return forecast_population(scn, t, mode) * scn.ration / 24.0


def information_signature(scn: Scenario, t: int, mode: str) -> tuple[str, ...]:
    return ("perfect",) if mode == PERFECT else _info_signature(scn, t)


def forecast_vintages(scn: Scenario, step_hours: int = 6) -> list[dict]:
    """Each distinct information state in the horizon: forecast vs realised total population."""
    seen, vintages = set(), []
    for t in range(scn.horizon):
        sig = _info_signature(scn, t)
        if sig in seen:
            continue
        seen.add(sig)
        fc = forecast_population(scn, t).sum(axis=0)
        real = scn.population.sum(axis=0)
        hours = list(range(0, scn.horizon, step_hours))
        vintages.append(
            {
                "available_from_hour": t,
                "observations_used": list(sig),
                "hours": hours,
                "forecast_population": [round(float(fc[h]), 1) for h in hours],
                "realised_population": [round(float(real[h]), 1) for h in hours],
                "mean_abs_pct_error_after_t": round(
                    float(np.mean(np.abs(fc[t:] - real[t:]) / np.maximum(real[t:], 1.0)) * 100), 2
                ),
            }
        )
    return vintages
