import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import { datesOptions, useComparison } from "../hooks/queries";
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
    [
      "Predicted NAV change",
      result.funds.map(({ prediction }) => (
        <Change value={prediction.regression_nav_change_pct} />
      )),
    ],
    [
      "Downside-event model score",
      result.funds.map(({ prediction }) =>
        number(prediction.classification_downside_score, 4),
      ),
    ],
    [
      "Predicted downside decision",
      result.funds.map(({ prediction }) =>
        prediction.predicted_downside_event
          ? "Event flagged"
          : "Event unflagged",
      ),
    ],
    [
      "Observation date",
      result.funds.map(({ prediction }) =>
        dateLabel(prediction.observation_date),
      ),
    ],
    [
      "Forecast period",
      result.funds.map(({ prediction }) => (
        <Dates
          start={prediction.forecast_start_date}
          end={prediction.forecast_end_date}
        />
      )),
    ],
    [
      "Missing forecast inputs",
      result.funds.map(({ prediction }) =>
        prediction.missing_features.length
          ? String(prediction.missing_features.length)
          : "None reported",
      ),
    ],
  ] as const;
  return (
    <>
      <Section
        title="Historical performance comparison"
        description="NAV per unit is indexed to 100 at the first shared observation. Narrowing the view preserves that base."
        action={<RangeControl value={range} onChange={setRange} />}
      >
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
        description="Aligned historical observations and experimental forecasts. Downside scores have unverified probability calibration."
      >
        <TableScroll label="Fund comparison table">
          <table className="comparison-table">
            <thead>
              <tr>
                <th scope="col">Measure</th>
                {result.funds.map(({ fund }) => (
                  <th key={fund.fund_id} scope="col">
                    <Link to={"/funds/" + encodeURIComponent(fund.fund_id)}>
                      {fund.fund_name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, items], index) => (
                <tr
                  className={
                    index >= 5 && index <= 7 ? "forecast-row" : undefined
                  }
                  key={name}
                >
                  <th scope="row">{name}</th>
                  {items.map((item, i) => (
                    <td key={result.funds[i].fund.fund_id}>{item}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        {result.funds.some(
          (item) => item.prediction.missing_features.length > 0,
        ) && (
          <p className="notice">
            The fitted pipelines handled missing inputs. Counts are shown for
            each fund.
          </p>
        )}
      </Section>
    </>
  );
}
function CompareForm({ initial }: { initial: string[] }) {
  const [ids, setIds] = useState(initial);
  const [date, setDate] = useState("");
  const query = useComparison();
  const dateQueries = useQueries({
    queries: ids.map((id) => datesOptions(id)),
  });
  const details = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["fund", id],
      queryFn: ({ signal }: { signal: AbortSignal }) => api.fund(id, signal),
    })),
  });
  const ready = ids.length >= 2 && dateQueries.every((item) => item.isSuccess);
  const shared = ready
    ? commonDates(dateQueries.map((item) => item.data?.observation_dates ?? []))
    : [];
  const issue =
    dateQueries.find((item) => item.error) ||
    details.find((item) => item.error);
  function update(next: string[]) {
    setIds(next);
    setDate("");
    query.reset();
  }
  function submit() {
    if (ready && shared.length)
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
              </select>
            </label>
            <div className="actions">
              <Button
                type="submit"
                disabled={!ready || !shared.length || query.isPending}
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
      {query.data && <ComparisonResults result={query.data} />}
    </>
  );
}
export default function CompareFundsPage() {
  const [params] = useSearchParams();
  const initial = [
    ...new Set(
      params.getAll("fund").filter((id) => id.length > 0 && id.length <= 160),
    ),
  ].slice(0, 5);
  return (
    <>
      <Hero
        title="Compare Funds"
        description="Put historical NAV changes and experimental forecasts on a common observation basis."
        art="compare"
      />
      <div className="wrap content">
        <CompareForm key={initial.join(",")} initial={initial} />
      </div>
    </>
  );
}
