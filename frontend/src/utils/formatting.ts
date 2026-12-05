const formatter = new Intl.NumberFormat("en-LK", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
});
export const number = (value: number | null | undefined, digits = 2) =>
  value == null || !Number.isFinite(value)
    ? "—"
    : digits === 2
      ? formatter.format(value)
      : new Intl.NumberFormat("en-LK", {
          maximumFractionDigits: digits,
          minimumFractionDigits: digits,
        }).format(value);
export const change = (value: number | null | undefined) =>
  value == null || !Number.isFinite(value)
    ? "—"
    : (value > 0 ? "+" : "") + number(value) + "%";
export const money = (value: number | null | undefined, currency = "LKR") =>
  value == null || !Number.isFinite(value)
    ? "—"
    : currency + " " + number(value);
export const currency = (reported: string | null | undefined) =>
  reported?.replace(/_reported$/i, "") || "";
export const dateLabel = (value: string | null | undefined, short = false) =>
  value
    ? new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        ...(short
          ? { month: "short", year: "2-digit" }
          : { day: "numeric", month: "short", year: "numeric" }),
      }).format(new Date(value + "T00:00:00Z"))
    : "—";
export const label = (name: string) => {
  const known: Record<string, string> = {
    aspi_ytd_pct: "ASPI year-to-date change",
    sp_sl20_ytd_pct: "S&P Sri Lanka 20 year-to-date change",
    nav_per_unit: "NAV per unit",
    total_nav_reported: "Reported total NAV",
    ccpi_index: "CCPI index",
    ccpi_yoy_pct: "Headline inflation (YoY)",
    core_ccpi_index: "Core CCPI index",
    core_ccpi_yoy_pct: "Core inflation (YoY)",
    usd_lkr_avg: "USD/LKR monthly average",
    tbill_91d_pct: "91-day Treasury bill yield",
    tbill_182d_pct: "182-day Treasury bill yield",
    tbill_364d_pct: "364-day Treasury bill yield",
    sdfr_pct: "Standing Deposit Facility Rate",
    slfr_pct: "Standing Lending Facility Rate",
    opr_pct: "Overnight Policy Rate",
    policy_proxy_pct: "Monetary policy proxy",
    policy_regime: "Monetary policy regime",
  };
  const lag = /^nav_lag_(\d)m$/.exec(name),
    returns = /^return_(\d)m_pct$/.exec(name);
  if (lag)
    return (
      "NAV per unit " +
      lag[1] +
      (lag[1] === "1" ? " month earlier" : " months earlier")
    );
  if (returns) return returns[1] + "-month NAV change";
  return (
    known[name] ??
    name
      .replaceAll("_", " ")
      .replace(/\b(ccpi|usd|lkr|nav)\b/g, (word) => word.toUpperCase())
      .replace(/\bpct\b/g, "(%)")
      .replace(/\bmom\b/g, "MoM")
      .replace(/^./, (c) => c.toUpperCase())
  );
};
