import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  CartesianGrid,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Hero } from "../components/layout/Hero";
import {
  Section,
  State,
  Stat,
  TableScroll,
} from "../components/common/Display";
import { NamedBars } from "../components/charts/ResearchCharts";
import { useClusterDates, useClusters } from "../hooks/queries";
import { dateLabel, number } from "../utils/formatting";
import type { Schema } from "../types";
const colors = ["#285b45", "#a87820"];

function featureBands(
  funds: Schema["BehaviourPoint"][],
  clusterId: number,
  feature: "volatility_pp" | "mean_return_pct" | "drawdown_pct",
  unit: string,
) {
  const all = funds.map((row) => row[feature]);
  if (!all.length) return [];
  const lo = Math.min(...all),
    hi = Math.max(...all);
  const width = (hi - lo) / 4;
  const members = funds.filter((row) => row.cluster_id === clusterId);
  if (!width)
    return [{ label: number(lo, 2) + " " + unit, value: members.length }];
  const counts = [0, 0, 0, 0];
  for (const row of members) {
    const index = Math.min(3, Math.floor((row[feature] - lo) / width));
    counts[index] += 1;
  }
  return counts.map((value, index) => ({
    label:
      number(lo + index * width, 2) +
      " to " +
      number(lo + (index + 1) * width, 2) +
      " " +
      unit,
    value,
  }));
}

