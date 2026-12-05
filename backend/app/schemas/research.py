from datetime import date

from pydantic import BaseModel

from .fund import Coverage


class ModelComponent(BaseModel):
    model: str
    weight: float


class Models(BaseModel):
    features: list[str]
    regression: list[ModelComponent]
    classification: list[ModelComponent]
    threshold: float
    training_last: date
    test_start: date
    target_definition: str
    downside_event_definition: str
    version: str
    sha256: dict[str, str]
    limitations: list[str]
    notes: list[str]


class Metrics(BaseModel):
    records: list[dict[str, str | float | None]]
    test_start: date
    test_end: date | None
    notes: list[str]


class Dataset(Coverage):
    dimensions: dict[str, int]
    methodology: str
    sources: dict[str, str]
    fund_report_manifest: list[dict[str, str | int | bool | date | None]]
    missing_fund_months: list[date]
    reconstructed_macro_months: list[date]
    missing_feature_counts: dict[str, int]
    limitations: list[str]
