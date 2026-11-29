import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChangeCentre } from "../ChangeCentre";

const { undo, restore, applyAll, discard, row, extraRows } = vi.hoisted(() => {
  const undo = vi.fn(() => ({ unwrap: async () => ({}) }));
  const restore = vi.fn(() => ({ unwrap: async () => ({}) }));
  const applyAll = vi.fn(() => ({
    unwrap: async () => ({
      applied: ["tone"],
      notApplied: [{ field: "model", errorCode: "cost_locked" }],
      warnings: [],
    }),
  }));
  const discard = vi.fn(() => ({ unwrap: async () => ({}) }));

  const row = (over: Record<string, unknown>) => ({
    id: "e1",
    at: "2026-11-29T10:00:00.000Z",
    area: "setting",
    origin: "copilot",
    actor: "copilot",
    who: "Asha",
    field: "tone",
    label: "Tone",
    before: "warm",
    after: "plain",
    summary: "Tone updated",
    reason: null,
    costNote: null,
    state: "live",
    badge: null,
    undone: false,
    action: "undo",
    ...over,
  });

  // Rows a single test adds to the History (P9's reorganise switch).
  const extraRows: Array<Record<string, unknown>> = [];

  return { undo, restore, applyAll, discard, row, extraRows };
});

vi.mock("@api", () => ({
  useGetAssistantChangeHistoryQuery: () => ({
    data: [
      row({}),
      row({
        id: "e0",
        summary: "Greeting updated",
        field: "introduction",
        action: "restore",
        origin: "form",
        actor: "person",
      }),
      row({
        id: "k1",
        area: "knowledge",
        field: null,
        summary: "Added 41 passages",
        badge: "live_now",
        action: null,
        origin: "upload",
        actor: "system",
      }),
      ...extraRows,
    ],
    isLoading: false,
    isError: false,
  }),
  useGetAssistantWaitingChangesQuery: () => ({
    data: [
      {
        id: "w1",
        at: "",
        field: "model",
        label: "AI model",
        before: null,
        after: "x",
        summary: "",
        who: null,
      },
      {
        id: "w2",
        at: "",
        field: "avoidTopics",
        label: "Topics to avoid",
        before: [],
        after: ["politics"],
        summary: "",
        who: null,
        changedSince: { now: ["religion"] },
      },
    ],
    isLoading: false,
  }),
  useUndoAssistantChangeMutation: () => [undo, { isLoading: false }],
  useRestoreAssistantChangeMutation: () => [restore, { isLoading: false }],
  useApplyAssistantWaitingChangesMutation: () => [applyAll, { isLoading: false }],
  useDiscardAssistantWaitingChangeMutation: () => [discard, { isLoading: false }],
}));

describe("ChangeCentre (story C7)", () => {
  it("puts Undo on the newest change, Restore this version on older ones, Live now on knowledge", () => {
    render(<ChangeCentre chatbotId="bot" canEdit live={false} />);
    expect(screen.getByRole("button", { name: "Undo: Tone updated" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Restore this version: Greeting updated" }),
    ).toBeTruthy();
    expect(screen.getByText("Live now")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Undo: Tone updated" }));
    expect(undo).toHaveBeenCalledWith({ chatbotId: "bot", eventId: "e1" });
  });

  it("filters by source", () => {
    render(<ChangeCentre chatbotId="bot" canEdit live={false} />);
    fireEvent.click(screen.getByRole("radio", { name: "Form" }));
    expect(screen.getAllByTestId("history-row")).toHaveLength(1);
    fireEvent.click(screen.getByRole("radio", { name: "Knowledge" }));
    expect(screen.getByText("Added 41 passages")).toBeTruthy();
  });

  it("shows Waiting to go live on a live assistant, with Discard and Apply all", async () => {
    const onChanged = vi.fn();
    render(<ChangeCentre chatbotId="bot" canEdit live initial="waiting" onChanged={onChanged} />);
    expect(screen.getByText("AI model")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Discard: AI model" }));
    await waitFor(() => expect(discard).toHaveBeenCalledWith({ chatbotId: "bot", eventId: "w1" }));
    fireEvent.click(screen.getByTestId("apply-all"));
    expect(
      await screen.findByText(/1 change applied\. AI model: an Author has locked this\./),
    ).toBeTruthy();
    expect(onChanged).toHaveBeenCalled();
  });

  it("flags a held change whose live value moved since, instead of applying over it (P8)", async () => {
    applyAll.mockImplementationOnce(() => ({
      unwrap: async () => ({
        applied: ["model"],
        notApplied: [{ field: "avoidTopics", errorCode: "changed_since" }],
        warnings: [],
      }),
    }));
    render(<ChangeCentre chatbotId="bot" canEdit live initial="waiting" />);
    const conflicts = screen.getAllByTestId("waiting-conflict");
    expect(conflicts).toHaveLength(1);
    expect(conflicts[0].textContent).toContain("Changed since");
    expect(conflicts[0].textContent).toContain("religion");
    fireEvent.click(screen.getByTestId("apply-all"));
    expect(
      await screen.findByText(
        /Topics to avoid: changed somewhere else since, so it was left waiting/,
      ),
    ).toBeTruthy();
  });

  it("a controlled tab reports the switch, so the drawer's title can follow it (P8)", () => {
    const onTab = vi.fn();
    render(<ChangeCentre chatbotId="bot" canEdit live tab="waiting" onTab={onTab} />);
    fireEvent.click(screen.getByRole("radio", { name: "History" }));
    expect(onTab).toHaveBeenCalledWith("history");
  });

  it("undoes a reorganise switch from the History, and says plainly why when it can't (P9)", async () => {
    extraRows.push(
      row({
        id: "r1",
        area: "knowledge",
        origin: "form",
        actor: "person",
        field: "knowledge.book_regrouped",
        label: "Knowledge",
        before: null,
        after: null,
        summary: "Switched to the reorganised knowledge: 12 chapter(s), was 30",
        badge: "live_now",
        action: "undo",
      }),
    );
    try {
      const reason =
        "2 change(s) were made to the knowledge since the switch. Undoing it would lose them, so it is not offered.";
      undo.mockImplementationOnce(() => ({
        unwrap: async () => {
          throw { status: 409, data: { errorCode: "changed_since", message: reason } };
        },
      }));
      const onChanged = vi.fn();
      render(<ChangeCentre chatbotId="bot" canEdit live onChanged={onChanged} />);
      fireEvent.click(screen.getByRole("radio", { name: "History" }));
      const button = screen.getByRole("button", {
        name: "Undo: Switched to the reorganised knowledge: 12 chapter(s), was 30",
      });
      fireEvent.click(button);
      expect(undo).toHaveBeenLastCalledWith({ chatbotId: "bot", eventId: "r1" });
      expect((await screen.findByRole("alert")).textContent).toBe(reason);
      expect(onChanged).not.toHaveBeenCalled();

      // Within the window and unchanged since: the same button undoes it.
      fireEvent.click(button);
      await waitFor(() => expect(onChanged).toHaveBeenCalled());
      expect(screen.queryByRole("alert")).toBeNull();
    } finally {
      extraRows.length = 0;
    }
  });

  it("offers no buttons to someone who can't edit", () => {
    render(<ChangeCentre chatbotId="bot" canEdit={false} live={false} />);
    expect(screen.queryByRole("button", { name: /Undo|Restore/ })).toBeNull();
  });
});
