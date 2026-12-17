import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { StatisticsChartEntry, StatisticsViewConfig } from "@types";

import { ChartFinder } from "../ChartFinder";

const TERMS: Record<string, string> = {
  "statisticsLibrary.finder.terms.courseLearners": "not started, stalled, follow up",
};

vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => TERMS[key] ?? key }),
}));
vi.mock("../renderers", () => ({
  CHART_RENDERERS: { "TSQ-089": () => null, "TSQ-041": () => null, "TSQ-099": () => null },
}));

const chart = (id: string, question: string, title: string) =>
  ({ id, question, title }) as unknown as StatisticsChartEntry;

const charts = [
  chart("TSQ-041", "What is this course, and who has taken it?", "Course facts"),
  chart(
    "TSQ-089",
    "Who has finished this course, and how far has everyone else got?",
    "Completion by learner",
  ),
  chart("TSQ-099", "A chart no tab lists", "Unlisted"),
];
const views = [
  {
    id: "course",
    sections: [{ key: "courseFacts", charts: ["TSQ-041", "TSQ-089"] }],
  },
] as unknown as StatisticsViewConfig[];

const search = (words: string) => {
  const onPick = vi.fn();
  render(<ChartFinder charts={charts} views={views} onPick={onPick} />);
  fireEvent.change(screen.getByTestId("statistics-chart-finder-input"), {
    target: { value: words },
  });
  return onPick;
};

describe("finding a chart", () => {
  it("matches every word of the question or title", () => {
    search("course taken");
    expect(screen.getByTestId("statistics-chart-finder-TSQ-041")).toBeTruthy();
    expect(screen.queryByTestId("statistics-chart-finder-TSQ-089")).toBeNull();
  });

  it("finds the learners on a course by words its question does not use", () => {
    search("not started");
    expect(screen.getByTestId("statistics-chart-finder-TSQ-089")).toBeTruthy();
    expect(screen.queryByTestId("statistics-chart-finder-TSQ-041")).toBeNull();
  });

  it("leaves out a chart no tab lists", () => {
    search("chart");
    expect(screen.queryByTestId("statistics-chart-finder-TSQ-099")).toBeNull();
  });

  it("opens the chart picked", () => {
    const onPick = search("stalled");
    fireEvent.mouseDown(screen.getByTestId("statistics-chart-finder-TSQ-089"));
    expect(onPick).toHaveBeenCalledWith("TSQ-089");
  });
});
