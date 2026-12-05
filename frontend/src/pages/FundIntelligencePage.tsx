import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  CalendarDays,
  Coins,
  Scale,
  Users,
  Wallet,
} from "lucide-react";
import { useFund, useHistory } from "../hooks/queries";
import { currency, dateLabel, money, number } from "../utils/formatting";
import { inRange, monthSeries, type Range } from "../utils/dates";
import { FinancialChart, colors } from "../components/charts/FinancialChart";
import { Hero } from "../components/layout/Hero";
import {
  RangeControl,
  Section,
  Stat,
  State,
} from "../components/common/Display";
import { FundPicker } from "../components/funds/FundPicker";
import { FundTable } from "../components/funds/FundTable";
import { Forecast } from "../components/predictions/Forecast";
import { buttonVariants } from "../components/ui/Button";

function HistoricalPerformance({
  id,
  currencyCode,
}: {
  id: string;
  currencyCode: string;
}) {
  const [range, setRange] = useState<Range>("1Y");
  const history = useHistory(id, {});
  const rows = history.data?.observations ?? [];
  const series = monthSeries(rows)
    .filter((point) =>
      inRange(point.date, rows.at(-1)?.date ?? point.date, range),
    )
    .map(({ date, row }) => ({
      date,
      nav: row?.nav_per_unit ?? null,
      change: row?.return_1m_pct ?? null,
    }));
  return (
    <Section
      title="Historical performance"
      description="Monthly source observations. Gaps indicate missing values or months."
      action={<RangeControl value={range} onChange={setRange} />}
    >
      <State
        loading={history.isPending}
        error={history.error}
        retry={() => history.refetch()}
        empty={
          history.data && !rows.length
            ? "No historical observations."
            : undefined
        }
      />
      {!!series.length && (
        <>
          <div className="chart-grid">
            <div className="card panel">
              <h3>NAV per unit {currencyCode && "(" + currencyCode + ")"}</h3>
              <FinancialChart
                title="NAV per unit"
                kind="area"
                unit={currencyCode}
                data={series}
                series={[
                  { key: "nav", name: "NAV per unit", color: colors[0] },
                ]}
              />
            </div>
            <div className="card panel">
              <h3>One-month NAV change (%)</h3>
              <FinancialChart
                title="Monthly NAV change"
                kind="bar"
                unit="%"
                data={series}
                series={[
                  { key: "change", name: "One-month change", color: colors[0] },
                ]}
              />
            </div>
          </div>
          <h3 className="table-subheading">Recent historical observations</h3>
          <FundTable
            history
            funds={rows
              .filter((row) => inRange(row.date, rows.at(-1)!.date, range))
              .slice(-6)
              .reverse()}
          />
        </>
      )}
    </Section>
  );
}
function FundDashboard({ id }: { id: string }) {
  const fund = useFund(id);
  const navigate = useNavigate();
  const record = fund.data?.latest_record;
  const code = currency(record?.currency);
  return (
    <>
      <Hero
        title={record?.fund_name ?? "Fund Intelligence"}
        description={
          record
            ? [record.fund_category, record.management_company]
                .filter(Boolean)
                .join(" · ")
            : "Historical performance, experimental forecasts and local model explanations."
        }
        art="intelligence"
        eyebrow={record ? "Fund Intelligence" : undefined}
      />
      <div className="wrap content">
        <div className="breadcrumb">
          <Link to="/funds">
            <ArrowLeft size={15} /> Explore Funds
          </Link>
          <span>Fund Intelligence</span>
        </div>
        <div className="switch-fund">
          <details className="card">
            <summary>Change fund</summary>
            <FundPicker
              selected={[id]}
              onSelect={(item) =>
                navigate("/funds/" + encodeURIComponent(item.fund_id))
              }
            />
          </details>
          {record && (
            <Link
              className={buttonVariants({ variant: "outline" })}
              to={"/compare?fund=" + encodeURIComponent(id)}
            >
              <Scale size={17} /> Compare this fund
            </Link>
          )}
        </div>
        <State
          loading={fund.isPending}
          error={fund.error}
          retry={() => fund.refetch()}
        />
        {record && (
          <>
            <Section
              title="Fund overview"
              description="Latest reported values. Current fund activity is unverified."
            >
              <div className="grid four">
                <Stat
                  name="NAV per unit"
                  value={money(record.nav_per_unit, code)}
                  icon={<Coins size={18} />}
                />
                <Stat
                  name="Reported total NAV"
                  value={money(record.total_nav_reported, code)}
                  icon={<Wallet size={18} />}
                />
                <Stat
                  name="Unit holders"
                  value={number(record.unit_holders, 0)}
                  icon={<Users size={18} />}
                />
                <Stat
                  name="Latest observation"
                  value={dateLabel(record.date)}
                  icon={<CalendarDays size={18} />}
                />
              </div>
            </Section>
            <HistoricalPerformance id={id} currencyCode={code} />
            <Forecast id={id} />
          </>
        )}
      </div>
    </>
  );
}
export default function FundIntelligencePage() {
  const { fundId } = useParams();
  const navigate = useNavigate();
  if (fundId) return <FundDashboard key={fundId} id={fundId} />;
  return (
    <>
      <Hero
        title="Fund Intelligence"
        description="Choose a Sri Lankan unit trust to see its history, generate a forecast and explore what drives its model outputs."
        art="intelligence"
      />
      <div className="wrap content">
        <Section title="Select a fund">
          <div className="card panel selection-panel">
            <FundPicker
              onSelect={(fund) =>
                navigate("/funds/" + encodeURIComponent(fund.fund_id))
              }
            />
          </div>
        </Section>
      </div>
    </>
  );
}
