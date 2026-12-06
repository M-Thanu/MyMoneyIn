import { act, render, screen } from "@testing-library/react";
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StartingNotice } from "../components/common/StartingNotice";
import { api, retryDelay, retryPolicy } from "../services/api";

function Probe() {
  const query = useQuery({
    queryKey: ["overview"],
    queryFn: ({ signal }) => api.overview(signal),
  });
  return <p>{query.status}</p>;
}
function renderWithClient() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: retryPolicy(1), retryDelay } },
  });
  render(
    <QueryClientProvider client={client}>
      <StartingNotice />
      <Probe />
    </QueryClientProvider>,
  );
}
afterEach(() => vi.useRealTimers());
describe("backend cold start", () => {
  it("shows the starting notice while retrying, then loads", async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 502 }))
      .mockResolvedValueOnce(new Response("", { status: 504 }))
      .mockResolvedValue(Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    renderWithClient();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByRole("status")).toHaveTextContent(
      "ML service is starting",
    );
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(screen.getByText("success")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(3);
  });
  it("gives up after the bounded window", async () => {
    vi.useFakeTimers();
    const fetch = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response("", { status: 504 })),
      );
    vi.stubGlobal("fetch", fetch);
    renderWithClient();
    await act(() => vi.advanceTimersByTimeAsync(90_000));
    expect(screen.getByText("error")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(8);
  });
  it("does not retry or show the notice when serving is disabled", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { detail: "off", code: "serving_disabled" },
          { status: 503 },
        ),
      );
    vi.stubGlobal("fetch", fetch);
    renderWithClient();
    expect(await screen.findByText("error")).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
