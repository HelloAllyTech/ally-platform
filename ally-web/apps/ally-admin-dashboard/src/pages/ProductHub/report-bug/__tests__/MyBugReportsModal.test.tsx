import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { en } from "@constants";

import { MyBugReportsModal } from "../MyBugReportsModal";

let mockResult: { data?: unknown; isLoading: boolean; isError: boolean } = {
  isLoading: false,
  isError: false,
};
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetMyRoadmapBugReportsQuery: () => mockResult,
}));

const report = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  title: "Save does nothing",
  reportedAt: "2026-11-20T10:00:00.000Z",
  status: { key: "fix_in_review", label: "Fix in review", detail: "A fix is being reviewed." },
  ...over,
});

describe("Your bug reports (US-12)", () => {
  it("shows each report with one plain status and what happens next", () => {
    mockResult = { data: { reports: [report()] }, isLoading: false, isError: false };
    render(<MyBugReportsModal open onClose={vi.fn()} />);
    expect(screen.getByText("Save does nothing")).toBeInTheDocument();
    expect(screen.getByText("Fix in review")).toBeInTheDocument();
    expect(screen.getByText("A fix is being reviewed.")).toBeInTheDocument();
  });

  it("says plainly when there is nothing, and when it could not load", () => {
    mockResult = { data: { reports: [] }, isLoading: false, isError: false };
    const { rerender } = render(<MyBugReportsModal open onClose={vi.fn()} />);
    expect(screen.getByText(en.roadmapV2.myBugReports.empty)).toBeInTheDocument();
    mockResult = { isLoading: false, isError: true };
    rerender(<MyBugReportsModal open onClose={vi.fn()} />);
    expect(screen.getByText(en.roadmapV2.myBugReports.loadError)).toBeInTheDocument();
  });
});
