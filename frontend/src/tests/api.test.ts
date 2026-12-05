import { describe, expect, it, vi } from "vitest";
import { api } from "../services/api";
describe("API client", () => {
  it("encodes fund filters and forwards cancellation", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json({ items: [], total: 0, page: 2, page_size: 10 }),
      );
    vi.stubGlobal("fetch", fetch);
    const signal = new AbortController().signal;
    await api.funds(
      {
        search: "A & B",
        category: "Income Funds",
        manager: "Manager",
        page: 2,
        page_size: 10,
      },
      signal,
    );
    const [url, options] = fetch.mock.calls[0];
    const parsed = new URL(url);
    expect(parsed.pathname).toBe("/api/v1/funds");
    expect(Object.fromEntries(parsed.searchParams)).toEqual({
      search: "A & B",
      category: "Income Funds",
      manager: "Manager",
      page: "2",
      page_size: "10",
    });
    expect(options.signal).toBe(signal);
  });
  it("posts only the prediction and explanation contract", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(Response.json({ status: "unavailable" }));
    vi.stubGlobal("fetch", fetch);
    await api.explain({
      fund_id: "fund-a",
      observation_date: "2026-05-31",
      task: "classification",
    });
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/v1\/explain$/);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      fund_id: "fund-a",
      observation_date: "2026-05-31",
      task: "classification",
    });
  });
  it("displays backend and connectivity failures", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ detail: "No common eligible month" }, { status: 422 }),
      )
      .mockRejectedValueOnce(new TypeError("Network error"));
    vi.stubGlobal("fetch", fetch);
    await expect(api.compare({ fund_ids: ["a", "b"] })).rejects.toThrow(
      "No common eligible month",
    );
    await expect(api.overview()).rejects.toThrow("backend is unreachable");
  });
});
