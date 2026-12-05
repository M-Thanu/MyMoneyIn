import hashlib
import json
from datetime import date

import joblib
import numpy as np
import pandas as pd

from ..utils.validation import FEATURES, features_from, require_columns

TASKS = {"regression": "reg", "classification": "cls"}


def fingerprint(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def metadata_from(path):
    metadata = json.loads(path.read_text(encoding="utf-8"))
    names = metadata["features"]
    if len(names) != len(FEATURES) or set(names) != set(FEATURES):
        raise ValueError("Invalid feature allowlist in model metadata")
    for task in TASKS:
        first, second, weight = metadata[task]
        if not all(isinstance(name, str) and name for name in (first, second)):
            raise ValueError(f"Invalid model names for {task}")
        if first == second or not 0 <= weight <= 1:
            raise ValueError(f"Invalid ensemble definition for {task}")
    if not 0 <= metadata["threshold"] <= 1:
        raise ValueError("Invalid classification threshold")
    training_last = date.fromisoformat(metadata["training_last"].split()[0])
    test_start = date.fromisoformat(metadata["test_start"].split()[0])
    if training_last >= test_start:
        raise ValueError("Invalid chronological split")
    return metadata


def positive_index(estimator):
    classes = np.asarray(estimator.classes_)
    matches = np.flatnonzero(classes == 1)
    if len(matches) != 1:
        raise ValueError("Expected one positive class with label 1")
    return int(matches[0])


class ModelService:
    def __init__(self, directory):
        self.metadata = metadata_from(directory / "metadata.json")
        self.features = self.metadata["features"]
        self.training_last = date.fromisoformat(
            self.metadata["training_last"].split()[0]
        )
        self.test_start = date.fromisoformat(self.metadata["test_start"].split()[0])
        self.metrics = pd.read_csv(directory / "metrics.csv")
        require_columns(
            self.metrics,
            ("task", "model", "MAE", "RMSE", "R2", "F1", "ROC_AUC", "Brier"),
        )
        path = directory / "models.joblib"
        self.hashes = {
            name: fingerprint(directory / name)
            for name in (
                "models.joblib",
                "metadata.json",
                "metrics.csv",
                "requirements.txt",
            )
        }
        version_input = self.hashes[path.name] + self.hashes["metadata.json"]
        self.version = hashlib.sha256(version_input.encode()).hexdigest()[:16]
        # Only this operator-configured local artifact is deserialized.
        self.models = joblib.load(path)
        self.class_indices = {}
        for task, prefix in TASKS.items():
            for name, _ in self.components(task):
                estimator = self.models[prefix, name]
                if list(estimator.feature_names_in_) != self.features:
                    raise ValueError(f"Fitted feature ordering mismatch for {name}")
                if task == "classification":
                    self.class_indices[name] = positive_index(estimator)

    def components(self, task):
        first, second, weight = self.metadata[task]
        return ((first, float(weight)), (second, 1.0 - float(weight)))

    def evaluate(self, frame, task):
        frame = features_from(frame, self.features)
        total = np.zeros(len(frame))
        outputs = {}
        for name, weight in self.components(task):
            if not weight:
                outputs[name] = None
                continue
            estimator = self.models[TASKS[task], name]
            if task == "regression":
                values = np.asarray(estimator.predict(frame), dtype=float)
            else:
                values = estimator.predict_proba(frame)[:, self.class_indices[name]]
            if not np.isfinite(values).all():
                raise ValueError("Model returned non-finite values")
            total += weight * values
            outputs[name] = values
        return total, outputs
