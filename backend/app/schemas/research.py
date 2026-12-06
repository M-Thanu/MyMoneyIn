from datetime import date

from pydantic import BaseModel

from .fund import Coverage


class ModelOverview(BaseModel):
    name: str
    version: str
    features: list[str]


class Models(BaseModel):
    profiling: ModelOverview
    volatility: ModelOverview
    selection: str
    target_definition: str


class Dataset(Coverage):
    dimensions: dict[str, int]
    methodology: str
    sources: dict[str, str]
    fund_report_manifest: list[dict[str, str | int | bool | date | None]]
    missing_fund_months: list[date]
    reconstructed_macro_months: list[date]
    missing_feature_counts: dict[str, int]
    limitations: list[str]
