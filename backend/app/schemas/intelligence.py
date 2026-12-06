from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict

from .comparison import ComparisonRequest
from .fund import FundId, FundRecord


class ForecastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    fund_id: FundId
    observation_date: date | None = None


class ForecastFund(BaseModel):
    fund_id: str
    name: str
    dates: list[date]


class BehaviourPoint(BaseModel):
    fund_id: str
    fund_name: str
    category: str
    manager: str
    cluster_id: int
    cluster_name: str
    membership: dict[str, float]
    mean_return_pct: float
    volatility_pp: float
    drawdown_pct: float
    observation_date: date
    model_version: str


class ClusterSummary(BaseModel):
    cluster_id: int
    name: str
    size: int
    median_volatility_pp: float
    median_return_pct: float
    median_drawdown_pct: float
    categories: dict[str, int]
    managers: dict[str, int]


class PeerMatch(BaseModel):
    fund: BehaviourPoint
    distance: float


class PeerProfile(BaseModel):
    fund: BehaviourPoint
    profile: ClusterSummary
    peers: list[PeerMatch]


class ClusterSnapshot(BaseModel):
    observation_date: date
    version: str
    eligible_count: int
    eligibility: str
    clusters: list[ClusterSummary]
    funds: list[BehaviourPoint]


class ClusterMetric(BaseModel):
    date: date
    fit_snapshot: bool
    components: int
    n: int
    aic: float
    bic: float
    silhouette: float | None = None
    davies_bouldin: float | None = None
    calinski_harabasz: float | None = None


class VolatilityPoint(BaseModel):
    date: date
    volatility_pp: float | None
    drawdown_pct: float | None


class Forecast(BaseModel):
    fund_id: str
    fund_name: str
    fund_category: str
    observation_date: date
    buffer_month: date
    forecast_start: date
    forecast_end: date
    historical_volatility_pp: float
    predicted_volatility_pp: float
    difference_pp: float
    relative_change_pct: float | None
    direction: Literal["increase", "decrease", "similar"]
    ewma_volatility_pp: float
    ml_minus_ewma_pp: float
    model_version: str
    model_name: str
    historical_demonstration: bool
    evaluation: dict[str, float | int | str | None]
    missing_features: list[str]
    economic_reference_date: date | None
    reconstructed_reference: bool
    eligibility: str
    interpretation: str
    history: list[VolatilityPoint]


class FeatureContribution(BaseModel):
    feature: str
    label: str
    feature_value: float | str | None
    contribution_pp: float
    direction: str


class VolatilityExplanation(BaseModel):
    fund_id: str
    observation_date: date
    model_version: str
    prediction_pp: float
    expected_value_pp: float
    reconstruction_error: float
    tolerance: float
    contribution_units: Literal["percentage points"]
    contributions: list[FeatureContribution]
    strongest_positive: list[FeatureContribution]
    strongest_negative: list[FeatureContribution]
    summary: str


class EvaluationRow(BaseModel):
    date: str
    model: str
    n: int
    mae: float
    mse: float
    rmse: float
    r2: float | None
    median_absolute_error: float
    bias: float
    target_std: float
    rmse_improvement_vs_historical_median_pct: float | None
    rmse_improvement_vs_persistence_pct: float | None
    rmse_improvement_vs_ewma_pct: float | None


class RegressionEvaluation(BaseModel):
    name: str
    model: str
    version: str
    features: list[str]
    release_origin: date
    historical_origins: list[date]
    evaluation: list[EvaluationRow]
    validation: list[EvaluationRow]
    selection: str
    maximum_shap_reconstruction_error: float
    importance: list[dict[str, str | float]]
    example_explanation: VolatilityExplanation


class ForecastComparisonRequest(ComparisonRequest):
    observation_date: date


class ForecastComparison(BaseModel):
    observation_date: date
    forecasts: list[Forecast]
    nav_history: dict[str, list[FundRecord]]
