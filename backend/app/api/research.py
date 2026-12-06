import pandas as pd
from fastapi import APIRouter, Depends

from ..dependencies import get_data, service
from ..schemas.research import Dataset, Models
from ..services.data_service import LIMITATIONS
from ..utils.serialization import records
from ..utils.validation import FEATURES

router = APIRouter(tags=["Research"])
SOURCES = {
    "UTASL performance reports": "https://www.utasl.lk/performance-reports/",
    "CBSL monthly economic indicators": "https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators",
    "CBSL monetary sector": "https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector",
}


@router.get("/models", response_model=Models)
def models(model=Depends(service("volatility")), profiles=Depends(service("profiles"))):
    return {
        "profiling": {
            "name": "Gaussian Mixture Model",
            "version": profiles.meta["version"],
            "features": profiles.meta["ordered_features"],
        },
        "volatility": {
            "name": model.meta["name"],
            "version": model.meta["version"],
            "features": model.meta["features"],
        },
        "selection": model.meta["selection"],
        "target_definition": "Sample standard deviation of three monthly NAV changes ending t+2 to t+4.",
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
            "Reconstructed macro values and affected changes are masked for volatility model inputs.",
        ],
    }
