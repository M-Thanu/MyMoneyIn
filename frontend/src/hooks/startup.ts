import { useCallback, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { BackendStartingError } from "../services/api";

/** True while any request is waiting out a backend cold start. */
export function useBackendStarting() {
  const client = useQueryClient();
  const subscribe = useCallback(
    (listener: () => void) => {
      const queries = client.getQueryCache().subscribe(listener);
      const mutations = client.getMutationCache().subscribe(listener);
      return () => {
        queries();
        mutations();
      };
    },
    [client],
  );
  const starting = () =>
    client
      .getQueryCache()
      .getAll()
      .some(
        (query) =>
          query.state.fetchStatus === "fetching" &&
          query.state.fetchFailureReason instanceof BackendStartingError,
      ) ||
    client
      .getMutationCache()
      .getAll()
      .some(
        (mutation) =>
          mutation.state.status === "pending" &&
          mutation.state.failureReason instanceof BackendStartingError,
      );
  return useSyncExternalStore(subscribe, starting);
}
