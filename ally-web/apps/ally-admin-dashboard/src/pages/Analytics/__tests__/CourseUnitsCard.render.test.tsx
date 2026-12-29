import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const useGetCourseUnitsQuery = vi.fn();
vi.mock("@api", () => ({
  useGetCourseUnitsQuery: (args: unknown) => useGetCourseUnitsQuery(args),
}));
vi.mock("@components", () => ({ cellTypes: {} }));
const charts = vi.hoisted(() => ({
  ComboChart: vi.fn(() => null),
}));
vi.mock("@ally-ui-mono/design-system/charts", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ComboChart: charts.ComboChart,
}));

import { CourseUnitsCard } from "../CourseUnitsCard";

const response = {
  window: { label: "Last 12 months", inProgressBucket: "2026-10-01", bucket: "month" },
  unitXp: 100,
  points: [
    {
      bucket: "2026-08-01",
      units: 1150,
      targetUnits: null,
      learners: 450,
      avgUnitsPerLearner: 2.56,
    },
    {
      bucket: "2026-09-01",
      units: 1320,
      targetUnits: 1500,
      learners: 500,
      avgUnitsPerLearner: 2.64,
    },
    { bucket: "2026-10-01", units: 40, targetUnits: 2000, learners: 12, avgUnitsPerLearner: 3.33 },
  ],
  scoping: { tenantId: null, unscopedSections: [] },
  computedAt: "2026-10-31T12:00:00.000Z",
};

const mockQuery = (data: unknown, extra = {}) =>
  useGetCourseUnitsQuery.mockReturnValue({
    data,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
    ...extra,
  });

describe("CourseUnitsCard", () => {
  it("plots units, target and learners, and leaves the in-progress period off", () => {
    mockQuery(response);
    render(<CourseUnitsCard />);

    expect(screen.getByText("Course units consumed")).toBeTruthy();
    const { data, series, yRightTitle } = charts.ComboChart.mock.calls[0][0];
    const of = (name: string) => data.filter((d: { series: string }) => d.series === name);
    // October is still accruing: it must not be drawn in any series.
    expect(data.some((d: { x: string }) => d.x === "Oct")).toBe(false);
    expect(of("Course units").map((d: { y: number }) => d.y)).toEqual([1150, 1320]);
    expect(of("Unique learners").map((d: { y: number }) => d.y)).toEqual([450, 500]);
    // Only September has a target (goal / 100); August has none, so no point, not 0.
    expect(of("Target")).toEqual([{ series: "Target", x: "Sep", y: 1500 }]);
    // Units and the target are bars, learners a line, all on one value axis.
    expect(series["Unique learners"].kind).toBe("line");
    expect(series["Course units"].kind).toBe("bar");
    expect(yRightTitle).toBeUndefined();
  });

  it("asks for a 12-month window at the default month grain", () => {
    mockQuery(response);
    render(<CourseUnitsCard />);

    expect(useGetCourseUnitsQuery).toHaveBeenCalledWith({ bucket: "month", range: "12m" });
  });

  it("says so when nobody has earned XP", () => {
    mockQuery({
      ...response,
      points: [
        {
          bucket: "2026-09-01",
          units: 0,
          targetUnits: null,
          learners: 0,
          avgUnitsPerLearner: null,
        },
      ],
    });
    render(<CourseUnitsCard />);

    expect(screen.getByText("No learner has earned XP on this axis yet.")).toBeTruthy();
  });
});
