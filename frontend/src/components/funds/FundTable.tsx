import { Link } from "react-router-dom";
import { intelligenceLink } from "../../hooks/journey";
import { ArrowUpRight } from "lucide-react";
import type { Fund, Schema } from "../../types";
import { currency, dateLabel, money, number } from "../../utils/formatting";
import { Change, TableScroll } from "../common/Display";
export function FundTable({
  funds,
  history = false,
  profiles,
  forecastFunds,
}: {
  funds: Fund[];
  history?: boolean;
  profiles?: Schema["BehaviourPoint"][];
  forecastFunds?: Schema["ForecastFund"][];
}) {
  return (
    <TableScroll
      label={
        history ? "Recent historical observations" : "Fund explorer results"
      }
    >
      <table>
        <thead>
          <tr>
            {!history &&
              ["Fund", "Category", "Management company"].map((name) => (
                <th key={name} scope="col">
                  {name}
                </th>
              ))}
            {[
              "NAV per unit",
              "Reported total NAV",
              "1M change",
              "3M change",
              "6M change",
              "Observation date",
              ...(history
                ? []
                : [
                    "Historical volatility (6M)",
                    "Behaviour profile",
                    "Analysis",
                  ]),
            ].map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {funds.map((fund) => {
            const profile = profiles?.find(
              (item) => item.fund_id === fund.fund_id,
            );
            const available = forecastFunds?.some(
              (item) => item.fund_id === fund.fund_id,
            );
            const route = "/funds/" + encodeURIComponent(fund.fund_id);
            return (
              <tr key={fund.fund_id + fund.date}>
                {!history && (
                  <>
                    <th scope="row">{fund.fund_name}</th>
                    <td>
                      <span className="badge">
                        {fund.fund_category?.toLowerCase() ?? "—"}
                      </span>
                    </td>
                    <td>{fund.management_company ?? "—"}</td>
                  </>
                )}
                <td>{money(fund.nav_per_unit, currency(fund.currency))}</td>
                <td>
                  {money(fund.total_nav_reported, currency(fund.currency))}
                </td>
                <td>
                  <Change value={fund.return_1m_pct} />
                </td>
                <td>
                  <Change value={fund.return_3m_pct} />
                </td>
                <td>
                  <Change value={fund.return_6m_pct} />
                </td>
                <td>{dateLabel(fund.date)}</td>
                {!history && (
                  <>
                    <td>
                      {profile
                        ? number(profile.volatility_pp, 4) + " pp"
                        : "Unavailable"}
                    </td>
                    <td>
                      {profile ? (
                        <Link
                          className="text-link"
                          to={
                            route +
                            "?profileDate=" +
                            profile.observation_date +
                            "#behaviour-profile"
                          }
                        >
                          {profile.cluster_name}
                        </Link>
                      ) : (
                        "Unavailable"
                      )}
                    </td>
                    <td>
                      <div className="fund-actions">
                        <Link className="text-link nowrap" to={route}>
                          View Fund Details <ArrowUpRight size={14} />
                        </Link>
                        {available ? (
                          <Link
                            className="text-link"
                            to={intelligenceLink(
                              fund.fund_id,
                              forecastFunds?.find(
                                (item) => item.fund_id === fund.fund_id,
                              )?.dates[0],
                            )}
                          >
                            Generate Future Outlook
                          </Link>
                        ) : (
                          <span className="muted">
                            {forecastFunds
                              ? "Forecast unavailable"
                              : "Checking forecast eligibility"}
                          </span>
                        )}
                      </div>
                    </td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroll>
  );
}
