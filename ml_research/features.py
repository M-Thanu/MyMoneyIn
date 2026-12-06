"""Calendar-aligned features for the independent research tasks."""

import json
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads(Path(__file__).with_name("config.json").read_text(encoding="utf-8"))
KEY = ["fund_key", "date"]
CATEGORY = CONFIG["income_category"]
MACRO = [
    "ccpi_yoy_pct",
    "core_ccpi_yoy_pct",
    "tbill_91d_pct",
    "tbill_182d_pct",
    "tbill_364d_pct",
    "policy_proxy_pct",
    "usd_lkr_avg",
]
ORIGINAL = [
    "management_company",
    "total_nav_reported",
    "nav_per_unit",
    "unit_holders",
    "nav_lag_1m",
    "nav_lag_3m",
    "nav_lag_6m",
    "return_1m",
    "return_3m",
    "return_6m",
    "aspi_ytd_pct",
    "sp_sl20_ytd_pct",
    *MACRO,
]
EXPANDED = ORIGINAL + [
    "return_lag_1m",
    "return_lag_3m",
    "return_lag_6m",
    "mean_3m",
    "median_3m",
    "mean_6m",
    "median_6m",
    "volatility_3m",
    "volatility_6m",
    "volatility_12m",
    "ewma_volatility",
    "abs_mean_3m",
    "rms_3m",
    "abs_max_3m",
    "negative_rate_6m",
    "return_iqr_6m",
    "drawdown_3m",
    "drawdown_6m",
    "momentum_3m",
    "category_relative_3m",
    "fund_size_growth_3m",
    "holder_growth_3m",
    "yield_spread",
    "inflation_change",
    "policy_change",
    "usd_lkr_change",
]
PROFILE_FEATURES = ["mean_6m", "volatility_6m", "drawdown_6m"]


def read_monthly(path, keys, required):
    frame = pd.read_csv(path)
    absent = set(keys + required).difference(frame.columns)
    if absent:
        raise ValueError(f"Missing required fields: {sorted(absent)}")
    frame["date"] = pd.to_datetime(frame.date, format="%Y-%m-%d", errors="raise")
    if not frame.date.dt.is_month_end.all() or frame[keys].isna().any().any():
        raise ValueError(
            "Every observation requires complete keys and a month-end date."
        )
    if "fund_key" in keys:
        frame["fund_key"] = (
            frame.fund_key.str.strip()
            .str.lower()
            .str.replace(r"[^a-z0-9$]+", "", regex=True)
        )
        if frame.fund_key.eq("").any():
            raise ValueError("Blank normalized fund key.")
    if frame.duplicated(keys).any():
        raise ValueError("Duplicate normalized observation key.")
    return frame.sort_values(keys).reset_index(drop=True)


def load_panel(data_dir=ROOT / "data"):
    return read_monthly(
        Path(data_dir) / "processed/integrated_fund_panel.csv",
        KEY,
        [
            "fund_category",
            "management_company",
            "nav_per_unit",
            "total_nav_reported",
            "unit_holders",
            "macro_reconstructed_later",
            "source_pdf",
            "source_page",
        ],
    )


def _history(draw):
    return 100 * (draw / draw.cummax() - 1).min()


def historical_features(panel):
    pieces = []
    for fund, original in panel.groupby("fund_key", sort=True):
        seen = original.set_index("date").sort_index()
        grid = seen.reindex(
            pd.date_range(seen.index.min(), seen.index.max(), freq="ME")
        )
        nav = pd.to_numeric(grid.nav_per_unit, errors="raise")
        nav = nav.where(nav.gt(0) & np.isfinite(nav))
        grid["nav_per_unit"] = nav
        returns = 100 * (nav / nav.shift(1) - 1)
        grid["return_1m"] = returns
        for lag in (1, 3, 6):
            grid[f"nav_lag_{lag}m"] = nav.shift(lag)
            grid[f"return_lag_{lag}m"] = returns.shift(lag)
            if lag > 1:
                grid[f"return_{lag}m"] = 100 * (nav / nav.shift(lag) - 1)
        for window in (3, 6, 12):
            rolling = returns.rolling(window, min_periods=window)
            grid[f"volatility_{window}m"] = rolling.std(ddof=1)
            if window != 12:
                grid[f"mean_{window}m"] = rolling.mean()
                grid[f"median_{window}m"] = rolling.median()
                grid[f"drawdown_{window}m"] = nav.rolling(window + 1).apply(
                    _history, raw=False
                )
        # Restart the EWMA after a missing return, rather than bridging the gap.
        grid["ewma_volatility"] = returns.groupby(returns.isna().cumsum()).transform(
            lambda series: series.ewm(span=6, min_periods=3, adjust=False).std(
                bias=False
            )
        )
        grid["abs_mean_3m"] = returns.abs().rolling(3).mean()
        grid["rms_3m"] = returns.pow(2).rolling(3).mean().pow(0.5)
        grid["abs_max_3m"] = returns.abs().rolling(3).max()
        grid["negative_rate_6m"] = (
            returns.lt(0).where(returns.notna()).rolling(6).mean()
        )
        grid["return_iqr_6m"] = returns.rolling(6).quantile(0.75) - returns.rolling(
            6
        ).quantile(0.25)
        grid["momentum_3m"] = grid.return_3m - grid.return_3m.shift(3)
        for source, name in (
            ("total_nav_reported", "fund_size_growth_3m"),
            ("unit_holders", "holder_growth_3m"),
        ):
            value = grid[source].where(grid[source].gt(0))
            grid[name] = 100 * (value / value.shift(3) - 1)
        if {"net_flow", "currency"}.issubset(grid.columns):
            prior_nav = grid.total_nav_reported.shift(1)
            same_currency = grid.currency.eq(grid.currency.shift(1))
            valid = same_currency & grid.currency.eq("LKR_reported") & prior_nav.gt(0)
            grid["net_flow_ratio_pct"] = (100 * grid.net_flow / prior_nav).where(valid)
        future = pd.concat([nav.shift(-offset) for offset in (1, 2, 3, 4)], axis=1)
        future.columns = ["nav_t1", "nav_t2", "nav_t3", "nav_t4"]
        moves = pd.concat(
            [
                100 * (future.iloc[:, idx] / future.iloc[:, idx - 1] - 1)
                for idx in (1, 2, 3)
            ],
            axis=1,
        )
        grid["target_volatility"] = moves.std(axis=1, ddof=1, skipna=False)
        grid["target_end"] = grid.index + pd.offsets.MonthEnd(4)
        grid["target_available"] = grid.target_end + pd.offsets.MonthEnd(
            CONFIG["target_delay_months"]
        )
        result = grid.loc[seen.index].rename_axis("date").reset_index()
        result["fund_key"] = fund
        pieces.append(result)
    frame = pd.concat(pieces, ignore_index=True)
    frame["fund_category"] = (
        frame.fund_category.str.replace(r"\s+", " ", regex=True).str.strip().str.upper()
    )
    peers = frame.groupby(["date", "fund_category"]).return_3m.transform("median")
    frame["category_relative_3m"] = frame.return_3m - peers
    return frame.sort_values(KEY).reset_index(drop=True)


