import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ReportBugButton } from "../home/ReportBugButton";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useCreateRoadmapBugReportMutation: () => [vi.fn()],
  useGetBugFindingsQuery: () => ({ data: undefined }),
  useGetMyRoadmapBugReportsQuery: () => ({
    data: { reports: [] },
    isLoading: false,
    isError: false,
  }),
}));

describe("ReportBugButton", () => {
  it.each([
    ["Hub Home button", false],
    ["sidebar icon", true],
  ])("%s opens the bug report form full-screen in place", (_name, icon) => {
    render(
      <MemoryRouter initialEntries={["/roadmap?view=todo"]}>
        <ReportBugButton icon={icon} />
      </MemoryRouter>,
    );
    expect(screen.queryByLabelText(/what were you trying to do/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /report a bug/i }));

    const form = screen.getByTestId("bug-report-form-full-screen");
    expect(form).toBeInTheDocument();
    expect(screen.getByLabelText(/what were you trying to do/i)).toBeInTheDocument();
    // The title and both buttons sit in the same dialog as the box, not at the screen's edges.
    const column = screen.getByRole("dialog");
    expect(column).toContainElement(screen.getByLabelText(/what were you trying to do/i));
    expect(column?.textContent).toMatch(/report a bug/i);
    expect(column?.textContent).toMatch(/submit bug report/i);
    expect(column?.textContent).toMatch(/cancel/i);

    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.queryByLabelText(/what were you trying to do/i)).not.toBeInTheDocument();
  });
});
