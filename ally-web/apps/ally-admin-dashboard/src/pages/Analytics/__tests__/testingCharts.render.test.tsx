import {
  ColumnChart,
  LineChart,
  ScatterChart,
  pointsFromRows,
} from "@ally-ui-mono/design-system/charts";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import {
  barProps,
  hBarProps,
  lineProps,
  scatterPoints,
  scatterProps,
  stackedBarProps,
  timeBarProps,
} from "../chartKit";
import {
  COMPLETION_SCALE,
  PCT_DOMAIN,
  PRACTISING_SCALE,
  RATING_BAND_SCALE,
  SCORE_DOMAIN,
  SCRIBE_ORGS_SCALE,
  SHARED_SCALE,
  SKILL_GROWTH_SCALE,
  TESTING_GROUPS,
  buildCompetencyScatter,
  buildCompletionRateSeries,
  buildItemTypeBars,
  buildItemTypeScale,
  buildLanguageMixScale,
  buildLanguageMixSeries,
  buildPractisingLearnersSeries,
  buildQualityBandSeries,
  buildRankedBarScale,
  buildSatisfactionMixSeries,
  buildScribeOrgsSeries,
  buildSharedSessionsSeries,
  buildSkillGrowthSeries,
  buildTimeToFirstBars,
  buildTimeToFirstScale,
  competencyScale,
} from "../testingChart";

/**
 * Mounts every chart on the Testing tab with data shaped exactly as the server
 * returns it.
 *
 * The typechecker cannot see inside a Carbon options object — `axes.bottom.mapsTo`
 * and the scale types are plain strings to it — so a chart can typecheck and still
 * draw nothing. That matters most for the two shapes this tab introduces: a
 * scatter with two measured axes (the only chart here whose x-axis is a quantity)
 * and a 100%-stacked bar built from client-computed shares.
 *
 * The series come from the real builders rather than hand-written literals, so a
 * builder that starts emitting a field Carbon does not understand fails here.
 */

