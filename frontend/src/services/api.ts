import * as z from "zod/mini";
import type { FundParams, HistoryParams, Schema } from "../types";
const problem = z.object({
  detail: z.union([z.string(), z.array(z.object({ msg: z.string() }))]),
});
const base = (import.meta.env.VITE_API_URL ?? "").trim().replace(/\/+$/, "");
export async function request<T>(
  path: string,
  options: {
    params?: Record<string, string | number | null | undefined>;
    body?: object;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  if (!base)
    throw new Error(
      "The API URL is missing. Configure VITE_API_URL to connect to FastAPI.",
    );
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(options.params ?? {}))
    if (value != null && value !== "") search.set(name, String(value));
  let response: Response;
  try {
    response = await fetch(
      base + "/api/v1" + path + (search.size ? "?" + search : ""),
      {
        signal: options.signal,
        method: options.body ? "POST" : "GET",
        headers: options.body
          ? { "Content-Type": "application/json" }
          : undefined,
        body: options.body ? JSON.stringify(options.body) : undefined,
      },
    );
  } catch (error) {
    if (options.signal?.aborted) throw error;
    throw new Error(
      "The MyMoneyIn backend is unreachable. Check the connection and try again.",
    );
  }
  if (!response.ok) {
    const parsed = z.safeParse(
      problem,
      await response.json().catch(() => null),
    );
    const detail = parsed.success ? parsed.data.detail : undefined;
    throw new Error(
      typeof detail === "string"
        ? detail
        : detail?.map((item) => item.msg).join("; ") ||
          "API request failed (" + response.status + ").",
    );
  }
  try {
    return (await response.json()) as T;
  } catch {
    throw new Error("The API returned an unreadable response.");
  }
}
const fund = (id: string) => "/funds/" + encodeURIComponent(id);
export const api = {
  overview: (signal?: AbortSignal) =>
    request<Schema["Overview"]>("/overview", { signal }),
  funds: (params: FundParams, signal?: AbortSignal) =>
    request<Schema["FundPage"]>("/funds", { params, signal }),
  categories: (signal?: AbortSignal) =>
    request<string[]>("/funds/categories", { signal }),
  managers: (signal?: AbortSignal) =>
    request<string[]>("/funds/managers", { signal }),
  fund: (id: string, signal?: AbortSignal) =>
    request<Schema["FundDetail"]>(fund(id), { signal }),
  history: (id: string, params: HistoryParams, signal?: AbortSignal) =>
    request<Schema["FundHistory"]>(fund(id) + "/history", { params, signal }),
  dates: (id: string, signal?: AbortSignal) =>
    request<Schema["ObservationDates"]>(fund(id) + "/observation-dates", {
      signal,
    }),
  clusterDates: (signal?: AbortSignal) =>
    request<string[]>("/clusters/observation-dates", { signal }),
  clusters: (observation_date?: string, signal?: AbortSignal) =>
    request<Schema["ClusterSnapshot"]>("/clusters", {
      params: { observation_date },
      signal,
    }),
  clusterMetrics: (signal?: AbortSignal) =>
    request<Schema["ClusterMetric"][]>("/clusters/metrics", { signal }),
  profile: (id: string, observation_date?: string, signal?: AbortSignal) =>
    request<Schema["BehaviourPoint"]>(fund(id) + "/profile", {
      params: { observation_date },
      signal,
    }),
  peers: (id: string, observation_date: string, signal?: AbortSignal) =>
    request<Schema["PeerProfile"]>(fund(id) + "/peers", {
      params: { observation_date },
      signal,
    }),
  volatilityHistory: (id: string, signal?: AbortSignal) =>
    request<Schema["VolatilityPoint"][]>(fund(id) + "/volatility-history", {
      signal,
    }),
  forecastFunds: (signal?: AbortSignal) =>
    request<Schema["ForecastFund"][]>("/volatility/funds", { signal }),
  predict: (body: Schema["ForecastRequest"]) =>
    request<Schema["Forecast"]>("/volatility/predict", { body }),
  explain: (body: Schema["ForecastRequest"]) =>
    request<Schema["VolatilityExplanation"]>("/volatility/explain", { body }),
  forecastComparison: (body: Schema["ForecastComparisonRequest"]) =>
    request<Schema["ForecastComparison"]>("/volatility/compare", { body }),
  compare: (body: Schema["ComparisonRequest"]) =>
    request<Schema["Comparison"]>("/compare", { body }),
  market: (signal?: AbortSignal) =>
    request<Schema["Market"]>("/market", { signal }),
  marketHistory: (params: HistoryParams, signal?: AbortSignal) =>
    request<Schema["Market"]>("/market/history", { params, signal }),
  models: (signal?: AbortSignal) =>
    request<Schema["Models"]>("/models", { signal }),
  metrics: (signal?: AbortSignal) =>
    request<Schema["RegressionEvaluation"]>("/volatility/metrics", { signal }),
  dataset: (signal?: AbortSignal) =>
    request<Schema["Dataset"]>("/dataset", { signal }),
};
