import json
import math

import pandas as pd
import numpy as np
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.intelligence import check, difference_values
from app.config import ARTIFACT_DIR
from ml_research.features import EXPANDED
from ml_research.clustering import snapshot
from ml_research.features import PROFILE_FEATURES
from app.utils.dates import month_end
from app.utils.validation import MONTHLY_MACRO

PREFIX = "/api/v1"


def test_peers_use_fitted_scaler_and_common_date(client):
    key = "asiasecuritiesdynamicincomefund"
    date = "2026-10-31"
    result = client.get(
        f"{PREFIX}/funds/{key}/peers", params={"observation_date": date}
    )
    result.raise_for_status()
    body = result.json()
    service = app.state.profiles
    points = service.at(pd.Timestamp(date).date())
    keys = [
        point["fund_id"]
        for point in points["funds"]
        if point["cluster_id"] == body["fund"]["cluster_id"]
    ]
    rows = snapshot(service.history, date).set_index("fund_key")
    scaled = service.scaler.transform(rows.loc[keys, PROFILE_FEATURES])
    expected = sorted(
        (float(np.linalg.norm(value - scaled[keys.index(key)])), fund_id)
        for value, fund_id in zip(scaled, keys)
        if fund_id != key
    )[:5]
    assert [row["fund"]["fund_id"] for row in body["peers"]] == [r[1] for r in expected]
    assert [row["distance"] for row in body["peers"]] == pytest.approx(
        [r[0] for r in expected]
    )
    assert all(row["fund"]["observation_date"] == date for row in body["peers"])
    assert (
        client.get(
            f"{PREFIX}/funds/{key}/peers?observation_date=2024-01-31"
        ).status_code
        == 404
    )


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as http:
        yield http


@pytest.fixture(scope="module")
def ids(client):
    response = client.get(f"{PREFIX}/funds", params={"page_size": 5})
    response.raise_for_status()
    return [item["fund_id"] for item in response.json()["items"]]


def test_health_and_documentation(client):
    assert client.get("/health").json() == {
        "status": "ok",
        "data_available": True,
        "models_loaded": True,
        "explanations_available": True,
        "market_available": True,
    }
    assert client.get("/docs").status_code == 200
    assert client.get("/redoc").status_code == 200
    paths = client.get("/openapi.json").json()["paths"]
    assert "/api/v1/predict" not in paths and "/api/v1/explain" not in paths
    assert "/api/v1/clusters" in paths
    assert "/api/v1/volatility/predict" in paths
    assert not hasattr(app.state, "model")


def test_artifact_and_metadata(client, tmp_path):
    root = ARTIFACT_DIR / "behaviour_volatility"
    assert check(root)["version"] == "1.0.0"
    assert check(root / "application")["sha256"]
    assert app.state.volatility.meta["features"] == EXPANDED
    (tmp_path / "model").write_text("modified")
    (tmp_path / "manifest.json").write_text(json.dumps({"sha256": {"model": "0" * 64}}))
    with pytest.raises(ValueError, match="Invalid research artifact"):
        check(tmp_path)


def test_dataset_and_leakage(client):
    result = client.get(f"{PREFIX}/dataset").json()
    assert result["dimensions"] == {"rows": 2717, "columns": 48}
    assert result["missing_fund_months"] == ["2025-01-31"]
    assert result["reconstructed_macro_months"] == ["2025-08-31"]
    data = app.state.data
    assert not data.eligible.date.eq(date(2025, 8, 31)).any()
    september = data.eligible[data.eligible.date == date(2025, 9, 30)]
    assert september[list(MONTHLY_MACRO)].isna().all().all()
    assert "future_nav_2m" not in data.panel.columns
    assert not any("cluster" in name for name in app.state.volatility.meta["features"])


