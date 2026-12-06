"""Read-only serving for the independently fitted profile and volatility models."""

import hashlib
import json
from datetime import date
from functools import lru_cache
from threading import Lock

import joblib
import numpy as np
import pandas as pd

from ml_research.clustering import assignments, snapshot
from ml_research.explain import explain, local_records
from ml_research.features import CATEGORY, CONFIG, EXPANDED, PROFILE_FEATURES

from ..utils.serialization import records, scalar
from .data_service import InvalidRequest, NotFound

DISPLAY_TOLERANCE = 0.005
RELATIVE_FLOOR = 0.005

FRIENDLY = {
    "return_1m": "One-month NAV change",
    "return_3m": "Three-month NAV change",
    "return_6m": "Six-month NAV change",
    "ccpi_yoy_pct": "Headline inflation (year on year)",
    "core_ccpi_yoy_pct": "Core inflation (year on year)",
    "nav_per_unit": "NAV per unit",
    "total_nav_reported": "Total reported NAV",
    "ewma_volatility": "Historical EWMA volatility",
}


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8"))


def check(directory):
    directory = directory.resolve()
    manifest = read_json(directory / "manifest.json")
    for name, expected in manifest["sha256"].items():
        path = (directory / name).resolve()
        if not path.is_relative_to(directory) or digest(path) != expected:
            raise ValueError(f"Invalid research artifact: {name}")
    return manifest


def difference_values(historical, predicted):
    delta = predicted - historical
    relative = 100 * delta / historical if historical >= RELATIVE_FLOOR else None
    direction = (
        "similar"
        if abs(delta) < DISPLAY_TOLERANCE
        else "increase"
        if delta > 0
        else "decrease"
    )
    if direction == "similar":
        interpretation = "Estimated fluctuations are similar to the recent historical period at the displayed precision."
    else:
        adjective = "higher" if direction == "increase" else "lower"
        size = (
            f"{abs(relative):.2f}%"
            if relative is not None
            else f"{abs(delta):.2f} percentage points"
        )
        interpretation = f"The model estimates monthly NAV fluctuations will be {size} {adjective} than the recent historical period."
    return delta, relative, direction, interpretation


class ProfileService:
    def __init__(self, history, folder):
        path = folder / "clustering"
        self.history = history
        self.meta = read_json(path / "metadata.json")
        self.mapping = read_json(path / "cluster_label_mapping.json")
        self.model = joblib.load(path / "gmm_model.joblib")
        self.scaler = joblib.load(path / "preprocessing.joblib")
        if (
            self.meta["version"] != CONFIG["version"]
            or read_json(path / "feature_schema.json")["ordered_features"]
            != PROFILE_FEATURES
            or list(self.scaler.feature_names_in_) != PROFILE_FEATURES
            or self.model.n_components != len(self.mapping)
        ):
            raise ValueError("Incompatible profile feature schema or metadata")
        self.metrics = records(pd.read_csv(path / "metrics.csv"))
        self.start = date.fromisoformat(self.meta["fit_date"])
        rows = history.dropna(subset=PROFILE_FEATURES + ["nav_per_unit"])
        self.dates = sorted(
            {value.date() for value in rows.date if value.date() >= self.start}
        )
        self.get = lru_cache(maxsize=36)(self._snapshot)

    def _snapshot(self, observed):
        rows = snapshot(self.history, observed)
        labels, probabilities = assignments(self.model, self.scaler, rows)
        funds = []
        for (_, row), label, values in zip(rows.iterrows(), labels, probabilities):
            funds.append(
                {
                    "fund_id": row.fund_key,
                    "fund_name": row.fund_name,
                    "category": row.fund_category,
                    "manager": row.management_company,
                    "cluster_id": int(label),
                    "cluster_name": self.mapping[str(label)],
                    "membership": {
                        str(i): float(value) for i, value in enumerate(values)
                    },
                    "mean_return_pct": row.mean_6m,
                    "volatility_pp": row.volatility_6m,
                    "drawdown_pct": row.drawdown_6m,
                    "observation_date": observed,
                    "model_version": self.meta["version"],
                }
            )
        summaries = []
        for key, name in self.mapping.items():
            members = pd.DataFrame(
                [fund for fund in funds if str(fund["cluster_id"]) == key]
            )
            if members.empty:
                continue
            summaries.append(
                {
                    "cluster_id": int(key),
                    "name": name,
                    "size": len(members),
                    "median_volatility_pp": members.volatility_pp.median(),
                    "median_return_pct": members.mean_return_pct.median(),
                    "median_drawdown_pct": members.drawdown_pct.median(),
                    "categories": members.category.value_counts().to_dict(),
                    "managers": members.manager.value_counts().to_dict(),
                }
            )
        return {
            "observation_date": observed,
            "eligible_count": len(funds),
            "funds": funds,
            "clusters": summaries,
            "version": self.meta["version"],
            "eligibility": "Seven consecutive positive monthly NAV observations.",
        }

    def at(self, observed=None):
        if not self.dates or (observed is not None and observed not in self.dates):
            raise NotFound("No eligible behaviour snapshot on that date.")
        return self.get(observed or self.dates[-1])

    def fund(self, fund_id, observed=None):
        dates = [observed] if observed else reversed(self.dates)
        for day in dates:
            found = next(
                (row for row in self.at(day)["funds"] if row["fund_id"] == fund_id),
                None,
            )
            if found:
                return found
        raise NotFound("No eligible behaviour profile for this fund and date.")

    def peers(self, fund_id, observed=None):
        point = self.fund(fund_id, observed)
        day = point["observation_date"]
        result = self.at(day)
        profile = next(
            row
            for row in result["clusters"]
            if row["cluster_id"] == point["cluster_id"]
        )
        members = [
            row for row in result["funds"] if row["cluster_id"] == point["cluster_id"]
        ]
        rows = snapshot(self.history, day).set_index("fund_key")
        keys = [row["fund_id"] for row in members]
        values = self.scaler.transform(rows.loc[keys, PROFILE_FEATURES])
        distances = np.linalg.norm(values - values[keys.index(fund_id)], axis=1)
        ranked = sorted(
            (
                (float(distance), row["fund_id"], row)
                for row, distance in zip(members, distances)
                if row["fund_id"] != fund_id
            ),
            key=lambda item: item[:2],
        )
        return {
            "fund": point,
            "profile": profile,
            "peers": [
                {"fund": row, "distance": distance} for distance, _, row in ranked[:5]
            ],
        }


