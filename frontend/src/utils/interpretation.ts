import { monthSeries } from "./dates";
import { number } from "./formatting";
import type { Schema } from "../types";

const tolerance = 0.005;
type Point = { date: string; nav_per_unit: number | null | undefined };
export function historical(rows: Point[]) {
  const series = monthSeries(rows);
  let previous: number | null = null;
  let peak = 0;
  let drawdown = 0;
  const values: number[] = [];
  const chart = series.map(({ date, row }) => {
    const candidate = row?.nav_per_unit;
    const nav =
      candidate != null && Number.isFinite(candidate) && candidate > 0
        ? candidate
        : null;
    const change =
      nav !== null && previous !== null ? 100 * (nav / previous - 1) : null;
    if (change !== null) values.push(change);
    if (nav !== null) {
      peak = Math.max(peak, nav);
      drawdown = Math.min(drawdown, (nav / peak - 1) * 100);
    }
    previous = nav;
    return { date, nav, change };
  });
  const observed = chart.filter((row) => row.nav !== null);
  const first = observed[0],
    last = observed.at(-1);
  const total =
    observed.length >= 2 ? 100 * (last!.nav! / first.nav! - 1) : null;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const volatility =
    values.length >= 2
      ? Math.sqrt(
          values.reduce((sum, x) => sum + (x - mean) ** 2, 0) /
            (values.length - 1),
        )
      : null;
  return {
    chart,
    first: first?.date,
    last: last?.date,
    total,
    volatility,
    drawdown: observed.length >= 2 ? drawdown : null,
    up: values.filter((n) => n > 0).length,
    down: values.filter((n) => n < 0).length,
    flat: values.filter((n) => n === 0).length,
    best: values.length ? Math.max(...values) : null,
    worst: values.length ? Math.min(...values) : null,
    missing: chart.length - observed.length,
  };
}
export type Historical = ReturnType<typeof historical>;
export function historyText(
  h: Historical,
  reference?: { volatility: number; label: string },
) {
  if (h.total === null || h.volatility === null)
    return "There is not enough continuous historical information to describe this fund's behaviour reliably.";
  const mixed = h.up > 0 && h.down > 0;
  const negligible = Math.abs(h.total) < tolerance;
  const months = h.up + h.down + h.flat;
  let summary: string;
  if (negligible)
    summary = mixed
      ? "The fund's unit value moved both up and down, with little overall change."
      : "The fund's unit value changed little overall during the selected period.";
  else if (h.total > 0)
    summary =
      h.down > 0
        ? "The fund recorded an overall increase in unit value, with temporary declines along the way."
        : h.up > months / 2
          ? "The fund's unit value generally increased, with gains in most observed months."
          : "The fund's unit value increased overall, with some observed months unchanged.";
  else
    summary =
      h.up > 0
        ? "The fund experienced an overall decline in unit value, despite some monthly increases."
        : h.down > months / 2
          ? "The fund's unit value generally declined, with decreases in most observed months."
          : "The fund's unit value declined overall, with some observed months unchanged.";
  if (reference) {
    const direction = variabilityDirection(reference.volatility, h.volatility);
    summary +=
      direction === "similar"
        ? " Monthly changes were about as variable as " + reference.label + "."
        : " Monthly changes varied " +
          (direction === "increase" ? "more" : "less") +
          " than " +
          reference.label +
          ".";
  }
  if (h.drawdown !== null && h.drawdown < -tolerance)
    summary +=
      " The largest observed fall from a prior peak was " +
      number(-h.drawdown, 2) +
      "%.";
  if (h.missing) summary += " Some monthly observations are missing.";
  return summary;
}
export function drawdownText(value: number | null) {
  return value === null
    ? "There are too few observations to measure peak-to-trough movement."
    : value === 0
      ? "The reported unit values show no decline from a previously observed peak."
      : "The unit value fell by up to " +
        number(-value, 2) +
        "% from a previously observed peak.";
}
export function volatilityText(value: number | null, reference?: number) {
  if (value === null)
    return "At least two consecutive monthly changes are needed to estimate their variability.";
  if (reference === undefined)
    return "This measures the spread of monthly changes around their average. A fund can decline month after month and still have small variability.";
  const direction = variabilityDirection(reference, value);
  return direction === "similar"
    ? "Monthly changes varied by roughly the same amount as the comparison group’s median."
    : "Monthly changes varied " +
        (direction === "increase" ? "more" : "less") +
        " than at the comparison group’s median.";
}
export function variabilityDirection(historical: number, estimate: number) {
  const delta = estimate - historical;
  return Math.abs(delta) < tolerance
    ? "similar"
    : delta > 0
      ? "increase"
      : "decrease";
}
const directions = {
  increase: "greater variability",
  decrease: "more consistent monthly changes",
  similar: "similar monthly variability",
};
export function forecastText(result: Schema["Forecast"]) {
  const relative = result.relative_change_pct;
  const direction = result.direction;
  if (direction === "similar")
    return "The model estimates a broadly similar level of monthly variability to the recent historical period.";
  const estimate =
    direction === "increase"
      ? "The model expects monthly value changes to differ more substantially from one another during the forecast window."
      : "The model expects monthly value changes to become more consistent during the forecast window.";
  return relative === null
    ? estimate
    : estimate +
        " Estimated variability is about " +
        number(Math.abs(relative), 1) +
        "% " +
        (direction === "increase" ? "higher" : "lower") +
        " than in the recent three months.";
}
export function methodsText(result: Schema["Forecast"]) {
  const ml = result.direction;
  const ewma = variabilityDirection(
    result.historical_volatility_pp,
    result.ewma_volatility_pp,
  );
  return ml === ewma
    ? "Both methods estimate " +
        directions[ml] +
        " compared with recent history. The estimates can differ in size."
    : "LightGBM estimates " +
        directions[ml] +
        ", while the statistical reference estimates " +
        directions[ewma] +
        ". The direction of change is less clear.";
}
export const marketKeys: Record<string, string> = {
  aspi_ytd_pct: "CSE All Share Index",
  sp_sl20_ytd_pct: "S & P Sri Lanka 20",
  ccpi_yoy_pct: "ccpi_yoy_pct",
  core_ccpi_yoy_pct: "core_ccpi_yoy_pct",
  tbill_91d_pct: "tbill_91d_pct",
  tbill_182d_pct: "tbill_182d_pct",
  tbill_364d_pct: "tbill_364d_pct",
  policy_proxy_pct: "policy_proxy_pct",
  usd_lkr_avg: "usd_lkr_avg",
};
const featureNames: Record<string, string> = {
  return_iqr_6m: "Spread of the middle half of monthly changes over six months",
  abs_max_3m: "Largest monthly change in either direction over three months",
  rms_3m: "Typical magnitude of monthly changes over three months",
  holder_growth_3m: "Three-month change in the number of unit holders",
  return_1m: "Most recent monthly unit-value change",
  volatility_3m: "Recent monthly fluctuations",
  volatility_6m: "Six months of monthly fluctuations",
  volatility_12m: "Twelve months of monthly fluctuations",
  ewma_volatility: "Recent fluctuations weighted toward newer months",
  nav_per_unit: "Reported value per fund unit",
  total_nav_reported: "Reported value of the whole fund",
  unit_holders: "Reported number of unit holders",
  management_company: "Company managing the fund",
  ccpi_yoy_pct: "Annual Colombo inflation rate",
  core_ccpi_yoy_pct: "Annual core Colombo inflation rate",
  usd_lkr_avg: "Average rupees per US dollar",
  policy_proxy_pct: "Policy interest-rate measure",
  aspi_ytd_pct: "All Share Index change since the start of the year",
  sp_sl20_ytd_pct: "S&P Sri Lanka 20 change since the start of the year",
};
export function featureText(feature: Schema["FeatureContribution"]) {
  const key = feature.feature;
  const lag = key.match(/^return_lag_(\d+)m$/);
  const bill = key.match(/^tbill_(\d+)d_pct$/);
  const name =
    featureNames[key] ??
    (lag
      ? "Monthly unit-value change from " + lag[1] + " months earlier"
      : bill
        ? bill[1] + "-day Treasury bill yield"
        : feature.label);
  const effect =
    feature.contribution_pp > 0
      ? "raised"
      : feature.contribution_pp < 0
        ? "lowered"
        : "did not change";
  return {
    name,
    explanation:
      (feature.feature_value == null
        ? "The fitted model’s treatment of the missing value "
        : "The observed input ") +
      effect +
      " this model’s volatility estimate.",
  };
}
export function peerText(
  fund: Schema["BehaviourPoint"],
  peer: Schema["BehaviourPoint"],
) {
  const v = variabilityDirection(fund.volatility_pp, peer.volatility_pp);
  const drawdown = variabilityDirection(
    Math.abs(fund.drawdown_pct),
    Math.abs(peer.drawdown_pct),
  );
  return (
    "Over the same six months, this peer had " +
    directions[v] +
    " and " +
    (drawdown === "similar"
      ? "a similar"
      : drawdown === "increase"
        ? "a larger"
        : "a smaller") +
    " peak-to-trough decline."
  );
}
export function marketText(key: string, values: number[]) {
  if (values.length < 2)
    return "There are too few observations in this period to describe a change.";
  const first = values[0],
    last = values.at(-1)!;
  if (Math.abs(last - first) < tolerance)
    return "The indicator ended close to its starting level. The intervening observations may have varied.";
  const higher = last > first;
  if (key === "ccpi_yoy_pct" || key === "core_ccpi_yoy_pct") {
    if (last < 0)
      return first >= 0
        ? "The latest negative rate indicates that prices in this index fell compared with a year earlier."
        : higher
          ? "Prices in this index were still lower than a year earlier, but the annual decline narrowed."
          : "Prices in this index fell faster compared with a year earlier.";
    if (last === 0)
      return "The latest reading indicates no change in this price index compared with a year earlier.";
    return first <= 0
      ? "The latest reading indicates that prices in this index rose compared with a year earlier."
      : "Prices in this index were still rising from a year earlier, but at a " +
          (higher ? "faster" : "slower") +
          " annual rate.";
  }
  if (key === "usd_lkr_avg")
    return (
      (higher ? "More" : "Fewer") +
      " rupees were needed per US dollar at the end, indicating a " +
      (higher ? "weaker" : "stronger") +
      " rupee against the dollar at those observations."
    );
  if (key.startsWith("tbill"))
    return (
      "Reported government short-term borrowing yields ended " +
      (higher ? "higher" : "lower") +
      ". They help put fixed-income yields into context."
    );
  if (key.includes("Index") || key.includes("S & P"))
    return (
      "The reported gain or loss since the start of the calendar year moved " +
      (higher ? "up" : "down") +
      ". The year-to-date calculation resets each calendar year."
    );
  return (
    "The last reported reading was " +
    (higher ? "above" : "below") +
    " the first in the selected period. The series provides context for the economic conditions around the funds."
  );
}
export function comparisonText(
  rows: { name: string; history: Historical; profile?: string }[],
) {
  const [a, b] = rows;
  if (!a || !b) return "Select at least two funds with a shared period.";
  const complete = rows.filter(
    (row) => row.history.total !== null && row.history.volatility !== null,
  );
  if (complete.length < 2)
    return "Too few comparable monthly observations are available to describe a difference.";
  const [left, right] = complete;
  const movement = (row: typeof left) =>
    row.history.total! >= tolerance
      ? "ended above its starting unit value"
      : row.history.total! <= -tolerance
        ? "ended below its starting unit value"
        : "ended close to its starting unit value";
  return (
    left.name +
    " " +
    movement(left) +
    ", while " +
    right.name +
    " " +
    movement(right) +
    ". " +
    right.name +
    " had " +
    directions[
      variabilityDirection(left.history.volatility!, right.history.volatility!)
    ] +
    " compared with " +
    left.name +
    " over the same period." +
    (left.profile && right.profile
      ? left.profile === right.profile
        ? " Both share a historical profile."
        : " Their historical profiles differ."
      : "") +
    (rows.length > 2 ? " See the table for all selected funds." : "")
  );
}
