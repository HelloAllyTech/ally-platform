import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CourseRemindersDrawer } from "../CourseRemindersDrawer";

const mockSave = vi.fn();

vi.mock("@api", () => ({
  useUpdateCourseReminderMutation: () => [mockSave, { isLoading: false }],
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.date ? `${key}:${opts.date}` : key),
  }),
}));

describe("CourseRemindersDrawer (OPP-1055)", () => {
  beforeEach(() => {
    mockSave.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) });
  });

  it("an admin turns reminders on with a due date at the end of that day", () => {
    render(
      <CourseRemindersDrawer
        open
        onClose={vi.fn()}
        trackId="t1"
        courseTitle="Active listening"
        setting={undefined}
        canEdit
      />,
    );
    const save = screen.getByTestId("course-reminders-save");
    expect((save as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText("organizationMetrics.courseReminders.toggle"));
    fireEvent.change(screen.getByLabelText(/organizationMetrics.courseReminders.dueDate/), {
      target: { value: "2027-01-31" },
    });
    fireEvent.click(screen.getByTestId("course-reminders-save"));

    expect(mockSave).toHaveBeenCalledWith({
      trackId: "t1",
      enabled: true,
      dueAt: new Date("2027-01-31T23:59:59").toISOString(),
    });
  });

  it("an admin sets just a due date, with reminders left off (OPP-0916)", () => {
    render(
      <CourseRemindersDrawer
        open
        onClose={vi.fn()}
        trackId="t1"
        courseTitle="Active listening"
        setting={undefined}
        canEdit
      />,
    );
    fireEvent.change(screen.getByLabelText(/organizationMetrics.courseReminders.dueDate/), {
      target: { value: "2027-01-31" },
    });
    fireEvent.click(screen.getByTestId("course-reminders-save"));

    expect(mockSave).toHaveBeenCalledWith({
      trackId: "t1",
      enabled: false,
      dueAt: new Date("2027-01-31T23:59:59").toISOString(),
    });
  });

  it("without edit rights it only says what's set", () => {
    render(
      <CourseRemindersDrawer
        open
        onClose={vi.fn()}
        trackId="t1"
        courseTitle="Active listening"
        setting={{ trackId: "t1", enabled: true, dueAt: null }}
        canEdit={false}
      />,
    );
    expect(screen.getByTestId("course-reminders-readonly").textContent).toBe(
      "organizationMetrics.courseReminders.on",
    );
    expect(screen.queryByTestId("course-reminders-save")).toBeNull();
  });
});
