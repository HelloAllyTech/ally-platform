import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Loaded first, as the other Lab page tests do, so the real API slice is ready for the store.
import "@constants";

const REFUSAL =
  "This roleplay is used in SC Course. Take it out of every course, case and pathway first.";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabReleasesQuery: () => ({
    data: {
      roleplays: [
        {
          roleplayId: "exam_stress",
          code: "LAB-001",
          title: "Exam stress",
          summary: "",
          version: "1.0.0",
          gate: {
            ok: true,
            state: "ok",
            message: "",
            passed: 4,
            cases: 4,
            blocking: [],
            failingSafety: [],
          },
          playState: "available",
          release: {
            scenarioId: 42,
            status: "released",
            allTenants: true,
            releasedAt: "",
            withdrawnAt: null,
            organizations: [],
            debrief: true,
          },
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetRoleplayLabReleaseHistoryQuery: () => ({ data: { events: [] } }),
  useGetTenantsQuery: () => ({ data: { data: [] } }),
  useReleaseRoleplayLabRoleplayMutation: () => [vi.fn(), { isLoading: false }],
  useSetRoleplayLabReleaseOrganizationsMutation: () => [vi.fn(), { isLoading: false }],
  useSetRoleplayLabReleaseDebriefMutation: () => [vi.fn(), { isLoading: false }],
  // The server refused: the roleplay is still used in a course.
  useWithdrawRoleplayLabReleaseMutation: () => [
    vi.fn(),
    { isLoading: false, isError: true, error: { status: 409, data: { message: REFUSAL } } },
  ],
}));

vi.mock("../../../components/organization-access-details/LabAudienceControl", () => ({
  LabAudienceControl: () => <span data-testid="audience" />,
}));

import { ReleasesView } from "../ReleasesView";

describe("ReleasesView: withdrawing", () => {
  it("shows the server's words when a roleplay still used in a course can't be withdrawn", () => {
    render(<ReleasesView />);
    fireEvent.click(screen.getByText(/Organizations · History/));
    expect(screen.getByRole("alert").textContent).toContain(REFUSAL);
  });
});
