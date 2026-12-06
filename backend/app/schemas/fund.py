from datetime import date
from typing import Annotated

from pydantic import BaseModel, StringConstraints

FundId = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=160)
]


class FundRecord(BaseModel):
    fund_id: str
    fund_name: str
    fund_category: str | None
    management_company: str | None
    date: date
    nav_per_unit: float | None
    total_nav_reported: float | None
    unit_holders: float | None
    return_1m_pct: float | None
    return_3m_pct: float | None
    return_6m_pct: float | None
    currency: str | None
    source_pdf: str
    source_page: float
    missing_fields: list[str]
    active_status_verified: bool


class FundPage(BaseModel):
    items: list[FundRecord]
    page: int
    page_size: int
    total: int


class FundHistory(BaseModel):
    fund_id: str
    observations: list[FundRecord]


class ObservationDates(BaseModel):
    fund_id: str
    observation_dates: list[date]


class FundDetail(BaseModel):
    latest_record: FundRecord
    latest_eligible_observation_date: date | None
    first_observation_date: date
    observation_count: int
    limitations: list[str]


class Coverage(BaseModel):
    fund_count: int
    category_count: int
    manager_count: int
    first_observation_date: date
    latest_observation_date: date
    observation_months: int


class Overview(Coverage):
    model_available: bool
    clustering_funds: int | None
    income_funds: int | None
    methodology: str
    limitations: list[str]


class Health(BaseModel):
    status: str
    data_available: bool
    models_loaded: bool
    explanations_available: bool
    market_available: bool
