import numpy as np
import pandas as pd


def scalar(value):
    if pd.isna(value):
        return None
    if isinstance(value, np.generic):
        value = value.item()
    if isinstance(value, float) and not np.isfinite(value):
        return None
    return value


def records(frame):
    return [
        {key: scalar(value) for key, value in row.items()}
        for row in frame.to_dict(orient="records")
    ]
