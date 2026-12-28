import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CustomerCourseDetail, CustomerOrgRow } from "@types";

import { OrgInDepth } from "../OrgInDepth";

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) =>
      options ? `${key} ${JSON.stringify(options)}` : key,
  }),
}));

const refetch = vi.fn();
let coursesState: Record<string, unknown> = {};
let courseState: Record<string, unknown> = {};
const coursesArgs = vi.fn();
const courseArgs = vi.fn();
vi.mock("@api", () => ({
  useGetCustomerOrgCoursesQuery: (arg: unknown, opts: unknown) => {
    coursesArgs(arg, opts);
    return coursesState;
  },
  useGetCustomerOrgCourseQuery: (arg: unknown, opts: unknown) => {
    courseArgs(arg, opts);
    return courseState;
  },
}));

const org = (tenantId: string, name: string, belowFloor = false) =>
  ({ tenantId, name, belowFloor }) as CustomerOrgRow;
const orgs = [org("t2", "Zeta Trust"), org("t1", "Acme Health"), org("t3", "Tiny", true)];

const courseRow = (id: string, title: string, over = {}) => ({
  id,
  title,
  status: "ACTIVE",
  started: 8,
  completed: 2,
  completedPercent: 25,
  medianDays: 4.5,
  stalled: 3,
  averageScore: 71,
  ...over,
});

const detail: CustomerCourseDetail = {
  tenantId: "t1",
  courseId: "c1",
  items: 12,
  enrolled: 10,
  started: 8,
  completed: 2,
  completedPercent: 20,
  medianDays: 6,
  modules: [
    { sectionId: "a", title: "Section 1", reached: 8, completed: 5, medianMinutes: 30 },
    { sectionId: "b", title: "Section 2", reached: 5, completed: 2, medianMinutes: null },
  ],
};

beforeEach(() => {
  coursesState = {
    data: { tenantId: "t1", courses: [courseRow("c1", "Listening"), courseRow("c2", "Safety")] },
    isError: false,
    isFetching: false,
    refetch,
  };
  courseState = { data: detail, isError: false, isFetching: false, refetch };
  coursesArgs.mockReset();
  courseArgs.mockReset();
  refetch.mockReset();
});

/** The library's Combobox: open it, then pick a name from its list. */
const choose = (testId: string, label: string) => {
  fireEvent.focus(within(screen.getByTestId(testId)).getByRole("combobox"));
  fireEvent.mouseDown(within(screen.getByTestId(testId)).getByRole("option", { name: label }));
};
const orgNames: Record<string, string> = { t1: "Acme Health", t2: "Zeta Trust", t3: "Tiny" };
const chooseOrg = (id: string) => choose("customers-depth-org", orgNames[id]);
const chooseCourse = (label: string) => choose("customers-depth-course", label);
const courseBox = () => within(screen.getByTestId("customers-depth-course")).getByRole("combobox");
const ALL = "statisticsLibrary.customers.depth.allCourses";

describe("one organisation in depth", () => {
  it("lists the organisations by name and reads nothing until one is chosen", () => {
    render(<OrgInDepth orgs={orgs} />);
    const orgBox = within(screen.getByTestId("customers-depth-org")).getByRole("combobox");
    fireEvent.focus(orgBox);
    const options = within(screen.getByTestId("customers-depth-org"))
      .getAllByRole("option")
      .map(o => o.textContent);
    expect(options.slice(1)).toEqual(["Acme Health", "Tiny", "Zeta Trust"]);
    expect(screen.getByTestId("customers-depth-prompt")).toBeTruthy();
    expect((courseBox() as HTMLInputElement).disabled).toBe(true);
    expect(coursesArgs).toHaveBeenLastCalledWith("", { skip: true });
  });

  it("shows how each course in the chosen organisation is doing", () => {
    render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t1");
    expect(coursesArgs).toHaveBeenLastCalledWith("t1", { skip: false });
    expect(screen.getByTestId("customers-depth-summary").textContent).toContain(
      JSON.stringify({ courses: 2, started: 16, completed: 4, stalled: 6 }),
    );
    const row = screen.getByTestId("customers-depth-row-c1");
    expect(row.textContent).toContain("Listening");
    expect(row.textContent).toContain("25%");
    expect(row.textContent).toContain("71");
    expect(screen.getByTestId("customers-depth-note")).toBeTruthy();
  });

  it("puts the courses of that organisation in the course dropdown, under it", () => {
    render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t1");
    const course = courseBox() as HTMLInputElement;
    expect(course.disabled).toBe(false);
    fireEvent.focus(course);
    expect(
      within(screen.getByTestId("customers-depth-course"))
        .getAllByRole("option")
        .map(o => o.textContent),
    ).toEqual([ALL, "Listening", "Safety"]);
  });

  it("shows one course module by module, from the dropdown or a click in the table", () => {
    render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t1");
    fireEvent.click(screen.getByTestId("customers-depth-open-c1"));
    expect((courseBox() as HTMLInputElement).value).toBe("Listening");
    expect(courseArgs).toHaveBeenLastCalledWith(
      { tenantId: "t1", courseId: "c1" },
      { skip: false },
    );
    expect(screen.getByTestId("customers-depth-facts").textContent).toContain("20%");
    const modules = screen.getByTestId("customers-depth-modules");
    expect(modules.textContent).toContain("Section 1");
    expect(modules.textContent).toContain("statisticsLibrary.modules.minutes");
    expect(modules.textContent).toMatch(/value\\?":30/);
    expect(modules.textContent).not.toContain("hours");
    chooseCourse(ALL);
    expect(screen.getByTestId("customers-depth-table")).toBeTruthy();
  });

  it("reads a module that took days in hours, not minutes", () => {
    courseState = {
      data: {
        ...detail,
        modules: [
          { sectionId: "a", title: "Section 1", reached: 8, completed: 5, medianMinutes: 5895 },
        ],
      },
      isError: false,
      isFetching: false,
      refetch,
    };
    render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t1");
    chooseCourse("Listening");
    const text = screen.getByTestId("customers-depth-modules").textContent;
    expect(text).toContain("statisticsLibrary.modules.hours");
    expect(text).toMatch(/value\\?":98\.3/);
  });

  it("clears the course when the organisation changes", () => {
    render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t1");
    chooseCourse("Listening");
    chooseOrg("t2");
    expect((courseBox() as HTMLInputElement).value).toBe(ALL);
  });

  it("keeps the average score back for an organisation under the learner floor", () => {
    render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t3");
    expect(screen.getByTestId("customers-depth-row-c1").textContent).not.toContain("71");
  });

  it("says so when an organisation has no courses, and offers a retry when loading fails", () => {
    coursesState = { data: { tenantId: "t1", courses: [] }, isError: false, refetch };
    const view = render(<OrgInDepth orgs={orgs} />);
    chooseOrg("t1");
    expect(screen.getByTestId("customers-depth-none")).toBeTruthy();
    coursesState = { data: undefined, isError: true, refetch };
    view.rerender(<OrgInDepth orgs={orgs} />);
    fireEvent.click(screen.getByTestId("customers-depth-retry"));
    expect(refetch).toHaveBeenCalled();
  });
});
