from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict

from .fund import FundId

Task = Literal["regression", "classification"]


class PredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fund_id: FundId
    observation_date: date | None = None


class Component(BaseModel):
    model: str
    weight: float
    output: float | None


class Freshness(BaseModel):
    latest_dataset_observation_date: date
    latest_eligible_fund_observation_date: date
    observation_after_training: bool
    training_last_observation_date: date
    historical_dataset: bool


class Prediction(BaseModel):
    fund_id: str
    fund_name: str
    fund_category: str | None
    observation_date: date
    forecast_start_date: date
    forecast_end_date: date
    target_definition: str
    regression_nav_change_pct: float
    classification_downside_score: float
    classification_decision_threshold: float
    predicted_downside_event: bool
    downside_event_definition: str
    components: dict[Task, list[Component]]
    model_version: str
    missing_features: list[str]
    limitations: list[str]
    data_freshness: Freshness
