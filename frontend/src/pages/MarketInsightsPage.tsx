import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../services/api";
import { intelligenceLink } from "../hooks/journey";
import { featureText, marketKeys, marketText } from "../utils/interpretation";
import {
  ArrowUpRight,
  CalendarDays,
  ChartNoAxesCombined,
  Info,
  Layers3,
} from "lucide-react";
import { useDataset, useMarket, useMarketHistory } from "../hooks/queries";
import { Hero } from "../components/layout/Hero";
import {
  Dates,
  RangeControl,
  Section,
  Stat,
  State,
} from "../components/common/Display";
import { FinancialChart, colors } from "../components/charts/FinancialChart";
import { dateLabel, label, number } from "../utils/formatting";
import { inRange, monthSeries, type Range } from "../utils/dates";
import type { Macro, Market } from "../types";
const indicators = [
  {
    key: "ccpi_yoy_pct",
    unit: "%",
    description: "Year-over-year change in the Colombo Consumer Price Index.",
  },
  {
    key: "core_ccpi_yoy_pct",
    unit: "%",
    description: "Year-over-year inflation in the core CCPI series.",
  },
  {
    key: "ccpi_index",
    unit: "index points",
    description: "Reported Colombo Consumer Price Index level.",
  },
  {
    key: "usd_lkr_avg",
    unit: "LKR per USD",
    description: "Monthly average Sri Lankan rupees per US dollar.",
  },
  {
    key: "tbill_91d_pct",
    unit: "%",
    description: "Reported yield for 91-day Treasury bills.",
  },
  {
    key: "tbill_182d_pct",
    unit: "%",
    description: "Reported yield for 182-day Treasury bills.",
  },
  {
    key: "tbill_364d_pct",
    unit: "%",
    description: "Reported yield for 364-day Treasury bills.",
  },
  {
    key: "policy_proxy_pct",
    unit: "%",
    description:
      "Corridor midpoint before OPR and OPR afterward. The two regimes have different meanings.",
    policy: true,
  },
  {
    key: "opr_pct",
    unit: "%",
    description:
      "Official overnight policy rate where published in the dataset.",
    policy: true,
  },
  {
    key: "sdfr_pct",
    unit: "%",
    description: "Rate on the standing deposit facility.",
    policy: true,
  },
  {
    key: "slfr_pct",
    unit: "%",
    description: "Rate on the standing lending facility.",
    policy: true,
  },
] as const;
const benchmarkDefinitions = [
  {
    key: "CSE All Share Index",
    name: "ASPI year-to-date",
    description:
      "Reported calendar year-to-date change in the CSE All Share Index.",
  },
  {
    key: "S & P Sri Lanka 20",
    name: "S&P Sri Lanka 20 year-to-date",
    description:
      "Reported calendar year-to-date change in the S&P Sri Lanka 20.",
  },
];
type Observation = {
  date: string;
  value: number | null;
  source: string | null;
  reconstructed?: boolean;
};
type Indicator = {
  key: string;
  name: string;
  unit: string;
  description: string;
  observations: Observation[];
  latest?: Observation;
};
function marketIndicators(history: Market, latest: Market): Indicator[] {
  return [
    ...indicators.map((item) => {
      const convert = (row: Macro) => ({
        date: row.date,
        value: row[item.key],
        source:
          "policy" in item
            ? (row.policy_source ?? row.macro_source_pdf)
            : row.macro_source_pdf,
        reconstructed: row.macro_reconstructed_later,
      });
      return {
        ...item,
        name: label(item.key),
        observations: history.macro.map(convert),
        latest: latest.macro.length ? convert(latest.macro.at(-1)!) : undefined,
      };
    }),
    ...benchmarkDefinitions.map((item) => {
      const convert = (row: Market["benchmarks"][number]) => ({
        date: row.date,
        value: row.reported_first_return_pct,
        source:
          row.source_pdf +
          (row.source_page ? " · page " + row.source_page : ""),
      });
      const row = latest.benchmarks.find(
        (entry) => entry.benchmark === item.key,
      );
      return {
        ...item,
        unit: "%",
        observations: history.benchmarks
          .filter((entry) => entry.benchmark === item.key)
          .map(convert),
        latest: row ? convert(row) : undefined,
      };
    }),
  ];
}
export default function MarketInsightsPage() {
  const [params] = useSearchParams();
  const fund = params.get("fund") ?? "";
  const observed = params.get("date") ?? "";
  const feature = params.get("feature") ?? "";
  const indicator = marketKeys[feature];
  const context = useQuery({
    queryKey: ["report-explanation", fund, observed],
    queryFn: () => api.explain({ fund_id: fund, observation_date: observed }),
    enabled: !!(fund && observed && indicator),
    retry: false,
  });
  const contribution = context.data?.contributions.find(
    (item) => item.feature === feature,
  );
  const forecast = useQuery({
    queryKey: ["report-forecast", fund, observed],
    queryFn: () => api.predict({ fund_id: fund, observation_date: observed }),
    enabled: !!(fund && observed && indicator),
    retry: false,
  });
  const latest = useMarket(),
    history = useMarketHistory(),
    dataset = useDataset();
  const [range, setRange] = useState<Range>(indicator ? "All" : "1Y");
  const entries =
    latest.data && history.data
      ? marketIndicators(history.data, latest.data)
      : [];
  const dates = history.data?.macro.map((row) => row.date) ?? [];
  const last = latest.data?.macro.at(-1)?.date ?? dates.at(-1);
  return (
    <>
      <Hero
        title="Market Insights"
        art="market"
        description="Explore the Sri Lankan economic indicators and market benchmarks used in the forecasting research."
      />
      <div className="wrap content">
        {fund && (
          <Section title="Economic context for the fund report">
            <Link
              className="text-link"
              to={
                intelligenceLink(fund, observed) +
                (indicator && observed
                  ? "&forecast=1&explain=1#explanation"
                  : "#outlook")
              }
            >
              Return to Fund Intelligence
            </Link>
            <State loading={context.isFetching} error={context.error} />
            {contribution && (
              <div className="card panel">
                <h3>{featureText(contribution).name}</h3>
                <p>
                  Forecast observation {dateLabel(observed)}. Input used by the
                  model{" "}
                  <strong>
                    {typeof contribution.feature_value === "number"
                      ? number(contribution.feature_value, 4)
                      : (contribution.feature_value ?? "Missing")}
                  </strong>
                  .
                </p>
                {forecast.data?.economic_reference_date && (
                  <p>
                    Economic reference month{" "}
                    {dateLabel(forecast.data.economic_reference_date, true)}.
                    The model uses an earlier publication month.
                  </p>
                )}
                <p>
                  {featureText(contribution).explanation} Contribution{" "}
                  <strong>{number(contribution.contribution_pp, 4)} pp</strong>.
                </p>
                <a href={"#" + encodeURIComponent(indicator)}>
                  Go to indicator history
                </a>
              </div>
            )}
          </Section>
        )}
        <Section
          title="Market overview"
          description="Historical monthly data from Sri Lankan financial publications."
        >
          <State
            loading={latest.isPending || history.isPending}
            error={latest.error || history.error}
            retry={() => {
              void latest.refetch();
              void history.refetch();
            }}
          />
          {!!entries.length && (
            <div className="grid three">
              <Stat
                icon={<CalendarDays size={18} />}
                name="Latest macro observation"
                value={dateLabel(last)}
              />
              <Stat
                icon={<Layers3 size={18} />}
                name="Indicators with reported values"
                value={
                  entries.filter((item) =>
                    item.observations.some((row) => row.value != null),
                  ).length
                }
              />
              <Stat
                icon={<ChartNoAxesCombined size={18} />}
                name="Macro data coverage"
                value={<Dates start={dates[0]} end={dates.at(-1)} />}
              />
            </div>
          )}
          {dataset.data && (
            <div className="source-inline">
              {Object.entries(dataset.data.sources).map(([name, href]) => (
                <a
                  className="text-link"
                  key={name}
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                >
                  {name}
                  <ArrowUpRight size={14} />
                </a>
              ))}
            </div>
          )}
        </Section>
        {!!entries.length && (
          <Section
            title="Economic indicators and benchmarks"
            description="Charts show published monthly observations. Missing values appear as gaps."
            action={
              <RangeControl
                label="Market date range"
                value={range}
                onChange={setRange}
              />
            }
          >
            <div className="grid three indicator-grid">
              {entries.map((item) => {
                const recent =
                  item.latest?.value != null
                    ? item.latest
                    : [...item.observations]
                        .reverse()
                        .find((row) => row.value != null);
                const chart = monthSeries(item.observations)
                  .filter((point) =>
                    inRange(point.date, last ?? point.date, range),
                  )
                  .map(({ date, row }) => ({
                    date,
                    value: row?.value ?? null,
                    reconstructed: row?.reconstructed ?? false,
                  }));
                return (
                  <article
                    className={
                      "card panel indicator" +
                      (item.key === indicator ? " indicator-highlight" : "")
                    }
                    id={item.key}
                    key={item.key}
                  >
                    <div className="split">
                      <h3>{item.name}</h3>
                      <button
                        className="hint"
                        type="button"
                        aria-label={item.description}
                      >
                        <Info size={16} />
                        <span role="tooltip">{item.description}</span>
                      </button>
                    </div>
                    <strong className="indicator-value">
                      {number(recent?.value)}{" "}
                      {recent && <small>{item.unit}</small>}
                    </strong>
                    <p className="muted">
                      {dateLabel(recent?.date)}
                      {recent?.reconstructed ? " · Reconstructed" : ""}
                    </p>
                    <FinancialChart
                      compact
                      data={chart}
                      series={[
                        { key: "value", name: item.name, color: colors[0] },
                      ]}
                      title={item.name}
                      unit={item.unit}
                    />
                    <p>
                      {marketText(
                        item.key,
                        chart.flatMap((point) =>
                          point.value == null ? [] : [point.value],
                        ),
                      )}
                    </p>
                    <p className="muted">
                      {Object.values(marketKeys).includes(item.key)
                        ? "Earlier observations from this series are used as a volatility model input."
                        : "This series provides market context and is excluded from the selected volatility model’s inputs."}
                    </p>
                    <small className="muted">
                      {recent?.source ?? "Source unavailable"}
                      {recent && item.latest?.value == null
                        ? " · Last available value"
                        : ""}
                    </small>
                  </article>
                );
              })}
            </div>
          </Section>
        )}
        {latest.data && (
          <div className="notice market-notes">
            <Info size={20} />
            <div>
              <strong>Reading the historical series</strong>
              <ul>
                {latest.data.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
                <li>
                  The volatility model uses earlier economic observations as
                  inputs. Availability is approximated with a publication lag,
                  and reconstructed economic values are excluded from
                  forecasting.
                </li>
              </ul>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
