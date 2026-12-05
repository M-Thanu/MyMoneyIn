import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from . import config
from .api import (
    comparisons,
    explanations,
    funds,
    market,
    overview,
    predictions,
    research,
)
from .schemas.fund import Health
from .services.data_service import DataService, InvalidRequest, NotFound
from .services.explanation_service import ExplanationService
from .services.market_service import MarketService
from .services.model_service import ModelService
from .services.prediction_service import PredictionService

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
    state.data = load("data", DataService, config.DATA_DIR)
    state.market = load("market", MarketService, config.DATA_DIR)
    state.model = load("model", ModelService, config.ARTIFACT_DIR)
    state.predictions = None
    state.explanations = None
    if state.data is not None and state.model is not None:
        state.predictions = PredictionService(state.data, state.model)
        state.explanations = load(
            "explanations",
            ExplanationService,
            state.data,
            state.model,
            config.EXPLANATION_CACHE_SIZE,
        )
    yield


app = FastAPI(
    title="MyMoneyIn",
    description="Beyond Historical Returns. Experimental Sri Lankan fund research.",
    version="1.0.0",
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
    predictions,
    explanations,
    comparisons,
    market,
    research,
):
    app.include_router(route.router, prefix="/api/v1")


@app.get("/health", response_model=Health, responses={503: {"model": Health}})
def health(request: Request):
    state = request.app.state
    readiness = {
        "data_available": state.data is not None,
        "models_loaded": state.model is not None,
        "market_available": state.market is not None,
        "explanations_available": state.explanations is not None,
    }
    ready = all(readiness.values())
    return JSONResponse(
        {"status": "ok" if ready else "degraded", **readiness},
        status_code=200 if ready else 503,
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
