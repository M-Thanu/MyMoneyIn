import { Link } from "react-router-dom";
import {
  ArrowRight,
  ChartNoAxesCombined,
  Database,
  Layers3,
  Scale,
  Sparkles,
  Landmark,
} from "lucide-react";
import { Hero } from "../components/layout/Hero";
import { Section, Stat, State, Change } from "../components/common/Display";
import { buttonVariants } from "../components/ui/Button";
import { useMarket } from "../hooks/queries";
import { dateLabel, number } from "../utils/formatting";
const features = [
  {
    name: "Explore Funds",
    route: "/funds",
    art: "funds",
    icon: ChartNoAxesCombined,
    text: "Browse Sri Lankan unit trusts and explore their monthly NAV history.",
  },
  {
    name: "Compare Funds",
    route: "/compare",
    art: "compare",
    icon: Scale,
    text: "Compare historical performance and experimental forecasts on a shared basis.",
  },
  {
    name: "Market Insights",
    route: "/market",
    art: "market",
    icon: Landmark,
    text: "Explore the economic indicators used in the forecasting research.",
  },
];
export default function HomePage() {
  const market = useMarket();
  const macro = market.data?.macro.at(-1);
  const benchmarks = market.data?.benchmarks ?? [];
  return (
    <>
      <Hero
        home
        art="home"
        eyebrow="Sri Lankan Financial Intelligence"
        title={
          <>
            See beyond
            <br />
            <em>historical returns.</em>
          </>
        }
        description="Explore Sri Lankan unit trusts. Understand historical performance, experimental NAV forecasts and downside signals with explainable machine learning."
      >
        <div className="actions">
          <Link to="/funds" className={buttonVariants({ variant: "gold" })}>
            Explore Funds <ArrowRight size={17} />
          </Link>
          <a
            href="#how-it-works"
            className={buttonVariants({ variant: "outline" })}
          >
            How It Works
          </a>
        </div>
      </Hero>
      <div className="wrap content">
        <Section
          title="Market snapshot"
          description="Latest observations from the historical dataset."
          action={
            <Link className="text-link" to="/market">
              View market insights <ArrowRight size={15} />
            </Link>
          }
        >
          <State
            loading={market.isPending}
            error={market.error}
            retry={() => market.refetch()}
          />
          {market.data && (
            <div className="grid four">
              {[
                {
                  name: "ASPI (year to date)",
                  benchmark: "CSE All Share Index",
                  description:
                    "How the Colombo Stock Exchange All Share Price Index has changed since the start of the year.",
                },
                {
                  name: "S&P Sri Lanka 20 (year to date)",
                  benchmark: "S & P Sri Lanka 20",
                  description:
                    "How an index tracking 20 leading Sri Lankan stocks has changed since the start of the year.",
                },
              ].map(({ name, benchmark, description }) => {
                const row = benchmarks.find(
                  (item) => item.benchmark === benchmark,
                );
                return (
                  <Stat
                    key={benchmark}
                    name={name}
                    value={<Change value={row?.reported_first_return_pct} />}
                    detail={
                      <>
                        <time dateTime={row?.date}>{dateLabel(row?.date)}</time>
                        <span className="snapshot-definition">
                          {description}
                        </span>
                      </>
                    }
                  />
                );
              })}
              <Stat
                name="USD/LKR monthly average"
                value={number(macro?.usd_lkr_avg)}
                detail={
                  <>
                    <time dateTime={macro?.date}>{dateLabel(macro?.date)}</time>
                    <span className="snapshot-definition">
                      Sri Lankan rupees per US dollar, averaged over the month.
                    </span>
                  </>
                }
              />
              <Stat
                name="91-day Treasury bill yield"
                value={
                  macro?.tbill_91d_pct == null
                    ? "—"
                    : number(macro.tbill_91d_pct) + "%"
                }
                detail={
                  <>
                    <time dateTime={macro?.date}>{dateLabel(macro?.date)}</time>
                    <span className="snapshot-definition">
                      Annualized rate on a Sri Lankan government bill that
                      matures in 91 days.
                    </span>
                  </>
                }
              />
            </div>
          )}
        </Section>
        <Section title="Explore MyMoneyIn">
          <div className="grid three">
            {features.map(({ name, route, art, icon: Icon, text }) => (
              <article className="card feature-card" key={route}>
                <div className="feature-image">
                  <div className={"tile art-" + art} aria-hidden="true" />
                </div>
                <div>
                  <span className="icon-badge">
                    <Icon size={18} />
                  </span>
                  <h3>{name}</h3>
                  <p>{text}</p>
                  <Link to={route} className="text-link">
                    Open {name} <ArrowRight size={15} />
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </Section>
        <Section title="How MyMoneyIn works" id="how-it-works">
          <div className="process">
            {[
              { icon: Database, text: "Historical financial data" },
              { icon: Layers3, text: "Machine learning models" },
              {
                icon: ChartNoAxesCombined,
                text: "Performance and downside forecasts",
              },
              { icon: Sparkles, text: "Explainable insights" },
            ].map(({ icon: Icon, text }) => (
              <div key={text}>
                <span className="icon-badge">
                  <Icon size={19} />
                </span>
                <strong>{text}</strong>
              </div>
            ))}
          </div>
          <Link className="text-link" to="/research">
            Explore the research <ArrowRight size={15} />
          </Link>
        </Section>
      </div>
    </>
  );
}
