import { useGetHubShelfQuery } from "@api/productHubOwnerDecisions";
import type { HubShelf } from "@api/productHubShelf";

import { hubWatch, isNotFound } from "../hubLive";

/**
 * 12-29: whether the Hub works from the shelf, and what is on it. It is on once there is a metric;
 * until then (or with an ally-be that has no shelf) every screen is as it was.
 */
export const useShelf = (): {
  shelf: HubShelf | null;
  loading: boolean;
  /** It couldn't be read, so whether it is on isn't known. */
  failed: boolean;
  retry: () => void;
} => {
  const { data, isLoading, isError, error, refetch } = useGetHubShelfQuery(
    undefined,
    hubWatch(true, 60_000),
  );
  return {
    shelf: data?.on ? data : null,
    loading: isLoading,
    failed: isError && !data && !isNotFound(error),
    retry: () => void refetch(),
  };
};
