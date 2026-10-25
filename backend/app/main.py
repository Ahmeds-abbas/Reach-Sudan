"""FastAPI entry point for The Cost of Waiting backend."""

from __future__ import annotations

import logging
import math
import os
import threading
from contextlib import asynccontextmanager
from pathlib import Path

try:  # load backend/.env for local development; real environment variables take precedence
    from dotenv import load_dotenv

    load_dotenv(Path(__file__).resolve().parents[1] / ".env", override=False)
except ImportError:  # pragma: no cover
    pass

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from . import evaluation
from .data_loader import get_scenario, load_all
from .forecasting import forecast_vintages
from .briefing import briefing, compare_scenarios, demo_config
from .gemini import explain
from .interventions import evaluate_interventions
from .scenario_params import BASELINE, Params, effective_parameters, resolve
from .scenario_parser import parse_scenario
from .schemas import (
    BriefingRequest,
    CompareRequest,
    CompareResponse,
    DelayCurveRequest,
    DelayCurveResponse,
    ExplainRequest,
    ExplainResponse,
    HealthResponse,
    InformationMode,
    InterventionsRequest,
    MonteCarloRequest,
    ParseScenarioRequest,
    ParseScenarioResponse,
    PolicyName,
    ScenarioCompareRequest,
    ScenariosResponse,
    SimulateRequest,
    SimulateResponse,
)

log = logging.getLogger("uvicorn.error")  # shown by uvicorn's default logging config

DEFAULT_ORIGINS = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:5174"


def _warm_cache() -> None:
    """Precompute every delay for every policy so slider moves hit the cache."""
    for sid in load_all():
        for policy in evaluation.POLICIES:
            try:
                evaluation.delay_curve(sid, policy)
            except Exception:  # pragma: no cover - warming is best effort
                log.exception("cache warm failed for %s/%s", sid, policy)
    log.info("cache warm complete")


@asynccontextmanager
async def lifespan(app: FastAPI):
    load_all()  # fail fast on invalid data
    if os.getenv("WARM_CACHE", "1") == "1":
        threading.Thread(target=_warm_cache, daemon=True).start()
    yield


app = FastAPI(title="The Cost of Waiting API", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("ALLOWED_ORIGINS", DEFAULT_ORIGINS).split(",") if o.strip()],
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type"],
)


def _scenario_or_404(scenario_id: str):
    try:
        return get_scenario(scenario_id)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"Unknown scenario_id '{scenario_id}'") from None


def _params(scenario_id: str, overrides) -> Params:
    """Validate the scenario and resolve overrides into effective multipliers (404 / 422 on bad input)."""
    scn = _scenario_or_404(scenario_id)
    if overrides is None:
        return BASELINE
    try:
        return resolve(scn, overrides.model_dump(exclude_none=True))
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


@app.get("/health", response_model=HealthResponse)
@app.get("/api/health", response_model=HealthResponse, include_in_schema=False)
def health() -> dict:
    return {"status": "ok"}


@app.get("/api/scenarios", response_model=ScenariosResponse)
def scenarios() -> dict:
    return {
        "scenarios": [
            {
                "id": s.id,
                "name": s.name,
                "description": s.description,
                "data_type": s.data_type,
                "horizon_hours": s.horizon,
                "start_time": s.start_time.isoformat(),
                "community_count": s.n,
            }
            for s in load_all().values()
        ]
    }


@app.post("/api/simulate", response_model=SimulateResponse)
def simulate(req: SimulateRequest) -> dict:
    params = _params(req.scenario_id, req.overrides)
    return evaluation.simulate_payload(
        req.scenario_id, req.delay_hours, req.policy.value, req.information_mode.value, params
    )


@app.post("/api/compare", response_model=CompareResponse)
def compare(req: CompareRequest) -> dict:
    params = _params(req.scenario_id, req.overrides)
    return evaluation.compare_payload(req.scenario_id, req.delay_hours, req.information_mode.value, params)


@app.post("/api/explain", response_model=ExplainResponse)
def explain_endpoint(req: ExplainRequest) -> dict:
    params = _params(req.scenario_id, req.overrides)
    return explain(req.scenario_id, req.delay_hours, req.policy.value, params, req.question)


@app.post("/api/interventions")
def interventions(req: InterventionsRequest) -> dict:
    """Rank interventions by modelled reduction in unmet person-days (real solver runs; not cost-effectiveness)."""
    params = _params(req.scenario_id, req.overrides)
    custom = [i.model_dump() for i in req.interventions] if req.interventions else None
    return evaluate_interventions(req.scenario_id, req.delay_hours, req.policy.value, params, custom)


@app.get("/api/delay-curve", response_model=DelayCurveResponse)
def delay_curve(
    scenario_id: str = Query(..., pattern=r"^[a-z0-9_]{1,64}$"),
    policy: PolicyName = PolicyName.optimized,
    information_mode: InformationMode = InformationMode.decision_time,
) -> dict:
    _scenario_or_404(scenario_id)
    return _delay_curve_payload(scenario_id, policy, information_mode, BASELINE, 1)


