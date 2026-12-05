from datetime import date
from typing import Literal

from pydantic import BaseModel

from .prediction import PredictionRequest, Task

Unit = Literal["percentage_points", "classification_score"]


class ExplanationRequest(PredictionRequest):
    observation_date: date
    task: Task


class Contribution(BaseModel):
    feature: str
    observed_value: str | float | None
    contribution: float
    units: Unit
    direction: Literal["increase", "decrease", "neutral"]


class Explanation(BaseModel):
    fund_id: str
    observation_date: date
    task: Task
    units: Unit
    status: Literal["available", "unavailable"]
    base_value: float | None
    prediction: float | None
    additivity_error: float | None
    background_rows: int
    contributions: list[Contribution]
    model_version: str
    method: str
    limitations: list[str]
    reason: str | None = None
