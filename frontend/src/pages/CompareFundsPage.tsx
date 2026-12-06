import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import {
  useClusters,
  useComparison,
  useForecastComparison,
  useForecastFunds,
} from "../hooks/queries";
import { setComparison, useJourney } from "../hooks/journey";
import {
  comparisonText,
  forecastText,
  historical,
} from "../utils/interpretation";
import { api } from "../services/api";
import { commonDates, inRange, monthSeries, type Range } from "../utils/dates";
import { dateLabel, number } from "../utils/formatting";
import { Hero } from "../components/layout/Hero";
import {
  Change,
  Dates,
  RangeControl,
  Section,
  State,
  TableScroll,
} from "../components/common/Display";
import { FundPicker } from "../components/funds/FundPicker";
import { Button } from "../components/ui/Button";
import { FinancialChart, colors } from "../components/charts/FinancialChart";
import type { Point } from "../components/charts/FinancialChart";
import type { Comparison } from "../types";
function ComparisonResults({ result }: { result: Comparison }) {
  const [range, setRange] = useState<Range>("All");
  const dates = result.common_history_dates;
  const profiles = useClusters(result.observation_date);
  const forecasts = useForecastFunds();
  const forecast = useForecastComparison();
  const insights = result.funds.map(({ fund, normalized_nav }) => ({
    name: fund.fund_name,
    history: historical(
      normalized_nav
        .filter((point) => inRange(point.date, result.observation_date, range))
        .map((point) => ({ date: point.date, nav_per_unit: point.nav_index })),
    ),
    profile: profiles.data?.funds.find((item) => item.fund_id === fund.fund_id)
      ?.cluster_name,
  }));
  const supported = result.funds.filter(({ fund }) =>
    forecasts.data?.some(
      (row) =>
        row.fund_id === fund.fund_id &&
        row.dates.includes(result.observation_date),
    ),
  );
  const measure = (value: number | null, unit: string) =>
    value === null ? "Unavailable" : number(value, 4) + " " + unit;
  const series = result.funds.map(({ fund }, index) => ({
    key: fund.fund_id,
    name: fund.fund_name,
    color: colors[index],
    dash: [undefined, "6 3", "2 3", "8 3 2 3", "4 3"][index],
  }));
  const values = result.funds.map(
    (item) =>
      new Map(
        item.normalized_nav.map((point) => [point.date, point.nav_index]),
      ),
  );
  const chart: Point[] = monthSeries(dates.map((date) => ({ date })))
    .filter((point) => inRange(point.date, dates.at(-1) ?? point.date, range))
    .map(({ date }) => ({
      date,
      ...Object.fromEntries(
        series.map(({ key }, i) => [key, values[i].get(date) ?? null]),
      ),
    }));
  const rows = [
    ["Category", result.funds.map(({ fund }) => fund.fund_category ?? "—")],
    [
      "Management company",
      result.funds.map(({ fund }) => fund.management_company ?? "—"),
    ],
    [
      "1-month NAV change",
      result.funds.map(({ fund }) => <Change value={fund.return_1m_pct} />),
    ],
    [
      "3-month NAV change",
      result.funds.map(({ fund }) => <Change value={fund.return_3m_pct} />),
    ],
    [
      "6-month NAV change",
      result.funds.map(({ fund }) => <Change value={fund.return_6m_pct} />),
    ],
    ["Observation date", result.funds.map(({ fund }) => dateLabel(fund.date))],
    [
      "Overall change in selected period",
      insights.map((row) => measure(row.history.total, "%")),
    ],
    [
      "Monthly volatility in selected period",
      insights.map((row) => measure(row.history.volatility, "pp")),
    ],
    [
      "Largest observed drawdown",
      insights.map((row) => measure(row.history.drawdown, "%")),
    ],
    [
      "Increasing / decreasing months",
      insights.map((row) => row.history.up + " / " + row.history.down),
    ],
    [
      "Historical behaviour",
      insights.map((row) => row.profile ?? "Unavailable at shared date"),
    ],
  ] as const;
  return (
    <>
      <Section
        title="Historical performance comparison"
        description="NAV per unit is indexed to 100 at the first shared observation. Narrowing the view preserves that base."
        action={<RangeControl value={range} onChange={setRange} />}
      >
        <p className="notice">{comparisonText(insights)}</p>
        <div className="card panel">
          <p>
            Shared historical period{" "}
            <Dates start={dates[0]} end={dates.at(-1)} />
          </p>
          <FinancialChart
            data={chart}
            series={series}
            title="Normalized NAV, common base 100"
            unit="index"
          />
        </div>
        {result.warnings.map((warning) => (
          <p className="notice" key={warning}>
            {warning}
          </p>
        ))}
      </Section>
      <Section
        title="Comparison table"
        description="Aligned historical fund observations across categories."
      >
        <TableScroll label="Fund comparison table">
          <table className="comparison-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                {result.funds.map(({ fund }) => (
                  <th key={fund.fund_id} scope="col">
                    <Link
                      to={
                        "/funds/" +
                        encodeURIComponent(fund.fund_id) +
                        "?date=" +
                        result.observation_date
                      }
                    >
                      {fund.fund_name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, items]) => (
                <tr key={name}>
                  <th scope="row">{name}</th>
                  {items.map((item, i) => (
                    <td key={result.funds[i].fund.fund_id}>{item}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      </Section>
      <Section title="How do their future fluctuations compare?">
        <State
          loading={forecasts.isPending || forecast.isPending}
          error={forecasts.error || forecast.error}
        />
        {forecasts.data &&
          result.funds
            .filter(
              ({ fund }) =>
                !supported.some((row) => row.fund.fund_id === fund.fund_id),
            )
            .map(({ fund }) => (
              <p key={fund.fund_id}>
                {fund.fund_name} has no verified forecast on this shared date.
                Its historical comparison remains available above.
              </p>
            ))}
        {supported.length >= 2 ? (
          <Button
            onClick={() =>
              forecast.mutate({
                fund_ids: supported.map((row) => row.fund.fund_id),
                observation_date: result.observation_date,
              })
            }
          >
            Compare forecasts at this date
          </Button>
        ) : (
          forecasts.data && (
            <p>
              At least two funds need a verified forecast on the common date.
            </p>
          )
        )}
        {forecast.data && (
          <>
            <div className="grid two">
              {forecast.data.forecasts.map((row) => (
                <article className="card panel" key={row.fund_id}>
                  <h3>{row.fund_name}</h3>
                  <p>{forecastText(row)}</p>
                  <p>
                    Recent {measure(row.historical_volatility_pp, "pp")} · ML{" "}
                    {measure(row.predicted_volatility_pp, "pp")} · EWMA{" "}
                    {measure(row.ewma_volatility_pp, "pp")} · Change{" "}
                    {measure(row.difference_pp, "pp")}
                  </p>
                  <p>
                    Shared forecast period{" "}
                    <Dates start={row.forecast_start} end={row.forecast_end} />
                  </p>
                </article>
              ))}
            </div>
            <p>
              These estimates use the same observation date and future window.
              EWMA had lower historical RMSE than LightGBM. Both estimates are
              experimental.
            </p>
          </>
        )}
      </Section>
    </>
  );
}
function CompareForm({
  initial,
  initialDate,
}: {
  initial: string[];
  initialDate: string;
}) {
  const [ids, setIds] = useState(initial);
  const [date, setDate] = useState(initialDate);
  const query = useComparison();
  const dateQueries = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["history", id, {}],
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        api.history(id, {}, signal),
    })),
  });
  const details = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["fund", id],
      queryFn: ({ signal }: { signal: AbortSignal }) => api.fund(id, signal),
    })),
  });
  const ready = ids.length >= 2 && dateQueries.every((item) => item.isSuccess);
  const shared = ready
    ? commonDates(
        dateQueries.map(
          (item) =>
            item.data?.observations
              .filter((row) => (row.nav_per_unit ?? 0) > 0)
              .map((row) => row.date) ?? [],
        ),
      )
    : [];
  const issue =
    dateQueries.find((item) => item.error) ||
    details.find((item) => item.error);
  function update(next: string[]) {
    setIds(next);
    setComparison(next);
    setDate("");
    query.reset();
  }
  function submit() {
    if (ready && shared.length && (!date || shared.includes(date)))
      query.mutate({ fund_ids: ids, observation_date: date || undefined });
  }
  return (
    <>
      <section className="card panel compare-config">
        <div>
          <h2>Select funds</h2>
          <p>
            Choose 2–5 funds and use their latest shared month or select an
            eligible date.
          </p>
          <FundPicker
            title="Search comparison funds"
            disabled={ids.length >= 5 || query.isPending}
            selected={ids}
            onSelect={(fund) => update([...ids, fund.fund_id])}
          />
        </div>
        <div>
          <h3>Selected funds ({ids.length}/5)</h3>
          {!ids.length && (
            <p className="muted">Choose funds from the search results.</p>
          )}
          <ul className="selection-list">
            {ids.map((id, index) => (
              <li key={id}>
                <span>
                  {details[index]?.data?.latest_record.fund_name ?? id}
                </span>
                <button
                  type="button"
                  disabled={query.isPending}
                  aria-label={
                    "Remove " +
                    (details[index]?.data?.latest_record.fund_name ?? id)
                  }
                  onClick={() => update(ids.filter((value) => value !== id))}
                >
                  <X size={16} />
                </button>
              </li>
            ))}
          </ul>
          <State
            error={issue?.error}
            retry={() => issue?.refetch()}
            loading={
              ids.length >= 2 && dateQueries.some((item) => item.isPending)
            }
          />
          {ready && !shared.length && (
            <p role="status" className="notice">
              The selected funds have no common eligible observation month.
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <label>
              Common observation date
              <select
                disabled={!shared.length || query.isPending}
                value={date}
                onChange={(event) => {
                  setDate(event.target.value);
                  query.reset();
                }}
              >
                <option value="">
                  Latest common month
                  {shared[0] ? " · " + dateLabel(shared[0]) : ""}
                </option>
                {shared.map((day) => (
                  <option key={day} value={day}>
                    {dateLabel(day)}
                  </option>
                ))}
                {date && !shared.includes(date) && (
                  <option value={date}>
                    Requested date unavailable — choose another month
                  </option>
                )}
              </select>
            </label>
            <div className="actions">
              <Button
                type="submit"
                disabled={
                  !ready ||
                  !shared.length ||
                  (!!date && !shared.includes(date)) ||
                  query.isPending
                }
              >
                {query.isPending
                  ? "Generating comparison…"
                  : "Generate comparison"}{" "}
                <ArrowRight size={16} />
              </Button>
              <Button
                variant="outline"
                disabled={query.isPending}
                onClick={() => update([])}
              >
                Reset selection
              </Button>
            </div>
          </form>
        </div>
      </section>
      <State loading={query.isPending} error={query.error} retry={submit} />
      {query.data && (
        <ComparisonResults
          key={query.data.observation_date + ids.join(",")}
          result={query.data}
        />
      )}
    </>
  );
}
export default function CompareFundsPage() {
  const [params] = useSearchParams();
  const stored = useJourney().compare;
  const initial = [
    ...new Set(
      params.getAll("fund").filter((id) => id.length > 0 && id.length <= 160),
    ),
  ].slice(0, 5);
  return (
    <>
      <Hero
        title="Compare Funds"
        description="Compare observed Sri Lankan fund histories on a common basis across categories."
        art="compare"
      />
      <div className="wrap content">
        <CompareForm
          key={params.toString()}
          initial={initial.length ? initial : stored}
          initialDate={params.get("date") ?? ""}
        />
      </div>
    </>
  );
}
