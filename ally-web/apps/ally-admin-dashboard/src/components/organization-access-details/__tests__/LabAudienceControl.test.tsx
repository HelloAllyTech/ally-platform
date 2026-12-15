import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { LabAudienceControl } from "../LabAudienceControl";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));

vi.mock("@store", () => ({}));

vi.mock("@api", () => ({
  useGetCohortsQuery: () => ({
    data: {
      data: [
        { id: "c-1", name: "Night shift", memberCount: 3, isUnassignedBucket: false },
        { id: "unassigned", name: "Unassigned", memberCount: 2, isUnassignedBucket: true },
      ],
    },
  }),
  useSetRoleplayLabReleaseAudienceMutation: () => [save, { isLoading: false }],
}));

describe("LabAudienceControl", () => {
  beforeEach(() => {
    save.mockReset();
    save.mockReturnValue({ unwrap: () => Promise.resolve({ kind: "groups", groups: [] }) });
  });

  it("says nobody sees a roleplay that arrived hidden", () => {
    render(
      <LabAudienceControl
        scenarioId={42}
        tenantId="t-1"
        title="Exam stress"
        audience={{ kind: "hidden", groups: [] }}
      />,
    );
    expect(screen.getByText("Nobody yet: pick groups")).toBeTruthy();
    expect(screen.queryByText("Everyone")).toBeNull();
  });

  it("saves the picked groups, Unassigned included", async () => {
    const user = userEvent.setup();
    render(
      <LabAudienceControl
        scenarioId={42}
        tenantId="t-1"
        title="Exam stress"
        audience={{ kind: "hidden", groups: [] }}
      />,
    );
    await user.click(screen.getByRole("button", { name: /Who in this organization sees it/ }));
    await user.click(screen.getByLabelText("Some groups"));
    await user.click(screen.getByLabelText("Night shift"));
    await user.click(screen.getByLabelText("Unassigned"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        scenarioId: 42,
        tenantId: "t-1",
        everyone: false,
        cohortIds: ["c-1", "unassigned"],
      }),
    );
  });

  it("saves everyone", async () => {
    const user = userEvent.setup();
    render(
      <LabAudienceControl scenarioId={42} tenantId="t-1" title="Exam stress" audience={null} />,
    );
    await user.click(screen.getByRole("button", { name: /Who in this organization sees it/ }));
    await user.click(screen.getByLabelText("Everyone"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        scenarioId: 42,
        tenantId: "t-1",
        everyone: true,
        cohortIds: [],
      }),
    );
  });
});
