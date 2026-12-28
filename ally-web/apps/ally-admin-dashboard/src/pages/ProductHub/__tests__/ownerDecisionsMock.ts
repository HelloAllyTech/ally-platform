import { vi } from "vitest";

/**
 * 12-15 (HP11): `@api/productHubOwnerDecisions` for the Hub's page tests, which render without a
 * Redux store. Each test file mocks the module with
 * `vi.mock("@api/productHubOwnerDecisions", async () => (await import("./ownerDecisionsMock")).module())`
 * and sets `ownerApi` for what it needs.
 */
export const ownerApi = {
  decision: { current: null as unknown },
  mine: { current: { owner: [], assigned: [] } as unknown },
  decided: { current: [] as unknown[] },
  draft: { current: undefined as unknown },
  changes: { current: { changes: [] } as unknown },
  detail: { current: undefined as unknown },
  accept: vi.fn(),
  reject: vi.fn(),
  notNow: vi.fn(),
  seen: vi.fn(),
  sendAgain: vi.fn(),
  ask: vi.fn(),
};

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
  useGetHubMyDecisionsQuery: () => ({ data: ownerApi.mine.current }),
  useGetHubOwnerDecidedQuery: () => ({ data: ownerApi.decided.current, isLoading: false }),
  useGetHubOwnerDecisionQuery: () => ({
    data: ownerApi.detail.current,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetHubIdeaOwnerDecisionQuery: () => ({ data: ownerApi.decision.current ?? undefined }),
  useGetHubIdeaDraftQuery: () => ({
    data: ownerApi.draft.current,
    isLoading: false,
    isError: false,
    isFetching: false,
    refetch: vi.fn(),
  }),
  useGetHubDraftChangesQuery: () => ({ data: ownerApi.changes.current }),
  useAcceptHubOwnerDecisionMutation: mutation(ownerApi.accept),
  useRejectHubOwnerDecisionMutation: mutation(ownerApi.reject),
  useNotNowHubOwnerDecisionMutation: mutation(ownerApi.notNow),
  useSeenHubOwnerDecisionMutation: mutation(ownerApi.seen),
  useSendHubIdeaAgainMutation: mutation(ownerApi.sendAgain),
  useAskHubDraftChangeMutation: mutation(ownerApi.ask),
  hubDraftChanged: () => ({ type: "noop" }),
});
