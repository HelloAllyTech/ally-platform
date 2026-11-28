import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { NewIdeaButton } from "../NewIdeaButton";

vi.mock("@components/idea-capture/IdeaCapture", () => ({
  IdeaCaptureLauncher: () => null,
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<typeof import("@api")>()),
  useCreateRoadmapBugReportMutation: () => [vi.fn()],
  useGetBugFindingsQuery: () => ({ data: undefined }),
  useGetMyRoadmapBugReportsQuery: () => ({
    data: {
      reports: [
        {
          id: "r1",
          title: "Save does nothing",
          reportedAt: "2026-11-20T10:00:00.000Z",
          status: { key: "received", label: "Received", detail: "Bug Hunter has it." },
        },
      ],
    },
    isLoading: false,
    isError: false,
  }),
}));

describe("NewIdeaButton", () => {
  it("opens the bug report form full-screen in place, and closes it again", () => {
    render(
      <MemoryRouter initialEntries={["/roadmap?view=todo"]}>
        <NewIdeaButton />
      </MemoryRouter>,
    );
    expect(screen.queryByLabelText(/what were you trying to do/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /report a bug/i }));

    expect(screen.getByTestId("bug-report-form-full-screen")).toBeInTheDocument();
    expect(screen.getByLabelText(/what were you trying to do/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^cancel$/i }));
    expect(screen.queryByLabelText(/what were you trying to do/i)).not.toBeInTheDocument();
  });

  it("lets a reporter see where their reports stand (US-12)", () => {
    render(
      <MemoryRouter>
        <NewIdeaButton />
      </MemoryRouter>,
    );
    expect(screen.queryByText("Save does nothing")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /your bug reports/i }));
    expect(screen.getByText("Save does nothing")).toBeInTheDocument();
    expect(screen.getByText("Received")).toBeInTheDocument();
  });
});