class VolatilityService:
    def __init__(self, frame, folder, cache_size):
        path = folder / "application"
        release = check(path)
        if release["source_manifest_sha256"] != digest(folder / "manifest.json"):
            raise ValueError("Selected models reference a different research release")
        self.meta = read_json(path / "metadata.json")
        sources = [*self.meta["historical_origins"], self.meta["release_origin"]]
        self.release_date = date.fromisoformat(self.meta["release_origin"])
        self.models = {
            date.fromisoformat(day): joblib.load(path / f"model-{day}.joblib")
            for day in sources
        }
        if (
            self.meta["version"] != CONFIG["version"] + "-expanded-lightgbm"
            or self.meta["features"] != EXPANDED
        ):
            raise ValueError("Unsupported volatility model version or feature ordering")
        if any(
            model.specification.name != self.meta["model"]
            or list(model.preprocessing.feature_names_in_) != EXPANDED
            for model in self.models.values()
        ):
            raise ValueError("Volatility artifact configuration mismatch")
        self.background = {
            date.fromisoformat(day): pd.read_csv(path / f"background-{day}.csv")
            for day in sources
        }
        if any(list(b.columns) != EXPANDED for b in self.background.values()):
            raise ValueError("Invalid explanation background schema")
        self.frame = frame
        self.history = {key: group for key, group in frame.groupby("fund_key")}
        current = frame.date.dt.date.eq(self.release_date)
        allowed = (
            frame.date.dt.date.isin(self.models)
            & frame.fund_category.eq(CATEGORY)
            & frame.inference_eligible
            & (current | frame.training_eligible)
        )
        self.rows = (
            frame.loc[allowed].set_index(["fund_key", "date"], drop=False).sort_index()
        )
        self.funds = [
            {
                "fund_id": key,
                "name": group.iloc[-1].fund_name,
                "dates": sorted(group.date.dt.date.tolist(), reverse=True),
            }
            for key, group in self.rows.groupby(level="fund_key")
        ]
        self.evaluation = next(
            row
            for row in self.meta["evaluation"]
            if row["date"] == "overall" and row["model"] == self.meta["model"]
        )
        self.importance = records(pd.read_csv(path / "importance.csv"))
        example = read_json(path / "example_explanation.json")
        self.example = self.decorate(example)
        self.predict = lru_cache(maxsize=512)(self._predict)
        self.cached_explain = lru_cache(maxsize=cache_size)(self._explain)
        self.explanation_lock = Lock()

    def dates(self, fund_id=None):
        if fund_id and fund_id not in self.history:
            raise NotFound("Unknown fund identifier.")
        return sorted(
            {
                day
                for entry in self.funds
                if fund_id is None or entry["fund_id"] == fund_id
                for day in entry["dates"]
            },
            reverse=True,
        )

    def row(self, fund_id, observed):
        dates = self.dates(fund_id)
        if not dates:
            raise InvalidRequest(
                "This fund is outside the eligible income-fund forecast population."
            )
        observed = observed or dates[0]
        if observed not in dates:
            raise InvalidRequest(
                "This date has no verified forecast for the selected fund."
            )
        row = self.rows.loc[[(fund_id, pd.Timestamp(observed))]]
        return observed, row

    def historical(self, fund_id, observed=None):
        if fund_id not in self.history:
            raise NotFound("Unknown fund identifier.")
        frame = self.history[fund_id]
        if observed is not None:
            frame = frame[frame.date.le(pd.Timestamp(observed))]
        return [
            {
                "date": row.date.date(),
                "volatility_pp": scalar(row.volatility_3m),
                "drawdown_pct": scalar(row.drawdown_6m),
            }
            for row in frame.itertuples()
        ]

    def _predict(self, fund_id, observed):
        observed, frame = self.row(fund_id, observed)
        row = frame.iloc[0]
        value = float(self.models[observed].predict(frame)[0])
        previous, ewma = float(row.volatility_3m), float(row.ewma_volatility)
        if not np.isfinite(value) or value < 0:
            raise ValueError("Invalid served volatility")
        delta, relative, direction, interpretation = difference_values(previous, value)
        month = pd.Timestamp(observed)
        reference = row.economic_reference_date
        return {
            "fund_id": fund_id,
            "fund_name": row.fund_name,
            "fund_category": row.fund_category,
            "observation_date": observed,
            "buffer_month": (month + pd.offsets.MonthEnd(1)).date(),
            "forecast_start": (month + pd.offsets.MonthEnd(2)).date(),
            "forecast_end": (month + pd.offsets.MonthEnd(4)).date(),
            "historical_volatility_pp": previous,
            "predicted_volatility_pp": value,
            "difference_pp": delta,
            "relative_change_pct": relative,
            "direction": direction,
            "ewma_volatility_pp": ewma,
            "ml_minus_ewma_pp": value - ewma,
            "model_version": self.meta["version"],
            "model_name": self.meta["name"],
            "historical_demonstration": observed != self.release_date,
            "evaluation": self.evaluation,
            "missing_features": row[EXPANDED].index[row[EXPANDED].isna()].tolist(),
            "economic_reference_date": reference.date()
            if pd.notna(reference)
            else None,
            "reconstructed_reference": pd.notna(reference)
            and reference == pd.Timestamp("2025-08-31"),
            "eligibility": "Open-ended income fund with three consecutive historical monthly returns.",
            "interpretation": interpretation,
            "history": self.historical(fund_id, observed),
        }

    def decorate(self, result):
        for item in result["contributions"]:
            item["label"] = FRIENDLY.get(
                item["feature"], item["feature"].replace("_", " ").capitalize()
            )
            item["feature_value"] = scalar(item["feature_value"])
        positive = [
            item for item in result["contributions"] if item["contribution_pp"] > 0
        ][:3]
        negative = [
            item for item in result["contributions"] if item["contribution_pp"] < 0
        ][:3]
        sentences = [
            f"{items[0]['label']} {verb} the forecast relative to the model's background."
            for items, verb in ((positive, "increased"), (negative, "reduced"))
            if items
        ]
        return {
            **result,
            "model_version": self.meta["version"],
            "contribution_units": "percentage points",
            "strongest_positive": positive,
            "strongest_negative": negative,
            "summary": " ".join(sentences)
            or "No measurable feature contribution for this observation.",
        }

    def _explain(self, fund_id, observed):
        observed, rows = self.row(fund_id, observed)
        names, values, predictions, error = explain(
            [self.models[observed]], [1.0], rows, self.background[observed]
        )
        if (
            abs(
                predictions[0]
                - self.predict(fund_id, observed)["predicted_volatility_pp"]
            )
            > 1e-6
        ):
            raise ValueError("Explanation and prediction disagree.")
        return self.decorate(
            {
                **local_records(rows.iloc[0], names, values, predictions, error),
                "fund_id": fund_id,
                "observation_date": observed,
            }
        )

    def explain(self, fund_id, observed):
        with self.explanation_lock:
            return self.cached_explain(fund_id, observed)

    def metrics(self):
        return {
            **self.meta,
            "importance": self.importance,
            "example_explanation": self.example,
        }
