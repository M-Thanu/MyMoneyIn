import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from ml_research.features import prepare

from . import config
from .api import (
    comparisons,
    intelligence,
    funds,
    market,
    overview,
    research,
)
from .dependencies import ServingDisabled
from .schemas.fund import Health
from .services.data_service import DataService, InvalidRequest, NotFound
from .services.intelligence import ProfileService, VolatilityService, check, digest
from .services.market_service import MarketService

LOGGER = logging.getLogger(__name__)
logging.basicConfig(
    level=config.LOG_LEVEL, format="%(asctime)s %(levelname)s %(name)s %(message)s"
)


def load(name, factory, *args):
    try:
        return factory(*args)
    except Exception:
        LOGGER.exception("service_initialization_failed service=%s", name)
        return None


@asynccontextmanager
async def lifespan(app: FastAPI):
    state = app.state
    if not config.SERVING_AUTHORIZED:
        state.data = state.market = state.profiles = state.volatility = None
        LOGGER.info("serving_disabled approval_required")
        yield
        return
    state.data = load("data", DataService, config.DATA_DIR)
    state.market = load("market", MarketService, config.DATA_DIR)
    folder = config.ARTIFACT_DIR / "behaviour_volatility"
    state.profiles = state.volatility = None
    manifest = load("research_manifest", check, folder)
    if manifest is not None:

        def checked_inputs():
            for name, expected in manifest["inputs"].items():
                if digest(config.DATA_DIR / "processed" / name) != expected:
                    raise ValueError("Dataset differs from the verified model release")
            return prepare(config.DATA_DIR)

        research_data = load("research_data", checked_inputs)
        if research_data is not None:
            _, history, frame, _ = research_data
            state.profiles = load("profiles", ProfileService, history, folder)
            state.volatility = load(
                "volatility",
                VolatilityService,
                frame,
                folder,
                config.EXPLANATION_CACHE_SIZE,
            )
    yield


app = FastAPI(
    title="MyMoneyIn",
    description="Understand the Past. Anticipate Future Fluctuations.",
    version="2.0.0",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.ALLOWED_ORIGINS,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)
for route in (
    overview,
    funds,
    intelligence,
    comparisons,
    market,
    research,
):
    app.include_router(route.router, prefix="/api/v1")


@app.get("/live")
def live():
    return {"status": "ok"}


@app.get("/ready", response_model=Health, responses={503: {"model": Health}})
@app.get("/health", response_model=Health, responses={503: {"model": Health}})
def health(request: Request):
    state = request.app.state
    readiness = {
        "data_available": state.data is not None,
        "models_loaded": state.profiles is not None and state.volatility is not None,
        "market_available": state.market is not None,
        "explanations_available": state.volatility is not None,
    }
    ready = all(readiness.values())
    return JSONResponse(
        {"status": "ok" if ready else "degraded", **readiness},
        status_code=200 if ready else 503,
    )


@app.exception_handler(ServingDisabled)
async def serving_disabled(request: Request, error: ServingDisabled):
    # The stable code lets clients tell a deliberate shutdown from a cold start.
    return JSONResponse(
        {
            "detail": "Data serving is not enabled for this deployment.",
            "code": "serving_disabled",
        },
        status_code=503,
    )


@app.exception_handler(NotFound)
async def missing(request: Request, error: NotFound):
    return JSONResponse({"detail": str(error)}, status_code=404)


@app.exception_handler(InvalidRequest)
async def invalid(request: Request, error: InvalidRequest):
    return JSONResponse({"detail": str(error)}, status_code=422)


@app.exception_handler(Exception)
async def unexpected(request: Request, error: Exception):
    LOGGER.error("request_failed method=%s", request.method, exc_info=error)
    return JSONResponse(
        {"detail": "An internal application error occurred."}, status_code=500
    )
