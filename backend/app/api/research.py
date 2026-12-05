import pandas as pd
from fastapi import APIRouter, Depends

from ..dependencies import get_data, get_model
from ..schemas.research import Dataset, Metrics, Models
from ..services.data_service import EVENT, LIMITATIONS, TARGET
from ..utils.serialization import records
from ..utils.validation import FEATURES

router = APIRouter(tags=["Research"])
SOURCES = {
    "UTASL performance reports": "https://www.utasl.lk/performance-reports/",
    "CBSL monthly economic indicators": "https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators",
    "CBSL monetary sector": "https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector",
}


@router.get("/models", response_model=Models)
def models(model=Depends(get_model)):
    regression = [
        {"model": name, "weight": weight}
        for name, weight in model.components("regression")
    ]
    classification = [
        {"model": name, "weight": weight}
        for name, weight in model.components("classification")
    ]
    active = [part["model"] for part in regression if part["weight"] > 0]
    notes = [
        "The classifier combines class-1 scores. The cutoff is a model score threshold.",
        "Local permutation SHAP explains the fitted end-to-end ensemble with historical training data.",
    ]
    if len(active) == 1:
        notes.append(
            f"Regression currently uses only {active[0]}; the second component has zero weight."
        )
    return {
        "features": model.features,
        "regression": regression,
        "classification": classification,
        "threshold": model.metadata["threshold"],
        "training_last": model.training_last,
        "test_start": model.test_start,
        "target_definition": TARGET,
        "downside_event_definition": EVENT,
        "version": model.version,
        "sha256": model.hashes,
        "notes": notes,
        "limitations": LIMITATIONS,
    }


@router.get("/metrics", response_model=Metrics)
def metrics(model=Depends(get_model), data=Depends(get_data)):
    return {
        "records": records(model.metrics),
        "test_start": model.test_start,
        "test_end": data.test_end,
        "notes": [
            "Regression ensemble MAE is lower than the naive baseline; RMSE and R-squared are worse.",
            "The classification ensemble improves F1 but trails LightGBM in ROC-AUC and average precision.",
            "The CatBoost classification component has lower Brier score than the ensemble.",
        ],
    }


@router.get("/dataset", response_model=Dataset)
def dataset(data=Depends(get_data)):
    panel = data.panel
    months = set(pd.date_range(data.first_date, data.latest_date, freq="ME").date)
    return {
        **data.coverage(),
        "dimensions": data.dimensions,
        "sources": SOURCES,
        "methodology": "Monthly secondary source tables were extracted, standardized, and joined by month.",
        "fund_report_manifest": records(
            data.sources[["date", "source_pdf", "source_url"]]
        ),
        "missing_fund_months": sorted(months.difference(panel.date)),
        "reconstructed_macro_months": sorted(
            set(panel.loc[panel.macro_reconstructed_later == 1, "date"])
        ),
        "missing_feature_counts": data.eligible[list(FEATURES)].isna().sum().to_dict(),
        "limitations": [
            *LIMITATIONS,
            "August 2025 is excluded from inference. Affected September features are blanked.",
        ],
    }
