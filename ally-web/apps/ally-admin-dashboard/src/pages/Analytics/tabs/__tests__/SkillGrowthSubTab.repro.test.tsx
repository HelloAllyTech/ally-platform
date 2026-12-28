import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Carbon charts draw through d3, which captures requestAnimationFrame at
// import time — hoisted stub, same reason the sibling chart tests need one.
vi.hoisted(() => {
  if (typeof window !== "undefined") {
    window.requestAnimationFrame = (() => 0) as typeof window.requestAnimationFrame;
  }
});

import type {
  CompetencyMapResponse,
  SkillGrowthLearnersResponse,
  SkillGrowthResponse,
  SkillTrendThresholds,
} from "@types";

const growthMock = vi.fn();
const competencyMock = vi.fn();
const learnersMock = vi.fn();

const idleQuery = () => ({
  data: undefined,
  isLoading: false,
  isFetching: false,
  isUninitialized: false,
  isError: false,
  error: undefined,
  refetch: vi.fn(),
});

vi.mock("@api", () => ({
  useGetSkillGrowthQuery: (args: unknown) => growthMock(args),
  useGetCompetencyMapQuery: (args: unknown) => competencyMock(args),
  useGetSkillGrowthLearnersQuery: (args: unknown) => learnersMock(args),
}));

// The learner panel reaches past the barrel for its hook.
vi.mock("@api/analytics", () => ({
  useGetSkillGrowthLearnerSeriesQuery: () => idleQuery(),
}));

import { SkillGrowthSubTab } from "../SkillGrowthSubTab";

const thresholds: SkillTrendThresholds = {
  minSessions: 4,
  window: 2,
  flatBand: 0.31,
  cutNoiseSd: 0.112,
  bandZ: 1.96,
  bandRule: "k = the learner's scored cuts (at least 4); w = floor(k / 2).",
};

const scoping = { tenantId: null, unscopedSections: [] };
const provenance = {
  derivation: "R1 slices",
  note: "AI judge not validated against human raters.",
};

const growth: SkillGrowthResponse = {
  ordinals: [
    {
      ordinal: 1,
      all: { median: 2.1, p25: 1.8, p75: 2.4, n: 120 },
      experienced: { median: 2.05, p25: 1.8, p75: 2.3, n: 40 },
    },
    {
      ordinal: 2,
      all: { median: 2.35, p25: 2.0, p75: 2.6, n: 90 },
      experienced: { median: 2.3, p25: 2.0, p75: 2.6, n: 40 },
    },
  ],
  maxOrdinal: 12,
  experiencedMinSessions: 6,
  minSampleSize: 20,
  scoreDomain: [1, 4],
  rubricVersion: "fhs-text-v1",
  cutSizeLearnerChars: 5000,
  provenance,
  summary: {
    learners: 120,
    experiencedLearners: 40,
    evaluatedSessions: 812,
    firstOrdinalMedian: 2.1,
    lastComparableOrdinal: 2,
    lastComparableMedian: 2.35,
  },
  trendMix: {
    classifiedLearners: 10,
    insufficientLearners: 4,
    improving: 6,
    flat: 3,
    declining: 1,
    months: [{ month: "2026-08", improving: 6, flat: 3, declining: 1 }],
    thresholds,
  },
  scoping,
  computedAt: "2026-10-05T10:00:00.000Z",
};

const row = {
  learners: 30,
  scenarios: 3,
  taggedCuts: 60,
  scoreLearners: 18,
  belowFloor: false,
};

const competencyMap: CompetencyMapResponse = {
  competencies: [
    {
      ...row,
      competencyId: "c1",
      name: "Empathy, Warmth & Genuineness",
      completedSessions: 400,
      skill: "empathy",
      skillName: "Empathy, warmth and genuineness",
      score: 2.6,
      scoredCuts: 45,
      scoreUnavailable: null,
      medianScore: 2.6,
      evaluatedSessions: 45,
    },
  ],
  unattributed: {
    completedSessions: 0,
    scoredCuts: 0,
    evaluatedSessions: 0,
    label: "No competency tagged",
  },
  minSampleSize: 20,
  scoreDomain: [1, 4],
  rubricVersion: "fhs-text-v1",
  cutAttribution: {
    scoredCuts: 800,
    singleScenarioCuts: 500,
    singleScenarioPct: 62.5,
    untaggedCuts: 20,
  },
  summary: { competencies: 1, completedSessions: 550, evaluatedSessions: 500 },
  provenance,
  scoping,
  computedAt: "2026-10-05T10:00:00.000Z",
};

const pageOne = {
  rows: [
    {
      learnerId: 7,
      name: "Asha",
      email: null,
      tenantId: null,
      evaluatedSessions: 8,
      firstWindowMean: 2.1,
      lastWindowMean: 2.5,
      delta: 0.4,
      band: 0.22,
      trend: "improving" as const,
      lastSessionAt: "2026-09-30T10:00:00.000Z",
    },
  ],
  total: 45,
  limit: 20,
  offset: 0,
  thresholds,
  rubricVersion: "fhs-text-v1",
  provenance,
  scoping,
  computedAt: "2026-10-05T10:00:00.000Z",
} satisfies SkillGrowthLearnersResponse;

const laterPage = {
  ...pageOne,
  rows: [
    {
      ...pageOne.rows[0],
      learnerId: 9,
      name: "Bao",
    },
  ],
  offset: 20,
} satisfies SkillGrowthLearnersResponse;

const smallerOrgFirstPage = {
  ...pageOne,
  rows: [
    {
      ...pageOne.rows[0],
      learnerId: 11,
      name: "Cara",
    },
  ],
  total: 30,
} satisfies SkillGrowthLearnersResponse;

const smallerOrgOutOfRange = {
  ...smallerOrgFirstPage,
  rows: [],
  offset: 20,
} satisfies SkillGrowthLearnersResponse;

describe("SkillGrowthSubTab pagination repro", () => {
  beforeEach(() => {
    growthMock.mockReset().mockReturnValue({ ...idleQuery(), data: growth });
    competencyMock.mockReset().mockReturnValue({ ...idleQuery(), data: competencyMap });
    learnersMock
      .mockReset()
      .mockImplementation(({ tenantId, offset }: { tenantId?: string; offset: number }) => {
        if (tenantId === "org-2") {
          return {
            ...idleQuery(),
            data: offset === 0 ? smallerOrgFirstPage : smallerOrgOutOfRange,
          };
        }

        return {
          ...idleQuery(),
          data: offset === 0 ? pageOne : laterPage,
        };
      });
  });

  it("resets to the first page when the organisation changes", () => {
    const { rerender } = render(
      <SkillGrowthSubTab
        query={{ range: "all", tenantId: "org-1" }}
        language=""
        onSelectLanguage={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(screen.getByText("21–40 of 45")).toBeInTheDocument();

    rerender(
      <SkillGrowthSubTab
        query={{ range: "all", tenantId: "org-2" }}
        language=""
        onSelectLanguage={vi.fn()}
      />,
    );

    expect(learnersMock).toHaveBeenLastCalledWith(
      expect.objectContaining({ tenantId: "org-2", offset: 0 }),
    );
    expect(screen.getByText("1–20 of 30")).toBeInTheDocument();
  });
});
