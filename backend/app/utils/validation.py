import numpy as np
import pandas as pd

CATEGORICAL = ("fund_category", "management_company")
MONTHLY_MACRO = ("ccpi_index_mom_pct", "core_ccpi_index_mom_pct", "usd_lkr_avg_mom_pct")
FEATURES = (
    *CATEGORICAL,
    "total_nav_reported",
    "nav_per_unit",
    "unit_holders",
    "nav_lag_1m",
    "return_1m_pct",
    "nav_lag_3m",
    "return_3m_pct",
    "nav_lag_6m",
    "return_6m_pct",
    "aspi_ytd_pct",
    "sp_sl20_ytd_pct",
    "ccpi_index",
    "ccpi_yoy_pct",
    "core_ccpi_index",
    "core_ccpi_yoy_pct",
    "tbill_91d_pct",
    "tbill_182d_pct",
    "tbill_364d_pct",
    "sdfr_pct",
    "slfr_pct",
    "policy_proxy_pct",
    "policy_regime",
    "usd_lkr_avg",
    *MONTHLY_MACRO,
)


def require_columns(frame, columns):
    missing = set(columns).difference(frame.columns)
    if missing:
        raise ValueError(f"Missing required columns: {', '.join(sorted(missing))}")


def numeric(frame, columns):
    for column in columns:
        values = pd.to_numeric(frame[column], errors="raise")
        if np.isinf(values).any():
            raise ValueError(f"Infinite numeric values in {column}")
        frame[column] = values.astype(float)


def features_from(frame, features):
    require_columns(frame, features)
    result = frame.loc[:, list(features)].copy()
    numeric(result, [name for name in features if name not in CATEGORICAL])
    for name in set(features).intersection(CATEGORICAL):
        values = result[name].astype(object)
        if not values.dropna().map(lambda value: isinstance(value, str)).all():
            raise ValueError(f"Invalid categorical values in {name}")
        result[name] = values.where(values.notna(), np.nan)
    return result
