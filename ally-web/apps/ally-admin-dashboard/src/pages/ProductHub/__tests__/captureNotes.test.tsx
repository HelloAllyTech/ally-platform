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
  move: vi.fn(),
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<object>()),
  ROUTES: { PRODUCT_HUB: "/product-hub", ROADMAP_IDEA: (code: string) => `/roadmap/${code}` },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("@api/productHubNotes", () => ({
  useGetHubNoteQuery: () => ({
    data: api.note.current,
    isLoading: false,
    isError: !api.note.current,
  }),
  useMoveHubNoteMutation: () => [api.move, { isLoading: false }],
  useWithdrawHubNoteMutation: () => [api.withdraw, { isLoading: false }],
}));
vi.mock("../needs-you/useAcceptPerson", () => ({
  useAcceptPerson: () => ({
    people: [{ userId: 3, name: "Ravi" }],
    person: "3",
    setPerson: vi.fn(),
    labelOf: (p: { name: string }) => p.name,
  }),
}));

const { CaptureKinds } = await import("../home/CaptureKinds");
const { NoteReply } = await import("../home/NoteReply");
const { NotePage } = await import("../home/NotePage");
const { recentChats } = await import("../RecentChats");
const { noteJourneyCopy } = await import("../home/noteJourneyCopy");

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

  it("offers no Withdraw on someone else's note, and goes back to Home", () => {
    api.note.current = note({ mine: false, authorName: "Asha" });
    renderAt();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    expect(screen.getByRole("link", { name: "‹ Home" }).getAttribute("href")).toBe("/product-hub");
  });

  it("shows the words, who and when, read-only: no Edit, no box", () => {
    renderAt();
    // Its words, once: no title repeating them.
    expect(screen.getAllByText(/Learners skip the debrief on mobile/)).toHaveLength(1);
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

  const oldIdea = (over: Record<string, unknown> = {}) =>
    note({
      body: "Printed reports\n\nOne page a month.",
      oldRoadmapCode: "OPP-0001",
      mine: false,
      ...over,
    });

  it("opens an old Roadmap idea with its title, its writer and its item (12-28)", () => {
    api.note.current = oldIdea();
    renderAt();
    expect(screen.getByRole("heading", { name: "Printed reports" })).toBeTruthy();
    expect(screen.getByText("One page a month.")).toBeTruthy();
    expect(screen.getByText(/^Gopi · written/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open OPP-0001" }).getAttribute("href")).toBe(
      "/roadmap/OPP-0001",
    );
    // Only for whoever ally-be says may.
    expect(screen.queryByRole("button", { name: "Move to Roadmap" })).toBeNull();
  });

  it("an unread old idea says it is in line, not on the next run (12-28)", () => {
    const at = { status: "unread", reads: "daily", steps: [], bugAsked: false } as never;
    expect(noteJourneyCopy.comes(at, true, true)).toMatch(/a few at a time.*still in line/);
    expect(noteJourneyCopy.comes(at, true)).toMatch(/on its next run/);
  });

  it("an old idea of one line says it once", () => {
    api.note.current = oldIdea({ body: "Printed reports" });
    renderAt();
    expect(screen.getAllByText("Printed reports")).toHaveLength(1);
  });

  it("a product owner moves an old idea to the Roadmap, with who leads it", async () => {
    api.note.current = oldIdea({ canMove: true });
    api.move.mockReturnValue({ unwrap: () => Promise.resolve({ code: "OPP-0001" }) });
    renderAt();
    fireEvent.click(screen.getByRole("button", { name: "Move to Roadmap" }));
    expect(screen.getByText(/straight to To build as OPP-0001/)).toBeTruthy();
    expect(api.move).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Move" }));
    await waitFor(() => expect(api.move).toHaveBeenCalledWith({ id: "n1", leaderUserId: 3 }));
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

  it("offers no Withdraw once the agent has read it", () => {
    api.note.current = note({ mine: true, canWithdraw: false });
    renderAt();
    expect(screen.getByText(/^You · /)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });

  const at = "2026-12-16T09:00:00Z";
  const journey = (status: string, steps: object[], reads = "daily") => ({
    status,
    reads,
    steps: steps.map(s => ({ at, ...s })),
  });

  it("tells what happened to it, where it stands and what comes next", () => {
    api.note.current = note({
      mine: true,
      journey: journey("watching", [
        { kind: "posted" },
        { kind: "read" },
        {
          kind: "grouped",
          topic: "Debrief on phones",
          others: [{ id: "n2", authorName: "Asha", body: "Same here", createdAt: at }],
        },
        { kind: "not_enough", needNotes: 1, needSignals: 0 },
        { kind: "something_newer" },
      ]),
    });
    renderAt();
    const box = screen.getByTestId("note-journey");
    expect(screen.getByTestId("note-status").textContent).toBe("Watching for more");
    expect(box.querySelectorAll("time")).toHaveLength(4);
    expect(box.textContent).toMatch(/You posted this note/);
    expect(box.textContent).toMatch(/Grouped with 1 similar note: Debrief on phones/);
    expect(box.textContent).toMatch(/Only one person had raised it then\./);
    expect(screen.getByRole("link", { name: "Same here", hidden: true }).getAttribute("href")).toBe(
      "/product-hub/notes/n2",
    );
    expect(screen.getByTestId("note-next").textContent).toMatch(/looks again when one comes in/);
  });

  it("says a write-up was refused in plain words, whatever kind it is sent", () => {
    api.note.current = note({
      mine: true,
      journey: journey("watching", [
        { kind: "posted" },
        { kind: "not_written", why: "unsourced" },
        { kind: "not_written", why: "already_there" },
        { kind: "not_written", why: "a_newer_kind" },
      ]),
    });
    renderAt();
    const text = screen.getByTestId("note-journey").textContent;
    expect(text).toMatch(/couldn't back up everything it said/);
    expect(text).toMatch(/there's already an opportunity for it/);
    expect(text).toMatch(/couldn't finish it/);
    expect(text).not.toMatch(/a_newer_kind|try again/);
  });

  it("says why a note was read and left out, and doesn't promise that more notes help", () => {
    api.note.current = note({
      mine: true,
      journey: journey("read", [
        { kind: "posted" },
        { kind: "read" },
        { kind: "left_out", why: "not_doing" },
      ]),
    });
    renderAt();
    expect(screen.getByTestId("note-journey").textContent).toMatch(
      /The agent read this, but it's something our strategy says we won't do/,
    );
    expect(screen.getByTestId("note-next").textContent).toMatch(/talk to a product owner/);
  });

  it("says what is missing while someone is asked, and when nobody could say (12-25)", () => {
    const missing = "Only one person has said so.";
    api.note.current = note({
      mine: true,
      journey: journey("shortlisted", [{ kind: "posted" }, { kind: "asked", missing }]),
    });
    const { unmount } = renderAt();
    expect(screen.getByText(missing)).toBeTruthy();
    expect(screen.getByTestId("note-next").textContent).toMatch(/Someone who may know is asked/);
    unmount();
    api.note.current = note({
      mine: true,
      journey: journey("watching", [{ kind: "posted" }, { kind: "no_answer", missing }]),
    });
    renderAt();
    expect(screen.getByTestId("note-journey").textContent).toMatch(/the idea was set aside/);
    expect(screen.getByTestId("note-next").textContent).toMatch(/New notes about this count/);
  });

  it("says whose answer ended the idea, their words only when sent, or the item it matches (12-25)", () => {
    const ended = (step: Record<string, unknown>) =>
      note({ mine: true, journey: journey("read", [{ kind: "posted" }, step]) });
    api.note.current = ended({ kind: "not_a_problem", by: "Meera", words: "It was a one-off" });
    const first = renderAt();
    expect(screen.getByText("It was a one-off")).toBeTruthy();
    expect(screen.getByText("Only you and the product owners see this answer.")).toBeTruthy();
    expect(screen.getByTestId("note-next").textContent).toMatch(/talk to a product owner/);
    first.unmount();
    api.note.current = ended({ kind: "not_a_problem", by: "Meera", words: null });
    const second = renderAt();
    expect(screen.queryByText(/see this answer/)).toBeNull();
    second.unmount();
    api.note.current = ended({ kind: "same_as", by: null, code: "OPP-0007", title: "Captions" });
    renderAt();
    expect(screen.getByTestId("note-journey").textContent).toMatch(/Someone said it's the same as/);
    expect(screen.getByRole("link", { name: "Captions" }).getAttribute("href")).toBe(
      "/product-hub/roadmap/OPP-0007",
    );
  });

  it("follows it to release, with a link to the Opportunity and nothing left to come", () => {
    api.note.current = note({
      mine: false,
      authorName: "Asha",
      journey: journey("released", [
        { kind: "posted" },
        { kind: "proposed", title: "A proposal", draftId: null, sources: 4 },
        { kind: "accepted", by: "Meera", title: "A proposal", code: "OPP-0001" },
        { kind: "building", leader: "Ravi" },
        { kind: "released" },
      ]),
    });
    renderAt();
    const text = screen.getByTestId("note-journey").textContent;
    expect(text).toMatch(/Asha posted this note/);
    expect(text).toMatch(/This note is 1 of the 4 sources/);
    expect(screen.queryByRole("link", { name: "A proposal" })).toBeNull();
    expect(screen.getByRole("link", { name: "OPP-0001" }).getAttribute("href")).toBe(
      "/product-hub/roadmap/OPP-0001",
    );
    expect(text).toMatch(/Led by Ravi/);
    expect(screen.queryByTestId("note-next")).toBeNull();
  });

  it("shows the reason it was turned down only when it was sent one", () => {
    const declined = (reason: string | null) =>
      note({
        mine: true,
        journey: journey("declined", [{ kind: "declined", by: "Meera", reason }]),
      });
    api.note.current = declined("Not this quarter");
    const { unmount } = renderAt();
    expect(screen.getByText("Not this quarter")).toBeTruthy();
    expect(screen.getByText("Only you and the product owners see this reason.")).toBeTruthy();
    expect(screen.getByTestId("note-next").textContent).toMatch(
      /Talk to Meera about it, or post a new note/,
    );
    unmount();
    api.note.current = declined(null);
    renderAt();
    expect(screen.getByText("Meera decided not to take it forward")).toBeTruthy();
    expect(screen.queryByText(/see this reason/)).toBeNull();
  });

  it.each([
    [{ who: "you", name: null }, /You're asked in Decisions whether to report it/],
    [{ who: "writer", name: "Asha" }, /Asha is asked whether to report it/],
    [{ who: "owners", name: null }, /A product owner is asked whether to report it/],
    [undefined, /report it as a bug from Home/],
  ])("a note that looks like a bug says who is asked, with no buttons (%o)", (bugAsked, next) => {
    api.note.current = note({ journey: { ...journey("bug", [{ kind: "bug" }]), bugAsked } });
    renderAt();
    expect(screen.getByTestId("note-status").textContent).toBe("Looks like a bug");
    expect(screen.getByTestId("note-next").textContent).toMatch(next);
    expect(screen.queryByRole("button", { name: /bug/i })).toBeNull();
  });

  it("links a reported bug to its report", () => {
    api.note.current = note({
      journey: journey("bug_reported", [
        { kind: "bug" },
        { kind: "bug_reported", by: "Asha", reportId: "r1", code: "OPP-0009" },
      ]),
    });
    renderAt();
    expect(screen.getByTestId("note-status").textContent).toBe("Reported as a bug");
    expect(screen.getByText(/Asha reported it as a bug/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "See the report" }).getAttribute("href")).toBe(
      "/product-hub/bugs/report/r1",
    );
  });

  it("says when someone answered that it isn't a bug", () => {
    api.note.current = note({
      journey: journey("watching", [{ kind: "bug" }, { kind: "not_a_bug", by: "Asha" }]),
    });
    renderAt();
    expect(screen.getByTestId("note-status").textContent).toBe("Watching for more");
    expect(screen.getByText(/Asha said it isn't a bug/)).toBeTruthy();
  });

  it("someone else's note, or a missing one, is not found", () => {
    api.note.current = null;
    renderAt();
    expect(screen.getByText("We couldn't find that note.")).toBeTruthy();
  });
});