export default function FundBehaviourPage() {
  const [params] = useSearchParams();
  const [date, setDate] = useState(params.get("date") || "");
  const [cluster, setCluster] = useState<number | null>(
    params.has("cluster") ? Number(params.get("cluster")) : null,
  );
  const dates = useClusterDates();
  const data = useClusters(date || undefined);
  const navigate = useNavigate();
  const snapshot = data.data;
  const members = useMemo(
    () =>
      snapshot?.funds.filter(
        (fund) => cluster === null || fund.cluster_id === cluster,
      ) ?? [],
    [snapshot, cluster],
  );
  return (
    <>
      <Hero
        title="Fund Behaviour"
        description="Discover groups of Sri Lankan unit trusts with similar historical patterns, using six months of observed NAV changes."
        art="intelligence"
      />
      <div className="wrap content">
        <Section
          title="Historical behaviour profiles"
          description="Each fund needs seven consecutive positive month-end NAV observations. The fitted Gaussian mixture model assigns membership based on historical return, volatility and drawdown."
        >
          <label className="bounded-field">
            Profile observation date
            <select
              value={date}
              disabled={!dates.data?.length}
              onChange={(event) => {
                setDate(event.target.value);
                setCluster(null);
              }}
            >
              <option value="">Latest eligible snapshot</option>
              {dates.data?.map((day) => (
                <option value={day} key={day}>
                  {dateLabel(day)}
                </option>
              ))}
            </select>
          </label>
          <State
            loading={data.isPending || dates.isPending}
            error={data.error ?? dates.error}
            retry={() => {
              void data.refetch();
              void dates.refetch();
            }}
          />
          {snapshot && (
            <>
              <p className="muted">
                {dateLabel(snapshot.observation_date)} ·{" "}
                {snapshot.eligible_count} eligible funds · GMM{" "}
                {snapshot.version}
              </p>
              <div className="grid two">
                {snapshot.clusters.map((item) => (
                  <Stat
                    key={item.cluster_id}
                    name={item.name}
                    value={item.size + " funds"}
                    detail={
                      <>
                        Median volatility {number(item.median_volatility_pp, 4)}{" "}
                        pp · Average monthly change median{" "}
                        {number(item.median_return_pct)}% · Median drawdown{" "}
                        {number(item.median_drawdown_pct)}%
                      </>
                    }
                  />
                ))}
              </div>
            </>
          )}
        </Section>
        {snapshot && (
          <>
            <Section
              title="Fund behaviour scatter"
              description="Each point is one fund. Select a point or use the fund links below to open its details."
            >
              <div
                className="card panel"
                role="group"
                aria-label="Historical NAV change against volatility"
              >
                <ResponsiveContainer
                  width="100%"
                  height={320}
                  initialDimension={{ width: 650, height: 320 }}
                >
                  <ScatterChart
                    margin={{ left: 16, right: 20, top: 18, bottom: 26 }}
                  >
                    <CartesianGrid stroke="#e2e5dc" />
                    <XAxis
                      type="number"
                      dataKey="mean_return_pct"
                      name="Average monthly NAV change"
                      unit="%"
                      label={{
                        value: "Average monthly NAV change (%)",
                        position: "insideBottom",
                        offset: -15,
                      }}
                    />
                    <YAxis
                      type="number"
                      dataKey="volatility_pp"
                      name="Historical volatility"
                      unit=" pp"
                      label={{
                        value: "Historical volatility (pp)",
                        angle: -90,
                        position: "insideLeft",
                      }}
                    />
                    <Tooltip
                      content={({ active, payload }) => {
                        const fund = payload?.[0]?.payload as
                          | Schema["BehaviourPoint"]
                          | undefined;
                        return active && fund ? (
                          <div className="chart-tooltip">
                            <strong>{fund.fund_name}</strong>
                            <p>{fund.cluster_name}</p>
                            <p>
                              Volatility {number(fund.volatility_pp, 4)} pp ·
                              Change {number(fund.mean_return_pct)}%
                            </p>
                            <p>Drawdown {number(fund.drawdown_pct)}%</p>
                          </div>
                        ) : null;
                      }}
                    />
                    {snapshot.clusters.map((item, index) => (
                      <Scatter
                        key={item.cluster_id}
                        name={item.name}
                        fill={colors[index % colors.length]}
                        isAnimationActive={false}
                        data={snapshot.funds.filter(
                          (fund) => fund.cluster_id === item.cluster_id,
                        )}
                        onClick={(point) => {
                          if (point.payload?.fund_id)
                            navigate(
                              "/funds/" +
                                encodeURIComponent(
                                  String(point.payload.fund_id),
                                ) +
                                "?profileDate=" +
                                snapshot.observation_date,
                            );
                        }}
                      />
                    ))}
                  </ScatterChart>
                </ResponsiveContainer>
                <div className="split">
                  {snapshot.clusters.map((item, index) => (
                    <span
                      key={item.cluster_id}
                      style={{ color: colors[index % colors.length] }}
                    >
                      {item.name}
                    </span>
                  ))}
                </div>
              </div>
            </Section>
            <Section
              title="Explore cluster funds"
              description="Membership probability measures how closely the GMM assigns a fund to a profile. It does not measure future financial losses."
            >
              <div className="segmented" aria-label="Cluster filters">
                <button
                  type="button"
                  aria-pressed={cluster === null}
                  onClick={() => setCluster(null)}
                >
                  All profiles
                </button>
                {snapshot.clusters.map((row) => (
                  <button
                    key={row.cluster_id}
                    type="button"
                    aria-pressed={cluster === row.cluster_id}
                    onClick={() => setCluster(row.cluster_id)}
                  >
                    {row.name}
                  </button>
                ))}
              </div>
              <TableScroll label="Funds by historical profile">
                <table>
                  <thead>
                    <tr>
                      <th>Fund</th>
                      <th>Profile</th>
                      <th>Category</th>
                      <th>Manager</th>
                      <th>Volatility (pp)</th>
                      <th>Mean NAV change (%)</th>
                      <th>Drawdown (%)</th>
                      <th>Membership</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((row) => (
                      <tr key={row.fund_id}>
                        <th scope="row">
                          <Link
                            className="text-link"
                            to={
                              "/funds/" +
                              encodeURIComponent(row.fund_id) +
                              "?profileDate=" +
                              snapshot.observation_date
                            }
                          >
                            {row.fund_name}
                          </Link>
                        </th>
                        <td>{row.cluster_name}</td>
                        <td>{row.category}</td>
                        <td>{row.manager}</td>
                        <td>{number(row.volatility_pp, 4)}</td>
                        <td>{number(row.mean_return_pct)}</td>
                        <td>{number(row.drawdown_pct)}</td>
                        <td>
                          {number(
                            100 * (row.membership[String(row.cluster_id)] ?? 0),
                            1,
                          )}
                          %
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TableScroll>
            </Section>
            <Section
              title="Compare historical behaviours"
              description="The profiles can contain funds from different managers or categories. Each distribution uses the selected observation date."
            >
              <div className="grid two">
                <div className="card panel">
                  <h3>Cluster sizes</h3>
                  <NamedBars
                    title="Cluster sizes"
                    unit="Funds"
                    rows={snapshot.clusters.map((item, index) => ({
                      label: item.name,
                      value: item.size,
                      color: colors[index % 2],
                    }))}
                  />
                </div>
                {snapshot.clusters.map((item) => (
                  <div className="card panel" key={item.cluster_id}>
                    <h3>{item.name}</h3>
                    <NamedBars
                      title={item.name + " category distribution"}
                      unit="Funds"
                      rows={Object.entries(item.categories).map(
                        ([label, value]) => ({ label, value }),
                      )}
                    />
                    <details>
                      <summary>Management company distribution</summary>
                      <ul>
                        {Object.entries(item.managers).map(([name, count]) => (
                          <li key={name}>
                            {name} · {count}
                          </li>
                        ))}
                      </ul>
                    </details>
                    {(
                      [
                        ["volatility_pp", "Volatility", "pp"],
                        ["mean_return_pct", "Average NAV change", "%"],
                        ["drawdown_pct", "Drawdown", "%"],
                      ] as const
                    ).map(([field, label, unit]) => (
                      <div key={field}>
                        <h4>{label}</h4>
                        <NamedBars
                          title={item.name + " " + label}
                          unit="Funds per band"
                          rows={featureBands(
                            snapshot.funds,
                            item.cluster_id,
                            field,
                            unit,
                          )}
                        />
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <p className="notice">
                These groups summarize observed history. Volatility profiles
                describe variation in NAV changes and do not predict performance
                or investment suitability.
              </p>
            </Section>
          </>
        )}
      </div>
    </>
  );
}
