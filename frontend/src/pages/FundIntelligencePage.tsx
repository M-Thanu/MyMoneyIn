import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  useDataset,
  useForecastFunds,
  useFund,
  useHistory,
} from "../hooks/queries";
import {
  comparisonLink,
  intelligenceLink,
  toggleFund,
  useJourney,
  visit,
} from "../hooks/journey";
import { dateLabel, number } from "../utils/formatting";
import { inRange } from "../utils/dates";
import {
  historical,
  historyText,
  drawdownText,
  volatilityText,
  peerText,
} from "../utils/interpretation";
import { FinancialChart, colors } from "../components/charts/FinancialChart";
import { Hero } from "../components/layout/Hero";
import { RangeControl, Section, State } from "../components/common/Display";
import { Button, buttonVariants } from "../components/ui/Button";
import { api } from "../services/api";

const signed = (value: number | null, unit: string) =>
  value == null ? "Unavailable" : number(value, 4) + " " + unit;
export const unsupported =
  "Future volatility forecasting is currently available only for eligible income funds. You can still explore this fund’s historical behaviour and similar funds.";

function Report({ id }: { id: string }) {
  const fund = useFund(id);
  const history = useHistory(id, {});
  const eligible = useForecastFunds();
  const sources = useDataset();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const journey = useJourney();
  const record = fund.data?.latest_record;
  const day =
    params.get("date") || params.get("profileDate") || record?.date || "";
  const range =
    (["3M", "6M", "1Y", "All"] as const).find(
      (value) => value === params.get("period"),
    ) ?? "6M";
  const rows = history.data?.observations ?? [];
  const observed = rows.some((row) => row.date === day);
  const h = historical(
    rows.filter((row) => row.date <= day && inRange(row.date, day, range)),
  );
  const peers = useQuery({
    queryKey: ["peers", id, day],
    queryFn: ({ signal }) => api.peers(id, day, signal),
    enabled: observed,
    retry: false,
  });
  const peer = peers.data;
  const dates = eligible.data?.find((row) => row.fund_id === id)?.dates ?? [];
  useEffect(() => {
    if (record && observed) visit({ id, name: record.fund_name, date: day });
  }, [record, id, day, observed]);
  function selectDate(date: string) {
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete("profileDate");
      next.delete("forecast");
      next.delete("explain");
      next.set("date", date);
      return next;
    });
  }
  const peerIds = peer?.peers.map((item) => item.fund.fund_id) ?? [];
  const summaryPeers = peer
    ? "The fund shares the " +
      peer.profile.name.toLowerCase() +
      " historical profile with " +
      (peer.profile.size - 1) +
      " other funds at this date." +
      (peer.peers[0]
        ? " Its closest observed peer is " + peer.peers[0].fund.fund_name + "."
        : "")
    : "A behaviour profile is unavailable for this date.";
  return (
    <>
      <Hero
        title={record?.fund_name ?? "Fund Details"}
        eyebrow="Fund Details"
        art="intelligence"
        description={
          record
            ? [record.management_company, record.fund_category].join(" · ")
            : "Understand how a Sri Lankan unit trust has behaved."
        }
      />
      <article className="wrap content intelligence-report">
        <div className="breadcrumb screen-only">
          <Link to="/funds">Discover Funds</Link>
          <span>Fund Details</span>
        </div>
        <State
          loading={fund.isPending || history.isPending}
          error={fund.error || history.error}
        />
        {record && (
          <>
            <div className="report-print-brand">
              <strong>MyMoneyIn</strong>
              <br />
              Know Your Funds Better.
            </div>
            <Section title="At a Glance">
              <div className="actions screen-only">
                <label>
                  Observation date{" "}
                  <select
                    value={day}
                    onChange={(event) => selectDate(event.target.value)}
                  >
                    {!observed && <option value={day}>Unavailable date</option>}
                    {rows
                      .slice()
                      .reverse()
                      .map((row) => (
                        <option value={row.date} key={row.date}>
                          {dateLabel(row.date)}
                        </option>
                      ))}
                  </select>
                </label>
                <Button
                  variant="outline"
                  onClick={() => toggleFund(id)}
                  disabled={
                    !journey.compare.includes(id) && journey.compare.length >= 5
                  }
                >
                  {journey.compare.includes(id)
                    ? "Remove from comparison"
                    : "Add to Comparison"}
                </Button>
              </div>
              <p>
                <strong>{record.fund_name}</strong> ·{" "}
                {record.management_company} · {record.fund_category}
              </p>
              <p>
                Observation date {dateLabel(day)}. Available records through the
                selected date {dateLabel(rows[0]?.date)} to {dateLabel(h.last)}.
              </p>
              <p>
                {observed
                  ? historyText(h)
                  : "This fund has no report on the requested date. Select an available observation above."}
              </p>
              {observed && (
                <p className="muted">
                  The unit value is based on reported month-end NAV. Current
                  activity and distributions are unverified.
                </p>
              )}
            </Section>
            {observed && (
              <>
                <Section
                  title="How has this fund behaved?"
                  action={
                    <RangeControl
                      value={range}
                      onChange={(value) =>
                        setParams((current) => {
                          const next = new URLSearchParams(current);
                          next.set("period", value);
                          return next;
                        })
                      }
                    />
                  }
                >
                  <p>
                    {dateLabel(h.first)} to {dateLabel(h.last)}. Gaps indicate
                    missing observations. Changes use adjacent calendar months.
                  </p>
                  <div className="grid two">
                    <div className="card panel">
                      <h3>How did the unit value move?</h3>
                      <p>
                        {historyText(h)} Overall change {signed(h.total, "%")}.
                      </p>
                      <FinancialChart
                        title="NAV per unit"
                        unit={record.currency ?? "LKR"}
                        data={h.chart}
                        series={[
                          { key: "nav", name: "Unit value", color: colors[0] },
                        ]}
                      />
                      <p>
                        {drawdownText(h.drawdown)} This comparison uses observed
                        month-end values.
                      </p>
                    </div>
                    <div className="card panel">
                      <h3>How much did monthly changes differ?</h3>
                      <p>{volatilityText(h.volatility)}</p>
                      <FinancialChart
                        title="Monthly NAV change"
                        kind="bar"
                        unit="%"
                        data={h.chart}
                        series={[
                          {
                            key: "change",
                            name: "Monthly change",
                            color: colors[0],
                          },
                        ]}
                      />
                      <p>
                        {h.up} increased · {h.down} decreased · {h.flat}{" "}
                        unchanged. Highest monthly change {signed(h.best, "%")};
                        lowest {signed(h.worst, "%")}.
                      </p>
                      <p>Historical volatility {signed(h.volatility, "pp")}.</p>
                    </div>
                  </div>
                </Section>
                <Section
                  title="Which funds have behaved like this one?"
                  id="peers"
                >
                  <State
                    loading={peers.isFetching}
                    empty={
                      peers.error?.message.startsWith("No eligible")
                        ? "A profile needs seven consecutive positive observations and an available research snapshot."
                        : undefined
                    }
                    error={
                      peers.error?.message.startsWith("No eligible")
                        ? null
                        : peers.error
                    }
                  />
                  {peer && (
                    <>
                      <div className="card panel">
                        <h3>{peer.profile.name}</h3>
                        <p>
                          {summaryPeers} Profiles describe historical patterns.
                        </p>
                        <p>
                          {volatilityText(
                            peer.fund.volatility_pp,
                            peer.profile.median_volatility_pp,
                          )}{" "}
                          This fund {signed(peer.fund.volatility_pp, "pp")};
                          profile median{" "}
                          {signed(peer.profile.median_volatility_pp, "pp")}.
                        </p>
                        <p>
                          Mean monthly change{" "}
                          {signed(peer.fund.mean_return_pct, "%")} (profile
                          median {signed(peer.profile.median_return_pct, "%")}).
                          Observed drawdown{" "}
                          {signed(peer.fund.drawdown_pct, "%")} (profile median{" "}
                          {signed(peer.profile.median_drawdown_pct, "%")}).
                        </p>
                      </div>
                      <div className="grid two">
                        {peer.peers.map(({ fund: item }) => (
                          <article className="card panel" key={item.fund_id}>
                            <h3>
                              <Link
                                to={
                                  "/funds/" +
                                  encodeURIComponent(item.fund_id) +
                                  "?date=" +
                                  day
                                }
                              >
                                {item.fund_name}
                              </Link>
                            </h3>
                            <p>{peerText(peer.fund, item)}</p>
                            <p>
                              Monthly volatility{" "}
                              {signed(item.volatility_pp, "pp")} · Average
                              monthly change {signed(item.mean_return_pct, "%")}{" "}
                              · Drawdown {signed(item.drawdown_pct, "%")}
                            </p>
                            <Link to={comparisonLink([id, item.fund_id], day)}>
                              Compare with this peer
                            </Link>
                          </article>
                        ))}
                      </div>
                      <p className="screen-only">
                        <Link
                          className="text-link"
                          to={
                            "/behaviour?date=" +
                            day +
                            "&cluster=" +
                            peer.fund.cluster_id
                          }
                        >
                          Explore the complete historical profile
                        </Link>
                      </p>
                    </>
                  )}
                </Section>
                <Section title="Explore a future outlook" id="outlook">
                  <State loading={eligible.isPending} error={eligible.error} />
                  {dates.length > 0 ? (
                    <Link
                      className={buttonVariants()}
                      to={intelligenceLink(
                        id,
                        dates.includes(day) ? day : dates[0],
                      )}
                    >
                      Generate Future Outlook
                    </Link>
                  ) : (
                    eligible.data && <p>{unsupported}</p>
                  )}
                </Section>
                <Section title="Historical summary">
                  <p>
                    {historyText(h)} {summaryPeers}
                  </p>
                  <p>Reported NAV changes omit any unverified distributions.</p>
                  {sources.data && (
                    <p>
                      Data sources{" "}
                      {Object.entries(sources.data.sources).map(
                        ([name, url]) => (
                          <a key={url} href={url}>
                            {name} ·{" "}
                          </a>
                        ),
                      )}
                    </p>
                  )}
                  <div className="actions screen-only">
                    {!!peerIds.length && (
                      <Link
                        className={buttonVariants({ variant: "outline" })}
                        to={comparisonLink([id, ...peerIds.slice(0, 4)], day)}
                      >
                        Compare Similar Funds
                      </Link>
                    )}
                    <Link to="/funds">Explore Another Fund</Link>
                    <Link to={"/market?fund=" + id + "&date=" + day}>
                      View Relevant Market Indicators
                    </Link>
                    <Button onClick={() => window.print()}>
                      Download Fund History
                    </Button>
                  </div>
                  <p className="muted screen-only">
                    Choose Save as PDF in your browser’s print dialog.
                  </p>
                </Section>
              </>
            )}
          </>
        )}
        {!record && !fund.isPending && (
          <Button onClick={() => navigate("/intelligence")}>
            Choose another fund
          </Button>
        )}
      </article>
    </>
  );
}
export default function FundDetailsPage() {
  const { fundId } = useParams();
  return fundId ? <Report key={fundId} id={fundId} /> : null;
}
