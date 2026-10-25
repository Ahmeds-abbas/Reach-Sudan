"""Small synthetic scenarios for unit tests (hypothetical numbers)."""

from datetime import datetime, timezone

import numpy as np
import pytest

from app.data_loader import Community, Scenario


@pytest.fixture(autouse=True)
def offline_gemini_by_default(monkeypatch):
    """Local .env keys must never turn regression tests into paid live requests.

    Individual Gemini tests explicitly install fake keys and mock the SDK.
    """
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)


def make_scenario(
    populations,
    *,
    horizon=48,
    transit=(2,),
    weights=None,
    initial_days=None,
    depot=1000.0,
    inflow_per_day=0.0,
    capacity_per_day=1e9,
    windows=None,
    ration=24.0,
):
    """populations: list of per-community constant populations or (H,) arrays.

    ration=24 means demand per hour equals population (1 unit per person-hour) for easy arithmetic.
    """
    n = len(populations)
    transit = list(transit) * n if len(transit) == 1 else list(transit)
    weights = weights or [1.0] * n
    initial_days = initial_days or [0.0] * n
    pop = np.vstack([np.full(horizon, float(p)) if np.isscalar(p) else np.asarray(p, float) for p in populations])
    comms = [
        Community(f"c{i}", f"C{i}", f"g{i}", 1.0, None, None, weights[i], transit[i], initial_days[i],
                  windows[i] if windows else None, "test")
        for i in range(n)
    ]
    open_mask = np.ones((n, horizon), dtype=bool)
    if windows:
        hours = np.arange(horizon) % 24
        for i, w in enumerate(windows):
            if w:
                open_mask[i] = (hours >= w[0]) & (hours < w[1])
    return Scenario(
        id="test",
        name="test",
        description="synthetic",
        data_type="hypothetical",
        start_time=datetime(2025, 1, 1, tzinfo=timezone.utc),
        horizon=horizon,
        ration=ration,
        communities=comms,
        groups={f"g{i}": {} for i in range(n)},
        observations=[],
        group_population={f"g{i}": pop[i] for i in range(n)},
        group_value_type={},
        population=pop,
        demand=pop * ration / 24.0,
        initial_inventory=np.array([pop[i, 0] * ration * initial_days[i] for i in range(n)]),
        depot_initial_stock=depot,
        depot_inflow=np.full(horizon, inflow_per_day / 24.0),
        capacity=np.full(horizon, capacity_per_day / 24.0),
        arrival_open=open_mask,
        forecast={"method": "perfect"},
        operations={"replan_interval_hours": 24, "heuristic_cover_hours": 48},
        thresholds={"snapshot_hour": 72, "warning_window_hours": 24, "shortage_tolerance_units": 1e-6},
        raw={},
    )


@pytest.fixture
def scenario_factory():
    return make_scenario
