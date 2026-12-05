import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { Hero } from "../components/layout/Hero";
import { State } from "../components/common/Display";
import { FundTable } from "../components/funds/FundTable";
import { Button } from "../components/ui/Button";
import {
  useCategories,
  useDebounced,
  useFunds,
  useManagers,
} from "../hooks/queries";
import type { FundParams } from "../types";
const sortOptions = {
  fund_name: "Fund name",
  date: "Observation date",
  nav_per_unit: "NAV per unit",
  total_nav_reported: "Reported total NAV",
  unit_holders: "Unit holders",
  return_1m_pct: "1-month change",
  return_3m_pct: "3-month change",
  return_6m_pct: "6-month change",
} as const;
const size = 10;
export default function ExploreFundsPage() {
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get("search")?.slice(0, 120) ?? "";
  const [input, setInput] = useState(urlSearch);
  const search = useDebounced(input.trim());
  const category = params.get("category")?.slice(0, 160) ?? "";
  const manager = params.get("manager")?.slice(0, 160) ?? "";
  const sort = params.get("sort_by") ?? "fund_name";
  const sortBy = (
    Object.hasOwn(sortOptions, sort) ? sort : "fund_name"
  ) as FundParams["sort_by"];
  const order = params.get("sort_order") === "desc" ? "desc" : "asc";
  const page = Math.max(
    1,
    Math.min(10000, parseInt(params.get("page") ?? "1", 10) || 1),
  );
  const categories = useCategories(),
    managers = useManagers();
  const result = useFunds({
    search: urlSearch,
    category,
    manager,
    sort_by: sortBy,
    sort_order: order,
    page,
    page_size: size,
  });
  useEffect(() => {
    if (search === urlSearch || search !== input.trim()) return;
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (search) next.set("search", search);
        else next.delete("search");
        next.delete("page");
        return next;
      },
      { replace: true },
    );
  }, [search, input, urlSearch, setParams]);
  useEffect(() => {
    const restore = () =>
      setInput(new URLSearchParams(window.location.search).get("search") ?? "");
    window.addEventListener("popstate", restore);
    return () => window.removeEventListener("popstate", restore);
  }, []);
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  }
  const pages = Math.max(1, Math.ceil((result.data?.total ?? 0) / size));
  return (
    <>
      <Hero
        title="Explore Funds"
        description="Explore Sri Lankan unit trusts by fund category, management company and historical NAV changes."
        art="funds"
      />
      <div className="wrap content">
        <section className="card filter-panel" aria-label="Fund filters">
          <div className="filter-grid">
            <label className="filter-search">
              <span>Search funds</span>
              <div className="input-icon">
                <Search size={17} />
                <input
                  type="search"
                  maxLength={120}
                  value={input}
                  onChange={(event) => setInput(event.target.value)}
                  placeholder="Search by fund name"
                />
              </div>
            </label>
            <label>
              Category
              <select
                value={category}
                onChange={(event) => update("category", event.target.value)}
              >
                <option value="">All categories</option>
                {categories.data?.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Management company
              <select
                value={manager}
                onChange={(event) => update("manager", event.target.value)}
              >
                <option value="">All companies</option>
                {managers.data?.map((item) => (
                  <option key={item}>{item}</option>
                ))}
              </select>
            </label>
            <label>
              Sort by
              <select
                value={sortBy}
                onChange={(event) => update("sort_by", event.target.value)}
              >
                {Object.entries(sortOptions).map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Order
              <select
                value={order}
                onChange={(event) => update("sort_order", event.target.value)}
              >
                <option value="asc">Ascending</option>
                <option value="desc">Descending</option>
              </select>
            </label>
          </div>
          <Button
            variant="ghost"
            onClick={() => {
              setInput("");
              setParams({});
            }}
          >
            Reset filters
          </Button>
          <State
            error={categories.error || managers.error}
            retry={() => {
              void categories.refetch();
              void managers.refetch();
            }}
          />
        </section>
        <div className="section-heading table-heading">
          <div>
            <h2>Fund directory</h2>
            <p>
              Latest available observations. Current fund activity is
              unverified.
            </p>
          </div>
          {result.data && (
            <span className="badge" aria-live="polite">
              {result.data.total} funds
            </span>
          )}
        </div>
        <State
          loading={result.isPending}
          error={result.error}
          retry={() => result.refetch()}
          empty={
            result.data && !result.data.items.length
              ? "No funds found on this page."
              : undefined
          }
        />
        {!!result.data?.items.length && <FundTable funds={result.data.items} />}
        {result.data && (pages > 1 || page > 1) && (
          <div className="pagination">
            <Button
              variant="outline"
              disabled={page === 1}
              onClick={() => update("page", String(Math.min(pages, page - 1)))}
            >
              Previous
            </Button>
            <span>
              Page {page} of {pages}
            </span>
            <Button
              variant="outline"
              disabled={page >= pages}
              onClick={() => update("page", String(page + 1))}
            >
              Next
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
