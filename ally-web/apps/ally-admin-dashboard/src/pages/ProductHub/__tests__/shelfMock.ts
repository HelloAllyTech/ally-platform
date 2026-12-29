import { vi } from "vitest";

/** 12-29: `@api/productHubShelf` for page tests, which render without a Redux store. */
export const shelfApi = {
  talk: { current: { talk: [] } as unknown },
  talkOptions: vi.fn(),
  metrics: { current: { canEdit: true, metrics: [] } as unknown },
  metricsError: { current: false },
  edit: vi.fn(),
  ask: vi.fn(),
  add: vi.fn(),
  change: vi.fn(),
  measure: vi.fn(),
  remove: vi.fn(),
};

export const refused = (message: string, status = 400) => ({
  unwrap: () => Promise.reject({ status, data: { message } }),
});

const mutation = (fn: ReturnType<typeof vi.fn>) => () => [
  (...args: unknown[]) => {
    const out = fn(...args);
    return out && typeof out === "object" && "unwrap" in out
      ? out
      : { unwrap: () => Promise.resolve(out ?? {}) };
  },
  { isLoading: false },
];

export const module = () => ({
  useGetHubPrdTalkQuery: (_id: string, options: unknown) => {
    shelfApi.talkOptions(options);
    return { data: shelfApi.talk.current, isLoading: false, isError: false, refetch: vi.fn() };
  },
  useGetHubMetricsQuery: () => ({
    data: shelfApi.metricsError.current ? undefined : shelfApi.metrics.current,
    isLoading: false,
    isError: shelfApi.metricsError.current,
    refetch: vi.fn(),
  }),
  useEditHubPrdMutation: mutation(shelfApi.edit),
  useAskHubPrdMutation: mutation(shelfApi.ask),
  useAddHubMetricMutation: mutation(shelfApi.add),
  useChangeHubMetricMutation: mutation(shelfApi.change),
  useMeasureHubMetricMutation: mutation(shelfApi.measure),
  useRemoveHubMetricMutation: mutation(shelfApi.remove),
});
