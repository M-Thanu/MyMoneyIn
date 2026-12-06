"""Verify and import the saved research without fitting models."""

import argparse
import csv
import hashlib
import json
import math
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def verify_files(directory, entries):
    if not entries:
        raise ValueError("Empty checksum manifest")
    for name, expected in entries.items():
        path = (directory / name).resolve()
        if not path.is_relative_to(directory.resolve()) or digest(path) != expected:
            raise ValueError(f"Checksum mismatch: {name}")


def build(root, data):
    source = read(root / "manifest.json")
    active = read(root / "application/manifest.json")
    verify_files(root, source["sha256"])
    verify_files(root / "application", active["sha256"])
    verify_files(data / "processed", source["inputs"])
    if len(source["inputs"]) != 3 or active["source_manifest_sha256"] != digest(
        root / "manifest.json"
    ):
        raise ValueError("Application release does not match the research manifest")
    gmm = read(root / "clustering/metadata.json")
    archived = read(root / "regression/metadata.json")
    ml = read(root / "application/metadata.json")
    example = read(root / "application/example_explanation.json")
    error = abs(
        example["expected_value_pp"]
        + math.fsum(row["contribution_pp"] for row in example["contributions"])
        - example["prediction_pp"]
    )
    if not math.isfinite(error) or error > example["tolerance"]:
        raise ValueError("Saved SHAP explanation does not reconstruct the forecast")
    quantiles = {}
    for key in (
        "regression/training_feature_distributions.csv",
        "explainability/conditional_shap_4_bins.csv",
        "explainability/conditional_shap_10_bins.csv",
    ):
        with (root / key).open(encoding="utf-8", newline="") as stream:
            rows = list(csv.DictReader(stream))
        if not rows:
            raise ValueError(f"Missing descriptive evidence: {key}")
        if "training_feature" in key:
            for row in rows:
                fields = [row[field] for field in ("5%", "25%", "50%", "75%", "95%")]
                if float(row["count"]) == 0 and not any(fields):
                    continue
                values = [float(value) for value in fields]
                if not all(map(math.isfinite, values)) or values != sorted(values):
                    raise ValueError("Invalid feature percentiles")
        elif any(
            not row["bin"]
            or not math.isfinite(float(row["mean_shap_pp"]))
            or not float(row["n"]).is_integer()
            or float(row["n"]) < 1
            for row in rows
        ):
            raise ValueError(f"Invalid conditional SHAP bin: {key}")
        quantiles[key] = len(rows)
    return {
        "schema_version": 1,
        "dataset_version": hashlib.sha256(
            json.dumps(source["inputs"], sort_keys=True).encode()
        ).hexdigest(),
        "release_version": digest(root / "application/manifest.json"),
        "dataset_input_sha256": source["inputs"],
        "library_versions": source["library_versions"],
        "gmm": {**gmm, "target": None},
        "lightgbm": {
            **ml,
            "target": archived["target"],
            "units": archived["units"],
            "training_period": next(
                item
                for item in archived["splits"]["release"]
                if item["component"] == ml["model"]
            ),
            "hyperparameters": next(
                item["parameters"]
                for item in archived["components"]
                if item["name"] == ml["model"]
            ),
            "evaluation_period": archived["splits"]["evaluation"],
        },
        "archived_ensemble": archived,
        "ewma": {"span_months": 6, "min_periods": 3, "adjust": False, "bias": False},
        "analysis_rows": quantiles,
        "shap_reconstruction_error_pp": error,
        "limitations": archived["limitations"],
        "artifact_sha256": {
            **source["sha256"],
            **{"application/" + key: value for key, value in active["sha256"].items()},
        },
    }


EXPERIMENT = "MyMoneyIn verified historical research"
IMPORT_SCHEMA = "2"


def numeric(row, prefix=""):
    return {
        prefix + key: value
        for key, value in row.items()
        if type(value) in (int, float) and math.isfinite(value)
    }


def overall(rows, model):
    return next(r for r in rows if r["date"] == "overall" and r["model"] == model)


def by_origin(rows, model):
    return [r for r in rows if r["date"] != "overall" and r["model"] == model]


