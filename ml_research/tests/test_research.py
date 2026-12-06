"""Real-data checks for calendar features, temporal selection and release inference."""

import json
import joblib
import numpy as np
import pandas as pd
import pytest
from threadpoolctl import threadpool_limits

from ml_research.clustering import assignments, fit_profiles, snapshot
from ml_research.features import (
    CATEGORY,
    CONFIG,
    EXPANDED,
    KEY,
    MACRO,
    ORIGINAL,
    ROOT,
    prepare,
    read_monthly,
)
from ml_research.inference import (
    IneligibleObservation,
    forecast_row,
    forecast_volatility,
    profile_fund,
    profile_snapshot,
)
from ml_research.regression import TARGET, ensemble_prediction, grid, split
from ml_research.run import DEFAULT_OUT, sha, verify


@pytest.fixture(scope="module")
def data():
    return prepare()


@pytest.fixture(scope="module")
def release():
    assert verify(DEFAULT_OUT) >= 50
    return DEFAULT_OUT


def test_schema_real_duplicate_rejected(data, tmp_path):
    panel, _, _, quality = data
    assert len(panel) == quality["rows"] == 2717
    assert not panel.duplicated(KEY).any()
    real_repeat = pd.concat([panel.head(2), panel.head(1)])
    path = tmp_path / "duplicate.csv"
    real_repeat.to_csv(path, index=False)
    with pytest.raises(ValueError, match="Duplicate"):
        read_monthly(path, KEY, ["nav_per_unit"])


def test_calendar_gap_breaks_monthly_returns(data):
    panel, history, _, _ = data
    assert not panel.date.eq("2025-01-31").any()
    assert history.loc[history.date.eq("2025-02-28"), "return_1m"].isna().all()
    observed = history.dropna(subset=["return_1m"]).iloc[0]
    assert observed.return_1m == pytest.approx(
        100 * (observed.nav_per_unit / observed.nav_lag_1m - 1)
    )


def test_rolling_and_buffered_target(data):
    panel, _, frame, _ = data
    row = frame.loc[frame.training_eligible & frame.fund_category.eq(CATEGORY)].iloc[0]
    nav = panel.loc[panel.fund_key.eq(row.fund_key)].set_index("date").nav_per_unit
    before = nav.reindex([row.date + pd.offsets.MonthEnd(i) for i in (-3, -2, -1, 0)])
    future = nav.reindex([row.date + pd.offsets.MonthEnd(i) for i in (1, 2, 3, 4)])
    assert row.volatility_3m == pytest.approx(
        (100 * before.pct_change().dropna()).std(ddof=1)
    )
    assert row[TARGET] == pytest.approx(
        (100 * future.pct_change().dropna()).std(ddof=1)
    )
    assert row.target_end == row.date + pd.offsets.MonthEnd(4)
    assert row.target_available == row.date + pd.offsets.MonthEnd(5)
    assert frame.loc[frame.date.eq("2026-10-31"), TARGET].isna().all()


def test_reconstruction_policy(data):
    _, _, rows, quality = data
    assert quality["reconstructed_panel_rows"] == 83
    september = rows.loc[rows.date.eq("2025-09-30")]
    october = rows.loc[rows.date.eq("2025-10-31")]
    assert september.economic_reference_date.eq("2025-08-31").all()
    assert september[MACRO].isna().all().all()
    assert (
        october[["usd_lkr_change", "inflation_change", "policy_change"]]
        .isna()
        .all()
        .all()
    )
    assert september.nav_per_unit.notna().all()


@pytest.mark.parametrize("origin", CONFIG["regression"]["evaluation_dates"])
def test_purged_splits(data, origin):
    _, _, frame, _ = data
    train, test = split(frame, origin)
    assert train.target_available.lt(pd.Timestamp(origin)).all()
    assert train.date.lt(pd.Timestamp(origin)).all()
    assert test.date.eq(origin).all() and test.fund_category.eq(CATEGORY).all()
    assert not train.duplicated(KEY).any()
    assert not test.empty


