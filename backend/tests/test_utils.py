from datetime import date

import numpy as np
import pandas as pd
import pytest

from app.utils.dates import month_end
from app.utils.serialization import scalar
from app.utils.validation import FEATURES, features_from


def test_feature_order_and_missing_values():
    values = {feature: [np.nan] for feature in reversed(FEATURES)}
    values["future_nav_1m"] = [100]
    frame = features_from(pd.DataFrame(values), FEATURES)
    assert tuple(frame.columns) == FEATURES
    assert frame.isna().all().all()
    with pytest.raises(ValueError, match="nav_per_unit"):
        features_from(frame.drop(columns="nav_per_unit"), FEATURES)
    assert scalar(np.float64(np.inf)) is None
    assert scalar(np.int64(4)) == 4
    assert month_end(date(2023, 12, 31), 2) == date(2024, 2, 29)
