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
  /** 12-29: off unless a test puts it on: every other screen is then as it was. */
  shelf: { current: { on: false } as unknown },
  shelfError: { current: undefined as unknown },
  sendBack: vi.fn(),
  decideChange: vi.fn(),
  more: vi.fn(),
  accept: vi.fn(),
  reject: vi.fn(),
  notNow: vi.fn(),
  seen: vi.fn(),
  sendAgain: vi.fn(),
  ask: vi.fn(),
  checkPage: vi.fn(),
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
  useGetHubShelfQuery: () => ({
    data: ownerApi.shelfError.current ? undefined : ownerApi.shelf.current,
    isLoading: ownerApi.shelf.current === undefined && !ownerApi.shelfError.current,
    isError: !!ownerApi.shelfError.current,
    error: ownerApi.shelfError.current,
    refetch: vi.fn(),
  }),
  useDecideHubBetChangeMutation: mutation(ownerApi.decideChange),
  useMoreHubPrdsMutation: mutation(ownerApi.more),
  useSendBackHubOwnerDecisionMutation: mutation(ownerApi.sendBack),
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
  useCheckHubIdeaPageMutation: mutation(ownerApi.checkPage),
  hubDraftChanged: () => ({ type: "noop" }),
});
