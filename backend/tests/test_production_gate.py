import subprocess
import sys
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app import config
from app.main import app
from ml_research.provenance import digest, run_specs, verify_files

ROOT = Path(__file__).resolve().parents[2]


def test_unapproved_production_serves_only_process_health(monkeypatch):
    monkeypatch.setattr(config, "SERVING_AUTHORIZED", False)
    with TestClient(app) as client:
        assert client.get("/live").status_code == 200
        assert client.get("/ready").status_code == 503
        for path in ("/api/v1/funds", "/api/v1/clusters"):
            response = client.get(path)
            assert response.status_code == 503
            assert response.json()["code"] == "serving_disabled"


def test_verifier_rejects_changed_artifacts(tmp_path):
    artifact = tmp_path / "artifact"
    artifact.write_bytes(b"original")
    checksums = {"artifact": digest(artifact)}
    verify_files(tmp_path, checksums)
    artifact.write_bytes(b"modified")
    with pytest.raises(ValueError, match="Checksum mismatch"):
        verify_files(tmp_path, checksums)


def pins(path):
    lines = path.read_text(encoding="utf-8").splitlines()
    return dict(
        line.split("==", 1) for line in lines if "==" in line and line[0] != "#"
    )


def test_serving_image_pins_match_the_research_runtime():
    backend = ROOT / "backend"
    serving = pins(backend / "requirements-serving.txt")
    full = pins(backend / "requirements.txt")
    assert serving and all(full[name] == version for name, version in serving.items())
    assert not {"xgboost", "catboost"} & set(serving)


def test_served_model_code_imports_without_research_only_libraries():
    code = (
        "import sys; sys.modules['xgboost'] = sys.modules['catboost'] = None; "
        "import ml_research.regression, ml_research.explain"
    )
    subprocess.run([sys.executable, "-c", code], cwd=ROOT, check=True)


def test_mlflow_headline_metrics_use_overall_rows_not_last_origin():
    def rows(model, overall_rmse, last_rmse):
        return [
            {"date": "overall", "model": model, "rmse": overall_rmse},
            {"date": "2026-01-31", "model": model, "rmse": 9.0},
            {"date": "2026-06-30", "model": model, "rmse": last_rmse},
        ]

    model = "lightgbm/income/expanded/log/uniform"
    evaluation = rows(model, 0.76, 0.31) + rows("ewma", 0.71, 0.63)
    evaluation += rows("ensemble", 0.77, 0.68)
    manifest = {
        "gmm": {
            "version": "1",
            "hyperparameters": {"n_components": 2},
            "fit_date": "2025-10-31",
            "ordered_features": ["volatility"],
            "eligibility": "rule",
            "snapshot_metrics": [
                {"date": "2025-10-31", "fit_snapshot": True, "silhouette": 0.79},
                {"date": "2026-10-31", "fit_snapshot": False, "silhouette": 0.2},
            ],
        },
        "lightgbm": {
            "version": "2",
            "model": model,
            "release_origin": "2026-10-31",
            "training_period": {
                "training_rows": 1,
                "training_observation_start": "a",
                "training_observation_end": "b",
            },
            "hyperparameters": {},
            "evaluation": evaluation,
            "validation": rows(model, 0.21, 0.5),
            "maximum_shap_reconstruction_error": 0.0,
            "features": [],
            "target": "t",
            "units": "pp",
        },
        "archived_ensemble": {"version": "1", "algorithm": "a", "release_origin": "r"},
        "ewma": {"span_months": 6},
        "analysis_rows": {"explainability/conditional_shap_4_bins.csv": 35},
        "shap_reconstruction_error_pp": 0.0,
    }
    specs = {spec["name"]: spec for spec in run_specs(manifest)}
    assert specs["gmm"]["metrics"]["fit_silhouette"] == 0.79
    assert specs["lightgbm"]["metrics"]["overall_rmse"] == 0.76
    assert specs["lightgbm"]["metrics"]["validation_overall_rmse"] == 0.21
    assert specs["ewma"]["metrics"]["overall_rmse"] == 0.71
    assert specs["archived_ensemble"]["metrics"]["overall_rmse"] == 0.77
    assert all(row["date"] != "overall" for row in specs["lightgbm"]["series"])