def test_fund_filters_and_pagination(client, ids):
    result = client.get(f"{PREFIX}/funds/{ids[0]}").json()["latest_record"]
    params = {
        "search": result["fund_name"].lower(),
        "category": result["fund_category"],
        "manager": result["management_company"],
    }
    response = client.get(f"{PREFIX}/funds", params=params)
    assert ids[0] in [fund["fund_id"] for fund in response.json()["items"]]
    for path in ("categories", "managers"):
        assert client.get(f"{PREFIX}/funds/{path}").json()
    first, second = [
        client.get(f"{PREFIX}/funds", params={"page": p, "page_size": 1}).json()
        for p in (1, 2)
    ]
    assert first["items"][0]["fund_id"] != second["items"][0]["fund_id"]
    assert first["total"] == second["total"] > 1
    unfiltered = client.get(f"{PREFIX}/funds").json()["total"]
    for field in ("category", "manager"):
        filtered = client.get(f"{PREFIX}/funds", params={field: params[field]}).json()
        assert 0 < filtered["total"] < unfiltered


def test_history_and_validation(client, ids):
    base = f"{PREFIX}/funds/{ids[0]}"
    dates = client.get(f"{base}/observation-dates").json()["observation_dates"]
    assert dates and "2025-08-31" not in dates
    day = dates[-1]
    result = client.get(
        f"{base}/history", params={"start_date": day, "end_date": day}
    ).json()
    assert len(result["observations"]) == 1
    assert all(
        not key.startswith(("future_", "target_", "risk_label"))
        for key in result["observations"][0]
    )
    assert (
        client.get(
            base + "/history",
            params={"start_date": "2026-01-01", "end_date": "2025-01-01"},
        ).status_code
        == 422
    )
    assert client.get(f"{PREFIX}/funds/unknown-id").status_code == 404
    assert client.get(f"{PREFIX}/funds", params={"page_size": 101}).status_code == 422


def test_clustering(client):
    dates = client.get(f"{PREFIX}/clusters/observation-dates").json()
    fit = client.get(
        f"{PREFIX}/clusters", params={"observation_date": "2025-10-31"}
    ).json()
    latest = client.get(f"{PREFIX}/clusters").json()
    assert latest["observation_date"] == dates[0]
    assert fit["eligible_count"] == 75
    assert sorted(item["size"] for item in fit["clusters"]) == [26, 49]
    fund = fit["funds"][0]
    assert sum(fund["membership"].values()) == pytest.approx(1)
    assert max(fund["membership"], key=fund["membership"].get) == str(
        fund["cluster_id"]
    )
    assert all(0 <= p <= 1 for p in fund["membership"].values())
    members = client.get(
        f"{PREFIX}/clusters/{fund['cluster_id']}/funds",
        params={"observation_date": "2025-10-31"},
    ).json()
    assert fund in members
    assert (
        client.get(
            f"{PREFIX}/funds/{fund['fund_id']}/profile",
            params={"observation_date": "2025-10-31"},
        ).json()
        == fund
    )
    assert (
        client.get(
            f"{PREFIX}/clusters", params={"observation_date": "2024-01-31"}
        ).status_code
        == 404
    )


def get_income(client):
    funds = client.get(f"{PREFIX}/volatility/funds").json()
    return [item for item in funds if "2026-10-31" in item["dates"]]


def test_prediction_consistency(client):
    key = get_income(client)[0]["fund_id"]
    result = client.post(f"{PREFIX}/volatility/predict", json={"fund_id": key}).json()
    service = app.state.volatility
    observed = date.fromisoformat(result["observation_date"])
    _, rows = service.row(key, observed)
    historic = pd.Series(rows.iloc[0][["return_lag_1m", "return_1m"]], dtype=float)
    assert len(historic) == 2 and historic.notna().all()
    nav = service.history[key].set_index("date").nav_per_unit
    idx = [pd.Timestamp(month_end(observed, i)) for i in (-3, -2, -1, 0)]
    assert result["historical_volatility_pp"] == pytest.approx(
        (100 * nav.loc[idx].pct_change().dropna()).std()
    )
    assert result["predicted_volatility_pp"] == pytest.approx(
        service.models[observed].predict(rows)[0]
    )
    assert result["predicted_volatility_pp"] >= 0
    assert result["ewma_volatility_pp"] == pytest.approx(rows.iloc[0].ewma_volatility)
    assert result["ml_minus_ewma_pp"] == pytest.approx(
        result["predicted_volatility_pp"] - result["ewma_volatility_pp"]
    )
    assert result["difference_pp"] == pytest.approx(
        result["predicted_volatility_pp"] - result["historical_volatility_pp"]
    )
    assert result["relative_change_pct"] == pytest.approx(
        100 * result["difference_pp"] / result["historical_volatility_pp"]
    )
    assert result["forecast_start"] == month_end(observed, 2).isoformat()
    assert result["forecast_end"] == month_end(observed, 4).isoformat()
    assert pd.isna(rows.iloc[0].target_volatility)
    assert (
        difference_values(0, 1)[1] is None
        and difference_values(0.00001, 0.00002)[2] == "similar"
    )


