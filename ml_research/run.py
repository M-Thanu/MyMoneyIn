"""Train and export versioned, local-only research artifacts."""

import argparse
import hashlib
import json
import shutil
import warnings
from importlib.metadata import version
from pathlib import Path
from tempfile import TemporaryDirectory

import joblib
import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

from .clustering import assignments, fit_profiles, snapshot
from .explain import TOLERANCE, explain, local_records
from .features import (
    CATEGORY,
    CONFIG,
    EXPANDED,
    PROFILE_FEATURES,
    ROOT,
    prepare,
)
from .regression import TARGET, ensemble_prediction, research, split
from .visuals import make_figures

DEFAULT_OUT = ROOT / "artifacts/behaviour_volatility"


def sha(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def encode(value):
    if isinstance(value, pd.Timestamp):
        return value.isoformat()
    if isinstance(value, np.generic):
        return value.item()
    raise TypeError(type(value).__name__)


def json_file(path, value):
    def sanitize(item):
        if isinstance(item, dict):
            return {key: sanitize(entry) for key, entry in item.items()}
        if isinstance(item, (list, tuple)):
            return [sanitize(entry) for entry in item]
        if isinstance(item, (float, np.floating)) and not np.isfinite(item):
            return None
        return item

    path.write_text(
        json.dumps(sanitize(value), default=encode, indent=2, allow_nan=False) + "\n",
        encoding="utf-8",
    )


def archive_legacy():
    target = ROOT / "ml_research/archive/legacy_nav_downside"
    target.mkdir(parents=True, exist_ok=True)
    source_files = [
        ROOT / "notebooks/MyMoneyIn_ML_Research.ipynb",
        ROOT / "mymoneyin_artifacts.zip",
        *(
            ROOT / "artifacts" / name
            for name in (
                "models.joblib",
                "metadata.json",
                "metrics.csv",
                "requirements.txt",
                "SHA256.json",
            )
        ),
    ]
    for source in source_files:
        dest = target / source.name
        if dest.exists() and sha(dest) != sha(source):
            raise ValueError(f"Archive mismatch: {source.name}")
        if not dest.exists():
            shutil.copyfile(source, dest)
    manifest = {path.name: sha(path) for path in source_files}
    json_file(target / "archive_manifest.json", manifest)


def _data_quality(quality):
    quality["macro_values_present_by_origin"] = {
        key.date().isoformat(): values
        for key, values in quality["macro_values_present_by_origin"].items()
    }
    return quality


def records(frame):
    return frame.astype(object).where(frame.notna(), None).to_dict("records")


def run_research(data_dir=ROOT / "data", out=DEFAULT_OUT):
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    if (out / "manifest.json").exists():
        verify(out)
        raise FileExistsError(
            "A verified release already exists. Use a new --out to reproduce it."
        )
    with TemporaryDirectory(prefix="mymoneyin-ml-") as folder:
        stage = Path(folder)
        with threadpool_limits(limits=1), warnings.catch_warnings():
            warnings.filterwarnings(
                "ignore",
                message="X does not have valid feature names, but LGBMRegressor",
            )
            _run(data_dir, stage)
        verify(stage)
        collisions = [
            path.name for path in stage.iterdir() if (out / path.name).exists()
        ]
        if collisions:
            raise FileExistsError(f"Output already contains: {collisions}")
        for path in sorted(stage.iterdir(), key=lambda p: p.name == "manifest.json"):
            if path.is_dir():
                shutil.copytree(path, out / path.name)
            else:
                shutil.copyfile(path, out / path.name)
    return out


def _run(data_dir, output):
    panel, history, frame, data_quality = prepare(data_dir)
    gmm, reg, shapdir, figures = (
        output / name
        for name in ("clustering", "regression", "explainability", "figures")
    )
    for folder in (gmm, reg, shapdir, figures):
        folder.mkdir()
    versions = {
        name: version(name)
        for name in (
            "numpy",
            "pandas",
            "scikit-learn",
            "lightgbm",
            "xgboost",
            "catboost",
            "shap",
            "joblib",
        )
    }
    model, scaler, mapping, profiles, gm, stability, memberships = fit_profiles(history)
    joblib.dump(model, gmm / "gmm_model.joblib")
    joblib.dump(scaler, gmm / "preprocessing.joblib")
    json_file(gmm / "feature_schema.json", {"ordered_features": PROFILE_FEATURES})
    json_file(gmm / "cluster_label_mapping.json", mapping)
    json_file(gmm / "cluster_profiles.json", profiles)
    gm.to_csv(gmm / "metrics.csv", index=False)
    stability.to_csv(gmm / "stability.csv", index=False)
    memberships.to_csv(gmm / "memberships.csv", index=False)
    observed = snapshot(history, CONFIG["gmm"]["fit_date"])
    _, before = assignments(model, scaler, observed)
    _, after = assignments(
        joblib.load(gmm / "gmm_model.joblib"),
        joblib.load(gmm / "preprocessing.joblib"),
        observed,
    )
    np.testing.assert_allclose(before, after, atol=1e-12, rtol=0)
    json_file(
        gmm / "metadata.json",
        {
            "name": "Fund Behaviour Profiling",
            "version": CONFIG["version"],
            "algorithm": "GaussianMixture",
            "hyperparameters": model.get_params(),
            "ordered_features": PROFILE_FEATURES,
            "fit_date": CONFIG["gmm"]["fit_date"],
            "validation_dates": CONFIG["gmm"]["validation_dates"],
            "training_population": "All categories with one complete six-return snapshot per fund",
            "evaluation_population": "Eligible funds at each snapshot",
            "snapshot_metrics": records(gm.loc[gm.components.eq(model.n_components)]),
            "library_versions": versions,
            "seed": CONFIG["seed"],
            "eligibility": "Seven contiguous positive monthly NAVs through the snapshot date",
            "limitations": [
                "Source GMM experiment unavailable",
                "Membership is historical behaviour",
            ],
        },
    )
    fits, validation, validation_metrics, tests, metrics, counts, best = research(frame)
    config = CONFIG["regression"]
    weights = config["weights"]
    files = [
        "lightgbm_original.joblib",
        "xgboost_weighted.joblib",
        "lightgbm_expanded.joblib",
    ]
    for fit_model, filename in zip(fits, files):
        joblib.dump(fit_model, reg / filename)
    json_file(reg / "ensemble_config.json", {"files": files, "weights": weights})
    json_file(
        reg / "feature_schema.json",
        {
            filename: component.specification.features
            for filename, component in zip(files, fits)
        },
    )
    validation_metrics.to_csv(reg / "validation_results.csv", index=False)
    validation.to_csv(reg / "validation_predictions.csv", index=False)
    metrics.to_csv(reg / "metrics.csv", index=False)
    tests.to_csv(reg / "test_predictions.csv", index=False)
    names = [fit_model.specification.name for fit_model in fits]
    metadata = {
        "name": "Future Volatility Forecasting",
        "version": CONFIG["version"],
        "algorithm": "Equal-weight LightGBM-XGBoost-LightGBM",
        "release_origin": config["release_origin"],
        "components": [
            {
                "name": name,
                "weight": weight,
                "ordered_features": component.specification.features,
                "parameters": component.estimator.get_params(),
            }
            for name, weight, component in zip(names, weights, fits)
        ],
        "target": "Sample standard deviation of simple monthly NAV returns ending t+2, t+3 and t+4",
        "units": "percentage points of monthly NAV change",
        "annualized": False,
        "training_population": [
            component.specification.population for component in fits
        ],
        "evaluation_population": CATEGORY,
        "splits": counts,
        "availability": "Train only on target_end + one month strictly before forecast origin",
        "forecast_horizon": "t+1 buffer, NAV(t+1) to NAV(t+4)",
        "holdout_metrics": records(metrics.loc[metrics.date.eq("overall")]),
        "validation_ensemble": records(
            validation_metrics.loc[validation_metrics.model.eq("ensemble")]
        ),
        "strongest_validation_individual": best.name,
        "library_versions": versions,
        "seed": CONFIG["seed"],
        "eligibility": "Positive NAV and three consecutive historical changes; training also requires NAV at t+1 through t+4",
        "limitations": [
            "Historical evaluation dates previously examined",
            "Publication lag is a proxy",
            "Missing dividends and release timestamps",
            "Exact prior experiments unavailable",
        ],
    }
    json_file(reg / "metadata.json", metadata)
    training, _ = split(frame, config["release_origin"], "income")
    selections = frame.loc[
        frame.inference_eligible
        & frame.date.eq(config["release_origin"])
        & frame.fund_category.eq(CATEGORY)
    ].sort_values("fund_key")
    loaded = [joblib.load(reg / file) for file in files]
    np.testing.assert_allclose(
        ensemble_prediction(fits, selections, weights),
        ensemble_prediction(loaded, selections, weights),
        rtol=0,
        atol=1e-12,
    )
    background = training.sample(min(16, len(training)), random_state=CONFIG["seed"])
    background[EXPANDED].to_csv(shapdir / "background.csv", index=False)
    features, values, predictions, errors = explain(
        fits, weights, selections, background
    )
    local = local_records(selections.iloc[0], features, values, predictions, errors)
    local["fund_id"] = selections.fund_key.iloc[0]
    local["date"] = config["release_origin"]
    json_file(shapdir / "example_local.json", local)
    json_file(
        shapdir / "explanation_config.json",
        {
            "method": "PermutationExplainer on clipped inverse-transformed ensemble output",
            "features": features,
            "seed": CONFIG["seed"],
            "permutations": 2,
            "sample_rows": len(selections),
            "background_rows": len(background),
            "tolerance": TOLERANCE,
            "max_reconstruction_error": float(errors.max()),
            "interpretation": "Model attribution on the release snapshot; not evidence of causation",
        },
    )
    contributions = pd.DataFrame(values.values, columns=features)
    contributions.insert(0, "fund_key", selections.fund_key.to_numpy())
    contributions.to_csv(shapdir / "shap_summary_data.csv", index=False)
    importance = contributions[features].abs().mean().sort_values(ascending=False)
    importance.rename("mean_abs_shap_pp").to_csv(
        shapdir / "global_feature_importance.csv", index_label="feature"
    )
    for quantiles in (4, 10):
        strata = []
        for name in importance.index[:10]:
            forward = pd.to_numeric(selections[name], errors="coerce").reset_index(
                drop=True
            )
            historical = pd.to_numeric(training[name], errors="coerce").dropna()
            if historical.nunique() < 2:
                continue
            cutoffs = np.unique(
                historical.quantile(np.arange(1, quantiles) / quantiles)
            )
            codes = pd.cut(forward, [-np.inf, *cutoffs, np.inf])
            summary = (
                contributions[name].groupby(codes, observed=True).agg(["size", "mean"])
            )
            strata.extend(
                {
                    "feature": name,
                    "bin": str(b),
                    "n": v["size"],
                    "mean_shap_pp": v["mean"],
                }
                for b, v in summary.iterrows()
            )
        pd.DataFrame(strata).to_csv(
            shapdir / f"conditional_shap_{quantiles}_bins.csv", index=False
        )
    numeric_features = [c for c in EXPANDED if c != "management_company"]
    selection_train, _ = split(frame, config["validation_dates"][0])
    selection_train[numeric_features].describe(
        percentiles=[0.05, 0.25, 0.5, 0.75, 0.95]
    ).T.to_csv(reg / "training_feature_distributions.csv")
    selection_train[numeric_features].corr().to_csv(
        reg / "training_feature_correlations.csv"
    )
    data_quality = _data_quality(data_quality)
    data_quality.update(
        {
            "clustering_snapshot_funds": len(observed),
            "clustering_snapshot_categories": observed.fund_category.nunique(),
            "income_labelled_funds": frame.loc[
                frame.training_eligible & frame.fund_category.eq(CATEGORY)
            ].fund_key.nunique(),
            "income_inference_funds": frame.loc[
                frame.inference_eligible & frame.fund_category.eq(CATEGORY)
            ].fund_key.nunique(),
            "release_income_funds": len(selections),
        }
    )
    json_file(output / "data_quality.json", data_quality)
    tests["error"] = tests.ensemble - tests[TARGET]
    tests["abs_error"] = tests.error.abs()
    diagnostics = tests.merge(
        frame[
            [
                "date",
                "fund_key",
                "volatility_3m",
                "usd_lkr_change",
                "inflation_change",
                "policy_change",
            ]
        ],
        on=["date", "fund_key"],
        validate="one_to_one",
    )
    diagnostics.sort_values("abs_error", ascending=False).head(20).to_csv(
        reg / "largest_errors.csv", index=False
    )
    diagnostics[
        [
            "abs_error",
            TARGET,
            "volatility_3m",
            "usd_lkr_change",
            "inflation_change",
            "policy_change",
        ]
    ].corr().to_csv(reg / "error_correlations.csv")
    diagnostics.groupby("fund_key").agg(
        observations=("error", "size"),
        bias_pp=("error", "mean"),
        mae_pp=("abs_error", "mean"),
    ).to_csv(reg / "fund_errors.csv")
    make_figures(
        figures,
        panel,
        frame,
        memberships,
        gm,
        stability,
        tests,
        metrics,
        vp_metrics=validation_metrics,
        selections=selections,
        importance=importance,
        names=features,
        shap_values=values.values,
        local=local,
    )
    json_file(
        output / "manifest.json",
        {
            "version": CONFIG["version"],
            "configuration": CONFIG,
            "library_versions": versions,
            "inputs": {
                name: sha(Path(data_dir) / "processed" / name)
                for name in (
                    "integrated_fund_panel.csv",
                    "macroeconomic_indicators.csv",
                    "market_benchmarks.csv",
                )
            },
            "sha256": {
                path.relative_to(output).as_posix(): sha(path)
                for path in sorted(output.rglob("*"))
                if path.is_file()
            },
        },
    )


def verify(directory):
    directory = Path(directory).resolve()
    manifest = json.loads((directory / "manifest.json").read_text(encoding="utf-8"))
    entries = manifest["sha256"]
    if not entries:
        raise ValueError("Manifest must include artifact files.")
    for name, digest in entries.items():
        path = (directory / name).resolve()
        if (
            not path.is_relative_to(directory)
            or not path.is_file()
            or sha(path) != digest
        ):
            raise ValueError(f"Invalid artifact: {name}")
    return len(entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, default=ROOT / "data")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    if not args.verify:
        archive_legacy()
        run_research(args.data, args.out)
    print(f"Verified {verify(args.out)} artifact files at {args.out}")


if __name__ == "__main__":
    main()
