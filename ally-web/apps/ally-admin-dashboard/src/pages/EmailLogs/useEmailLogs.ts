import { useEffect, useMemo, useState } from "react";

import { useGetEmailLogsQuery } from "@api";
import { EmailLogsParams, EmailLogSortBy } from "@types";

import { STATUS_TABS } from "./emailStatus";

export const EMAIL_LOGS_PAGE_SIZE = 25;
/** A status usually lands within seconds, and someone is often waiting on the phone for it. */
const POLL_MS = 20_000;
const SEARCH_DEBOUNCE_MS = 300;

export const PERIODS = [
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "", label: "All (90 days)" },
  { value: "custom", label: "Custom dates" },
];

const DEFAULTS = { tab: "all", type: "", period: "7", from: "", to: "" };
type Filters = typeof DEFAULTS;

const DAY_MS = 24 * 60 * 60 * 1000;

export function useEmailLogs() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>(DEFAULTS);
  const [sortBy, setSortBy] = useState<EmailLogSortBy>("sentAt");
  const [sortOrder, setSortOrder] = useState<"ASC" | "DESC">("DESC");
  const [page, setPage] = useState(1);

  useEffect(() => {
    const handle = setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(handle);
  }, [searchInput]);

  const { tab, type, period, from, to } = filters;
  // Fixed when the period is picked, so that polling repeats one query instead of making new ones.
  const dates = useMemo(() => {
    if (period === "custom") {
      // The picked days are the reader's own, both ends included.
      return {
        ...(from && { dateFrom: new Date(`${from}T00:00:00`).toISOString() }),
        ...(to && { dateTo: new Date(`${to}T23:59:59.999`).toISOString() }),
      };
    }
    return period ? { dateFrom: new Date(Date.now() - Number(period) * DAY_MS).toISOString() } : {};
  }, [period, from, to]);

  const statuses = STATUS_TABS.find(t => t.value === tab)?.statuses ?? [];
  const params: EmailLogsParams = {
    limit: EMAIL_LOGS_PAGE_SIZE,
    offset: (page - 1) * EMAIL_LOGS_PAGE_SIZE,
    sortBy,
    sortOrder,
    ...dates,
    ...(search && { search }),
    ...(type && { type }),
    ...(statuses.length > 0 && { statuses: statuses.join(",") }),
  };
  const { data, isLoading, isFetching, isError, refetch } = useGetEmailLogsQuery(params, {
    pollingInterval: POLL_MS,
    skipPollingIfUnfocused: true,
    refetchOnMountOrArgChange: true,
  });

  const setFilter = (change: Partial<Filters>) => {
    setFilters(current => ({ ...current, ...change }));
    setPage(1);
  };

  /** Clicking the sorted column flips it; a new one starts where its reader would: newest or A. */
  const toggleSort = (column: EmailLogSortBy) => {
    if (column === sortBy) setSortOrder(order => (order === "ASC" ? "DESC" : "ASC"));
    else {
      setSortBy(column);
      setSortOrder(column === "recipient" || column === "type" ? "ASC" : "DESC");
    }
    setPage(1);
  };

  const clearFilters = () => {
    setSearchInput("");
    setSearch("");
    setFilter(DEFAULTS);
  };

  /** Everything we sent one person, whatever the other filters were hiding. */
  const showAllTo = (recipient: string) => {
    setSearchInput(recipient);
    setSearch(recipient);
    setFilter({ ...DEFAULTS, period: "" });
  };

  const total = data?.total ?? 0;
  return {
    data,
    rows: data?.data ?? [],
    total,
    isLoading,
    isFetching,
    isError,
    refetch,
    searchInput,
    setSearchInput,
    filters,
    setFilter,
    hasActiveFilters:
      Boolean(searchInput) ||
      (Object.keys(DEFAULTS) as (keyof Filters)[]).some(key => filters[key] !== DEFAULTS[key]),
    clearFilters,
    showAllTo,
    sortBy,
    sortOrder,
    toggleSort,
    page,
    setPage,
    pageCount: Math.max(1, Math.ceil(total / EMAIL_LOGS_PAGE_SIZE)),
  };
}
