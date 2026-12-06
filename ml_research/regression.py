"""Purged walk-forward volatility training, baselines, and independent inference."""

from dataclasses import dataclass
from itertools import product

import numpy as np
import pandas as pd
from lightgbm import LGBMRegressor
from sklearn.compose import ColumnTransformer
from sklearn.impute import SimpleImputer
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    median_absolute_error,
    r2_score,
)
from sklearn.preprocessing import OneHotEncoder

from .features import CATEGORY, CONFIG, EXPANDED, ORIGINAL

TARGET = "target_volatility"
BASELINES = ("historical_median", "persistence", "ewma")


@dataclass(frozen=True, order=True)
class Candidate:
    algorithm: str
    population: str
    feature_set: str
    target_mode: str
    weighting: str

    @property
    def name(self):
        return "/".join(
            (
                self.algorithm,
                self.population,
                self.feature_set,
                self.target_mode,
                self.weighting,
            )
        )

    @property
    def features(self):
        return ORIGINAL if self.feature_set == "original" else EXPANDED


@dataclass
class Fitted:
    specification: Candidate
    preprocessing: ColumnTransformer
    estimator: object

    def predict(self, rows):
        features = self.specification.features
        estimate = np.asarray(
            self.estimator.predict(self.preprocessing.transform(rows[features]))
        )
        if self.specification.target_mode == "log":
            estimate = np.expm1(estimate)
        if self.specification.target_mode == "ewma_residual":
            estimate = estimate + rows.ewma_volatility.to_numpy()
        return np.maximum(estimate, 0)


def split(frame, origin, population="all"):
    origin = pd.Timestamp(origin)
    training = frame.loc[
        frame.training_eligible
        & frame.date.lt(origin)
        & frame.target_available.lt(origin)
    ]
    if population == "income":
        training = training.loc[training.fund_category.eq(CATEGORY)]
    evaluation = frame.loc[
        frame.training_eligible
        & frame.date.eq(origin)
        & frame.fund_category.eq(CATEGORY)
    ]
    return training, evaluation


def fit(spec, train, origin):
    if train.empty or not train.target_available.lt(pd.Timestamp(origin)).all():
        raise ValueError(
            "The fit requires fully observable targets before the forecast origin."
        )
    cols = [c for c in spec.features if c != "management_company"]
    prep = ColumnTransformer(
        [
            (
                "numeric",
                SimpleImputer(strategy="median", keep_empty_features=True),
                cols,
            ),
            (
                "manager",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                ["management_company"],
            ),
        ]
    )
    values = prep.fit_transform(train[spec.features])
    target = train[TARGET].to_numpy()
    if spec.target_mode == "log":
        target = np.log1p(target)
    if spec.target_mode == "ewma_residual":
        target = target - train.ewma_volatility.to_numpy()
    weights = None
    if spec.weighting == "decay":
        origin = pd.Timestamp(origin)
        months = (
            (origin.year - train.date.dt.year) * 12 + origin.month - train.date.dt.month
        )
        weights = 2 ** (-months.to_numpy() / CONFIG["time_decay_half_life_months"])
    config = CONFIG["regression"]
    params = {
        "n_estimators": config["n_estimators"],
        "learning_rate": config["learning_rate"],
        "max_depth": config["max_depth"],
        "random_state": CONFIG["seed"],
        "n_jobs": 1,
    }
    if spec.algorithm == "lightgbm":
        estimator = LGBMRegressor(
            **params, num_leaves=7, min_child_samples=10, verbosity=-1
        )
    elif spec.algorithm == "xgboost":
        # Lazy imports let serving load LightGBM releases without research-only libraries.
        from xgboost import XGBRegressor

        estimator = XGBRegressor(
            **params, objective="reg:squarederror", tree_method="hist"
        )
    else:
        from catboost import CatBoostRegressor

        estimator = CatBoostRegressor(
            iterations=params["n_estimators"],
            learning_rate=params["learning_rate"],
            depth=params["max_depth"],
            random_seed=CONFIG["seed"],
            thread_count=1,
            verbose=False,
            allow_writing_files=False,
        )
    estimator.fit(values, target, sample_weight=weights)
    return Fitted(spec, prep, estimator)


def ensemble_prediction(components, rows, weights):
    weights = np.asarray(weights)
    if (
        len(components) != len(weights)
        or not np.isclose(weights.sum(), 1)
        or (weights < 0).any()
    ):
        raise ValueError("Ensemble weights must be nonnegative and sum to one.")
    return weights @ np.array([component.predict(rows) for component in components])


def scores(y, p):
    mse = mean_squared_error(y, p)
    return {
        "n": len(y),
        "mae": mean_absolute_error(y, p),
        "mse": mse,
        "rmse": np.sqrt(mse),
        "r2": r2_score(y, p) if len(y) >= 2 and np.var(y) > 0 else np.nan,
        "median_absolute_error": median_absolute_error(y, p),
        "bias": float(np.mean(p - y)),
        "target_std": float(np.std(y)),
    }


