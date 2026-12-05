from datetime import date

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .fund import FundId, FundRecord
from .prediction import Prediction


class ComparisonRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fund_ids: list[FundId] = Field(min_length=2, max_length=5)
    observation_date: date | None = None

    @field_validator("fund_ids")
    @classmethod
    def distinct(cls, values):
        if len(set(values)) != len(values):
            raise ValueError("Fund IDs must be distinct")
        return values


class IndexPoint(BaseModel):
    date: date
    nav_index: float


class ComparedFund(BaseModel):
    fund: FundRecord
    prediction: Prediction
    normalized_nav: list[IndexPoint]


class Comparison(BaseModel):
    observation_date: date
    common_history_dates: list[date]
    funds: list[ComparedFund]
    warnings: list[str]
