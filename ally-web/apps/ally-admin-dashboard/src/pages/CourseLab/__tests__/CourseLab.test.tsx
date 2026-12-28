import React from "react";
import { MemoryRouter } from "react-router-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CourseLab } from "../CourseLab";

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

const query = vi.fn();
vi.mock("@api", () => ({
  useGetCourseLabCoursesQuery: () => query(),
  useGetCourseLabBuildsQuery: () => ({ data: [], isLoading: false }),
  useGetCourseLabBuildQuery: () => ({ isLoading: true }),
  useCreateCourseLabBuildMutation: () => [vi.fn(), {}],
  useSayToCourseLabBuildMutation: () => [vi.fn(), {}],
  useStopCourseLabBuildMutation: () => [vi.fn(), {}],
}));

const check = (id: number, name: string, status: string, problems: string[] = []) => ({
  id,
  name,
  status,
  blocking: id < 8,
  problems,
});

const COURSES = [
  {
    id: "c-ready",
    title: "Reflecting Feelings",
    status: "DRAFT",
    updatedAt: "2026-12-28T05:00:00Z",
    loadedAt: "2026-12-28T05:00:00Z",
    totalItems: 4,
    report: {
      ready: true,
      estimatedMinutes: 29,
      checks: [check(1, "Loads cleanly", "pass"), check(4, "Answer keys", "not_run")],
    },
  },
  {
    id: "c-fix",
    title: "Crisis Call Basics",
    status: "IN_REVIEW",
    updatedAt: "2026-12-28T04:00:00Z",
    loadedAt: "2026-12-27T04:00:00Z",
    totalItems: 14,
    report: {
      ready: false,
      estimatedMinutes: 113,
      checks: [
        check(1, "Loads cleanly", "pass"),
        check(3, "Length fits", "fail", ["About 113 min; the budget is 70 min"]),
      ],
    },
  },
];

const renderPage = () =>
  render(
    <MemoryRouter>
      <CourseLab />
    </MemoryRouter>,
  );

describe("CourseLab", () => {
  beforeEach(() => query.mockReset());

  it("lists courses with their check summary and shows the first one's report", () => {
    query.mockReturnValue({ data: COURSES, isLoading: false, isError: false });
    renderPage();

    expect(screen.getByText("Ready for review")).toBeTruthy();
    expect(screen.getByText("1 check to fix")).toBeTruthy();
    expect(screen.getByText("In review")).toBeTruthy();
    expect(screen.getByText("Checks: Reflecting Feelings")).toBeTruthy();
    expect(screen.getByTestId("course-lab-open").getAttribute("href")).toBe("/edit-track/c-ready");
    // Draft is never the neutral tone: it would vanish on a hovered row.
    expect(screen.getByText("Draft").getAttribute("class")).toContain("bg-ds-accent-soft");
  });

  it("shows a course's problems when its row is picked", () => {
    query.mockReturnValue({ data: COURSES, isLoading: false, isError: false });
    renderPage();

    fireEvent.click(screen.getByText("Crisis Call Basics"));
    expect(screen.getByText("Checks: Crisis Call Basics")).toBeTruthy();
    expect(screen.getByText("About 113 min; the budget is 70 min")).toBeTruthy();
  });

  it("explains how to add a course when there are none", () => {
    query.mockReturnValue({ data: [], isLoading: false, isError: false });
    renderPage();
    expect(screen.getByText("No courses from files yet")).toBeTruthy();
  });

  it("offers a retry when the list cannot load", () => {
    const refetch = vi.fn();
    query.mockReturnValue({ data: undefined, isLoading: false, isError: true, refetch });
    renderPage();

    fireEvent.click(screen.getByText("Try again", { selector: "button" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("switches to the Build tab and offers a new build when there are none", () => {
    query.mockReturnValue({ data: COURSES, isLoading: false, isError: false });
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Build" }));
    expect(screen.getByTestId("course-lab-build")).toBeTruthy();
    expect(screen.getByText("No builds yet. Start one with a brief.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start building" })).toHaveProperty("disabled", true);
  });
});
