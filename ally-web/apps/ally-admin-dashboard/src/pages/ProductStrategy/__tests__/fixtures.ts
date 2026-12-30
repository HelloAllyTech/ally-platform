import type {
  StrategyAgentState,
  StrategyDocumentResponse,
  StrategyQuestionView,
  StrategySettings,
} from "@types";

export const questionOf = (
  overrides: Partial<StrategyQuestionView> = {},
): StrategyQuestionView => ({
  id: "q1",
  slot: 1,
  text: "Who do we serve first?",
  why: "The where-to-play section has no decided customer yet.",
  topic: "Where to play",
  affects: [{ sectionKey: "where_to_play", title: "Where to play" }],
  format: "pick_one",
  formatConfig: null,
  options: [
    { id: "a", label: "Helplines", consequence: "Campus work waits a year." },
    {
      id: "b",
      label: "Universities",
      consequence: "Call centres get fewer features.",
      evidenceIds: ["e2"],
    },
    { id: "c", label: "Both at once", contrarian: true },
  ],
  evidence: [{ id: "e1", sourceType: "analytics", label: "Practice hours by partner" }],
  originKind: "unknown",
  liveAt: "2026-12-04T00:00:00.000Z",
  ...overrides,
});

export const budgetOf = (overrides: Partial<StrategyAgentState["budget"]> = {}) => ({
  monthlyLimitUsd: 200,
  spentUsd: 40,
  reservedUsd: 5,
  committedUsd: 45,
  level: "normal" as const,
  forecastUsd: 120,
  costPerAnswerUsd: 0.12,
  approximate: false,
  monthStart: "2026-12-01T00:00:00.000Z",
  monthEnd: "2026-12-31T23:59:59.000Z",
  ...overrides,
});

export const stateOf = (overrides: Partial<StrategyAgentState> = {}): StrategyAgentState => ({
  feed: [questionOf()],
  benchSize: 12,
  badge: { count: 2, items: [{ kind: "issue", summary: "No measurable aspiration." }] },
  budget: budgetOf(),
  discovery: { status: "done", startedAt: null, finishedAt: null },
  activeRun: null,
  answersSinceDeepPass: 2,
  answersPerDeepPass: 5,
  paused: false,
  queuedAnswers: 0,
  ...overrides,
});

export const documentOf = (
  overrides: Partial<StrategyDocumentResponse> = {},
): StrategyDocumentResponse => ({
  document: {
    version: 3,
    createdAt: "2026-12-03T10:00:00.000Z",
    score: 64,
    markdown: "# Strategy\n\n## The core challenge\n\nGrowth depends on two partners.",
    sections: [
      {
        key: "challenge",
        title: "The core challenge",
        purpose: "What stands in the way.",
        position: 1,
        elements: [
          {
            id: "el1",
            statement: "Growth depends on two partners.",
            status: "hypothesis",
            confidence: 0.6,
            sources: { answerIds: [], editIds: [], evidenceIds: ["e1"] },
          },
        ],
      },
      {
        key: "aspiration",
        title: "Aspiration",
        purpose: "Where we want to be.",
        position: 2,
        elements: [
          {
            id: "el2",
            statement: "Every counsellor practises weekly.",
            status: "decided",
            confidence: 0.9,
            sources: { answerIds: ["a1"], editIds: [], evidenceIds: [] },
          },
        ],
      },
    ],
    changeSummary: [{ sectionKey: "aspiration", summary: "Made the aspiration measurable." }],
  },
  scoreTrend: [
    { version: 1, score: 40, createdAt: "2026-12-01T10:00:00.000Z" },
    { version: 2, score: 55, createdAt: "2026-12-02T10:00:00.000Z" },
    { version: 3, score: 64, createdAt: "2026-12-03T10:00:00.000Z" },
  ],
  openIssues: [
    {
      id: "i1",
      criterion: "Is it measurable?",
      severity: "high",
      summary: "No success measure.",
      elementIds: ["el2"],
    },
  ],
  ownerSeenVersion: 2,
  ...overrides,
});

export const settingsOf = (overrides: Partial<StrategySettings> = {}): StrategySettings => ({
  monthlyBudgetUsd: 200,
  models: { critic: { provider: "openai", model: "gpt-5" } },
  answersPerDeepPass: 5,
  nightlyHourIst: 2,
  driftWeekday: 1,
  digestWeekday: 1,
  digestHourIst: 9,
  recheckDays: 90,
  paused: false,
  targetResearchShare: 0.25,
  roles: [
    { role: "interpreter", label: "Interpreter", defaultTier: "fast" },
    { role: "critic", label: "Critic", defaultTier: "reasoning" },
  ],
  ...overrides,
});
