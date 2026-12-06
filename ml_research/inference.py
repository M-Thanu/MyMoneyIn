"""Isolated inference contracts for future service integration."""

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from .clustering import assignments, snapshot
from .features import (
    CATEGORY,
    PROFILE_FEATURES,
    attach_economics,
    historical_features,
    load_panel,
)
from .regression import ensemble_prediction


class IneligibleObservation(ValueError):
    """The fund, date or historical lookback is outside the model scope."""


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _month_end(date):
    date = pd.Timestamp(date)
    if pd.isna(date) or not date.is_month_end:
        raise IneligibleObservation("A valid month-end observation date is required.")
    return date.normalize()


def profile_snapshot(data_dir, artifact_dir, observation_date):
    date = _month_end(observation_date)
    directory = Path(artifact_dir) / "clustering"
    metadata = read_json(directory / "metadata.json")
    if date < pd.Timestamp(metadata["fit_date"]):
        raise IneligibleObservation(
            "The profile date predates the fitted GMM snapshot."
        )
    panel = load_panel(data_dir)
    history = historical_features(panel.loc[panel.date.le(date)])
    rows = snapshot(history, date)
    if rows.empty:
        return []
    model = joblib.load(directory / "gmm_model.joblib")
    scaler = joblib.load(directory / "preprocessing.joblib")
    mapping = read_json(directory / "cluster_label_mapping.json")
    profiles = read_json(directory / "cluster_profiles.json")
    labels, probabilities = assignments(model, scaler, rows)
    return [
        {
            "fund_id": row.fund_key,
            "observation_date": date.date().isoformat(),
            "cluster_id": int(label),
            "cluster_name": mapping[str(label)],
            "membership_probabilities": {str(i): float(p) for i, p in enumerate(prob)},
            "historical_features": {
                name: float(getattr(row, name)) for name in PROFILE_FEATURES
            },
            "profile": profiles[str(label)],
            "model_version": metadata["version"],
        }
        for row, label, prob in zip(rows.itertuples(index=False), labels, probabilities)
    ]


def profile_fund(data_dir, artifact_dir, fund_id, observation_date):
    for result in profile_snapshot(data_dir, artifact_dir, observation_date):
        if result["fund_id"] == fund_id:
            return result
    raise IneligibleObservation(
        "Fund is missing or lacks six consecutive historical returns."
    )


def forecast_row(data_dir, fund_id, observation_date):
    date = _month_end(observation_date)
    panel = load_panel(data_dir)
    # Slice the panel before feature construction, including cross-sectional peers.
    panel = panel.loc[panel.date.le(date)]
    if panel.empty:
        raise IneligibleObservation("No historical observations at the requested date.")
    history = attach_economics(historical_features(panel), data_dir)
    rows = history.loc[history.fund_key.eq(fund_id) & history.date.eq(date)]
    if rows.empty or not rows.fund_category.eq(CATEGORY).all():
        raise IneligibleObservation(
            "Forecasts require an open-ended income fund at the selected date."
        )
    if rows[["volatility_3m", "ewma_volatility"]].isna().any().any():
        raise IneligibleObservation(
            "Three consecutive historical NAV returns are required."
        )
    return rows


def forecast_volatility(
    data_dir, artifact_dir, fund_id, observation_date, include_shap=False
):
    date = _month_end(observation_date)
    directory = Path(artifact_dir) / "regression"
    metadata = read_json(directory / "metadata.json")
    if date < pd.Timestamp(metadata["release_origin"]):
        raise IneligibleObservation(
            "The date predates this artifact. Use archived walk-forward results."
        )
    rows = forecast_row(data_dir, fund_id, date)
    config = read_json(directory / "ensemble_config.json")
    components = [joblib.load(directory / filename) for filename in config["files"]]
    prediction = float(ensemble_prediction(components, rows, config["weights"])[0])
    previous = float(rows.volatility_3m.iloc[0])
    names = sorted(
        {name for component in components for name in component.specification.features}
    )
    missing = rows[names].isna().iloc[0]
    result = {
        "fund_id": fund_id,
        "observation_date": date.date().isoformat(),
        "forecast_start": (date + pd.offsets.MonthEnd(1)).date().isoformat(),
        "forecast_end": (date + pd.offsets.MonthEnd(4)).date().isoformat(),
        "monthly_change_endpoints": [
            (date + pd.offsets.MonthEnd(i)).date().isoformat() for i in (2, 3, 4)
        ],
        "historical_volatility_pp": previous,
        "predicted_volatility_pp": prediction,
        "difference_pp": prediction - previous,
        "model_version": metadata["version"],
        "evaluation": metadata["holdout_metrics"],
        "eligibility": "eligible_income_fund",
        "data_quality": {
            "missing_features": missing.index[missing].tolist(),
            "panel_macro_reconstruction_flag": bool(
                rows.macro_reconstructed_later.iloc[0]
            ),
            "publication_lag_is_assumed": True,
        },
    }
    if include_shap:
        from .explain import explain, local_records

        background = pd.read_csv(Path(artifact_dir) / "explainability/background.csv")
        names, values, estimates, error = explain(
            components, config["weights"], rows, background
        )
        result["shap"] = local_records(rows.iloc[0], names, values, estimates, error)
    if not np.isfinite(prediction):
        raise ValueError("Non-finite volatility prediction.")
    return result
