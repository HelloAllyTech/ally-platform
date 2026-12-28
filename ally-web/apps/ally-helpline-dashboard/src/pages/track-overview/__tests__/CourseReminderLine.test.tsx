import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CourseReminderLine } from "../components/CourseReminderLine";

const mockQuery = vi.fn();
const mockUpdate = vi.fn();

vi.mock("@api", () => ({
  useGetMyCourseReminderQuery: (trackId: string) => mockQuery(trackId),
  useUpdateMyCourseReminderMutation: () => [mockUpdate, { isLoading: false }],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, opts?: Record<string, unknown>) => (opts?.date ? `${key}:${opts.date}` : key),
  }),
}));

describe("CourseReminderLine (OPP-1055)", () => {
  beforeEach(() => {
    mockQuery.mockReset();
    mockUpdate.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) });
  });

  it("shows nothing when the organisation hasn't turned reminders on", () => {
    mockQuery.mockReturnValue({ data: { enabled: false, dueAt: null, optedOut: false } });
    const { container } = render(<CourseReminderLine trackId="t1" />);
    expect(container.innerHTML).toBe("");
  });

  it("says reminders are on and lets the learner stop them; the due date has its own line (OPP-0916)", () => {
    mockQuery.mockReturnValue({
      data: { enabled: true, dueAt: "2099-01-31T12:00:00.000Z", optedOut: false },
    });
    render(<CourseReminderLine trackId="t1" />);
    const line = screen.getByTestId("course-reminder-line").textContent ?? "";
    expect(line).toContain("tracks2.reminders.on");
    expect(line).not.toContain("onWithDue");
    fireEvent.click(screen.getByText("tracks2.reminders.stop"));
    expect(mockUpdate).toHaveBeenCalledWith({ trackId: "t1", optedOut: true });
  });

  it("after stopping, offers to turn them back on", () => {
    mockQuery.mockReturnValue({ data: { enabled: true, dueAt: null, optedOut: true } });
    render(<CourseReminderLine trackId="t1" />);
    expect(screen.getByText("tracks2.reminders.off")).toBeTruthy();
    fireEvent.click(screen.getByText("tracks2.reminders.turnOn"));
    expect(mockUpdate).toHaveBeenCalledWith({ trackId: "t1", optedOut: false });
  });
});