def grid():
    options = product(
        ("lightgbm", "xgboost", "catboost"),
        ("all", "income"),
        ("original", "expanded"),
        ("raw", "log", "ewma_residual"),
        ("uniform", "decay"),
    )
    return [Candidate(*items) for items in options]


def by_period(frame, dates, specs):
    for date in dates:
        all_train, evaluation = split(frame, date)
        income = all_train.loc[all_train.fund_category.eq(CATEGORY)]
        if len(income) < 15 or evaluation.empty:
            raise ValueError(
                f"Insufficient usable observations at predeclared origin {date}"
            )
        output = evaluation[["fund_key", "date", TARGET]].copy()
        output["historical_median"] = income[TARGET].median()
        output["persistence"] = evaluation.volatility_3m.to_numpy()
        output["ewma"] = evaluation.ewma_volatility.to_numpy()
        for spec in specs:
            model = fit(spec, all_train if spec.population == "all" else income, date)
            output[spec.name] = model.predict(evaluation)
        yield (
            output,
            {
                "date": date,
                "training_all": len(all_train),
                "training_income": len(income),
                "evaluation_income": len(evaluation),
                "latest_observable_training_label": all_train.target_available.max()
                .date()
                .isoformat(),
            },
        )


def summarize(predictions, names):
    rows = []
    for date, frame in [("overall", predictions), *predictions.groupby("date")]:
        baseline = {
            name: scores(frame[TARGET], frame[name])["rmse"] for name in BASELINES
        }
        for name in names:
            result = scores(frame[TARGET], frame[name])
            improvements = {
                f"rmse_improvement_vs_{key}_pct": 100 * (rmse - result["rmse"]) / rmse
                if rmse
                else np.nan
                for key, rmse in baseline.items()
            }
            rows.append({"date": str(date), "model": name, **result, **improvements})
    return pd.DataFrame(rows)


def research(frame):
    config = CONFIG["regression"]
    validation = [pd.Timestamp(date) for date in config["validation_dates"]]
    evaluation = [pd.Timestamp(date) for date in config["evaluation_dates"]]
    label_deadline = max(validation) + pd.offsets.MonthEnd(
        4 + CONFIG["target_delay_months"]
    )
    if label_deadline >= min(evaluation):
        raise ValueError("Validation outcomes unavailable before holdout evaluation.")
    specs = grid()
    skipped_validation = [date for date in validation if split(frame, date)[1].empty]
    validation_blocks = list(
        by_period(
            frame,
            [date for date in validation if date not in skipped_validation],
            specs,
        )
    )
    vp = pd.concat([block for block, _ in validation_blocks], ignore_index=True)
    vm = summarize(vp, [*BASELINES, *(s.name for s in specs)])
    overall = vm.loc[vm.date.eq("overall")].set_index("model")
    ordered = sorted(
        specs, key=lambda spec: (overall.loc[spec.name, "rmse"], spec.name)
    )
    # Keep the specified architecture, even if a different advanced model validates better.
    selected = [
        next(
            s
            for s in ordered
            if s.algorithm == "lightgbm" and s.feature_set == "original"
        ),
        next(s for s in ordered if s.algorithm == "xgboost" and s.weighting == "decay"),
        next(
            s
            for s in ordered
            if s.algorithm == "lightgbm" and s.feature_set == "expanded"
        ),
    ]
    names = [s.name for s in selected]
    weights = config["weights"]
    vp["ensemble"] = vp[names].to_numpy() @ np.asarray(weights)
    vm = summarize(vp, ["ensemble", *BASELINES, *(s.name for s in specs)])
    comparisons = list(
        dict.fromkeys(
            [
                *selected,
                ordered[0],
                next(s for s in ordered if s.algorithm == "catboost"),
            ]
        )
    )
    test_blocks = list(by_period(frame, evaluation, comparisons))
    tp = pd.concat([block for block, _ in test_blocks], ignore_index=True)
    tp["ensemble"] = tp[names].to_numpy() @ np.asarray(weights)
    tm = summarize(tp, ["ensemble", *BASELINES, *(s.name for s in comparisons)])
    fitted = [
        fit(
            s,
            split(frame, config["release_origin"], s.population)[0],
            config["release_origin"],
        )
        for s in selected
    ]
    counts = {
        "validation": [count for _, count in validation_blocks],
        "validation_exclusions": [
            {
                "date": str(date.date()),
                "reason": "No eligible income fund with contiguous history and target",
            }
            for date in skipped_validation
        ],
        "evaluation": [count for _, count in test_blocks],
        "release": [
            {
                "component": s.name,
                "training_rows": len(
                    split(frame, config["release_origin"], s.population)[0]
                ),
                "training_observation_start": split(
                    frame, config["release_origin"], s.population
                )[0]
                .date.min()
                .date()
                .isoformat(),
                "training_observation_end": split(
                    frame, config["release_origin"], s.population
                )[0]
                .date.max()
                .date()
                .isoformat(),
            }
            for s in selected
        ],
    }
    return fitted, vp, vm, tp, tm, counts, ordered[0]
