import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

/** UX3 (U10, U18): a live assistant's header says what's published; paused quotes what people see. */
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
import { awayMessage } from "../copy/ux3";
import { LiveState } from "../ui/LiveState";
/* eslint-enable import/first */

describe("LiveState", () => {
  it("says nothing when nothing waits: LIVE alone is the state (FIX-14DEC 4)", () => {
    h.pending = { changes: [] };
    render(<LiveState botId="b1" canEdit />);
    expect(screen.queryByTestId("live-state")).toBeNull();
  });

  it("counts one change per field, publishes, then says so", async () => {
    h.pending = { changes: [{ field: "introduction" }] };
    h.apply.mockImplementation(async () => {
      h.pending = { changes: [] };
      return { applied: ["introduction"], notApplied: [] };
    });
    const { rerender } = render(<LiveState botId="b1" canEdit />);
    expect(screen.getByTestId("live-state").textContent).toContain("1 change not published yet");
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    // RX1 K10: never on one click; it asks first, naming what goes live.
    expect(h.apply).not.toHaveBeenCalled();
    const confirm = screen.getByTestId("publish-confirm");
    expect(confirm.textContent).toContain("Publish 1 change?");
    expect(confirm.textContent).toContain("The introduction");
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(h.apply).toHaveBeenCalledWith({ id: "d1" }));
    rerender(<LiveState botId="b1" canEdit />);
    await waitFor(() =>
      expect(screen.getByTestId("live-state").textContent).toBe(
        "Published. People see your changes now.",
      ),
    );
  });

  it("says why each change wasn't published (RX1 F3)", async () => {
    h.wc = { draftId: "d1", live: true };
    h.pending = { changes: [{ field: "introduction" }] };
    h.apply.mockImplementation(async () => ({
      applied: [],
      notApplied: [{ field: "introduction", errorCode: "changed_since" }],
    }));
    render(<LiveState botId="b1" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    // RX1 K10: publishing asks first.
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(
      await screen.findByText(
        "introduction: changed somewhere else since, so it was left waiting. Discard it, or change it again.",
      ),
    ).toBeInTheDocument();
  });

  it("shows the server's own reason when publishing is refused (RX1 F3)", async () => {
    h.wc = { draftId: "d1", live: true };
    h.pending = { changes: [{ field: "introduction" }] };
    h.apply.mockImplementation(async () => {
      throw { data: { message: "Someone else is publishing right now." } };
    });
    render(<LiveState botId="b1" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    // RX1 K10: publishing asks first.
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Someone else is publishing right now.")).toBeInTheDocument();
  });

  it("Cancel publishes nothing (RX1 K10)", () => {
    h.wc = { draftId: "d1", live: true };
    h.pending = { changes: [{ field: "introduction" }, { field: "tone" }] };
    h.apply.mockClear();
    render(<LiveState botId="b1" canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Publish changes" }));
    expect(screen.getByTestId("publish-confirm").textContent).toContain("Publish 2 changes?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByTestId("publish-confirm")).toBeNull();
    expect(h.apply).not.toHaveBeenCalled();
  });

  it("says nothing for a good bot that isn't on, and offers no button to a viewer", () => {
    h.wc = { draftId: "d1", live: false };
    const { container } = render(<LiveState botId="b1" canEdit />);
    expect(container.textContent).toBe("");
    h.wc = { draftId: "d1", live: true };
    h.pending = { changes: [{ field: "a" }, { field: "b" }] };
    render(<LiveState botId="b1" canEdit={false} />);
    expect(screen.getByText("2 changes not published yet")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Publish changes" })).toBeNull();
  });
});

describe("awayMessage", () => {
  it("is the owner's own words, or Ally's default line", () => {
    expect(awayMessage("We're closed for Diwali.")).toBe("We're closed for Diwali.");
    expect(awayMessage("  ")).toBe("This good bot isn't available right now.");
    expect(awayMessage(undefined)).toBe("This good bot isn't available right now.");
  });
});