def test_invalid_forecast_scope(client):
    url = f"{PREFIX}/volatility/predict"
    income = get_income(client)[0]["fund_id"]
    other = next(
        entry["fund_id"]
        for entry in app.state.data.fund_records(app.state.data.latest)
        if entry["fund_category"] != "OPEN-ENDED INCOME FUNDS"
        and not app.state.volatility.dates(entry["fund_id"])
    )
    assert client.post(url, json={"fund_id": other}).status_code == 422
    assert client.post(url, json={"fund_id": "unknown"}).status_code == 404
    assert (
        client.post(
            url, json={"fund_id": income, "observation_date": "2026-10-01"}
        ).status_code
        == 422
    )
    assert (
        client.post(
            url, json={"fund_id": income, "observation_date": "bad"}
        ).status_code
        == 422
    )


def test_comparison(client, ids):
    response = client.post(f"{PREFIX}/compare", json={"fund_ids": ids[:2]})
    response.raise_for_status()
    result = response.json()
    for fund in result["funds"]:
        assert "prediction" not in fund
        assert fund["normalized_nav"][0]["nav_index"] == 100
        assert [row["date"] for row in fund["normalized_nav"]] == result[
            "common_history_dates"
        ]
    assert (
        client.post(
            f"{PREFIX}/compare", json={"fund_ids": [ids[0], ids[0]]}
        ).status_code
        == 422
    )
    keys = [f["fund_id"] for f in get_income(client)[:2]]
    forecast = client.post(
        f"{PREFIX}/volatility/compare",
        json={"fund_ids": keys, "observation_date": "2026-10-31"},
    )
    forecast.raise_for_status()
    assert len(forecast.json()["forecasts"]) == len(forecast.json()["nav_history"]) == 2


@pytest.mark.parametrize("observed", ["2026-10-31", "2025-12-31"])
def test_shap_additivity(client, observed):
    key = next(
        item["fund_id"]
        for item in client.get(f"{PREFIX}/volatility/funds").json()
        if observed in item["dates"]
    )
    payload = {"fund_id": key, "observation_date": observed}
    result = client.post(f"{PREFIX}/volatility/explain", json=payload)
    result.raise_for_status()
    value = result.json()
    predicted = client.post(f"{PREFIX}/volatility/predict", json=payload).json()
    assert value["expected_value_pp"] + math.fsum(
        x["contribution_pp"] for x in value["contributions"]
    ) == pytest.approx(predicted["predicted_volatility_pp"], abs=1e-6)
    assert value["reconstruction_error"] <= value["tolerance"]
    assert client.post(f"{PREFIX}/volatility/explain", json=payload).json() == value
    if predicted["historical_demonstration"]:
        root = ARTIFACT_DIR / "behaviour_volatility"
        archive = pd.read_csv(
            root / "regression/test_predictions.csv", parse_dates=["date"]
        )
        match = archive.loc[archive.fund_key.eq(key) & archive.date.eq(observed)]
        assert predicted["predicted_volatility_pp"] == pytest.approx(
            match[app.state.volatility.meta["model"]].iloc[0]
        )


def test_market_and_metrics(client):
    assert client.get(f"{PREFIX}/market").json()["macro"][-1]["date"] == "2026-10-31"
    historical = client.get(
        f"{PREFIX}/market/history",
        params={"start_date": "2025-08-01", "end_date": "2025-08-31"},
    ).json()
    assert historical["macro"][0]["macro_reconstructed_later"]
    assert len(historical["benchmarks"]) == 2
    metrics = client.get(f"{PREFIX}/volatility/metrics").json()
    ranked = {
        m["model"]: m["rmse"] for m in metrics["validation"] if m["date"] == "overall"
    }
    assert ranked[metrics["model"]] < ranked["ensemble"]
    assert client.get(f"{PREFIX}/models").json()["volatility"]["features"] == EXPANDED
