"""Explain the nonnegative, inverse-transformed ensemble on its served scale."""

import numpy as np
import pandas as pd
import shap

from .features import CONFIG
from .regression import ensemble_prediction

TOLERANCE = 1e-6


def explain(components, weights, rows, background, permutations=2):
    names = sorted(
        {name for member in components for name in member.specification.features}
    )
    combined = pd.concat([background[names], rows[names]], ignore_index=True)
    encoded, levels = {}, {}
    for name in names:
        codes, unique = pd.factorize(combined[name])
        encoded[name] = codes
        levels[name] = np.append(np.asarray(unique, dtype=object), np.nan)
    array = pd.DataFrame(encoded).to_numpy(dtype=float)
    n = len(background)
    if n == 0:
        raise ValueError("SHAP requires earlier training background rows.")

    def predict(values):
        decoded = {}
        for index, name in enumerate(names):
            recoded = levels[name][values[:, index].astype(int)]
            decoded[name] = (
                recoded if name == "management_company" else recoded.astype(float)
            )
        return ensemble_prediction(components, pd.DataFrame(decoded), weights)

    explainer = shap.PermutationExplainer(
        predict,
        shap.maskers.Independent(array[:n]),
        feature_names=names,
        seed=CONFIG["seed"],
    )
    values = explainer(
        array[n:], max_evals=permutations * (2 * len(names) + 1), silent=True
    )
    prediction = ensemble_prediction(components, rows, weights)
    error = np.abs(values.base_values + values.values.sum(axis=1) - prediction)
    if not (np.isfinite(error).all() and error.max() <= TOLERANCE):
        raise ValueError("Volatility SHAP failed output reconstruction.")
    return names, values, prediction, error


def local_records(row, names, values, prediction, error, index=0):
    contributions = {
        name: float(value) for name, value in zip(names, values.values[index])
    }
    entries = []
    for name in sorted(names, key=lambda column: -abs(contributions[column])):
        observed = row[name]
        value = contributions[name]
        entries.append(
            {
                "feature": name,
                "label": name.replace("_", " "),
                "feature_value": None if pd.isna(observed) else observed,
                "contribution_pp": value,
                "direction": "increased"
                if value > 0
                else "reduced"
                if value < 0
                else "unchanged",
            }
        )
    return {
        "prediction_pp": float(prediction[index]),
        "expected_value_pp": float(values.base_values[index]),
        "reconstruction_error": float(error[index]),
        "tolerance": TOLERANCE,
        "contributions": entries,
    }
