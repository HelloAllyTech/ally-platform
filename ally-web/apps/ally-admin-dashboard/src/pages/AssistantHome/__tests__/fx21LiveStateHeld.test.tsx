import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/**
 * FX21 TA-4: "Anyone with the link" on a live bot waited for ever. Who can chat is held outside
 * the working copy, so the header's Publish changes (the working copy's pending list) never
 * offered it. The header now counts, names and publishes held settings too.
 */
const h = vi.hoisted(() => ({
  pending: { changes: [] as unknown[] } as unknown,
  waiting: [] as unknown[],
  apply: vi.fn(),
  applyHeld: vi.fn(),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetChatbotWorkingCopyQuery: () => ({ data: { draftId: "d1", live: true } }),
  useGetPendingChangesQuery: () => ({ data: h.pending }),
  useApplyWorkingCopyMutation: () => [
    (args: unknown) => ({ unwrap: () => h.apply(args) }),
    { isLoading: false },
  ],
  useGetAssistantWaitingChangesQuery: () => ({ data: h.waiting }),
  useApplyAssistantWaitingChangesMutation: () => [
    (args: unknown) => ({ unwrap: () => h.applyHeld(args) }),
    { isLoading: false },
  ],
}));

/* eslint-disable import/first */
import { LiveState } from "../ui/LiveState";
/* eslint-enable import/first */

const held = {
  id: "ev-1",
  at: "2026-12-23T10:00:00Z",
  area: "setting",
  field: "pageAccess",
  label: "Who can chat",
  before: "invite",
  after: "public",
  summary: "Who can chat: Only invited emails → Anyone with the link. Not published yet.",
  who: "You",
  held: true,
};

describe("Publish changes and held settings (FX21 TA-4)", () => {
  it("offers who can chat, and publishes it through the change history", async () => {
    h.pending = { changes: [] };
    h.waiting = [held];
    h.applyHeld.mockResolvedValue({ applied: ["pageAccess"], notApplied: [], warnings: [] });
    render(<LiveState botId="b1" canEdit />);
    expect(screen.getByTestId("live-state").textContent).toContain("1 change not published yet");
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    expect(screen.getByTestId("publish-confirm").textContent).toContain("Who can chat");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() =>
      expect(h.applyHeld).toHaveBeenCalledWith({ chatbotId: "b1", ids: ["ev-1"] }),
    );
    // Nothing in the working copy: its Apply isn't called.
    expect(h.apply).not.toHaveBeenCalled();
  });

  it("publishes the working copy and the held settings together, counting both", async () => {
    h.pending = { changes: [{ field: "introduction" }] };
    h.waiting = [
      held,
      // A working-copy change also listed as waiting is not counted twice.
      { ...held, id: "ev-2", field: "introduction", label: "Greeting", held: false },
    ];
    h.apply.mockResolvedValue({ applied: ["introduction"], notApplied: [] });
    h.applyHeld.mockResolvedValue({ applied: ["pageAccess"], notApplied: [], warnings: [] });
    render(<LiveState botId="b1" canEdit />);
    expect(screen.getByTestId("live-state").textContent).toContain("2 changes not published yet");
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() =>
      expect(h.applyHeld).toHaveBeenCalledWith({ chatbotId: "b1", ids: ["ev-1"] }),
    );
    expect(h.apply).toHaveBeenCalledWith({ id: "d1" });
  });
});