def attach_economics(frame, data_dir):
    paths = Path(data_dir) / "processed"
    macro = read_monthly(
        paths / "macroeconomic_indicators.csv",
        ["date"],
        [*MACRO, "macro_reconstructed_later"],
    )
    clean = macro.set_index("date")[MACRO].copy()
    clean.loc[macro.loc[macro.macro_reconstructed_later.ne(0), "date"]] = np.nan
    clean = clean.reindex(
        pd.date_range(clean.index.min(), clean.index.max(), freq="ME")
    )
    clean["yield_spread"] = clean.tbill_364d_pct - clean.tbill_91d_pct
    clean["inflation_change"] = clean.ccpi_yoy_pct.diff()
    clean["policy_change"] = clean.policy_proxy_pct.diff()
    clean["usd_lkr_change"] = 100 * (clean.usd_lkr_avg / clean.usd_lkr_avg.shift() - 1)
    bench = read_monthly(
        paths / "market_benchmarks.csv",
        ["date", "benchmark"],
        ["reported_first_return_pct"],
    )
    benchmarks = bench.pivot(
        index="date", columns="benchmark", values="reported_first_return_pct"
    )
    benchmarks = benchmarks.rename(
        columns={
            "CSE All Share Index": "aspi_ytd_pct",
            "S & P Sri Lanka 20": "sp_sl20_ytd_pct",
        }
    )[["aspi_ytd_pct", "sp_sl20_ytd_pct"]]
    clean = clean.join(benchmarks)
    clean["economic_reference_date"] = clean.index
    clean.index = clean.index + pd.offsets.MonthEnd(CONFIG["macro_delay_months"])
    frame = frame.drop(columns=clean.columns.intersection(frame.columns))
    return frame.merge(
        clean.rename_axis("date").reset_index(),
        on="date",
        how="left",
        validate="many_to_one",
    )


def prepare(data_dir=ROOT / "data"):
    panel = load_panel(data_dir)
    history = historical_features(panel)
    regression = attach_economics(history, data_dir)
    regression["inference_eligible"] = (
        regression.nav_per_unit.notna()
        & regression.volatility_3m.notna()
        & regression.ewma_volatility.notna()
    )
    regression["training_eligible"] = (
        regression.inference_eligible & regression.target_volatility.notna()
    )
    quality = {
        "rows": len(panel),
        "funds": panel.fund_key.nunique(),
        "months": panel.date.nunique(),
        "categories": panel.fund_category.nunique(),
        "managers": panel.management_company.nunique(),
        "start": str(panel.date.min().date()),
        "end": str(panel.date.max().date()),
        "duplicate_keys": int(panel.duplicated(KEY).sum()),
        "missing_months": [
            str(d.date())
            for d in pd.date_range(
                panel.date.min(), panel.date.max(), freq="ME"
            ).difference(panel.date)
        ],
        "missing_values": panel.isna().sum().to_dict(),
        "invalid_nav_rows": int(history.nav_per_unit.isna().sum()),
        "reconstructed_panel_rows": int(panel.macro_reconstructed_later.ne(0).sum()),
        "abnormal_abs_monthly_return_over_20_pct": int(
            history.return_1m.abs().gt(20).sum()
        ),
        "income_rows": int(regression.fund_category.eq(CATEGORY).sum()),
        "funds_last_seen_before_panel_end": int(
            panel.groupby("fund_key").date.max().lt(panel.date.max()).sum()
        ),
        "income_inference_rows": int(
            (
                regression.inference_eligible & regression.fund_category.eq(CATEGORY)
            ).sum()
        ),
        "income_labelled_rows": int(
            (regression.training_eligible & regression.fund_category.eq(CATEGORY)).sum()
        ),
        "all_labelled_rows": int(regression.training_eligible.sum()),
        "macro_values_present_by_origin": regression.groupby("date")[MACRO]
        .count()
        .rename_axis("origin")
        .to_dict("index"),
    }
    return panel, history, regression, quality
