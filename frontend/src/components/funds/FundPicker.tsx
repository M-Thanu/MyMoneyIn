import { useState } from "react";
import { Search } from "lucide-react";
import { useDebounced, useFunds } from "../../hooks/queries";
import type { Fund } from "../../types";
import { State } from "../common/Display";
import { Button } from "../ui/Button";
export function FundPicker({
  onSelect,
  selected = [],
  title = "Find a fund",
  disabled = false,
}: {
  onSelect: (fund: Fund) => void;
  selected?: string[];
  title?: string;
  disabled?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const term = useDebounced(search.trim());
  const query = useFunds({ search: term, page, page_size: 8 });
  const results = query.data?.items ?? [];
  return (
    <div className="picker">
      <label>
        <span>{title}</span>
        <div className="input-icon">
          <Search size={18} />
          <input
            type="search"
            maxLength={120}
            placeholder="Search by fund name or manager"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </label>
      <State
        loading={query.isPending}
        error={query.error}
        retry={() => query.refetch()}
        empty={query.data && !results.length ? "No matching funds." : undefined}
      />
      {results.length > 0 && (
        <ul className="picker-list">
          {results.map((fund) => (
            <li key={fund.fund_id}>
              <button
                type="button"
                disabled={disabled || selected.includes(fund.fund_id)}
                onClick={() => {
                  onSelect(fund);
                  setSearch("");
                  setPage(1);
                }}
              >
                <span>
                  {fund.fund_name}
                  <small>
                    {fund.management_company ?? "Manager unavailable"}
                  </small>
                </span>
                <span>
                  {selected.includes(fund.fund_id) ? "Selected" : "Select ›"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {query.data && query.data.total > 8 && (
        <div className="pagination picker-pagination">
          <Button
            variant="outline"
            disabled={page === 1}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <span>
            Page {page} of {Math.ceil(query.data.total / 8)}
          </span>
          <Button
            variant="outline"
            disabled={page * 8 >= query.data.total}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </div>
  );
}
