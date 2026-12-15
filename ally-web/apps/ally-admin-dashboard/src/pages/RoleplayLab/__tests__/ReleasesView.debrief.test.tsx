import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Loaded first, as the other Lab page tests do, so the real API slice is ready for the store.
import "@constants";

const { releases, send, setDebrief } = vi.hoisted(() => ({
  releases: { current: [] as unknown[] },
  send: vi.fn(),
  setDebrief: vi.fn(),
}));

const unwrapped = (fn: ReturnType<typeof vi.fn>) => (arg: unknown) => {
  fn(arg);
  return { unwrap: () => Promise.resolve({}) };
};

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabReleasesQuery: () => ({
    data: { roleplays: releases.current },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetRoleplayLabReleaseHistoryQuery: () => ({ data: { events: [] } }),
  useGetTenantsQuery: () => ({ data: { data: [{ id: "t1", name: "Sunrise" }] } }),
  useReleaseRoleplayLabRoleplayMutation: () => [unwrapped(send), { isLoading: false }],
  useSetRoleplayLabReleaseOrganizationsMutation: () => [vi.fn(), { isLoading: false }],
  useSetRoleplayLabReleaseDebriefMutation: () => [unwrapped(setDebrief), { isLoading: false }],
  useWithdrawRoleplayLabReleaseMutation: () => [vi.fn(), { isLoading: false }],
}));

vi.mock("../../../components/organization-access-details/LabAudienceControl", () => ({
  LabAudienceControl: () => <span data-testid="audience" />,
}));

import { ReleasesView } from "../ReleasesView";

const gate = {
  ok: true,
  state: "ok",
  message: "",
  passed: 4,
  cases: 4,
  blocking: [],
  failingSafety: [],
};
const item = (release: unknown) => ({
  roleplayId: "exam_stress",
  code: "LAB-001",
  title: "Exam stress",
  summary: "",
  version: "1.0.0",
  gate,
  playState: "available",
  release,
});
const LABEL = "Counselors get a debrief after their call";

describe("ReleasesView: the debrief switch", () => {
  beforeEach(() => {
    send.mockClear();
    setDebrief.mockClear();
  });

  it("is on by default when sending, and is sent with the release", async () => {
    releases.current = [item(null)];
    render(<ReleasesView />);
    fireEvent.click(screen.getByText("Send to organizations"));
    expect((screen.getByLabelText(LABEL) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByLabelText(LABEL));
    fireEvent.click(screen.getByLabelText("All organizations, including ones created later"));
    fireEvent.click(screen.getByText("Save"));
    await waitFor(() =>
      expect(send).toHaveBeenCalledWith({
        roleplayId: "exam_stress",
        allTenants: true,
        tenantIds: [],
        debrief: false,
      }),
    );
  });

  it("stays editable after release", async () => {
    releases.current = [
      item({
        scenarioId: 42,
        status: "released",
        allTenants: true,
        releasedAt: "",
        withdrawnAt: null,
        organizations: [],
        debrief: true,
      }),
    ];
    render(<ReleasesView />);
    fireEvent.click(screen.getByText(/Organizations · History/));
    const box = screen.getByLabelText(LABEL) as HTMLInputElement;
    expect(box.checked).toBe(true);
    fireEvent.click(box);
    await waitFor(() =>
      expect(setDebrief).toHaveBeenCalledWith({ scenarioId: 42, debrief: false }),
    );
  });
});
