import { Link, useSearchParams } from "react-router-dom";
import { Hero } from "../components/layout/Hero";
import { Section, Stat, State } from "../components/common/Display";
import { FundTable } from "../components/funds/FundTable";
import { Button } from "../components/ui/Button";
import { FinancialChart, colors } from "../components/charts/FinancialChart";
import {
  useCategories,
  useOverview,
  useFunds,
  useClusters,
  useForecastFunds,
  useHistory,
} from "../hooks/queries";
import { intelligenceLink, toggleFund, useJourney } from "../hooks/journey";
import { historical, historyText } from "../utils/interpretation";
import { inRange, ranges, type Range } from "../utils/dates";
import { dateLabel, number } from "../utils/formatting";
import type { Fund, Schema } from "../types";

const terms = [
  [
    "NAV",
    "Net asset value is what a fund owns after subtracting what it owes.",
  ],
  [
    "NAV per unit",
    "The fund’s reported net value divided by the number of units.",
  ],
  [
    "Historical NAV change",
    "How much the unit value moved between two observations.",
  ],
  ["Volatility", "How much monthly unit-value changes varied."],
  [
    "Drawdown",
    "The fall from an earlier observed peak to a later observed low.",
  ],
  ["Fund category", "The group assigned to the fund in its source report."],
  [
    "Behaviour profile",
    "Funds grouped by similar historical NAV characteristics.",
  ],
];
function FundCard({
  fund,
  profile,
  period,
  forecast,
}: {
  fund: Fund;
  profile?: Schema["BehaviourPoint"];
  period: Range;
  forecast?: Schema["ForecastFund"];
}) {
  const data = useHistory(fund.fund_id, { end_date: fund.date });
  const h = historical(
    (data.data?.observations ?? []).filter((row) =>
      inRange(row.date, fund.date, period),
    ),
  );
  const { compare } = useJourney();
  const detail =
    "/funds/" +
    encodeURIComponent(fund.fund_id) +
    "?date=" +
    fund.date +
    "&period=" +
    period;
  return (
    <article className="card panel">
      <h3>
        <Link to={detail}>{fund.fund_name}</Link>
      </h3>
      <p>
        {fund.management_company} · {fund.fund_category}
      </p>
      <State loading={data.isPending} error={data.error} />
      {data.data && (
        <>
          <p>{historyText(h)}</p>
          {!!h.chart.length && (
            <FinancialChart
              compact
              title="Unit value trend"
              unit={fund.currency ?? "LKR"}
              data={h.chart}
              series={[{ key: "nav", name: "Unit value", color: colors[0] }]}
            />
          )}
          <p>
            {dateLabel(h.first)} to {dateLabel(h.last)}. Change{" "}
            {h.total === null ? "unavailable" : number(h.total) + "%"} ·
            Volatility{" "}
            {h.volatility === null
              ? "unavailable"
              : number(h.volatility, 4) + " pp"}
            .
          </p>
        </>
      )}
      <p>
        {profile
          ? profile.cluster_name + " · " + dateLabel(profile.observation_date)
          : "Behaviour profile unavailable at the latest snapshot."}
      </p>
      <div className="actions">
        <Link to={detail}>View Fund Details</Link>
        {forecast && (
          <Link
            to={intelligenceLink(
              fund.fund_id,
              forecast.dates.includes(fund.date)
                ? fund.date
                : forecast.dates[0],
            )}
          >
            Generate Future Outlook
          </Link>
        )}
        <Button
          variant="outline"
          disabled={compare.length >= 5 && !compare.includes(fund.fund_id)}
          onClick={() => toggleFund(fund.fund_id)}
        >
          {compare.includes(fund.fund_id)
            ? "Remove from comparison"
            : "Add to Comparison"}
        </Button>
      </div>
      <p className="muted">
        {forecast
          ? "Future outlook available on verified dates."
          : "Future outlook unavailable."}
      </p>
    </article>
  );
}
export default function ExploreFundsPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get("search") ?? "";
  const manager = params.get("manager") ?? "";
  const category = params.get("category") ?? "";
  const cluster = params.get("profile") ?? "";
  const forecast = params.get("forecast") ?? "";
  const table = params.get("view") === "table";
  const page = Math.max(1, Number(params.get("page")) || 1);
  const period = ranges.find((value) => value === params.get("period")) ?? "6M";
  const sort = params.get("sort") ?? "name";
  const overview = useOverview();
  const categories = useCategories(),
    profiles = useClusters(),
    forecasts = useForecastFunds();
  const results = useFunds({ page_size: 100 });
  const remainder = useFunds({ page_size: 100, page: 2 });
  const profileMap = new Map(
    profiles.data?.funds.map((row) => [row.fund_id, row]),
  );
  const eligible = new Set(forecasts.data?.map((row) => row.fund_id));
  const all = [
    ...(results.data?.items ?? []),
    ...(remainder.data?.items ?? []),
  ];
  const term = query.trim().toLowerCase();
  const managers = [
    ...new Set(all.map((row) => row.management_company).filter(Boolean)),
  ].sort();
  const distribution = [...new Set(all.map((row) => row.fund_category))]
    .flatMap((name) =>
      name
        ? [
            {
              name,
              count: all.filter((row) => row.fund_category === name).length,
            },
          ]
        : [],
    )
    .sort((a, b) => b.count - a.count);
  const returnKey =
    period === "3M"
      ? "return_3m_pct"
      : period === "6M"
        ? "return_6m_pct"
        : "return_6m_pct";
  const rows = all
    .filter(
      (row) =>
        [row.fund_name, row.management_company].some((value) =>
          value?.toLowerCase().includes(term),
        ) &&
        (!manager || row.management_company === manager) &&
        (!category || row.fund_category === category) &&
        (!cluster ||
          String(profileMap.get(row.fund_id)?.cluster_id) === cluster) &&
        (!forecast || eligible.has(row.fund_id) === (forecast === "yes")),
    )
    .sort((a, b) => {
      if (sort === "nav")
        return (b.nav_per_unit ?? -Infinity) - (a.nav_per_unit ?? -Infinity);
      if (sort === "change")
        return (
          (b[returnKey] ?? -Infinity) - (a[returnKey] ?? -Infinity) ||
          a.fund_name.localeCompare(b.fund_name)
        );
      return a.fund_name.localeCompare(b.fund_name);
    });
  const size = table ? 10 : 6;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const shown = rows.slice(
    (Math.min(page, pages) - 1) * size,
    Math.min(page, pages) * size,
  );
  function update(key: string, value: string, replace = false) {
    const next = new URLSearchParams(window.location.search);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace });
  }
  return (
    <>
      <Hero
        title="Discover Funds"
        description="Find a Sri Lankan unit trust by name, company or the way its unit value has moved."
        art="funds"
      />
      <div className="wrap content">
        <Section title="Fund dashboard">
          <State loading={overview.isPending} error={overview.error} />
          {overview.data && (
            <div className="grid three">
              <Stat name="Available funds" value={overview.data.fund_count} />
              <Stat
                name="Fund categories"
                value={overview.data.category_count}
              />
              <Stat
                name="Management companies"
                value={overview.data.manager_count}
              />
              <Stat
                name="Latest observation"
                value={dateLabel(overview.data.latest_observation_date)}
              />
              <Stat
                name="Profiled funds"
                value={overview.data.clustering_funds ?? "Unavailable"}
                detail="Latest GMM snapshot"
              />
              <Stat
                name="Forecast-eligible funds"
                value={forecasts.data?.length ?? "Unavailable"}
                detail="Across verified observation dates"
              />
            </div>
          )}
          <div className="grid two">
            <div className="card panel dashboard-distribution">
              <h3>Funds by category</h3>
              <p>Select a bar to filter the directory.</p>
              {distribution.map((item) => (
                <button
                  type="button"
                  key={item.name}
                  aria-pressed={category === item.name}
                  onClick={() =>
                    update("category", category === item.name ? "" : item.name)
                  }
                >
                  <span>{item.name}</span>
                  <meter
                    min={0}
                    max={distribution[0].count}
                    value={item.count}
                  />
                  <strong>{item.count}</strong>
                </button>
              ))}
            </div>
            <div className="card panel dashboard-distribution">
              <h3>Historical behaviour profiles</h3>
              <p>Select a profile to explore its funds.</p>
              {profiles.data?.clusters.map((item) => (
                <button
                  type="button"
                  key={item.cluster_id}
                  aria-pressed={cluster === String(item.cluster_id)}
                  onClick={() =>
                    update(
                      "profile",
                      cluster === String(item.cluster_id)
                        ? ""
                        : String(item.cluster_id),
                    )
                  }
                >
                  <span>{item.name}</span>
                  <meter
                    min={0}
                    max={profiles.data.eligible_count}
                    value={item.size}
                  />
                  <strong>{item.size}</strong>
                </button>
              ))}
            </div>
          </div>
        </Section>
        <section className="card filter-panel" aria-label="Fund filters">
          <div className="filter-grid">
            <label>
              Search funds
              <input
                type="search"
                value={query}
                onChange={(event) => {
                  update("search", event.target.value, true);
                }}
                placeholder="Fund name or management company"
              />
            </label>
            <label>
              Management company
              <select
                value={manager}
                onChange={(event) => update("manager", event.target.value)}
              >
                <option value="">All companies</option>
                {managers.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Historical period
              <select
                value={period}
                onChange={(event) => update("period", event.target.value)}
              >
                {ranges.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Sort funds
              <select
                value={sort}
                onChange={(event) => update("sort", event.target.value)}
              >
                <option value="name">Fund name</option>
                <option value="nav">Latest NAV per unit</option>
                <option value="change">
                  Highest reported{" "}
                  {returnKey === "return_3m_pct" ? "three" : "six"}-month NAV
                  change
                </option>
              </select>
            </label>
            <label>
              Fund category{" "}
              <select
                value={category}
                onChange={(event) => update("category", event.target.value)}
              >
                <option value="">All categories</option>
                {categories.data?.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Historical behaviour profile{" "}
              <select
                value={cluster}
                onChange={(event) => update("profile", event.target.value)}
                disabled={!profiles.data}
              >
                <option value="">All profiles</option>
                {profiles.data?.clusters.map((item) => (
                  <option key={item.cluster_id} value={item.cluster_id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Volatility forecast availability{" "}
              <select
                value={forecast}
                onChange={(event) => update("forecast", event.target.value)}
                disabled={!forecasts.data}
              >
                <option value="">All funds</option>
                <option value="yes">Available</option>
                <option value="no">Unavailable</option>
              </select>
            </label>
          </div>
          <div className="actions">
            <Button
              variant="outline"
              aria-pressed={!table}
              onClick={() => update("view", "")}
            >
              Card view
            </Button>
            <Button
              variant="outline"
              aria-pressed={table}
              onClick={() => update("view", "table")}
            >
              Detailed table
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                setParams({});
              }}
            >
              Clear Filters
            </Button>
          </div>
          {(query || category || manager || cluster || forecast) && (
            <p aria-live="polite">
              Active filters:{" "}
              {[
                query && "Search: " + query,
                category,
                manager,
                profiles.data?.clusters.find(
                  (item) => String(item.cluster_id) === cluster,
                )?.name,
                forecast &&
                  (forecast === "yes"
                    ? "Forecast available"
                    : "Forecast unavailable"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </section>
        <details className="card panel">
          <summary>What do these terms mean?</summary>
          <dl>
            {terms.map(([term, meaning]) => (
              <div key={term}>
                <dt>
                  <strong>{term}</strong>
                </dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </details>
        <State
          loading={results.isPending || remainder.isPending}
          error={
            results.error ||
            remainder.error ||
            categories.error ||
            profiles.error ||
            forecasts.error
          }
          empty={
            results.data && remainder.data && !shown.length
              ? "No funds match the selected filters."
              : undefined
          }
        />
        <p aria-live="polite">
          {rows.length} matching funds. Profiles reflect the latest available
          shared snapshot.
        </p>
        {table ? (
          <FundTable
            funds={shown}
            profiles={profiles.data?.funds}
            forecastFunds={forecasts.data}
          />
        ) : (
          <div className="grid two">
            {shown.map((fund) => (
              <FundCard
                key={fund.fund_id}
                fund={fund}
                profile={profileMap.get(fund.fund_id)}
                period={period}
                forecast={forecasts.data?.find(
                  (row) => row.fund_id === fund.fund_id,
                )}
              />
            ))}
          </div>
        )}
        {pages > 1 && (
          <div className="pagination">
            <Button
              disabled={page <= 1}
              onClick={() => update("page", String(page - 1))}
            >
              Previous
            </Button>
            <span>
              Page {Math.min(page, pages)} of {pages}
            </span>
            <Button
              disabled={page >= pages}
              onClick={() => update("page", String(page + 1))}
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
