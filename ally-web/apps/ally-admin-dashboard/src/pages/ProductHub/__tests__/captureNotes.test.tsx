import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * 12-15 (owner): Home's capture control (Note · Opportunity · Question · Bug), the one-line
 * "Saved" reply to a note, a note opened read-only from Recent chats, and Withdraw.
 */
const api = vi.hoisted(() => ({
  note: { current: null as unknown },
  withdraw: vi.fn(),
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub" },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("@api/productHubNotes", () => ({
  useGetHubNoteQuery: () => ({
    data: api.note.current,
    isLoading: false,
    isError: !api.note.current,
  }),
  useWithdrawHubNoteMutation: () => [api.withdraw, { isLoading: false }],
}));

const { CaptureKinds } = await import("../home/CaptureKinds");
const { NoteReply } = await import("../home/NoteReply");
const { NotePage } = await import("../home/NotePage");
const { recentChats } = await import("../RecentChats");

const note = (over: Record<string, unknown> = {}) => ({
  id: "n1",
  title: "Learners skip the debrief on mobile",
  body: "Learners skip the debrief on mobile.\nTwo trainers said so.",
  source: "person",
  input: "typed",
  authorName: "Gopi",
  createdAt: "2026-12-15T09:02:00Z",
  withdrawnAt: null,
  ...over,
});

describe("the capture control", () => {
  it("offers the four kinds as one radio group, with the picked one checked", () => {
    const onChange = vi.fn();
    render(<CaptureKinds value="note" onChange={onChange} />);
    const radios = screen.getAllByRole("radio");
    expect(radios.map(r => r.textContent)).toEqual(["Note", "Opportunity", "Question", "Bug"]);
    expect(screen.getByRole("radio", { name: "Note" }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radiogroup", { name: "What are you sharing?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("radio", { name: "Bug" }));
    expect(onChange).toHaveBeenCalledWith("bug");
  });

  it("moves the choice with the arrow keys, wrapping round", () => {
    const onChange = vi.fn();
    render(<CaptureKinds value="note" onChange={onChange} />);
    fireEvent.keyDown(screen.getByRole("radio", { name: "Note" }), { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("opportunity");
    fireEvent.keyDown(screen.getByRole("radio", { name: "Note" }), { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith("bug");
  });
});

describe("a note saved on Home", () => {
  it("replies with one line, Saved, and a way to the note: no chat", () => {
    render(
      <MemoryRouter>
        <NoteReply note={note() as never} />
      </MemoryRouter>,
    );
    const reply = screen.getByTestId("note-saved");
    expect(reply.textContent).toBe("Saved. Everyone in the Hub can read it.Open");
    expect(screen.getByRole("link", { name: "Open" }).getAttribute("href")).toBe(
      "/product-hub/notes/n1",
    );
  });
});

describe("a note in Recent chats", () => {
  it("is tagged Note and opens read-only; a question stays a Question", () => {
    const rows = recentChats(
      [],
      [],
      [
        { id: "q1", title: "Who leads it?", activityAt: "2026-12-15T08:00:00Z" },
        { id: "n1", title: "A note", activityAt: "2026-12-15T09:00:00Z", kind: "note" },
      ],
    );
    expect(rows).toEqual([
      { id: "n1", title: "A note", stage: "note", href: "/product-hub/notes/n1" },
      { id: "q1", title: "Who leads it?", stage: "question", href: "/product-hub/chats/q1" },
    ]);
  });
});

describe("a note opened", () => {
  const renderAt = () =>
    render(
      <MemoryRouter initialEntries={["/product-hub/notes/n1"]}>
        <Routes>
          <Route path="/product-hub/notes/:id" element={<NotePage />} />
        </Routes>
      </MemoryRouter>,
    );

  beforeEach(() => {
    api.note.current = note();
    api.withdraw.mockReset();
  });

  it("offers no Withdraw on someone else's note, and goes back to the feed", () => {
    api.note.current = note({ mine: false, authorName: "Asha" });
    renderAt();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    expect(screen.getByRole("link", { name: "‹ Notes" }).getAttribute("href")).toBe(
      "/product-hub/notes",
    );
  });

  it("shows the words, who and when, read-only: no Edit, no box", () => {
    renderAt();
    expect(
      screen.getByRole("heading", { name: "Learners skip the debrief on mobile" }),
    ).toBeTruthy();
    expect(screen.getByText(/Two trainers said so\./)).toBeTruthy();
    expect(screen.getByText(/^Gopi · .* · typed$/)).toBeTruthy();
    expect(
      screen.getByText("Notes can't be changed. To add to this thought, post a new note."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens a plan saved from Claude Code as a Plan: its summary, and a link to the whole plan (12-23)", () => {
    api.note.current = note({
      input: "plan",
      title: "Pause a roleplay",
      body: "Pause a roleplay\n\nLearners lose their place when a call drops.",
      planPath: "plans/2026-12-23-pause a roleplay.md",
      mine: false,
      authorName: "Asha",
    });
    renderAt();
    expect(screen.getByText("Plan")).toBeTruthy();
    expect(screen.queryByText("Note")).toBeNull();
    expect(screen.getByRole("heading", { name: "Pause a roleplay" })).toBeTruthy();
    // The title is the heading, so the words under it are the summary alone.
    expect(screen.getByText("Learners lose their place when a call drops.")).toBeTruthy();
    expect(screen.getByText(/^Asha · .* · saved from Claude Code$/)).toBeTruthy();
    expect(screen.getByTestId("hub-note-plan").textContent).toMatch(/what the Hub agent reads/);
    expect(screen.getByRole("link", { name: "Open the whole plan" }).getAttribute("href")).toBe(
      "https://github.com/HelloAllyTech/ally-private/blob/plans/plans/2026-12-23-pause%20a%20roleplay.md",
    );
    expect(screen.getByText(/Copied in once when the plan was saved/)).toBeTruthy();
    expect(screen.queryByText(/Notes can't be changed/)).toBeNull();
  });

  it("a note says nothing about plans", () => {
    renderAt();
    expect(screen.queryByTestId("hub-note-plan")).toBeNull();
    expect(screen.queryByRole("link", { name: "Open the whole plan" })).toBeNull();
  });

  it("Withdraw asks first, says what happens to the words, then withdraws", async () => {
    api.withdraw.mockReturnValue({ unwrap: () => Promise.resolve(note({ withdrawnAt: "x" })) });
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(api.withdraw).not.toHaveBeenCalled();
    expect(
      screen.getByText("Withdraw this note? It's hidden from everyone. Its words aren't changed."),
    ).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Withdraw" })[0]);
    await waitFor(() => expect(api.withdraw).toHaveBeenCalledWith("n1"));
  });

  it("a withdrawn note says so, and offers no Withdraw", () => {
    api.note.current = note({ withdrawnAt: "2026-12-15T10:00:00Z" });
    renderAt();
    expect(
      screen.getByText("You withdrew this note. It's hidden, and its words weren't changed."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });

  it("someone else's note, or a missing one, is not found", () => {
    api.note.current = null;
    renderAt();
    expect(screen.getByText("We couldn't find that note.")).toBeTruthy();
  });
});
