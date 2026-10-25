"""Scenario ingestion: observed population data plus simulated operational assumptions.

Observed data (``data/raw``) and simulated assumptions (``data/scenarios``) are
kept in separate files and stay separate in memory. ``Scenario.population`` is
the *realised* trajectory used to score outcomes. Planners never read it
directly. They only see ``Scenario.observations`` once each observation's
``available_hour`` has passed, or explicitly hypothetical group planning priors
when no eligible report exists (see ``forecasting.py``).

Time convention: hour ``t`` is the interval [start + t h, start + (t+1) h).
All hours are relative to the scenario start.
"""

from __future__ import annotations

import csv
import json
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from functools import lru_cache
from math import inf, isfinite
from pathlib import Path

import numpy as np

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
SCENARIO_DIR = DATA_DIR / "scenarios"

POINT_TYPES = {"point_estimate", "derived_point_estimate", "event_onset_assumption"}


@dataclass(frozen=True)
class Observation:
    id: str
    group: str
    hour: float  # observation time relative to scenario start
    available_hour: float  # D+1; infinity means publication date unknown, never available
    value: float
    value_type: str
    source_id: str
    quoted_text: str
    derivation: str
    verification_status: str
    observed_start: str
    observed_end: str
    publication_date: str
    checked_against: str = ""
    check_notes: str = ""


@dataclass(frozen=True)
class Community:
    id: str
    name: str
    group: str
    share: float
    latitude: float | None
    longitude: float | None
    weight: float
    transit_hours: int
    initial_inventory_days: float
    delivery_window: tuple[int, int] | None
    data_label: str


@dataclass
class Scenario:
    id: str
    name: str
    description: str
    data_type: str
    start_time: datetime
    horizon: int
    ration: float  # food units per person per day (1 unit = 1 person-day)
    communities: list[Community]
    groups: dict
    observations: list[Observation]
    group_population: dict[str, np.ndarray]
    group_value_type: dict[str, list[str]]
    population: np.ndarray  # (n, H) realised population
    demand: np.ndarray  # (n, H) realised demand in food units per hour
    initial_inventory: np.ndarray  # (n,)
    depot_initial_stock: float
    depot_inflow: np.ndarray  # (H,) units entering the depot at each hour
    capacity: np.ndarray  # (H,) max units dispatched per hour
    arrival_open: np.ndarray  # (n, H) bool, deliveries may arrive in this hour
    forecast: dict
    operations: dict
    thresholds: dict
    raw: dict = field(repr=False)
    validation_warnings: list[str] = field(default_factory=list)
    forecast_cache: dict = field(default_factory=dict, repr=False)

    @property
    def n(self) -> int:
        return len(self.communities)

    @property
    def weights(self) -> np.ndarray:
        return np.array([c.weight for c in self.communities], dtype=float)

    @property
    def transit(self) -> np.ndarray:
        return np.array([c.transit_hours for c in self.communities], dtype=int)

    def hour_to_time(self, hour: float) -> datetime:
        return self.start_time + timedelta(hours=float(hour))


def _hours_since(start: datetime, d: str, hour_of_day: int) -> float:
    dt = datetime.combine(date.fromisoformat(d), datetime.min.time()).replace(
        hour=hour_of_day, tzinfo=start.tzinfo
    )
    return (dt - start).total_seconds() / 3600.0


def _load_observations(path: Path, start: datetime) -> list[Observation]:
    obs = []
    with path.open(newline="", encoding="utf-8") as f:
        for row in csv.DictReader(f):
            if row["value_type"] == "event_onset_assumption":
                hour = _hours_since(start, row["observed_start"], 0)
            else:
                hour = _hours_since(start, row["observed_end"], 12)
            # An as-of date or plan-period start is not a publication date.
            # Undated retrospective evidence may score the replay, but must not
            # enter a decision-time forecast (including faster-data variants).
            published = row["publication_date"].strip()
            available = _hours_since(start, published, 0) + 24.0 if published else inf
            obs.append(
                Observation(
                    id=row["observation_id"],
                    group=row["group_id"],
                    hour=hour,
                    available_hour=available,
                    value=float(row["value"]),
                    value_type=row["value_type"],
                    source_id=row["source_id"],
                    quoted_text=row["quoted_text"],
                    derivation=row["derivation"],
                    verification_status=row["verification_status"],
                    observed_start=row["observed_start"],
                    observed_end=row["observed_end"],
                    publication_date=published,
                    checked_against=row.get("checked_against", ""),
                    check_notes=row.get("check_notes", ""),
                )
            )
    return sorted(obs, key=lambda o: (o.group, o.hour))