@app.post("/api/delay-curve", response_model=DelayCurveResponse)
def delay_curve_custom(req: DelayCurveRequest) -> dict:
    """Delay curve for a customised scenario. Points are spaced ``step_hours`` apart (72 is always included)."""
    params = _params(req.scenario_id, req.overrides)
    return _delay_curve_payload(req.scenario_id, req.policy, req.information_mode, params, req.step_hours)


def _delay_curve_payload(scenario_id, policy, information_mode, params, step_hours) -> dict:
    rows = evaluation.delay_curve(scenario_id, policy.value, information_mode.value, params.key(), step_hours)
    points = []
    for k, (d, unmet, cov) in enumerate(rows):
        if k + 1 < len(rows):
            marginal = (rows[k + 1][1] - unmet) / (rows[k + 1][0] - d)
        else:
            marginal = (unmet - rows[k - 1][1]) / (d - rows[k - 1][0])
        points.append(
            {"delay_hours": d, "total_unmet_person_days": round(unmet, 1), "demand_coverage_pct": round(cov, 2),
             "marginal_delay_cost_per_hour": round(marginal, 1)}
        )
    return {
        "scenario_id": scenario_id, "policy": policy, "information_mode": information_mode, "points": points,
        "effective_parameters": effective_parameters(scenario_id, params, None, policy.value),
        "step_hours": step_hours,
    }


@app.post("/api/montecarlo")
def montecarlo(req: MonteCarloRequest) -> dict:
    params = _params(req.scenario_id, req.overrides)
    return evaluation.monte_carlo(
        req.scenario_id, req.delay_hours, [p.value for p in req.policies], req.n_samples, req.seed, params=params
    )


@app.post("/api/parse-scenario", response_model=ParseScenarioResponse)
def parse_scenario_endpoint(req: ParseScenarioRequest) -> dict:
    """Turn a plain-language description into PROPOSED parameters. Never runs the model; always needs confirmation."""
    _scenario_or_404(req.scenario_id)
    return parse_scenario(req.scenario_id, req.text)


@app.get("/api/gemini/status")
def gemini_status() -> dict:
    """Whether Gemini is configured on the server (never reveals the key)."""
    try:
        import google.genai  # noqa: F401

        sdk = True
    except ImportError:  # pragma: no cover
        sdk = False
    return {
        "sdk_installed": sdk,
        "api_key_configured": bool(os.getenv("GEMINI_API_KEY")),
        "model": os.getenv("GEMINI_MODEL", "gemini-flash-latest"),
        "fallbacks": "Explanations fall back to a template; scenario parsing falls back to a rule-based parser.",
    }


@app.post("/api/scenario-compare")
def scenario_compare(req: ScenarioCompareRequest) -> dict:
    """Two sets of operational parameters, same policy and horizon, side by side."""
    a = {"label": req.a.label, "delay_hours": req.a.delay_hours, "params": _params(req.scenario_id, req.a.overrides)}
    b = {"label": req.b.label, "delay_hours": req.b.delay_hours, "params": _params(req.scenario_id, req.b.overrides)}
    return compare_scenarios(req.scenario_id, req.policy.value, a, b)


@app.post("/api/briefing")
def briefing_endpoint(req: BriefingRequest) -> dict:
    """Export-ready operational briefing (structured JSON plus a Markdown rendering)."""
    params = _params(req.scenario_id, req.overrides)
    return briefing(req.scenario_id, req.delay_hours, req.policy.value, params, req.include_uncertainty, req.n_samples, req.seed)


@app.get("/api/demo")
def demo() -> dict:
    """Guided demo configuration with key numbers computed live by the engine."""
    return demo_config()


@app.get("/api/scenarios/{scenario_id}/provenance")
def provenance(scenario_id: str) -> dict:
    """Observed data, sources and simulated assumptions, kept apart."""
    scn = _scenario_or_404(scenario_id)
    return {
        "scenario_id": scn.id,
        "data_type": scn.data_type,
        "observations": [
            {
                "id": o.id, "group": o.group, "value": o.value, "value_type": o.value_type,
                "observed_start": o.observed_start, "observed_end": o.observed_end,
                "publication_date": o.publication_date, "observation_hour": o.hour,
                "available_to_planners_from_hour": o.available_hour if math.isfinite(o.available_hour) else None,
                "availability_basis": "publication_day_plus_one" if o.publication_date else "unknown_publication_excluded",
                "source_id": o.source_id,
                "quoted_text": o.quoted_text, "derivation": o.derivation, "verification_status": o.verification_status,
                "checked_against": o.checked_against, "check_notes": o.check_notes,
            }
            for o in scn.observations
        ],
        "conventions": {k: scn.raw.get(k) for k in ("observation_time_convention", "availability_convention", "trajectory_method")},
        "groups": scn.groups,
        "communities": [c.__dict__ for c in scn.communities],
        "simulated_operations": scn.operations,
        "forecast": scn.forecast,
        "validation_warnings": scn.validation_warnings,
    }


@app.get("/api/scenarios/{scenario_id}/forecasts")
def forecasts(scenario_id: str) -> dict:
    """Decision-time forecast vintages compared with the realised trajectory."""
    scn = _scenario_or_404(scenario_id)
    return {"scenario_id": scn.id, "vintages": forecast_vintages(scn)}
