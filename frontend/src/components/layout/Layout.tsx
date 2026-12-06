import { Suspense, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { ArrowUpRight, Menu, Sprout, X } from "lucide-react";
import { motion } from "motion/react";
import { comparisonLink, toggleFund, useJourney } from "../../hooks/journey";
import { StartingNotice } from "../common/StartingNotice";
const links = [
  ["/", "Home"],
  ["/funds", "Discover Funds"],
  ["/intelligence", "Fund Intelligence"],
  ["/compare", "Compare Funds"],
  ["/market", "Market Insights"],
];
const sources = [
  ["UTASL performance reports", "https://www.utasl.lk/performance-reports/"],
  [
    "CBSL economic indicators",
    "https://www.cbsl.gov.lk/statistics/economic-indicators/monthly-indicators",
  ],
  [
    "CBSL monetary statistics",
    "https://www.cbsl.gov.lk/en/statistics/statistical-tables/monetary-sector",
  ],
];
function Brand() {
  return (
    <Link to="/" className="brand">
      <span className="brand-mark">
        <Sprout size={19} />
      </span>
      MyMoney<em>In</em>
    </Link>
  );
}
export function Layout() {
  const location = useLocation();
  const journey = useJourney();
  const recent = journey.recent[0];
  const [menuPath, setMenuPath] = useState<string>();
  const open = menuPath === location.pathname;
  const toggle = useRef<HTMLButtonElement>(null);
  return (
    <>
      <a className="skip" href="#content">
        Skip to content
      </a>
      <header
        className="topbar"
        onKeyDown={(event) => {
          if (event.key === "Escape" && open) {
            setMenuPath(undefined);
            toggle.current?.focus();
          }
        }}
      >
        <div className="wrap topbar-inner">
          <Brand />
          <button
            type="button"
            ref={toggle}
            className="menu-toggle"
            aria-label={open ? "Close navigation" : "Open navigation"}
            aria-expanded={open}
            aria-controls="primary-nav"
            onClick={() => setMenuPath(open ? undefined : location.pathname)}
          >
            {open ? <X /> : <Menu />}
          </button>
          <nav
            id="primary-nav"
            aria-label="Main navigation"
            className={open ? "nav open" : "nav"}
          >
            {links.map(([to, name]) => {
              const destination = to;
              const detail =
                (to === "/intelligence" &&
                  /^\/intelligence\/.+/.test(location.pathname)) ||
                (to === "/intelligence" &&
                  location.pathname === "/intelligence");
              if (detail)
                return (
                  <Link
                    to={destination}
                    key={to}
                    aria-current="page"
                    onClick={() => setMenuPath(undefined)}
                  >
                    {name}
                    <motion.span
                      layoutId="nav-indicator"
                      className="nav-indicator"
                    />
                  </Link>
                );
              return (
                <NavLink
                  end
                  to={destination}
                  key={to}
                  onClick={() => setMenuPath(undefined)}
                >
                  {({ isActive }) => (
                    <>
                      {name}
                      {isActive && (
                        <motion.span
                          layoutId="nav-indicator"
                          className="nav-indicator"
                        />
                      )}
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>
      </header>
      <motion.main
        key={location.pathname}
        id="content"
        initial={{ opacity: 0.93 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.22 }}
      >
        <StartingNotice />
        <Suspense
          fallback={
            <div className="wrap content" role="status">
              Loading page...
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </motion.main>
      {!!journey.compare.length && (
        <aside
          className="comparison-tray screen-only"
          aria-label="Comparison tray"
        >
          <span>{journey.compare.length} of 5 funds selected</span>
          <Link to={comparisonLink(journey.compare, recent?.date)}>
            Open Compare Funds
          </Link>
          <button
            type="button"
            onClick={() => toggleFund(journey.compare.at(-1)!)}
          >
            Remove last added
          </button>
        </aside>
      )}
      <footer className="footer">
        <div className="wrap footer-grid">
          <div>
            <Brand />
            <p>Know Your Funds Better.</p>
            <small>
              Explainable unit trust forecasting research for Sri Lanka.
            </small>
          </div>
          <div>
            <strong>Explore</strong>
            {links.slice(1).map(([to, name]) => (
              <Link key={to} to={to}>
                {name}
              </Link>
            ))}
            <Link to="/methodology">Behind the Intelligence</Link>
          </div>
          <div>
            <strong>Data sources</strong>
            {sources.map(([name, url]) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                {name} <ArrowUpRight size={12} />
              </a>
            ))}
          </div>
        </div>
        <div className="wrap footer-bottom">MyMoneyIn</div>
      </footer>
    </>
  );
}