def run_specs(manifest):
    """Describe each independent research component without fitting anything."""
    gmm = manifest["gmm"]
    release = manifest["lightgbm"]
    archived = manifest["archived_ensemble"]
    fit = next(row for row in gmm["snapshot_metrics"] if row["fit_snapshot"])
    period = release["training_period"]
    return [
        {
            "name": "gmm",
            "version": gmm["version"],
            "params": {**gmm["hyperparameters"], "fit_date": gmm["fit_date"]},
            "metrics": numeric(fit, "fit_"),
            "series": gmm["snapshot_metrics"],
            "dicts": {
                "feature_schema.json": {
                    "ordered_features": gmm["ordered_features"],
                    "eligibility": gmm["eligibility"],
                    "target": None,
                }
            },
            "artifacts": [
                "clustering/metadata.json",
                "clustering/gmm_model.joblib",
                "clustering/preprocessing.joblib",
                "clustering/stability.csv",
            ],
        },
        {
            "name": "lightgbm",
            "version": release["version"],
            "params": {
                "configuration": release["model"],
                "release_origin": release["release_origin"],
                "training_rows": period["training_rows"],
                "training_observation_start": period["training_observation_start"],
                "training_observation_end": period["training_observation_end"],
                **release["hyperparameters"],
            },
            "metrics": {
                **numeric(overall(release["evaluation"], release["model"]), "overall_"),
                **numeric(
                    overall(release["validation"], release["model"]),
                    "validation_overall_",
                ),
                "max_shap_reconstruction_error_pp": release[
                    "maximum_shap_reconstruction_error"
                ],
                "example_shap_reconstruction_error_pp": manifest[
                    "shap_reconstruction_error_pp"
                ],
            },
            "series": by_origin(release["evaluation"], release["model"]),
            "dicts": {
                "feature_schema.json": {
                    "features": release["features"],
                    "target": release["target"],
                    "units": release["units"],
                }
            },
            "artifacts": [
                "application/manifest.json",
                "application/metadata.json",
                "application/model-" + release["release_origin"] + ".joblib",
                "application/importance.csv",
                "application/example_explanation.json",
            ],
        },
        {
            "name": "ewma",
            "version": release["version"],
            "params": manifest["ewma"],
            "metrics": numeric(overall(release["evaluation"], "ewma"), "overall_"),
            "series": by_origin(release["evaluation"], "ewma"),
            "dicts": {},
            "artifacts": ["regression/metrics.csv"],
        },
        {
            "name": "archived_ensemble",
            "version": archived["version"],
            "params": {
                "algorithm": archived["algorithm"],
                "release_origin": archived["release_origin"],
            },
            "metrics": {
                **numeric(overall(release["evaluation"], "ensemble"), "overall_"),
                **{
                    "rows_" + Path(key).stem: value
                    for key, value in manifest["analysis_rows"].items()
                },
            },
            "series": by_origin(release["evaluation"], "ensemble"),
            "dicts": {},
            "artifacts": list(manifest["analysis_rows"])
            + [
                "regression/metadata.json",
                "regression/ensemble_config.json",
                "regression/validation_results.csv",
                "regression/lightgbm_original.joblib",
                "regression/xgboost_weighted.joblib",
                "regression/lightgbm_expanded.joblib",
                "explainability/global_feature_importance.csv",
            ],
        },
    ]


def local_tracking(uri):
    import mlflow

    if not uri.startswith("sqlite:///"):
        raise ValueError("Use a local SQLite tracking URI for restricted research")
    mlflow.set_tracking_uri(uri)
    return mlflow


def find_run(mlflow, manifest, name):
    return mlflow.search_runs(
        experiment_names=[EXPERIMENT],
        filter_string=(
            f"tags.release = '{manifest['release_version']}'"
            f" and tags.research_kind = '{name}'"
            f" and tags.import_schema = '{IMPORT_SCHEMA}'"
            " and attributes.status = 'FINISHED'"
        ),
    )


def import_mlflow(manifest, root, uri):
    mlflow = local_tracking(uri)
    if mlflow.get_experiment_by_name(EXPERIMENT) is None:
        artifact_dir = ROOT / ".mlops/mlflow-artifacts"
        artifact_dir.mkdir(parents=True, exist_ok=True)
        mlflow.create_experiment(EXPERIMENT, artifact_location=artifact_dir.as_uri())
    mlflow.set_experiment(EXPERIMENT)
    for spec in run_specs(manifest):
        if not find_run(mlflow, manifest, spec["name"]).empty:
            continue
        tags = {
            "origin": "imported_historical",
            "import_schema": IMPORT_SCHEMA,
            "release": manifest["release_version"],
            "dataset_version": manifest["dataset_version"],
            "research_kind": spec["name"],
            "model_version": spec["version"],
            "mlflow.note.content": (
                "Imported from verified saved research outputs. "
                "No model was fitted or retrained during import."
            ),
            **{
                "dataset_sha256." + key: value
                for key, value in manifest["dataset_input_sha256"].items()
            },
        }
        with mlflow.start_run(run_name=spec["name"], tags=tags):
            mlflow.log_params(spec["params"])
            mlflow.log_metrics(spec["metrics"])
            for step, row in enumerate(spec["series"]):
                date = str(row["date"])[:10]
                mlflow.log_metrics(
                    numeric(row, "by_origin/"),
                    step=step,
                    timestamp=int(
                        datetime.fromisoformat(date)
                        .replace(tzinfo=timezone.utc)
                        .timestamp()
                        * 1000
                    ),
                )
            mlflow.log_dict(
                {
                    "steps": {
                        step: str(row["date"])[:10]
                        for step, row in enumerate(spec["series"])
                    },
                    "rows": spec["series"],
                },
                "evaluation_by_origin.json",
            )
            mlflow.log_dict(manifest, "release-manifest.json")
            for name, content in spec["dicts"].items():
                mlflow.log_dict(content, name)
            for path in spec["artifacts"]:
                mlflow.log_artifact(str(root / path), Path(path).parent.as_posix())


