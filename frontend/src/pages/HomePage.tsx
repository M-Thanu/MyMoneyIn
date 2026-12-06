import { lazy, Suspense } from "react";
import { Link } from "react-router-dom";
import { Hero } from "../components/layout/Hero";
import { Section, State, Stat } from "../components/common/Display";
import { buttonVariants } from "../components/ui/Button";
import { useMarket } from "../hooks/queries";
import { intelligenceLink, useJourney } from "../hooks/journey";
import { number } from "../utils/formatting";
const HomeClustering = lazy(
  () => import("../components/charts/HomeClustering"),
);

export default function HomePage() {
  const { recent } = useJourney();
  const market = useMarket();
  const macro = market.data?.macro.at(-1);
  const selected = recent[0]
    ? "/funds/" + encodeURIComponent(recent[0].id)
    : "/funds";
  return (
    <>
      <Hero
        home
        art="home"
        eyebrow="Know Your Funds Better."
        title="Understanding unit trust funds shouldn’t be complicated."
        description="MyMoneyIn helps you understand how Sri Lankan unit trust funds behave, discover funds with similar characteristics and explore how their future fluctuations may change."
      >
        <div className="actions">
          <Link className={buttonVariants({ variant: "gold" })} to={selected}>
            Understand a Fund
          </Link>
          <Link className={buttonVariants({ variant: "outline" })} to="/funds">
            Discover Funds
          </Link>
        </div>
      </Hero>
      <div className="wrap content">
        <Suspense fallback={<p role="status">Loading fund behaviour…</p>}>
          <HomeClustering />
        </Suspense>
        <Section title="What would you like to explore?">
          <div className="grid two">
            {[
              [
                "Understand a particular fund",
                "See how its unit value moved and how much monthly changes varied.",
                selected,
              ],
              [
                "Discover similar funds",
                "Find funds whose historical patterns most closely match a fund you select.",
                "/#clustering",
              ],
              [
                "Explore future fluctuations",
                "See how monthly changes in an eligible income fund might become more or less variable.",
                recent[0]
                  ? intelligenceLink(recent[0].id, recent[0].date)
                  : "/intelligence",
              ],
              [
                "Compare multiple funds",
                "Explore differences over the same historical period.",
                "/compare",
              ],
            ].map(([title, description, url]) => (
              <article className="card panel" key={title}>
                <h3>
                  <Link to={url}>{title}</Link>
                </h3>
                <p>{description}</p>
              </article>
            ))}
          </div>
        </Section>
        <Section
          title="How MyMoneyIn works"
          description="From complex financial data to understandable financial insights."
        >
          <div className="grid four">
            {[
              ["Discover", "Find a fund by name, manager or category."],
              ["Understand", "Read the story behind its historical movements."],
              [
                "Anticipate",
                "Explore estimates of future variability for eligible income funds.",
              ],
              ["Explain", "See which observed inputs shaped the estimate."],
            ].map(([word, text]) => (
              <div key={word}>
                <h3>{word}</h3>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </Section>
        <Section
          title="Market snapshot"
          description="Latest historical observations."
          action={<Link to="/market">View Market Insights</Link>}
        >
          <State
            loading={market.isPending}
            error={market.error}
            retry={() => market.refetch()}
          />
          {market.data && (
            <div className="grid four">
              {market.data.benchmarks.map((item) => (
                <Stat
                  key={item.benchmark}
                  name={item.benchmark}
                  value={
                    item.reported_first_return_pct == null
                      ? "Unavailable"
                      : number(item.reported_first_return_pct) + "%"
                  }
                  detail="Reported change since the start of the calendar year."
                />
              ))}
              <Stat
                name="USD/LKR monthly average"
                value={number(macro?.usd_lkr_avg)}
                detail="Sri Lankan rupees per US dollar, averaged over the month."
              />
              <Stat
                name="91-day Treasury bill yield"
                value={
                  macro?.tbill_91d_pct == null
                    ? "Unavailable"
                    : number(macro.tbill_91d_pct) + "%"
                }
                detail="Reported yield on short-term government borrowing."
              />
            </div>
          )}
        </Section>
      </div>
    </>
  );
}
