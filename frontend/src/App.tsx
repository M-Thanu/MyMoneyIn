import { lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
const ExploreFundsPage = lazy(() => import("./pages/ExploreFundsPage"));
const FundIntelligencePage = lazy(() => import("./pages/FundIntelligencePage"));
const CompareFundsPage = lazy(() => import("./pages/CompareFundsPage"));
const MarketInsightsPage = lazy(() => import("./pages/MarketInsightsPage"));
const ResearchPage = lazy(() => import("./pages/ResearchPage"));
const FundBehaviourPage = lazy(() => import("./pages/FundBehaviourPage"));
const VolatilityForecastPage = lazy(
  () => import("./pages/VolatilityForecastPage"),
);
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
export default function App() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, behavior: "instant" });
      return;
    }
    let id: string;
    try {
      id = decodeURIComponent(hash.slice(1));
    } catch {
      return;
    }
    const scroll = () => {
      const target = document.getElementById(id);
      target?.scrollIntoView();
      return !!target;
    };
    if (scroll()) return;
    const timer = window.setInterval(() => {
      if (scroll()) window.clearInterval(timer);
    }, 100);
    const stop = window.setTimeout(() => window.clearInterval(timer), 1200);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(stop);
    };
  }, [pathname, hash]);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="funds" element={<ExploreFundsPage />} />
        <Route path="funds/:fundId" element={<FundIntelligencePage />} />
        <Route path="intelligence" element={<VolatilityForecastPage />} />
        <Route
          path="intelligence/:fundId"
          element={<VolatilityForecastPage />}
        />
        <Route path="behaviour" element={<FundBehaviourPage />} />
        <Route path="volatility" element={<VolatilityForecastPage />} />
        <Route path="compare" element={<CompareFundsPage />} />
        <Route path="market" element={<MarketInsightsPage />} />
        <Route path="research" element={<ResearchPage />} />
        <Route path="methodology" element={<ResearchPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
