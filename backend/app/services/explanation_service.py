import logging
from functools import lru_cache
from threading import Lock

import numpy as np
import pandas as pd

from ..utils.dates import month_end
from ..utils.serialization import scalar
from ..utils.validation import CATEGORICAL, features_from, numeric

LOGGER = logging.getLogger(__name__)


class ExplanationService:
    def __init__(self, data, model, cache_size):
        self.data = data
        self.model = model
        training = data.training_table.copy()
        ends = pd.to_datetime(
            training.target_end_date, format="%Y-%m-%d", errors="raise"
        ).dt.date
        expected_ends = training.date.map(lambda observed: month_end(observed, 2))
        if ends.isna().any() or not ends.eq(expected_ends).all():
            raise ValueError("Historical labels use invalid forecast horizons")
        training = training[ends < model.test_start]
        excluded = set(
            data.panel.loc[data.panel.macro_reconstructed_later == 1, "date"]
        )
        if (
            training.empty
            or training.date.max() != model.training_last
            or excluded.intersection(training.date)
        ):
            raise ValueError(
                "Explanation background does not match the historical training split"
            )
        numeric(training, ("risk_label_2pct",))
        if not training.risk_label_2pct.isin([0, 1]).all():
            raise ValueError("Invalid historical downside labels")
        self.training_dates = training.date
        self.training_rows = len(training)
        self.training = features_from(training, model.features)
        self.lock = Lock()
        self.cached = lru_cache(maxsize=cache_size)(self._explain)

    def explain(self, fund_id, observed, task):
        row = self.data.observation(fund_id, observed)
        with self.lock:
            return self.cached(fund_id, row.iloc[0].date, task)

    def _explain(self, fund_id, observed, task):
        names = self.model.features
        row = features_from(self.data.observation(fund_id, observed), names)
        unit = "percentage_points" if task == "regression" else "classification_score"
        background = self.training.loc[self.training_dates < observed]
        response = {
            "fund_id": fund_id,
            "observation_date": observed,
            "task": task,
            "units": unit,
            "status": "unavailable",
            "contributions": [],
            "base_value": None,
            "prediction": None,
            "additivity_error": None,
            "background_rows": 0,
            "model_version": self.model.version,
            "method": "Local permutation SHAP using the fitted, weighted prediction function.",
            "limitations": [
                "Local associations depend on the background sample and do not imply causality."
            ],
        }
        if background.empty:
            response["reason"] = (
                "No training observations precede the requested observation."
            )
            return response

        try:
            import shap

            background = background.sample(min(30, len(background)), random_state=42)
            combined = pd.concat([background, row], ignore_index=True)
            encoded = np.empty((len(combined), len(names)), dtype=float)
            levels = {}
            # Factorize each column so the masker preserves exact values, missingness, and
            # previously unseen categories without using a magic numeric sentinel.
            for index, name in enumerate(names):
                codes, unique = pd.factorize(combined[name])
                encoded[:, index] = codes
                levels[name] = np.append(np.asarray(unique, dtype=object), np.nan)

            def predict(values):
                decoded = {}
                for index, name in enumerate(names):
                    array = levels[name][values[:, index].astype(int)]
                    decoded[name] = (
                        array if name in CATEGORICAL else array.astype(float)
                    )
                return self.model.evaluate(pd.DataFrame(decoded, columns=names), task)[
                    0
                ]

            masker = shap.maskers.Independent(encoded[:-1])
            explainer = shap.PermutationExplainer(
                predict, masker, seed=42, feature_names=names
            )
            result = explainer(
                encoded[-1:], max_evals=3 * (2 * len(names) + 1), silent=True
            )
            prediction = float(self.model.evaluate(row, task)[0][0])
            base = float(result.base_values[0])
            values = result.values[0]
            error = abs(base + float(values.sum()) - prediction)
            if not np.isfinite(error) or error > 1e-6:
                raise ValueError("Explanation failed the additivity check")
            order = np.argsort(-np.abs(values), kind="stable")
            response.update(
                status="available",
                base_value=base,
                prediction=prediction,
                additivity_error=error,
                background_rows=len(background),
                contributions=[
                    {
                        "feature": names[i],
                        "observed_value": scalar(row.iloc[0][names[i]]),
                        "contribution": float(values[i]),
                        "units": unit,
                        "direction": "increase"
                        if values[i] > 0
                        else "decrease"
                        if values[i] < 0
                        else "neutral",
                    }
                    for i in order
                ],
            )
        except Exception:
            LOGGER.exception("local_explanation_failed", extra={"task": task})
            response["reason"] = "The model explanation could not be verified."
        return response