def test_independence_and_train_only_preprocessing(data, release):
    _, _, rows, _ = data
    config = json.loads((release / "regression/ensemble_config.json").read_text())
    assert len(grid()) == 72
    for file in config["files"]:
        member = joblib.load(release / "regression" / file)
        names = member.specification.features
        assert not any(
            col.startswith(("cluster", "risk_label", "target", "future"))
            for col in names
        )
        assert names in (ORIGINAL, EXPANDED)
        train, _ = split(
            rows,
            CONFIG["regression"]["release_origin"],
            member.specification.population,
        )
        numeric = [name for name in names if name != "management_company"]
        expected = train[numeric].median().fillna(0)
        np.testing.assert_allclose(
            member.preprocessing.named_transformers_["numeric"].statistics_, expected
        )


def test_gmm_reload_stability_and_negative_scope(data, release):
    _, history, _, _ = data
    date = CONFIG["gmm"]["fit_date"]
    frame = snapshot(history, date)
    assert frame.fund_key.is_unique
    assert len(frame) == 75
    model, scaler, mapping, *_ = fit_profiles(history)
    previous = joblib.load(release / "clustering/gmm_model.joblib")
    previous_scaler = joblib.load(release / "clustering/preprocessing.joblib")
    with threadpool_limits(limits=1):
        labels, result = assignments(model, scaler, frame)
        np.testing.assert_allclose(
            result, assignments(previous, previous_scaler, frame)[1], atol=1e-12, rtol=0
        )
    np.testing.assert_allclose(result.sum(axis=1), 1)
    assert (result >= 0).all()
    lower = min(
        mapping, key=lambda key: frame.loc[labels == key].volatility_6m.median()
    )
    assert mapping[lower] == "Lower historical volatility"
    records = profile_snapshot(ROOT / "data", release, date)
    assert len(records) == len(frame)
    assert (
        profile_fund(ROOT / "data", release, records[0]["fund_id"], date) == records[0]
    )
    with pytest.raises(IneligibleObservation):
        profile_snapshot(ROOT / "data", release, "2024-01-31")


def test_forecast_and_shap_without_future_nav(data, release):
    _, _, frame, _ = data
    config = json.loads((release / "regression/ensemble_config.json").read_text())
    local = json.loads((release / "explainability/example_local.json").read_text())
    date, fund = CONFIG["regression"]["release_origin"], local["fund_id"]
    row = forecast_row(ROOT / "data", fund, date)
    assert row[TARGET].isna().all()
    members = [joblib.load(release / "regression" / file) for file in config["files"]]
    prediction = ensemble_prediction(members, row, config["weights"])[0]
    expected = sum(w * m.predict(row)[0] for w, m in zip(config["weights"], members))
    assert prediction == pytest.approx(expected)
    with threadpool_limits(limits=1):
        response = forecast_volatility(
            ROOT / "data", release, fund, date, include_shap=True
        )
    assert response["predicted_volatility_pp"] == pytest.approx(prediction)
    assert response["predicted_volatility_pp"] >= 0
    assert (
        response["forecast_start"] == "2026-11-30"
        and response["forecast_end"] == "2027-02-28"
    )
    explanation = response["shap"]
    rebuilt = explanation["expected_value_pp"] + sum(
        x["contribution_pp"] for x in explanation["contributions"]
    )
    assert rebuilt == pytest.approx(prediction, abs=1e-6)
    assert explanation["reconstruction_error"] <= explanation["tolerance"]
    other = frame.loc[
        frame.date.eq(date) & frame.fund_category.ne(CATEGORY)
    ].fund_key.iloc[0]
    with pytest.raises(IneligibleObservation, match="income"):
        forecast_volatility(ROOT / "data", release, other, date)


def test_legacy_archived_byte_for_byte():
    directory = ROOT / "ml_research/archive/legacy_nav_downside"
    archived = json.loads((directory / "archive_manifest.json").read_text())
    for name, checksum in archived.items():
        assert sha(directory / name) == checksum
        if (ROOT / "artifacts" / name).is_file():
            assert sha(ROOT / "artifacts" / name) == checksum