def _trajectory(points: list[tuple[float, float]], horizon: int) -> tuple[np.ndarray, list[str]]:
    """Piecewise-linear trajectory through (hour, value) points, held constant outside them."""
    pts = sorted(points)
    xs = np.array([p[0] for p in pts], dtype=float)
    ys = np.array([p[1] for p in pts], dtype=float)
    hours = np.arange(horizon, dtype=float)
    values = np.interp(hours, xs, ys)
    labels = []
    for h in hours:
        if np.any(np.abs(xs - h) < 0.5):
            labels.append("observed")
        elif xs[0] <= h <= xs[-1]:
            labels.append("interpolated")
        else:
            labels.append("held_constant")
    return values, labels


def _validate(scn: Scenario) -> list[str]:
    warnings = []
    if any(not o.publication_date for o in scn.observations):
        warnings.append("Undated source publications are excluded from decision-time forecasts.")
    if any(o.group == "tawila_existing_idps" and o.available_hour >= scn.horizon for o in scn.observations):
        warnings.append(
            "The March Tawila caseload is retrospective scoring evidence, not April planner information. "
            "Missing information is not zero population; any fallback planning prior is a hypothetical assumption, not an observation."
        )
    for group, config in scn.groups.items():
        prior = config.get("planning_prior")
        if prior is None:
            continue
        if not isinstance(prior, dict):
            raise ValueError(f"{group}: planning prior must be an object")
        value = prior.get("population")
        if (isinstance(value, bool) or not isinstance(value, (int, float))
                or not isfinite(value) or value < 0):
            raise ValueError(f"{group}: planning prior population must be finite and nonnegative")
        if (prior.get("classification") != "hypothetical_planning_assumption"
                or not isinstance(prior.get("rationale"), str) or not prior["rationale"].strip()):
            raise ValueError(f"{group}: planning prior needs hypothetical classification and rationale")
        warnings.append(
            f"Hypothetical planning prior for {group}: {value:,.0f} people when no eligible report is available. "
            "Not a verified historical observation; replaced, not added to, eligible reports."
        )
    for o in scn.observations:
        if o.value < 0:
            raise ValueError(f"Negative observation {o.id}")
        if o.available_hour < o.hour:
            raise ValueError(f"Observation {o.id} available before it was observed")
        if o.value_type == "lower_bound" and 0 <= o.hour < scn.horizon:
            realised = scn.group_population[o.group][int(o.hour)]
            if realised + 1e-6 < o.value:
                warnings.append(f"{o.id}: interpolated {realised:.0f} below lower bound {o.value:.0f}")
    shares: dict[str, float] = {}
    for c in scn.communities:
        shares[c.group] = shares.get(c.group, 0.0) + c.share
        if c.transit_hours < 1:
            raise ValueError(f"{c.id}: transit_hours must be >= 1")
    for g, s in shares.items():
        if abs(s - 1.0) > 1e-9:
            raise ValueError(f"Shares of group {g} sum to {s}, expected 1")
    return warnings


