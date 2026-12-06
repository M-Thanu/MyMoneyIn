import { describe, expect, it, vi } from "vitest";
import {
  api,
  ApiError,
  BackendStartingError,
  retryPolicy,
  ServingDisabledError,
  startupDelay,
  STARTUP_RETRIES,
} from "../services/api";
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
    });
    expect(fetch.mock.calls[0][0]).toMatch(/\/api\/v1\/volatility\/explain$/);
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({
      fund_id: "fund-a",
      observation_date: "2026-05-31",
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
  it("separates cold starts, disabled serving and permanent errors", async () => {
    const respond = (body: string, status: number) =>
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue(new Response(body, { status })),
      );
    const failure = () =>
      api.overview().then(
        () => new Error("expected a failure"),
        (caught: Error) => caught,
      );
    respond("upstream connect error", 503);
    expect(await failure()).toBeInstanceOf(BackendStartingError);
    respond("", 502);
    expect(await failure()).toBeInstanceOf(BackendStartingError);
    respond('{"detail":"off","code":"serving_disabled"}', 503);
    const disabled = await failure();
    expect(disabled).toBeInstanceOf(ServingDisabledError);
    expect(disabled.message).toMatch(/not available on this deployment/);
    respond('{"detail":"Data service unavailable"}', 503);
    expect(await failure()).toBeInstanceOf(ApiError);
    respond('{"detail":"Unknown fund"}', 404);
    expect(await failure()).toBeInstanceOf(ApiError);
  });
  it("bounds cold-start retries to a 60-90 second window", () => {
    const starting = new BackendStartingError("starting");
    const retry = retryPolicy(1);
    expect(retry(STARTUP_RETRIES - 1, starting)).toBe(true);
    expect(retry(STARTUP_RETRIES, starting)).toBe(false);
    const waits = Array.from({ length: STARTUP_RETRIES }, (_, attempt) =>
      startupDelay(attempt),
    );
    const total = waits.reduce((sum, wait) => sum + wait, 0);
    expect(total).toBeGreaterThanOrEqual(60_000);
    expect(total).toBeLessThanOrEqual(90_000);
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(2000);
    expect(retry(0, new ServingDisabledError("off"))).toBe(false);
    expect(retry(0, new ApiError("Unknown fund"))).toBe(false);
    expect(retry(0, new Error("unreachable"))).toBe(true);
    expect(retry(1, new Error("unreachable"))).toBe(false);
    expect(retryPolicy()(0, new Error("unreachable"))).toBe(false);
  });
});
