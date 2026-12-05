import json
import math
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services.model_service import metadata_from, positive_index
from app.utils.dates import month_end
from app.utils.validation import FEATURES, MONTHLY_MACRO

PREFIX = "/api/v1"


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
    expected = {
        "/health",
        "/api/v1/overview",
        "/api/v1/funds",
        "/api/v1/funds/categories",
        "/api/v1/funds/managers",
        "/api/v1/funds/{fund_id}",
        "/api/v1/funds/{fund_id}/history",
        "/api/v1/funds/{fund_id}/observation-dates",
        "/api/v1/predict",
        "/api/v1/explain",
        "/api/v1/compare",
        "/api/v1/market",
        "/api/v1/market/history",
        "/api/v1/models",
        "/api/v1/metrics",
        "/api/v1/dataset",
    }
    assert set(paths) == expected


def test_artifact_and_metadata(client, tmp_path):
    model = app.state.model
    assert tuple(model.features) == FEATURES
    assert len(model.hashes["models.joblib"]) == 64
    invalid = dict(model.metadata, features=[*FEATURES[:-1], "future_nav_2m"])
    path = tmp_path / "metadata.json"
    path.write_text(json.dumps(invalid))
    with pytest.raises(ValueError, match="allowlist"):
        metadata_from(path)
    assert positive_index(type("ReversedClasses", (), {"classes_": [1, 0]})()) == 0
    with pytest.raises(ValueError, match="label 1"):
        positive_index(type("NoPositive", (), {"classes_": [0, 2]})())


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
    assert app.state.explanations.training_dates.max() == app.state.model.training_last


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
    assert (
        client.post(f"{PREFIX}/predict", json={"fund_id": ids[0], "x": 1}).status_code
        == 422
    )
    assert (
        client.post(
            f"{PREFIX}/predict",
            json={"fund_id": ids[0], "observation_date": "2025-08-31"},
        ).status_code
        == 404
    )


def test_api_prediction_matches_notebook_pipelines(client, ids):
    response = client.post(f"{PREFIX}/predict", json={"fund_id": ids[0]})
    response.raise_for_status()
    result = response.json()
    model = app.state.model
    observed = date.fromisoformat(result["observation_date"])
    x = app.state.data.observation(ids[0], observed)[model.features]
    reg, reg_other, reg_weight = model.metadata["regression"]
    cls, cls_other, cls_weight = model.metadata["classification"]
    first = model.models["cls", cls]
    second = model.models["cls", cls_other]
    expected_reg = reg_weight * model.models["reg", reg].predict(x)[0]
    if reg_weight < 1:
        expected_reg += (1 - reg_weight) * model.models["reg", reg_other].predict(x)[0]
    expected_cls = (
        cls_weight * first.predict_proba(x)[0, list(first.classes_).index(1)]
        + (1 - cls_weight) * second.predict_proba(x)[0, list(second.classes_).index(1)]
    )
    assert result["regression_nav_change_pct"] == pytest.approx(expected_reg)
    assert result["classification_downside_score"] == pytest.approx(expected_cls)
    assert result["predicted_downside_event"] == (
        expected_cls >= model.metadata["threshold"]
    )
    assert result["forecast_start_date"] == month_end(observed, 1).isoformat()
    assert result["forecast_end_date"] == month_end(observed, 2).isoformat()
    assert result["components"]["regression"][1]["output"] is None


def test_comparison(client, ids):
    response = client.post(f"{PREFIX}/compare", json={"fund_ids": ids[:2]})
    response.raise_for_status()
    result = response.json()
    dates = [
        set(
            client.get(f"{PREFIX}/funds/{key}/observation-dates").json()[
                "observation_dates"
            ]
        )
        for key in ids[:2]
    ]
    assert result["observation_date"] == max(set.intersection(*dates))
    for fund in result["funds"]:
        assert fund["prediction"]["observation_date"] == result["observation_date"]
        assert fund["normalized_nav"][0]["nav_index"] == 100
        assert [row["date"] for row in fund["normalized_nav"]] == result[
            "common_history_dates"
        ]
    invalid = client.post(f"{PREFIX}/compare", json={"fund_ids": [ids[0], ids[0]]})
    assert invalid.status_code == 422


@pytest.mark.parametrize("task", ["regression", "classification"])
def test_shap_additivity(client, ids, task):
    predicted = client.post(f"{PREFIX}/predict", json={"fund_id": ids[0]}).json()
    payload = {
        "fund_id": ids[0],
        "observation_date": predicted["observation_date"],
        "task": task,
    }
    response = client.post(f"{PREFIX}/explain", json=payload)
    response.raise_for_status()
    result = response.json()
    assert result["status"] == "available", result
    assert 0 < result["background_rows"] <= 30
    assert result["additivity_error"] <= 1e-6
    total = result["base_value"] + math.fsum(
        c["contribution"] for c in result["contributions"]
    )
    field = {
        "regression": "regression_nav_change_pct",
        "classification": "classification_downside_score",
    }[task]
    assert total == pytest.approx(predicted[field], abs=1e-6)
    assert client.post(f"{PREFIX}/explain", json=payload).json() == result


def test_market_and_metrics(client):
    assert client.get(f"{PREFIX}/market").json()["macro"][-1]["date"] == "2026-10-31"
    historical = client.get(
        f"{PREFIX}/market/history",
        params={"start_date": "2025-08-01", "end_date": "2025-08-31"},
    ).json()
    assert historical["macro"][0]["macro_reconstructed_later"]
    assert len(historical["benchmarks"]) == 2
    metrics = client.get(f"{PREFIX}/metrics").json()
    assert metrics["test_start"] == "2026-05-31"
    assert metrics["test_end"] == "2026-08-31"
    regression = next(
        r for r in metrics["records"] if r["task"] == "reg" and r["model"] == "Ensemble"
    )
    assert regression["R2"] < 0 and regression["accuracy"] is None
    assert client.get(f"{PREFIX}/models").json()["features"] == list(FEATURES)