describe("Testing tab charts render with server-shaped data", () => {
  it("plots the north-star line", () => {
    const series = buildPractisingLearnersSeries([
      { bucket: "2026-06-08", learners: 0, sessions: 0 },
      { bucket: "2026-06-15", learners: 12, sessions: 31 },
    ]);
    const { container } = render(
      <LineChart
        {...lineProps({ leftTitle: "Learners", colorScale: PRACTISING_SCALE, legend: false })}
        data={pointsFromRows(series)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots a completion-rate line whose empty buckets are gaps, not zeros", () => {
    const series = buildCompletionRateSeries([
      { bucket: "2026-06-01", started: 10, completed: 8, abandoned: 2, completionRatePct: 80 },
      { bucket: "2026-07-01", started: 0, completed: 0, abandoned: 0, completionRatePct: null },
    ]);
    expect(series.some(d => d.value === null)).toBe(true);
    const { container } = render(
      <LineChart
        {...lineProps({
          leftTitle: "Completed of started (%)",
          colorScale: COMPLETION_SCALE,
          legend: false,
          domain: PCT_DOMAIN,
        })}
        data={pointsFromRows(series)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the skill-growth median with its interquartile band on the 1–4 scale", () => {
    const series = buildSkillGrowthSeries(
      [
        {
          ordinal: 1,
          all: { median: 2.1, p25: 1.8, p75: 2.4, n: 120 },
          experienced: { median: 2.05, p25: 1.75, p75: 2.35, n: 40 },
        },
        {
          ordinal: 2,
          all: { median: 2.3, p25: 2.0, p75: 2.6, n: 90 },
          experienced: { median: 2.35, p25: 2.05, p75: 2.65, n: 40 },
        },
      ],
      "all",
    );
    const { container } = render(
      <LineChart
        {...lineProps({
          leftTitle: "Helping-skills score (1–4)",
          bottomTitle: "Learner's Nth scored slice",
          colorScale: SKILL_GROWTH_SCALE,
          domain: [1, 4],
        })}
        data={pointsFromRows(series)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the quality band with suppressed periods left as gaps", () => {
    const series = buildQualityBandSeries([
      { bucket: "2026-06-01", median: null, p25: null, p75: null, evaluatedSessions: 3 },
      { bucket: "2026-07-01", median: 72, p25: 64, p75: 80, evaluatedSessions: 210 },
    ]);
    const { container } = render(
      <LineChart
        {...lineProps({ colorScale: SKILL_GROWTH_SCALE, domain: SCORE_DOMAIN })}
        data={pointsFromRows(series)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the time-to-first bands with the grey residual bar", () => {
    const ttf = {
      bands: [
        { label: "Same day", minDays: 0, maxDays: 0 },
        { label: "1–3", minDays: 1, maxDays: 3 },
        { label: "31+", minDays: 31, maxDays: null },
      ],
      learnersByBand: [10, 4, 1],
      neverPractised: 85,
      boundsNote: "Both bounds inclusive.",
      cumulative: [],
    };
    const bars = buildTimeToFirstBars(ttf);
    const { container } = render(
      <ColumnChart
        {...barProps({
          leftTitle: "Learners",
          bottomTitle: "Days to first session",
          colorScale: buildTimeToFirstScale(ttf),
        })}
        data={pointsFromRows(bars)}
      />,
    );
    expect(bars[bars.length - 1].group).toBe(TESTING_GROUPS.neverPractised);
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the satisfaction mix as a 100% stack", () => {
    const series = buildSatisfactionMixSeries([
      {
        bucket: "2026-06-01",
        low: 1,
        mid: 1,
        high: 2,
        responses: 4,
        top2BoxPct: 50,
        completedSessions: 6,
        responseRatePct: 66.7,
      },
    ]);
    const { container } = render(
      <ColumnChart
        {...stackedBarProps({
          leftTitle: "Share of ratings (%)",
          colorScale: RATING_BAND_SCALE,
          domain: PCT_DOMAIN,
        })}
        data={pointsFromRows(series)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the language mix from server counts and totals", () => {
    const labels = ["Hindi", "English", "Unknown"];
    const series = buildLanguageMixSeries(
      labels,
      [
        { bucket: "2026-06-01", label: "Hindi", sessions: 30 },
        { bucket: "2026-06-01", label: "English", sessions: 20 },
      ],
      [{ bucket: "2026-06-01", sessions: 50 }],
    );
    const { container } = render(
      <ColumnChart
        {...stackedBarProps({
          leftTitle: "Share of sessions (%)",
          colorScale: buildLanguageMixScale(labels),
          domain: PCT_DOMAIN,
        })}
        data={pointsFromRows(series)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the competency scatter on two measured axes, points named by skill", () => {
    const row = {
      learners: 60,
      scenarios: 8,
      taggedCuts: 80,
      scoreLearners: 30,
      scoreUnavailable: null,
      belowFloor: false,
    };
    const points = buildCompetencyScatter([
      {
        ...row,
        competencyId: "c1",
        name: "Empathy, Warmth & Genuineness",
        skill: "empathy",
        skillName: "Empathy, warmth and genuineness",
        completedSessions: 420,
        score: 2.7,
        scoredCuts: 60,
        medianScore: 2.7,
        evaluatedSessions: 60,
      },
      {
        ...row,
        competencyId: "c2",
        name: "Rapport Building & Self-Disclosure",
        skill: "rapport",
        skillName: "Rapport-building and self-disclosure",
        completedSessions: 40,
        score: 2.2,
        scoredCuts: 25,
        medianScore: 2.2,
        evaluatedSessions: 25,
      },
    ]);
    const { container } = render(
      <ScatterChart
        {...scatterProps({
          leftTitle: "Mean skill level (1–4)",
          bottomTitle: "Completed sessions",
          colorScale: competencyScale(points),
          domain: [1, 4],
          extra: { tooltip: { groupLabel: "Skill" } },
        })}
        data={scatterPoints(points)}
      />,
    );
    expect(points).toHaveLength(2);
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots track drop-off as a bounded horizontal bar", () => {
    const rows = [
      {
        type: "ROLEPLAY",
        reached: 200,
        completed: 150,
        completionRatePct: 75,
        learners: 60,
        belowFloor: false,
      },
      {
        type: "QUIZ",
        reached: 180,
        completed: 72,
        completionRatePct: 40,
        learners: 55,
        belowFloor: false,
      },
    ];
    const bars = buildItemTypeBars(rows);
    const { container } = render(
      <ColumnChart
        {...hBarProps({
          bottomTitle: "Completed of reached (%)",
          colorScale: buildItemTypeScale(bars),
          domain: PCT_DOMAIN,
        })}
        data={pointsFromRows(bars)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the ranked tag bars", () => {
    const bars = [
      { group: "voice quality", value: 12 },
      { group: "unrealistic client", value: 5 },
    ];
    const { container } = render(
      <ColumnChart
        {...hBarProps({
          bottomTitle: "Low-rated sessions",
          colorScale: buildRankedBarScale(bars),
        })}
        data={pointsFromRows(bars)}
      />,
    );
    expect(container.querySelector('[role="img"]')).toBeTruthy();
  });

  it("plots the coaching and scribe time-bucketed bars", () => {
    const shared = buildSharedSessionsSeries([
      {
        bucket: "2026-06-01",
        sharedSessions: 12,
        completedSessions: 100,
        sharePct: 12,
        reviewsWithComment: 8,
        medianHoursToFirstComment: 14,
        p90HoursToFirstComment: 40,
        comments: 20,
      },
    ]);
    const scribe = buildScribeOrgsSeries([
      { bucket: "2026-06-01", orgs: 3, counsellors: 9, sessions: 40 },
    ]);
    const { container } = render(
      <div>
        <ColumnChart
          {...timeBarProps({ leftTitle: "Sessions shared", colorScale: SHARED_SCALE })}
          data={pointsFromRows(shared)}
        />
        <ColumnChart
          {...timeBarProps({ leftTitle: "Organisations", colorScale: SCRIBE_ORGS_SCALE })}
          data={pointsFromRows(scribe)}
        />
      </div>,
    );
    expect(container.querySelectorAll('[role="img"]').length).toBeGreaterThanOrEqual(2);
  });
});
