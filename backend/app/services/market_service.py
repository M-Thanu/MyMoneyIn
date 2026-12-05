from ..utils.serialization import records
from ..utils.validation import MONTHLY_MACRO, numeric
from .data_service import read_monthly, select_dates

MACRO_VALUES = (
    "ccpi_index",
    "ccpi_yoy_pct",
    "core_ccpi_index",
    "core_ccpi_yoy_pct",
    "tbill_91d_pct",
    "tbill_182d_pct",
    "tbill_364d_pct",
    "sdfr_pct",
    "slfr_pct",
    "usd_lkr_avg",
    "opr_pct",
    "policy_regime",
    "policy_proxy_pct",
    *MONTHLY_MACRO,
)
NOTES = [
    "Historical observations from source publications. This service uses no live feed.",
    "The policy proxy uses the corridor midpoint before the OPR regime and OPR afterward.",
    "The policy proxy has two regimes and differs from a continuous official OPR series.",
    "August 2025 includes retrospectively reconstructed data. September monthly changes depend on it.",
]


class MarketService:
    def __init__(self, directory):
        processed = directory / "processed"
        macro = read_monthly(
            processed / "macroeconomic_indicators.csv",
            ("date",),
            (
                *MACRO_VALUES,
                "macro_source_pdf",
                "policy_source",
                "macro_reconstructed_later",
                "inflation_yoy_derived",
            ),
        )
        self.macro = macro[
            [
                "date",
                *MACRO_VALUES,
                "macro_source_pdf",
                "policy_source",
                "macro_reconstructed_later",
                "inflation_yoy_derived",
            ]
        ].copy()
        numeric(
            self.macro,
            (*MACRO_VALUES, "macro_reconstructed_later", "inflation_yoy_derived"),
        )
        if not self.macro.macro_reconstructed_later.isin([0, 1]).all():
            raise ValueError("Invalid macro reconstruction flags")
        if self.macro.macro_source_pdf.isna().any():
            raise ValueError("Missing macro report source references")
        fields = ("reported_first_return_pct", "source_pdf", "source_page")
        self.benchmarks = read_monthly(
            processed / "market_benchmarks.csv", ("date", "benchmark"), fields
        )[["date", "benchmark", *fields]]
        numeric(self.benchmarks, ("reported_first_return_pct", "source_page"))

    def bundle(self, start=None, end=None, *, latest=False):
        macro = select_dates(self.macro, start, end)
        benchmarks = select_dates(self.benchmarks, start, end)
        if latest:
            macro = macro.tail(1)
            benchmarks = benchmarks.drop_duplicates("benchmark", keep="last")
        observations = records(macro)
        for row in observations:
            row["missing_fields"] = [name for name in MACRO_VALUES if row[name] is None]
        return {
            "macro": observations,
            "benchmarks": records(benchmarks),
            "notes": NOTES,
        }
