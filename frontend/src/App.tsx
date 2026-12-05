import { lazy, useEffect } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import { Layout } from "./components/layout/Layout";
import HomePage from "./pages/HomePage";
const ExploreFundsPage = lazy(() => import("./pages/ExploreFundsPage"));
const FundIntelligencePage = lazy(() => import("./pages/FundIntelligencePage"));
const CompareFundsPage = lazy(() => import("./pages/CompareFundsPage"));
const MarketInsightsPage = lazy(() => import("./pages/MarketInsightsPage"));
const ResearchPage = lazy(() => import("./pages/ResearchPage"));
const NotFoundPage = lazy(() => import("./pages/NotFoundPage"));
export default function App() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname]);
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="funds" element={<ExploreFundsPage />} />
        <Route path="funds/:fundId" element={<FundIntelligencePage />} />
        <Route path="intelligence" element={<FundIntelligencePage />} />
        <Route path="compare" element={<CompareFundsPage />} />
        <Route path="market" element={<MarketInsightsPage />} />
        <Route path="research" element={<ResearchPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
