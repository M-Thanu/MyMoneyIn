import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import { useClusters, useForecastFunds } from "../../hooks/queries";
import { comparisonLink, intelligenceLink } from "../../hooks/journey";
import { api } from "../../services/api";
import { dateLabel, number } from "../../utils/formatting";
import { peerText, volatilityText } from "../../utils/interpretation";
import { Section, State } from "../common/Display";
import type { Schema } from "../../types";

const palette = ["#285b45", "#a77520"];
export default function HomeClustering() {
  const clusters = useClusters(),
    forecasts = useForecastFunds();
  const snapshot = clusters.data;
  const [search, setSearch] = useState("");
  const [id, setId] = useState("");
  const point = snapshot?.funds.find((row) => row.fund_id === id);
  const group = snapshot?.clusters.find(
    (row) => row.cluster_id === point?.cluster_id,
  );
  const day = snapshot?.observation_date ?? "";
  const peers = useQuery({
    queryKey: ["peers", id, day],
    queryFn: ({ signal }) => api.peers(id, day, signal),
    enabled: !!point,
    retry: false,
  });
  const forecast = forecasts.data?.find((row) => row.fund_id === id);
  const matching =
    snapshot?.funds.filter(
      (row) =>
        row.fund_id === id ||
        row.fund_name.toLowerCase().includes(search.trim().toLowerCase()),
    ) ?? [];
  return (
    <Section
      id="clustering"
      title="Discover How Funds Behave"
      description="Funds with different names, categories and management companies can still exhibit similar financial behaviour. MyMoneyIn uses machine learning to discover these historical patterns."
    >
      <p className="eyebrow">Machine Learning · GMM Clustering</p>
      <State
        loading={clusters.isPending}
        error={clusters.error}
        retry={() => clusters.refetch()}
      />
      {snapshot && (
        <>
          <div className="grid two">
            {snapshot.clusters.map((item, index) => (
              <article
                className="card panel cluster-profile-card"
                style={{ borderTopColor: palette[index] }}
                key={item.cluster_id}
              >
                <h3>{item.name}</h3>
                <p>
                  {item.size} funds · {dateLabel(day)}
                </p>
                <p>
                  {item.median_volatility_pp ===
                  Math.min(
                    ...snapshot.clusters.map((row) => row.median_volatility_pp),
                  )
                    ? "Funds in this group had a lower median spread in monthly unit-value changes."
                    : "Funds in this group had a higher median spread in monthly unit-value changes."}
                </p>
                <p>
                  Group medians{" "}
                  <strong>{number(item.median_volatility_pp, 4)} pp</strong>{" "}
                  volatility ·{" "}
                  <strong>{number(item.median_return_pct, 3)}%</strong> average
                  monthly change ·{" "}
                  <strong>{number(item.median_drawdown_pct, 3)}%</strong>{" "}
                  drawdown.
                </p>
              </article>
            ))}
          </div>
          <div className="card panel">
            <h3>How do funds differ?</h3>
            <p>
              Each dot is one fund. The horizontal axis shows its average
              monthly NAV change. The vertical axis shows how much those monthly
              changes varied. The model also uses six-month drawdown.
            </p>
            <div
              role="group"
              aria-label="Interactive historical behaviour scatter plot"
            >
              <ResponsiveContainer
                width="100%"
                height={340}
                initialDimension={{ width: 650, height: 340 }}
              >
                <ScatterChart
                  margin={{ bottom: 20, left: 6, right: 24, top: 10 }}
                >
                  <CartesianGrid stroke="#e3e7df" />
                  <Legend verticalAlign="top" />
                  <XAxis
                    type="number"
                    dataKey="mean_return_pct"
                    tick={{ fontSize: 11 }}
                    label={{
                      value: "Average monthly NAV change (%)",
                      position: "insideBottom",
                      offset: -13,
                    }}
                  />
                  <YAxis
                    type="number"
                    dataKey="volatility_pp"
                    tick={{ fontSize: 11 }}
                    label={{
                      value: "Historical volatility (pp)",
                      angle: -90,
                      position: "insideLeft",
                    }}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: "4 4" }}
                    content={({ active, payload }) => {
                      const item = payload?.[0]?.payload as
                        | Schema["BehaviourPoint"]
                        | undefined;
                      return active && item ? (
                        <div className="card panel">
                          <strong>{item.fund_name}</strong>
                          <p>{item.category}</p>
                          <p>{item.cluster_name}</p>
                        </div>
                      ) : null;
                    }}
                  />
                  {snapshot.clusters.map((item, index) => {
                    const rows = snapshot.funds.filter(
                      (row) => row.cluster_id === item.cluster_id,
                    );
                    return (
                      <Scatter
                        key={item.cluster_id}
                        name={item.name}
                        data={rows}
                        fill={palette[index]}
                        isAnimationActive={false}
                        onClick={(event) => {
                          if (event.payload?.fund_id)
                            setId(String(event.payload.fund_id));
                        }}
                      >
                        {rows.map((row) => (
                          <Cell
                            key={row.fund_id}
                            fillOpacity={id && row.fund_id !== id ? 0.32 : 1}
                            stroke={row.fund_id === id ? "#0d3024" : "none"}
                            strokeWidth={row.fund_id === id ? 3 : 0}
                          />
                        ))}
                      </Scatter>
                    );
                  })}
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            <div className="controls-grid">
              <label>
                Search plotted funds
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Fund name"
                />
              </label>
              <label>
                Select a plotted fund
                <select
                  value={id}
                  onChange={(event) => setId(event.target.value)}
                >
                  <option value="">Choose a fund</option>
                  {matching.map((row) => (
                    <option value={row.fund_id} key={row.fund_id}>
                      {row.fund_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {!matching.length && <p>No plotted funds match the search.</p>}
          </div>
          <p>
            These groups connect funds with similar observed monthly behaviour
            across categories and managers. The profiles describe the past.
          </p>
          {point && group && (
            <div className="card panel">
              <h3>{point.fund_name}</h3>
              <p>
                <strong>{group.name}</strong> · {dateLabel(day)}
              </p>
              <p>
                {volatilityText(
                  point.volatility_pp,
                  group.median_volatility_pp,
                )}{" "}
                The GMM groups the fund using the combination of variability,
                average change and drawdown.
              </p>
              <p>
                Fund versus group median: volatility{" "}
                {number(point.volatility_pp, 4)} vs{" "}
                {number(group.median_volatility_pp, 4)} pp; average monthly
                change {number(point.mean_return_pct, 3)}% vs{" "}
                {number(group.median_return_pct, 3)}%; drawdown{" "}
                {number(point.drawdown_pct, 3)}% vs{" "}
                {number(group.median_drawdown_pct, 3)}%.
              </p>
              <State loading={peers.isFetching} error={peers.error} />
              {peers.data && (
                <>
                  <h4>Closest historical peers</h4>
                  <ul>
                    {peers.data.peers.slice(0, 3).map(({ fund }) => (
                      <li key={fund.fund_id}>
                        <Link
                          to={
                            "/funds/" +
                            encodeURIComponent(fund.fund_id) +
                            "?date=" +
                            day
                          }
                        >
                          {fund.fund_name}
                        </Link>{" "}
                        · {peerText(point, fund)}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <div className="actions">
                <Link to={"/funds?profile=" + group.cluster_id}>
                  Explore Funds in This Profile
                </Link>
                {peers.data?.peers.length ? (
                  <Link
                    to={comparisonLink(
                      [
                        id,
                        ...peers.data.peers
                          .slice(0, 3)
                          .map((row) => row.fund.fund_id),
                      ],
                      day,
                    )}
                  >
                    Compare Similar Funds
                  </Link>
                ) : null}
                <Link to={"/funds/" + encodeURIComponent(id) + "?date=" + day}>
                  View Fund Details
                </Link>
                {forecast && (
                  <Link
                    to={intelligenceLink(
                      id,
                      forecast.dates.includes(day) ? day : forecast.dates[0],
                    )}
                  >
                    Generate Future Outlook
                  </Link>
                )}
              </div>
            </div>
          )}
          <p>
            <Link to="/methodology">Behind the Intelligence</Link>
          </p>
        </>
      )}
    </Section>
  );
}
