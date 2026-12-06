from datetime import date

from fastapi import APIRouter, Depends

from ..dependencies import get_data, service
from ..schemas.fund import FundId
from ..schemas.intelligence import (
    BehaviourPoint,
    ClusterMetric,
    ClusterSnapshot,
    Forecast,
    ForecastComparison,
    ForecastComparisonRequest,
    ForecastFund,
    ForecastRequest,
    PeerProfile,
    RegressionEvaluation,
    VolatilityExplanation,
    VolatilityPoint,
)
from ..services.data_service import NotFound

router = APIRouter(tags=["Fund behaviour and volatility"])
profiles = service("profiles")
volatility = service("volatility")


@router.get("/clusters", response_model=ClusterSnapshot)
def clusters(observation_date: date | None = None, model=Depends(profiles)):
    return model.at(observation_date)


@router.get("/clusters/observation-dates", response_model=list[date])
def cluster_dates(model=Depends(profiles)):
    return list(reversed(model.dates))


@router.get("/clusters/metrics", response_model=list[ClusterMetric])
def cluster_metrics(model=Depends(profiles)):
    return model.metrics


@router.get("/clusters/{cluster_id}/funds", response_model=list[BehaviourPoint])
def cluster_funds(
    cluster_id: int, observation_date: date | None = None, model=Depends(profiles)
):
    if str(cluster_id) not in model.mapping:
        raise NotFound("Unknown cluster identifier.")
    return [
        row
        for row in model.at(observation_date)["funds"]
        if row["cluster_id"] == cluster_id
    ]


@router.get("/funds/{fund_id}/profile", response_model=BehaviourPoint)
def profile(
    fund_id: FundId, observation_date: date | None = None, model=Depends(profiles)
):
    return model.fund(fund_id, observation_date)


@router.get("/funds/{fund_id}/volatility-history", response_model=list[VolatilityPoint])
def historical_volatility(fund_id: FundId, model=Depends(volatility)):
    return model.historical(fund_id)


@router.get("/funds/{fund_id}/peers", response_model=PeerProfile)
def peers(
    fund_id: FundId, observation_date: date | None = None, model=Depends(profiles)
):
    return model.peers(fund_id, observation_date)


@router.get("/volatility/funds", response_model=list[ForecastFund])
def volatility_funds(model=Depends(volatility)):
    return model.funds


@router.get("/volatility/observation-dates", response_model=list[date])
def volatility_dates(fund_id: FundId | None = None, model=Depends(volatility)):
    return model.dates(fund_id)


@router.post("/volatility/predict", response_model=Forecast)
def forecast(body: ForecastRequest, model=Depends(volatility)):
    return model.predict(body.fund_id, body.observation_date)


@router.post("/volatility/explain", response_model=VolatilityExplanation)
def explanation(body: ForecastRequest, model=Depends(volatility)):
    return model.explain(body.fund_id, body.observation_date)


@router.post("/volatility/compare", response_model=ForecastComparison)
def forecast_comparison(
    body: ForecastComparisonRequest, model=Depends(volatility), data=Depends(get_data)
):
    return {
        "observation_date": body.observation_date,
        "forecasts": [
            model.predict(key, body.observation_date) for key in body.fund_ids
        ],
        "nav_history": {
            key: data.fund_records(
                data.group(key).loc[lambda df: df.date <= body.observation_date]
            )
            for key in body.fund_ids
        },
    }


@router.get("/volatility/metrics", response_model=RegressionEvaluation)
def volatility_metrics(model=Depends(volatility)):
    return model.metrics()
