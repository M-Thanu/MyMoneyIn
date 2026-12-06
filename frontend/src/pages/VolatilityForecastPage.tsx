import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceArea,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Hero } from "../components/layout/Hero";
import { Dates, Section, State, Stat } from "../components/common/Display";
import { Button } from "../components/ui/Button";
import { FinancialChart, colors } from "../components/charts/FinancialChart";
import { NamedBars } from "../components/charts/ResearchCharts";
import { ShapWaterfall } from "../components/charts/ShapWaterfall";
import { Explanation } from "../components/charts/ForecastExplanation";
import { useDataset, useForecastFunds, useMetrics } from "../hooks/queries";
import { comparisonLink, intelligenceLink } from "../hooks/journey";
import { api } from "../services/api";
import { dateLabel, number } from "../utils/formatting";
import { inRange, monthSeries } from "../utils/dates";
import {
  featureText,
  forecastText,
  historical,
  historyText,
  methodsText,
} from "../utils/interpretation";
import type { Schema } from "../types";
const pp = (value: number | null) =>
  value == null ? "Unavailable" : number(value, 4) + " pp";
const headings = {
  increase: "More variable monthly changes estimated",
  decrease: "More consistent monthly changes estimated",
  similar: "Similar monthly behaviour estimated",
};

function ForecastTrend({ result }: { result: Schema["Forecast"] }) {
  const rows = [
    ...monthSeries(result.history)
      .slice(-12)
      .map(({ date, row }) => ({
        date,
        observed: row?.volatility_pp ?? null,
        forecast: null,
      })),
    { date: result.buffer_month, observed: null, forecast: null },
    { date: result.forecast_start, observed: null, forecast: null },
    {
      date: result.forecast_end,
      observed: null,
      forecast: result.predicted_volatility_pp,
    },
  ];
  return (
    <div
      className="card panel"
      role="group"
      aria-label="Historical volatility and aggregate forecast"
    >
      <h3>Recent variability and the future window</h3>
      <ResponsiveContainer
        width="100%"
        height={290}
        initialDimension={{ width: 620, height: 290 }}
      >
        <ComposedChart data={rows} margin={{ right: 20, left: 0, top: 10 }}>
          <CartesianGrid stroke="#e3e7dd" vertical={false} />
          <XAxis
            dataKey="date"
            tickFormatter={(date) => dateLabel(date, true)}
            minTickGap={38}
            tick={{ fontSize: 11 }}
          />
          <YAxis
            label={{
              value: "Volatility (pp)",
              angle: -90,
              position: "insideLeft",
            }}
            tick={{ fontSize: 11 }}
          />
          <Tooltip
            labelFormatter={(date) => dateLabel(String(date))}
            formatter={(value) => pp(Number(value))}
          />
          <Legend />
          <ReferenceArea
            x1={result.forecast_start}
            x2={result.forecast_end}
            fill="#d6b86a"
            fillOpacity={0.27}
          />
          <Line
            type="linear"
            dataKey="observed"
            stroke={colors[0]}
            name="Observed rolling volatility"
            dot={false}
            isAnimationActive={false}
          />
          <Scatter
            dataKey="forecast"
            fill={colors[1]}
            name="One forecast for the whole window"
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <p>
        The gold window covers{" "}
        <Dates start={result.forecast_start} end={result.forecast_end} />. Its
        marker represents the whole window.
      </p>
    </div>
  );
}

