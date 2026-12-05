from datetime import date

from pydantic import BaseModel


class MacroRecord(BaseModel):
    date: date
    ccpi_index: float | None
    ccpi_yoy_pct: float | None
    core_ccpi_index: float | None
    core_ccpi_yoy_pct: float | None
    tbill_91d_pct: float | None
    tbill_182d_pct: float | None
    tbill_364d_pct: float | None
    sdfr_pct: float | None
    slfr_pct: float | None
    usd_lkr_avg: float | None
    opr_pct: float | None
    policy_regime: float | None
    policy_proxy_pct: float | None
    ccpi_index_mom_pct: float | None
    core_ccpi_index_mom_pct: float | None
    usd_lkr_avg_mom_pct: float | None
    macro_source_pdf: str
    policy_source: str | None
    macro_reconstructed_later: bool
    inflation_yoy_derived: bool
    missing_fields: list[str]


class Benchmark(BaseModel):
    date: date
    benchmark: str
    reported_first_return_pct: float | None
    source_pdf: str
    source_page: float | None


class Market(BaseModel):
    macro: list[MacroRecord]
    benchmarks: list[Benchmark]
    notes: list[str]
