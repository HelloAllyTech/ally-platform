import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** SV3-4 (E-29): Publish refused by the safety check names the change and offers Edit. */
const h = vi.hoisted(() => ({
  wc: { draftId: "d1", live: true } as unknown,
  pending: { changes: [] as unknown[] } as unknown,
  apply: vi.fn(),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetChatbotWorkingCopyQuery: () => ({ data: h.wc }),
  useGetPendingChangesQuery: () => ({ data: h.pending }),
  useApplyWorkingCopyMutation: () => [
    (args: unknown) => ({ unwrap: () => h.apply(args) }),
    { isLoading: false },
  ],
  // FX21 TA-4: the header also reads the held settings; none here.
  useGetAssistantWaitingChangesQuery: () => ({ data: [] }),
  useApplyAssistantWaitingChangesMutation: () => [vi.fn(), { isLoading: false }],
}));

/* eslint-disable import/first */
import { LiveState } from "../ui/LiveState";
/* eslint-enable import/first */

describe("LiveState: a refused change (SV3-4, E-29)", () => {
  it("names the change Publish refused, gives its reason once, and opens it with Edit", async () => {
    h.wc = { draftId: "d1", live: true };
    h.pending = { changes: [{ field: "packRules" }, { field: "introduction" }] };
    h.apply.mockImplementation(async () => {
      throw {
        status: 422,
        data: {
          errorCode: "safety_conflict",
          message: "It tells the chatbot to avoid medical dosing questions.",
          details: { field: "packRules" },
        },
      };
    });
    const onEdit = vi.fn();
    render(<LiveState botId="b1" canEdit onEdit={onEdit} />);
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    const refused = await screen.findByTestId("live-refused");
    expect(refused.textContent).toContain(
      "Safety rules: It tells the chatbot to avoid medical dosing questions.",
    );
    expect(screen.getByTestId("live-state").textContent).toContain("Not published.");
    expect(screen.getByTestId("live-state").textContent).not.toContain("Open Edit to see why");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onEdit).toHaveBeenCalledWith("packRules");
  });
});
