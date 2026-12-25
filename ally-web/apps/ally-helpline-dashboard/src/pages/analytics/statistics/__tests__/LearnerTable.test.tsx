import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { StatisticsChartEntry } from "@types";

import { LearnerTable } from "../LearnerTable";
import { StatisticsNavContext } from "../navigation";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key,
  }),
}));

const asked: Array<Record<string, unknown>> = [];
const rows = [
  {
    id: 1,
    name: "Asha",
    email: "asha@example.test",
    status: "dormant",
    daysSinceLastActivity: 40,
    lastActivityAt: "2026-11-01T00:00:00.000Z",
    roleplaySessionsCompleted: 3,
    coursesCompleted: 0,
  },
];
vi.mock("@api", () => ({
  useGetStatisticsChartQuery: (args: Record<string, unknown>) => {
    asked.push(args);
    return {
      data: { data: { data: rows, count: 1 } },
      isFetching: false,
      isError: false,
      refetch: vi.fn(),
    };
  },
  useLazyGetStatisticsChartQuery: () => [vi.fn()],
  useGetStatisticsScopeOptionsQuery: () => ({ data: [{ id: "c1", label: "Basics" }] }),
}));
vi.mock("../StatCard", () => ({
  StatCard: (props: { children: React.ReactNode; takeaway?: string | null }) => (
    <div>
      <p data-testid="takeaway">{props.takeaway}</p>
      {props.children}
    </div>
  ),
}));

const entry = { id: "TSQ-009", question: "Who?", title: "Learners" } as StatisticsChartEntry;
const last = () => asked[asked.length - 1];

const draw = (show?: string) =>
  render(
    <StatisticsNavContext.Provider value={{ focus: { chartId: "TSQ-009", show } }}>
      <LearnerTable entry={entry} range="90d" />
    </StatisticsNavContext.Provider>,
  );

beforeEach(() => {
  asked.length = 0;
  // Radix Select (the library's) reads pointer capture, which jsdom does not implement.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
});

/** The library's Select and Combobox sit inside a wrapper that carries the test id. */
const pickFromSelect = async (testId: string, label: string) => {
  await userEvent.click(within(screen.getByTestId(testId)).getByRole("combobox"));
  await userEvent.click(await screen.findByRole("option", { name: label }));
};

describe("the learner table", () => {
  it("opens on the statuses a link asked for", () => {
    draw("dormant,never_started");
    expect(last()).toMatchObject({ status: "dormant,never_started", offset: 0 });
    expect(
      screen.getByTestId("statistics-learner-status-dormant").getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("asks the server for the statuses chosen, back on the first page", () => {
    draw();
    expect(last().status).toBeUndefined();
    fireEvent.click(screen.getByTestId("statistics-learner-status-at_risk"));
    fireEvent.click(screen.getByTestId("statistics-learner-status-active"));
    expect(last()).toMatchObject({ status: "at_risk,active", offset: 0 });
  });

  it("stacks a course filter, and removes it again", async () => {
    draw();
    fireEvent.click(screen.getByTestId("statistics-learner-add-filter"));
    await pickFromSelect("statistics-learner-filter-course", "Basics");
    fireEvent.click(
      within(screen.getByTestId("statistics-learner-filter-state-stalled")).getByRole("checkbox"),
    );
    fireEvent.click(screen.getByTestId("statistics-learner-filter-apply"));
    expect(last()).toMatchObject({ filterCourseId: "c1", courseState: "not_started,stalled" });

    fireEvent.click(screen.getByTestId("statistics-learner-add-filter"));
    await pickFromSelect(
      "statistics-learner-filter-kind",
      "statisticsLibrary.learnerFilters.kind.inactive",
    );
    await pickFromSelect(
      "statistics-learner-filter-days",
      'statisticsLibrary.learnerFilters.days {"count":60}',
    );
    fireEvent.click(screen.getByTestId("statistics-learner-filter-apply"));
    expect(last()).toMatchObject({ filterCourseId: "c1", inactiveDays: 60 });

    fireEvent.click(screen.getByTestId("statistics-learner-clear-filters"));
    expect(last().filterCourseId).toBeUndefined();
    expect(last().inactiveDays).toBeUndefined();
  });

  it("sorts by a column, and the other way on a second click", () => {
    draw();
    expect(last()).toMatchObject({ sortBy: "lastActivityAt", order: "ASC" });
    fireEvent.click(screen.getByTestId("statistics-learner-sort-roleplaySessionsCompleted"));
    expect(last()).toMatchObject({ sortBy: "roleplaySessionsCompleted", order: "DESC" });
    fireEvent.click(screen.getByTestId("statistics-learner-sort-roleplaySessionsCompleted"));
    expect(last()).toMatchObject({ sortBy: "roleplaySessionsCompleted", order: "ASC" });
  });

  it("shows each learner's email under their name", () => {
    draw();
    expect(screen.getByText("Asha")).toBeTruthy();
    expect(screen.getByText("asha@example.test")).toBeTruthy();
  });
});
