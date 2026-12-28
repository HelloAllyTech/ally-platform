import { vi } from "vitest";

/**
 * Chunk 13g: `@api/productHubGenerator` for the Hub's page tests, which render without a Redux
 * store. Mock it with
 * `vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module())`
 * and set `generatorApi` for what a test needs.
 */
export const generatorApi = {
  questions: { current: [] as unknown },
  draft: { current: undefined as unknown },
  runs: { current: undefined as unknown },
  run: { current: undefined as unknown },
  passOptions: { current: [] as unknown },
  candidates: { current: undefined as unknown },
  react: vi.fn(),
  proposals: { current: undefined as unknown },
  today: { current: undefined as unknown },
  decideProposal: vi.fn(),
  save: vi.fn(),
  runNow: vi.fn(),
  answer: vi.fn(),
  pass: vi.fn(),
  unsure: vi.fn(),
  lessons: { current: undefined as unknown },
  removeLesson: vi.fn(),
  restoreLesson: vi.fn(),
  overrules: { current: undefined as unknown },
  results: { current: undefined as unknown },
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

const query = (box: { current: unknown }) => () => ({
  data: box.current,
  isLoading: false,
  isError: false,
  isFetching: false,
  refetch: vi.fn(),
});

export const module = () => ({
  useGetHubDraftQuestionsQuery: query(generatorApi.questions),
  useGetHubGeneratedDraftQuery: query(generatorApi.draft),
  useGetHubAgentRunsQuery: query(generatorApi.runs),
  useGetHubAgentTodayQuery: query(generatorApi.today),
  useGetHubAgentRunQuery: query(generatorApi.run),
  useGetHubDraftPassOptionsQuery: query(generatorApi.passOptions),
  useUpdateHubAgentSettingsMutation: mutation(generatorApi.save),
  useRunHubAgentNowMutation: mutation(generatorApi.runNow),
  useAnswerHubDraftQuestionMutation: mutation(generatorApi.answer),
  usePassHubDraftQuestionMutation: mutation(generatorApi.pass),
  useUnsureHubDraftQuestionMutation: mutation(generatorApi.unsure),
  useGetHubAgentLessonsQuery: query(generatorApi.lessons),
  useRemoveHubAgentLessonMutation: mutation(generatorApi.removeLesson),
  useRestoreHubAgentLessonMutation: mutation(generatorApi.restoreLesson),
  useGetHubAgentOverrulesQuery: query(generatorApi.overrules),
  useGetHubAgentResultsQuery: query(generatorApi.results),
  useGetHubCandidatesQuery: query(generatorApi.candidates),
  useReactToHubCandidateMutation: mutation(generatorApi.react),
  useGetHubAgentProposalsQuery: query(generatorApi.proposals),
  useDecideHubAgentProposalMutation: mutation(generatorApi.decideProposal),
});
