from datetime import date

import numpy as np
import pandas as pd

from ..utils.serialization import records
from ..utils.validation import (
    FEATURES,
    MONTHLY_MACRO,
    features_from,
    numeric,
    require_columns,
)

FUND_NUMERIC = (
    "nav_per_unit",
    "total_nav_reported",
    "unit_holders",
    "return_1m_pct",
    "return_3m_pct",
    "return_6m_pct",
)
PUBLIC = (
    "fund_id",
    "fund_name",
    "fund_category",
    "management_company",
    "date",
    *FUND_NUMERIC,
    "currency",
    "source_pdf",
    "source_page",
)
TARGET = "Percentage change in month-end NAV per unit from t+1 to t+2, using month t observations."
EVENT = "The forecast-period NAV per unit change is less than or equal to -2%."
LIMITATIONS = [
    "Experimental research on NAV per unit. Dividend-adjusted total returns may differ.",
    "Original publication dates, possible revisions, and dividend adjustments are unverified.",
    "Historical records do not verify that a fund is currently active.",
    "The downside score has no verified probability calibration.",
    "The regression test R-squared is negative and reliability is limited.",
]


class NotFound(Exception):
    pass


class InvalidRequest(Exception):
    pass


def read_monthly(path, keys, required=()):
    frame = pd.read_csv(path, encoding="utf-8-sig")
    require_columns(frame, (*keys, *required))
    dates = pd.to_datetime(frame["date"], format="%Y-%m-%d", errors="raise")
    if frame.empty or dates.isna().any() or not dates.dt.is_month_end.all():
        raise ValueError(f"Invalid month-end observations in {path.name}")
    frame["date"] = dates.dt.date
    if frame[list(keys)].isna().any().any() or frame.duplicated(list(keys)).any():
        raise ValueError(f"Missing or duplicate observation identifiers in {path.name}")
    return frame.sort_values(list(keys)).reset_index(drop=True)


def select_dates(frame, start=None, end=None):
    if start and end and start > end:
        raise InvalidRequest("start_date must be on or before end_date")
    if start:
        frame = frame[frame.date >= start]
    if end:
        frame = frame[frame.date <= end]
    return frame


class DataService:
    def __init__(self, directory):
        processed = directory / "processed"
        panel = read_monthly(
            processed / "integrated_fund_panel.csv",
            ("date", "fund_key"),
            (
                *FEATURES,
                "fund_name",
                "currency",
                "source_pdf",
                "source_page",
                "macro_reconstructed_later",
            ),
        )
        self.dimensions = {"rows": len(panel), "columns": len(panel.columns)}
        safe_columns = list(
            dict.fromkeys((*FEATURES, *PUBLIC, "macro_reconstructed_later"))
        )
        panel = panel.rename(columns={"fund_key": "fund_id"})[safe_columns].copy()
        panel[list(FEATURES)] = features_from(panel, FEATURES)
        numeric(panel, ("source_page", "macro_reconstructed_later"))
        if not panel.macro_reconstructed_later.isin([0, 1]).all():
            raise ValueError("Invalid macro reconstruction flags")
        if panel[["fund_name", "source_pdf", "source_page"]].isna().any().any():
            raise ValueError("Missing fund identity or source metadata")
        self.panel = panel
        self.latest = panel.drop_duplicates("fund_id", keep="last")
        self.groups = dict(tuple(panel.groupby("fund_id", sort=False)))
        self.eligible = panel[
            (panel.macro_reconstructed_later == 0) & panel.nav_per_unit.gt(0)
        ].copy()
        self.eligible.loc[
            self.eligible.date == date(2025, 9, 30), list(MONTHLY_MACRO)
        ] = np.nan
        self.eligible_groups = dict(tuple(self.eligible.groupby("fund_id", sort=False)))
        self.first_date = panel.date.min()
        self.latest_date = panel.date.max()
        self.sources = read_monthly(
            directory / "documentation" / "source_manifest.csv",
            ("date",),
            ("source_pdf", "source_url"),
        )
        if self.sources[["source_pdf", "source_url"]].isna().any().any():
            raise ValueError("Missing report source references")
        if not set(panel.date).issubset(self.sources.date):
            raise ValueError("Missing source manifest months")
        self.training_table = read_monthly(
            directory / "research" / "training_table.csv",
            ("date", "fund_key"),
            ("target_end_date", "risk_label_2pct", *FEATURES),
        )
        if not set(self.training_table.date).issubset(panel.date):
            raise ValueError(
                "Historical training dates are missing from the fund panel"
            )
        affected = self.training_table.date == date(2025, 9, 30)
        if self.training_table.loc[affected, list(MONTHLY_MACRO)].notna().any().any():
            raise ValueError(
                "Historical training table contains affected September macro changes"
            )
        self.test_end = self.training_table.date.max()
        self.directory = directory

    def group(self, fund_id):
        if fund_id not in self.groups:
            raise NotFound("Unknown fund")
        return self.groups[fund_id]

    def observation(self, fund_id, observed=None):
        self.group(fund_id)
        group = self.eligible_groups.get(fund_id, self.eligible.iloc[:0])
        if observed is not None:
            group = group[group.date == observed]
        if group.empty:
            raise NotFound(
                "No eligible prediction observation for the requested fund and date"
            )
        return group.tail(1)

    def fund_records(self, frame):
        result = records(frame.loc[:, list(PUBLIC)])
        for row in result:
            row["missing_fields"] = [name for name in FUND_NUMERIC if row[name] is None]
            row["active_status_verified"] = False
        return result

    def coverage(self):
        return {
            "fund_count": len(self.latest),
            "category_count": self.panel.fund_category.nunique(),
            "manager_count": self.panel.management_company.nunique(),
            "first_observation_date": self.first_date,
            "latest_observation_date": self.latest_date,
            "observation_months": self.panel.date.nunique(),
        }
