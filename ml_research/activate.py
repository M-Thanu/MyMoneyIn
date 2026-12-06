"""Verify the predefined choice and freeze historical serving models without retuning."""

import json

import joblib
import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from .explain import explain, local_records
from .features import CATEGORY, CONFIG, ROOT, prepare
from .regression import by_period, fit, split
from .run import DEFAULT_OUT, json_file, records, sha, verify

ACTIVE = "lightgbm_expanded.joblib"
DEST = DEFAULT_OUT / "application"


def activate(data_dir=ROOT / "data", source=DEFAULT_OUT, out=DEST):
    verify(source)
    if (out / "manifest.json").exists():
        return verify(out)
    _, _, frame, _ = prepare(data_dir)
    model = joblib.load(source / "regression" / ACTIVE)
    spec = model.specification
    meta = json.loads((source / "regression/metadata.json").read_text())
    vm = pd.read_csv(source / "regression/validation_results.csv")
    eval_metrics = pd.read_csv(source / "regression/metrics.csv")
    summary = vm[vm.date.eq("overall")].set_index("model")
    if (
        spec.name != meta["strongest_validation_individual"]
        or summary.loc[spec.name, "rmse"] >= summary.loc["ensemble", "rmse"]
    ):
        raise ValueError(
            "Expanded model selection is unsupported by the verified validation results."
        )
    validation = [pd.Timestamp(row["date"]) for row in meta["splits"]["validation"]]
    historical = CONFIG["regression"]["evaluation_dates"]
    for dates, file in [
        (validation, "validation_predictions.csv"),
        (historical, "test_predictions.csv"),
    ]:
        reference = pd.read_csv(source / "regression" / file)[spec.name].to_numpy()
        current = pd.concat([values for values, _ in by_period(frame, dates, [spec])])
        np.testing.assert_allclose(
            current[spec.name], reference, atol=1e-10, rtol=1e-10
        )
        np.testing.assert_allclose(
            np.mean((current.target_volatility - current[spec.name]) ** 2) ** 0.5,
            (
                summary
                if file.startswith("validation")
                else eval_metrics[eval_metrics.date.eq("overall")].set_index("model")
            ).loc[spec.name, "rmse"],
            atol=1e-10,
            rtol=1e-10,
        )
    out.mkdir(parents=True, exist_ok=True)
    release = CONFIG["regression"]["release_origin"]
    for date in [*historical, release]:
        train, eligible = split(frame, date, spec.population)
        fitted = model if date == release else fit(spec, train, date)
        path = out / f"model-{date}.joblib"
        joblib.dump(fitted, path)
        bg = train.loc[train.fund_category.eq(CATEGORY)].sample(
            min(16, train.fund_category.eq(CATEGORY).sum()), random_state=CONFIG["seed"]
        )
        bg[spec.features].to_csv(out / f"background-{date}.csv", index=False)
        if date == release:
            eligible = frame[
                frame.date.eq(date)
                & frame.inference_eligible
                & frame.fund_category.eq(CATEGORY)
            ]
        np.testing.assert_allclose(
            joblib.load(path).predict(eligible), fitted.predict(eligible), atol=1e-12
        )
        if date == release:
            names, result, prediction, error = explain([fitted], [1.0], eligible, bg)
            importance = pd.Series(
                np.abs(result.values).mean(axis=0), index=names
            ).sort_values(ascending=False)
            importance.to_csv(
                out / "importance.csv",
                index_label="feature",
                header=["mean_abs_shap_pp"],
            )
            example = local_records(eligible.iloc[0], names, result, prediction, error)
            example.update(
                {"fund_id": eligible.fund_key.iloc[0], "observation_date": date}
            )
            json_file(out / "example_explanation.json", example)
    alternatives = set(eval_metrics.model)
    metrics = vm.loc[vm.model.isin(alternatives)]
    json_file(
        out / "metadata.json",
        {
            "name": "Expanded-feature LightGBM",
            "model": spec.name,
            "version": CONFIG["version"] + "-expanded-lightgbm",
            "features": spec.features,
            "release_origin": release,
            "historical_origins": historical,
            "validation": records(metrics),
            "evaluation": records(eval_metrics),
            "maximum_shap_reconstruction_error": float(error.max()),
            "selection": "Lower chronological validation RMSE than the archived ensemble; original configurations and evaluation rows reproduced.",
        },
    )
    json_file(
        out / "manifest.json",
        {
            "source_manifest_sha256": sha(source / "manifest.json"),
            "sha256": {file.name: sha(file) for file in sorted(out.iterdir())},
        },
    )
    return verify(out)


if __name__ == "__main__":
    with threadpool_limits(limits=1):
        print(f"Verified {activate()} selected application artifacts")
