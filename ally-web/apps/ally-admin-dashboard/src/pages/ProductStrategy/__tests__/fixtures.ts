import type { StrategyQuestionView, StrategySettings } from "@types";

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
