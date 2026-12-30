import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

import { ChangeCentre } from "../ChangeCentre";
import { WS } from "../copy";

/** A library tab switches on mouse-down (what Radix listens for), not on click. */
const pickTab = (name: string | RegExp) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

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
      // Good Bots phase 2: a passage the copilot added to the live good bot.
      {
        id: "w3",
        at: "",
        area: "knowledge",
        field: "knowledge.chunk_added",
        label: "Knowledge",
        before: null,
        after: { text: "Parking is free at the back." },
        summary: "Added a passage, waiting to go live",
        who: "Asha",
      },
    ],
    isLoading: false,
  }),
  // AF3-M: the action log across the bots this person works on.
  useGetAssistantCopilotActionLogQuery: () => ({
    data: {
      entries: [
        {
          kind: "analysis",
          bot: "Sahyog Saathi Helpline",
          at: "2026-12-24T09:00:00.000Z",
          by: "You",
          read_bots: ["Sahyog Saathi Helpline", "Sahyog Camps"],
          datasets: [{ name: "conversations", rows: 266 }],
          gave: { numbers: ["n_total"], tables: ["by_bot"], charts: [] },
          ok: true,
          run: "r1",
          code_sha256: "abc123def456",
          open: "/assistants/b1?section=history",
        },
        {
          kind: "change",
          bot: "Sahyog Camps",
          at: "2026-12-23T09:00:00.000Z",
          by: "Meera",
          summary: "Greeting updated",
          state: "live",
          undone: false,
          can_undo: true,
          open: "javascript:alert(1)",
        },
      ],
    },
    isLoading: false,
    isError: false,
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
    // The filter is a group of toggles (it wraps on a phone), not tabs.
    const filter = screen.getByRole("group", { name: WS.history.filter.label });
    fireEvent.click(within(filter).getByRole("button", { name: "Form" }));
    expect(within(filter).getByRole("button", { name: "Form" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getAllByTestId("history-row")).toHaveLength(1);
    fireEvent.click(within(filter).getByRole("button", { name: "Knowledge" }));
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

  it("shows a passage the copilot added as waiting, by its words, with Discard (Good Bots phase 2)", async () => {
    applyAll.mockImplementationOnce(() => ({
      unwrap: async () => ({
        applied: [],
        notApplied: [{ field: "sources", errorCode: "book_regrouping" }],
        warnings: [],
      }),
    }));
    render(<ChangeCentre chatbotId="bot" canEdit live initial="waiting" />);
    expect(screen.getByText(/Passages the copilot adds wait here too/)).toBeTruthy();
    expect(screen.queryByText(/never wait here/)).toBeNull();
    const passage = screen.getByTestId("waiting-passage");
    expect(passage.textContent).toBe("Parking is free at the back.");
    const row = passage.closest("li")!;
    expect(row.textContent).toContain("New passage");
    expect(row.textContent).toContain("People don't get it until you apply it.");
    // Not shown as a setting with a "Was" line, and never as live.
    expect(row.textContent).not.toContain("Was:");
    expect(row.textContent).not.toContain("Live now");
    fireEvent.click(screen.getByRole("button", { name: "Discard: New passage" }));
    await waitFor(() => expect(discard).toHaveBeenCalledWith({ chatbotId: "bot", eventId: "w3" }));
    fireEvent.click(screen.getByTestId("apply-all"));
    expect(
      await screen.findByText(/New knowledge: the knowledge is being reorganised\./),
    ).toBeTruthy();
  });

  it("marks a waiting passage in the History as waiting, not live (Good Bots phase 2)", () => {
    extraRows.push(
      row({
        id: "k2",
        area: "knowledge",
        field: "knowledge.chunk_added",
        summary: "Added a passage, waiting to go live",
        badge: "waiting",
        state: "waiting",
        action: "undo",
      }),
    );
    try {
      render(<ChangeCentre chatbotId="bot" canEdit live={false} />);
      const waiting = screen
        .getAllByTestId("history-row")
        .find(r => r.textContent?.includes("Added a passage, waiting to go live"))!;
      expect(waiting.textContent).toContain("Waiting to go live");
      expect(waiting.textContent).not.toContain("Live now");
    } finally {
      extraRows.length = 0;
    }
  });

  it("a controlled tab reports the switch, so the drawer's title can follow it (P8)", () => {
    const onTab = vi.fn();
    render(<ChangeCentre chatbotId="bot" canEdit live tab="waiting" onTab={onTab} />);
    pickTab("History");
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
      pickTab("History");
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

  it("shows a row said in words once: its state and values in the title, who in words, Details only for more (Good Bots phase 2)", () => {
    extraRows.push(
      row({
        id: "p1",
        origin: "form",
        actor: "person",
        by: "You",
        summary: "How it sounds: Warm → Friendly. Waiting to go live.",
        state: "waiting",
        badge: "waiting",
        valuesInTitle: true,
        action: "restore",
      }),
      row({
        id: "p2",
        field: "ownerNotes",
        label: "Notes it knows",
        before: "Our clinic opens at nine on weekdays and at ten on Saturdays.",
        after: "Our clinic opens at ten on weekdays and at ten on Saturdays.",
        by: "The copilot, after Asha approved it",
        summary:
          "Notes it knows edited: “Our clinic opens at nine…” → “Our clinic opens at ten…”. Live now.",
        valuesInTitle: false,
        action: "restore",
      }),
    );
    try {
      render(<ChangeCentre chatbotId="bot" canEdit live={false} />);
      const [waiting, notes] = screen
        .getAllByTestId("history-row")
        .filter(r => /How it sounds|Notes it knows/.test(r.textContent ?? ""));
      expect(waiting.textContent).toContain("You ·");
      // The title says it is waiting; no second "Waiting to go live" tag, and no Details.
      expect(waiting.textContent?.match(/Waiting to go live/g)).toHaveLength(1);
      expect(waiting.querySelector("details")).toBeNull();
      expect(notes.textContent).toContain("The copilot, after Asha approved it ·");
      expect(notes.querySelector("details")?.textContent).toContain(
        "Our clinic opens at ten on weekdays and at ten on Saturdays.",
      );
    } finally {
      extraRows.length = 0;
    }
  });

  it("lists the Copilot's changes and analyses across your bots, with Open only to an assistant (AF3)", () => {
    render(
      <MemoryRouter>
        <ChangeCentre chatbotId="bot" canEdit live={false} />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Copilot · all your bots" }));
    const rows = screen.getAllByTestId("action-log-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain(
      "Worked out numbers from Sahyog Saathi Helpline, Sahyog Camps",
    );
    expect(rows[0].textContent).toContain("conversations: 266 rows");
    expect(rows[0].textContent).toContain("1 number, 1 table");
    expect(screen.getByRole("link", { name: "Open: Sahyog Saathi Helpline" })).toBeTruthy();
    expect(rows[1].textContent).toContain("Undo is on this change in that bot's History.");
    expect(screen.queryByRole("link", { name: "Open: Sahyog Camps" })).toBeNull();
  });

  it("offers no buttons to someone who can't edit", () => {
    render(<ChangeCentre chatbotId="bot" canEdit={false} live={false} />);
    expect(screen.queryByRole("button", { name: /Undo|Restore/ })).toBeNull();
  });
});
