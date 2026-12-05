import { queryOptions, useQuery, useMutation } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { api } from "../services/api";
import type { FundParams, HistoryParams } from "../types";
export const useOverview = () =>
  useQuery({
    queryKey: ["overview"],
    queryFn: ({ signal }) => api.overview(signal),
  });
export const useFunds = (params: FundParams) =>
  useQuery({
    queryKey: ["funds", params],
    queryFn: ({ signal }) => api.funds(params, signal),
  });
export const useCategories = () =>
  useQuery({
    queryKey: ["categories"],
    queryFn: ({ signal }) => api.categories(signal),
  });
export const useManagers = () =>
  useQuery({
    queryKey: ["managers"],
    queryFn: ({ signal }) => api.managers(signal),
  });
export const useFund = (id: string) =>
  useQuery({
    queryKey: ["fund", id],
    queryFn: ({ signal }) => api.fund(id, signal),
  });
export const useHistory = (id: string, params: HistoryParams) =>
  useQuery({
    queryKey: ["history", id, params],
    queryFn: ({ signal }) => api.history(id, params, signal),
  });
export const datesOptions = (id: string) =>
  queryOptions({
    queryKey: ["dates", id],
    queryFn: ({ signal }) => api.dates(id, signal),
  });
export const useDates = (id: string) => useQuery(datesOptions(id));
export const usePrediction = () => useMutation({ mutationFn: api.predict });
export const useExplanation = () => useMutation({ mutationFn: api.explain });
export const useComparison = () => useMutation({ mutationFn: api.compare });
export const useMarket = () =>
  useQuery({
    queryKey: ["market"],
    queryFn: ({ signal }) => api.market(signal),
  });
export const useMarketHistory = (params: HistoryParams = {}) =>
  useQuery({
    queryKey: ["market-history", params],
    queryFn: ({ signal }) => api.marketHistory(params, signal),
  });
export const useModels = () =>
  useQuery({
    queryKey: ["models"],
    queryFn: ({ signal }) => api.models(signal),
  });
export const useMetrics = () =>
  useQuery({
    queryKey: ["metrics"],
    queryFn: ({ signal }) => api.metrics(signal),
  });
export const useDataset = () =>
  useQuery({
    queryKey: ["dataset"],
    queryFn: ({ signal }) => api.dataset(signal),
  });
export function useDebounced(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}
