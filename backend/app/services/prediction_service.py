from functools import lru_cache

import pandas as pd

from ..utils.dates import month_end
from .data_service import EVENT, LIMITATIONS, TARGET


class PredictionService:
    def __init__(self, data, model):
        self.data = data
        self.model = model
        self.cached = lru_cache(maxsize=512)(self._predict)

    def predict(self, fund_id, observed=None):
        row = self.data.observation(fund_id, observed)
        return self.cached(fund_id, row.iloc[0].date)

    def _predict(self, fund_id, observed):
        frame = self.data.observation(fund_id, observed)
        row = frame.iloc[0]
        regression, reg_outputs = self.model.evaluate(frame, "regression")
        classification, cls_outputs = self.model.evaluate(frame, "classification")
        threshold = self.model.metadata["threshold"]
        contributions = {}
        for task, outputs in (
            ("regression", reg_outputs),
            ("classification", cls_outputs),
        ):
            contributions[task] = [
                {
                    "model": name,
                    "weight": weight,
                    "output": float(outputs[name][0])
                    if outputs[name] is not None
                    else None,
                }
                for name, weight in self.model.components(task)
            ]
        return {
            "fund_id": fund_id,
            "fund_name": row.fund_name,
            "fund_category": row.fund_category,
            "observation_date": observed,
            "forecast_start_date": month_end(observed, 1),
            "forecast_end_date": month_end(observed, 2),
            "target_definition": TARGET,
            "regression_nav_change_pct": float(regression[0]),
            "classification_downside_score": float(classification[0]),
            "classification_decision_threshold": threshold,
            "predicted_downside_event": bool(classification[0] >= threshold),
            "downside_event_definition": EVENT,
            "components": contributions,
            "model_version": self.model.version,
            "missing_features": [
                name for name in self.model.features if pd.isna(row[name])
            ],
            "limitations": LIMITATIONS,
            "data_freshness": {
                "latest_dataset_observation_date": self.data.latest_date,
                "latest_eligible_fund_observation_date": self.data.observation(fund_id)
                .iloc[0]
                .date,
                "observation_after_training": observed > self.model.training_last,
                "training_last_observation_date": self.model.training_last,
                "historical_dataset": True,
            },
        }