def load_scenario(path: Path) -> Scenario:
    raw = json.loads(path.read_text(encoding="utf-8"))
    start = datetime.fromisoformat(raw["start_time"])
    H = int(raw["horizon_hours"])
    ration = float(raw["ration_units_per_person_per_day"])

    observations: list[Observation] = []
    if raw.get("observations_file"):
        observations = _load_observations(DATA_DIR / raw["observations_file"], start)

    group_population, group_value_type = {}, {}
    for gid, g in raw["groups"].items():
        if "trajectory" in g:  # hypothetical scenario: trajectory given directly
            points = [(float(h), float(v)) for h, v in g["trajectory"]]
        else:
            points = [(o.hour, o.value) for o in observations if o.group == gid and o.value_type in POINT_TYPES]
        if not points:
            raise ValueError(f"Group {gid} has no trajectory points")
        group_population[gid], labels = _trajectory(points, H)
        if "trajectory" in g:
            labels = ["hypothetical"] * H
        else:
            # A point used as an interpolation anchor may itself be derived or
            # assumed. Do not export it as an unqualified measured observation.
            anchor_types = {o.hour: o.value_type for o in observations if o.group == gid and o.value_type in POINT_TYPES}
            labels = [anchor_types[float(h)] if label == "observed" else label for h, label in enumerate(labels)]
        group_value_type[gid] = labels

    communities = [
        Community(
            id=c["id"],
            name=c["name"],
            group=c["group"],
            share=float(c["share"]),
            latitude=c.get("latitude"),
            longitude=c.get("longitude"),
            weight=float(c["priority_weight"]),
            transit_hours=int(c["transit_hours"]),
            initial_inventory_days=float(c["initial_inventory_days"]),
            delivery_window=tuple(c["delivery_window_local_hours"]) if c.get("delivery_window_local_hours") else None,
            data_label=c.get("data_label", ""),
        )
        for c in raw["communities"]
    ]
    population = np.vstack([group_population[c.group] * c.share for c in communities])
    demand = population * ration / 24.0
    initial_inventory = np.array(
        [population[i, 0] * ration * c.initial_inventory_days for i, c in enumerate(communities)]
    )

    ops = raw["operations"]
    local_hour = (start.hour + np.arange(H)) % 24
    arrival_open = np.ones((len(communities), H), dtype=bool)
    for i, c in enumerate(communities):
        if c.delivery_window:
            a, b = c.delivery_window
            arrival_open[i] = (local_hour >= a) & (local_hour < b)

    scn = Scenario(
        id=raw["id"],
        name=raw["name"],
        description=raw["description"],
        data_type=raw["data_type"],
        start_time=start,
        horizon=H,
        ration=ration,
        communities=communities,
        groups=raw["groups"],
        observations=observations,
        group_population=group_population,
        group_value_type=group_value_type,
        population=population,
        demand=demand,
        initial_inventory=initial_inventory,
        depot_initial_stock=float(ops["depot_initial_stock_units"]),
        depot_inflow=np.full(H, float(ops["depot_inflow_units_per_day"]) / 24.0),
        capacity=np.full(H, float(ops["dispatch_capacity_units_per_day"]) / 24.0),
        arrival_open=arrival_open,
        forecast=raw["forecast"],
        operations=ops,
        thresholds=raw["status_thresholds"],
        raw=raw,
    )
    scn.validation_warnings = _validate(scn)
    return scn


@lru_cache(maxsize=1)
def load_all() -> dict[str, Scenario]:
    scenarios = {}
    for path in sorted(SCENARIO_DIR.glob("*.json")):
        scn = load_scenario(path)
        scenarios[scn.id] = scn
    return scenarios


def get_scenario(scenario_id: str) -> Scenario:
    scenarios = load_all()
    if scenario_id not in scenarios:
        raise KeyError(scenario_id)
    return scenarios[scenario_id]


def export_processed(scn: Scenario) -> Path:
    """Write the hourly realised population (with value-type labels) to data/processed."""
    out = DATA_DIR / "processed" / f"{scn.id}_population_hourly.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["hour", "local_time", "group", "population", "value_type"])
        for gid, values in scn.group_population.items():
            for h in range(scn.horizon):
                w.writerow([h, scn.hour_to_time(h).isoformat(), gid, round(float(values[h]), 1), scn.group_value_type[gid][h]])
    return out


if __name__ == "__main__":
    for s in load_all().values():
        print(f"{s.id}: wrote {export_processed(s)}; warnings={s.validation_warnings}")