def verify_mlflow(manifest, uri):
    """Check logged values and artifact bytes against the verified release."""
    mlflow = local_tracking(uri)
    checked = 0
    expected = {
        **manifest["artifact_sha256"],
        "application/manifest.json": manifest["release_version"],
    }
    with tempfile.TemporaryDirectory() as folder:
        for spec in run_specs(manifest):
            runs = find_run(mlflow, manifest, spec["name"])
            if len(runs) != 1:
                raise ValueError(f"Expected one imported {spec['name']} run")
            run = mlflow.get_run(runs.iloc[0]["run_id"])
            data = run.data
            if data.tags.get("origin") != "imported_historical":
                raise ValueError(f"Unlabelled run: {spec['name']}")
            for key, value in spec["metrics"].items():
                if data.metrics.get(key) != value:
                    raise ValueError(f"MLflow metric mismatch: {spec['name']}.{key}")
            for key, value in spec["params"].items():
                if data.params.get(key) != str(value):
                    raise ValueError(f"MLflow param mismatch: {spec['name']}.{key}")
            client = mlflow.MlflowClient()
            for step, row in enumerate(spec["series"]):
                for key, value in numeric(row, "by_origin/").items():
                    history = client.get_metric_history(run.info.run_id, key)
                    if [m.value for m in history if m.step == step] != [value]:
                        raise ValueError(
                            f"MLflow series mismatch: {spec['name']}.{key}"
                        )
            run_dir = Path(folder) / spec["name"]
            logged = json.loads(
                Path(
                    mlflow.artifacts.download_artifacts(
                        run_id=run.info.run_id,
                        artifact_path="release-manifest.json",
                        dst_path=str(run_dir),
                    )
                ).read_text(encoding="utf-8")
            )
            if logged != manifest:
                raise ValueError(f"Logged release manifest differs: {spec['name']}")
            for path in spec["artifacts"]:
                local = mlflow.artifacts.download_artifacts(
                    run_id=run.info.run_id, artifact_path=path, dst_path=str(run_dir)
                )
                if digest(Path(local)) != expected[path]:
                    raise ValueError(f"MLflow artifact checksum mismatch: {path}")
                checked += 1
    return checked


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--artifacts", type=Path, default=ROOT / "artifacts/behaviour_volatility"
    )
    parser.add_argument("--data", type=Path, default=ROOT / "data")
    parser.add_argument(
        "--output", type=Path, default=ROOT / ".mlops/release-manifest.json"
    )
    parser.add_argument("--import-mlflow", action="store_true")
    parser.add_argument(
        "--verify-mlflow",
        action="store_true",
        help="Compare imported MLflow runs with the verified release",
    )
    parser.add_argument("--tracking-uri", default="sqlite:///.mlops/mlflow.db")
    args = parser.parse_args()
    manifest = build(args.artifacts, args.data)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(manifest, indent=2, allow_nan=False) + "\n", encoding="utf-8"
    )
    if args.import_mlflow:
        import_mlflow(manifest, args.artifacts, args.tracking_uri)
    if args.import_mlflow or args.verify_mlflow:
        count = verify_mlflow(manifest, args.tracking_uri)
        print(f"Verified 4 MLflow runs and {count} logged artifact checksums.")
    print(
        f"Verified {len(manifest['artifact_sha256'])} artifacts, {len(manifest['dataset_input_sha256'])} datasets and SHAP reconstruction."
    )
    print(f"Descriptive analysis rows: {manifest['analysis_rows']}")


if __name__ == "__main__":
    main()
