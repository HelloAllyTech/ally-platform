import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";

import { CourseDueLine } from "../CourseDueLine";
import { courseDueState } from "../courseDue";

/** What the reminders drawer saves: the end of that day, local time. */
const endOf = (y: number, m: number, d: number) => new Date(y, m - 1, d, 23, 59, 59).toISOString();

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    i18n: { language: "en-GB" },
    t: (key: string, opts?: { count?: number; date?: string }) =>
      ({
        "tracks2.due.on": `Due ${opts?.date}`,
        "tracks2.due.today": "Due today",
        "tracks2.due.tomorrow": "Due tomorrow",
        "tracks2.due.inDays": `Due in ${opts?.count} days`,
        "tracks2.due.overdue": `Overdue · ${opts?.date}`,
      })[key] ?? key,
  }),
}));

/** OPP-0916: a course's due date, as the learner sees it. */
describe("courseDueState", () => {
  const now = new Date(2027, 0, 10, 23, 30); // 10 Jan, late evening

  it("is nothing without a date, or once the course is done", () => {
    expect(courseDueState(null, false, now)).toBeNull();
    expect(courseDueState(endOf(2027, 1, 15), true, now)).toBeNull();
    expect(courseDueState("not a day", false, now)).toBeNull();
  });

  it("counts calendar days, not hours", () => {
    expect(courseDueState(endOf(2027, 1, 10), false, now)?.kind).toBe("today");
    expect(courseDueState(endOf(2027, 1, 11), false, now)?.kind).toBe("tomorrow");
    expect(courseDueState(endOf(2027, 1, 13), false, now)).toMatchObject({ kind: "soon", days: 3 });
    expect(courseDueState(endOf(2027, 1, 17), false, now)).toMatchObject({ kind: "soon", days: 7 });
    expect(courseDueState(endOf(2027, 1, 18), false, now)?.kind).toBe("later");
    expect(courseDueState(endOf(2027, 1, 9), false, now)?.kind).toBe("overdue");
  });
});

describe("CourseDueLine", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 0, 10, 9, 0));
  });
  afterEach(() => vi.useRealTimers());

  it("names the day when it is more than a week away", () => {
    render(<CourseDueLine dueAt={endOf(2027, 1, 25)} isComplete={false} />);
    expect(screen.getByTestId("course-due-line")).toHaveTextContent("Due 25 Jan");
  });

  it("counts down in the last week", () => {
    render(<CourseDueLine dueAt={endOf(2027, 1, 13)} isComplete={false} />);
    expect(screen.getByTestId("course-due-line")).toHaveTextContent("Due in 3 days");
  });

  it("says when it is overdue, with the year when it is not this year", () => {
    render(<CourseDueLine dueAt={endOf(2026, 12, 20)} isComplete={false} />);
    expect(screen.getByTestId("course-due-line")).toHaveTextContent("Overdue · 20 Dec 2026");
  });

  it("shows nothing for a finished course", () => {
    render(<CourseDueLine dueAt={endOf(2027, 1, 13)} isComplete />);
    expect(screen.queryByTestId("course-due-line")).toBeNull();
  });
});
