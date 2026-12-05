import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { Fund } from "../../types";
import { currency, dateLabel, money } from "../../utils/formatting";
import { Change, TableScroll } from "../common/Display";
export function FundTable({
  funds,
  history = false,
}: {
  funds: Fund[];
  history?: boolean;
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
              ...(history ? [] : ["Analysis"]),
            ].map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {funds.map((fund) => (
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
              <td>{money(fund.total_nav_reported, currency(fund.currency))}</td>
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
                <td>
                  <Link
                    className="text-link nowrap"
                    to={"/funds/" + encodeURIComponent(fund.fund_id)}
                  >
                    Analyze Fund <ArrowUpRight size={14} />
                  </Link>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}