export default function VolatilityForecastPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { fundId } = useParams();
  const [search, setSearch] = useState("");
  const funds = useForecastFunds(),
    metrics = useMetrics(),
    sources = useDataset();
  const requestedId = fundId || params.get("fund") || "";
  const selected = funds.data?.find((row) => row.fund_id === requestedId);
  const requested = params.get("date") ?? "";
  const explicit = !!selected?.dates.includes(requested);
  const day = selected ? (explicit ? requested : selected.dates[0]) : "";
  const id = selected?.fund_id ?? "";
  const generated = params.get("forecast") === "1" && explicit;
  const details = useQuery({
    queryKey: ["fund", id],
    queryFn: ({ signal }) => api.fund(id, signal),
    enabled: !!id,
  });
  const history = useQuery({
    queryKey: ["recent-forecast-context", id, day],
    queryFn: ({ signal }) => api.history(id, { end_date: day }, signal),
    enabled: !!day,
  });
  const historicalVol = useQuery({
    queryKey: ["volatility-history", id],
    queryFn: ({ signal }) => api.volatilityHistory(id, signal),
    enabled: !!id,
  });
  const prediction = useQuery({
    queryKey: ["report-forecast", id, day],
    queryFn: () => api.predict({ fund_id: id, observation_date: day }),
    enabled: !!day && generated,
    retry: false,
  });
  const result = generated ? prediction.data : undefined;
  const shap = useQuery({
    queryKey: ["report-explanation", id, day],
    queryFn: () => api.explain({ fund_id: id, observation_date: day }),
    enabled: !!result,
    retry: false,
  });
  const examples = history.data?.observations ?? [];
  const recent = historical(
    examples.filter((row) => inRange(row.date, day, "6M")),
  );
  const historicalValue =
    result?.historical_volatility_pp ??
    historicalVol.data?.find((row) => row.date === day)?.volatility_pp ??
    null;
  const overall = metrics.data?.evaluation.filter(
    (item) => item.date === "overall",
  );
  const ml = overall?.find((item) => item.model === metrics.data?.model),
    ewma = overall?.find((item) => item.model === "ewma");
  const reliability =
    ml && ewma
      ? "Historical RMSE was " +
        pp(ml.rmse) +
        " for LightGBM and " +
        pp(ewma.rmse) +
        " for EWMA. " +
        (ewma.rmse < ml.rmse ? "EWMA had lower historical error. " : "") +
        "There is no untouched future evaluation period."
      : "This experimental forecast has no untouched future evaluation period.";
  function setDate(value: string) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value) next.set("date", value);
      else next.delete("date");
      next.delete("forecast");
      next.delete("explain");
      return next;
    });
  }
  useEffect(() => {
    if (
      params.get("explain") === "1" &&
      shap.data &&
      location.hash === "#explanation"
    )
      document.getElementById("explanation")?.scrollIntoView();
  }, [params, shap.data]);
  const visible = funds.data?.filter(
    (row) =>
      row.fund_id === id ||
      row.name.toLowerCase().includes(search.trim().toLowerCase()),
  );
  return (
    <>
      <Hero
        title="Fund Intelligence"
        art="intelligence"
        eyebrow="Machine Learning · LightGBM Regression · SHAP Explainability"
        description="Understand how a fund’s future behaviour may change."
      />
      <article className="wrap content intelligence-report">
        <div className="report-print-brand">
          <strong>MyMoneyIn</strong>
          <br />
          Know Your Funds Better.
        </div>
        <Section
          title="Select an eligible income fund"
          id="forecast-input"
          description="Generate a machine learning forecast of future monthly value fluctuations and see which financial factors shaped the estimate. Forecasts currently cover eligible open-ended income funds."
        >
          <State
            loading={funds.isPending}
            error={funds.error}
            retry={() => funds.refetch()}
          />
          {funds.data && (
            <>
              {requestedId && !selected && (
                <p className="notice">
                  Future volatility forecasting is available only for eligible
                  income funds. You can still{" "}
                  <Link to={"/funds/" + encodeURIComponent(requestedId)}>
                    view this fund’s history
                  </Link>
                  .
                </p>
              )}
              {selected && requested && !explicit && (
                <p className="notice">
                  This fund has no verified forecast for the requested date. The
                  latest supported observation is selected.
                </p>
              )}
              <form
                className="card panel controls-grid screen-only"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!selected) return;
                  if (generated) void prediction.refetch();
                  else
                    setParams(
                      (current) => {
                        const next = new URLSearchParams(current);
                        next.set("date", day);
                        next.set("forecast", "1");
                        return next;
                      },
                      { replace: true },
                    );
                }}
              >
                <label>
                  Search income funds
                  <input
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                <label>
                  Income fund
                  <select
                    value={id}
                    onChange={(event) => {
                      const next = event.target.value;
                      const target = next
                        ? intelligenceLink(next)
                        : "/intelligence";
                      navigate(target);
                    }}
                  >
                    <option value="">Select an eligible fund</option>
                    {visible?.map((row) => (
                      <option key={row.fund_id} value={row.fund_id}>
                        {row.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Observation date
                  <select
                    value={explicit ? requested : ""}
                    onChange={(event) => setDate(event.target.value)}
                    disabled={!selected}
                  >
                    <option value="">
                      Latest available
                      {day && !explicit ? " · " + dateLabel(day) : ""}
                    </option>
                    {selected?.dates.map((date) => (
                      <option key={date} value={date}>
                        {dateLabel(date)}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  type="submit"
                  disabled={!selected || prediction.isFetching}
                >
                  Generate Forecast
                </Button>
              </form>
              {!visible?.length && (
                <p>No eligible income funds match the search.</p>
              )}
              <State error={details.error} />
              {details.data && (
                <p>
                  <strong>{details.data.latest_record.fund_name}</strong> ·{" "}
                  {details.data.latest_record.management_company} ·{" "}
                  {details.data.latest_record.fund_category}
                </p>
              )}
            </>
          )}
          <State loading={prediction.isFetching} error={prediction.error} />
        </Section>
        {selected && (
          <Section title="Understand recent behaviour">
            <State
              loading={history.isPending || historicalVol.isPending}
              error={history.error || historicalVol.error}
            />
            {history.data && (
              <>
                <p>
                  {historyText(recent)} The forecast compares future variability
                  with the recent three monthly changes. Historical volatility
                  on {dateLabel(day)} was <strong>{pp(historicalValue)}</strong>
                  .
                </p>
                <div className="grid two">
                  <div className="card panel">
                    <FinancialChart
                      compact
                      title="Recent NAV per unit"
                      data={recent.chart}
                      unit={details.data?.latest_record.currency ?? "LKR"}
                      series={[
                        { key: "nav", name: "Unit value", color: colors[0] },
                      ]}
                    />
                  </div>
                  <div className="card panel">
                    <FinancialChart
                      compact
                      kind="bar"
                      title="Recent monthly NAV changes"
                      data={recent.chart}
                      unit="%"
                      series={[
                        {
                          key: "change",
                          name: "Monthly change",
                          color: colors[0],
                        },
                      ]}
                    />
                  </div>
                </div>
              </>
            )}
          </Section>
        )}
        {result && (
          <>
            <Section title={headings[result.direction]} id="prediction-result">
              <div className="card panel forecast-lead">
                <p>{forecastText(result)}</p>
                <p>
                  The forecast measures how far apart the monthly percentage
                  changes might be. Unit values can move up or down with either
                  pattern.
                </p>
              </div>
              <p>
                <strong>{result.fund_name}</strong> · Observation{" "}
                {dateLabel(result.observation_date)} · Buffer through{" "}
                {dateLabel(result.buffer_month)} ·{" "}
                <Dates
                  start={result.forecast_start}
                  end={result.forecast_end}
                />
                .
              </p>
              <p>
                {result.historical_demonstration
                  ? "Historical demonstration from the model frozen at this observation."
                  : "Latest research release."}{" "}
                The model estimates one value for the three monthly changes
                ending in this window.
              </p>
              <div className="grid four">
                <Stat
                  name="Recent three-month volatility"
                  value={pp(result.historical_volatility_pp)}
                />
                <Stat
                  name="LightGBM forecast"
                  value={pp(result.predicted_volatility_pp)}
                />
                <Stat
                  name="Estimated change"
                  value={
                    (result.difference_pp > 0 ? "+" : "") +
                    pp(result.difference_pp)
                  }
                  detail={
                    result.relative_change_pct === null
                      ? "Recent volatility is too close to zero for a meaningful relative change."
                      : number(result.relative_change_pct, 2) +
                        "% relative to recent volatility."
                  }
                />
                <Stat
                  name="EWMA reference"
                  value={pp(result.ewma_volatility_pp)}
                />
              </div>
              <div className="grid two">
                <ForecastTrend result={result} />
                <div className="card panel">
                  <h3>Compare forecasting methods</h3>
                  <p>{methodsText(result)}</p>
                  <NamedBars
                    title="Recent volatility and forecast methods"
                    unit="pp"
                    rows={[
                      {
                        label: "Historical",
                        value: result.historical_volatility_pp,
                        color: "#567672",
                      },
                      {
                        label: "LightGBM",
                        value: result.predicted_volatility_pp,
                      },
                      {
                        label: "EWMA",
                        value: result.ewma_volatility_pp,
                        color: colors[1],
                      },
                    ]}
                  />
                  <p>
                    EWMA gives more weight to recent monthly changes.{" "}
                    {reliability}
                  </p>
                  <details>
                    <summary>Historical evaluation and limits</summary>
                    <p>
                      The historical comparison includes{" "}
                      {ml?.n ?? "the reported"} fund observations. See{" "}
                      <Link to="/methodology">Behind the Intelligence</Link> for
                      evaluation dates and baselines.
                    </p>
                  </details>
                </div>
              </div>
            </Section>
            <Section
              title="Why Does the Model Expect This Behaviour?"
              id="explanation"
            >
              <State
                loading={shap.isFetching}
                error={shap.error}
                retry={() => shap.refetch()}
              />
              {shap.data && (
                <>
                  <Explanation result={shap.data} forecast={result} />
                  <ShapWaterfall explanation={shap.data} />
                </>
              )}
            </Section>
            <Section title="Fund intelligence summary">
              <p>
                {historyText(recent)} {forecastText(result)}{" "}
                {methodsText(result)}
              </p>
              {shap.data && (
                <p>
                  {shap.data.contributions
                    .slice(0, 2)
                    .map((item) => {
                      const feature = featureText(item);
                      return (
                        feature.name +
                        " contributed " +
                        pp(item.contribution_pp) +
                        "."
                      );
                    })
                    .join(" ")}
                </p>
              )}
              <p>
                {reliability} Published NAV changes can exclude fund
                distributions.
              </p>
              {sources.data && (
                <p>
                  Sources{" "}
                  {Object.entries(sources.data.sources).map(([name, url]) => (
                    <a key={url} href={url}>
                      {name} ·{" "}
                    </a>
                  ))}
                </p>
              )}
              <div className="actions screen-only">
                <Link to={intelligenceLink(id, undefined, "forecast-input")}>
                  Generate Another Forecast
                </Link>
                <Link to={comparisonLink([id], day)}>Compare Funds</Link>
                <Link
                  to={"/market?fund=" + encodeURIComponent(id) + "&date=" + day}
                >
                  View Relevant Market Indicators
                </Link>
                <Button
                  variant="outline"
                  onClick={() => window.print()}
                  disabled={!shap.data}
                >
                  Download Forecast Report
                </Button>
              </div>
              <p className="muted screen-only">
                Choose Save as PDF in the print dialog.
              </p>
            </Section>
          </>
        )}
      </article>
    </>
  );
}
