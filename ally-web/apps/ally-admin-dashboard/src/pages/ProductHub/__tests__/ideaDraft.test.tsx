import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({
  accept: vi.fn(),
  add: vi.fn(),
  reply: vi.fn(),
  resolve: vi.fn(),
  notes: [] as unknown[],
  owner: null as null | { userId: number; name: string },
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, f: string) => f,
  isHubConflict: () => false,
}));
vi.mock("@api/productHubInterview", () => ({
  useAcceptHubOpportunityMutation: () => [
    (id: string) => ({ unwrap: () => Promise.resolve(s.accept(id)) }),
    { isLoading: false },
  ],
}));
const mutation = (fn: (x: unknown) => unknown) => () => [
  (x: unknown) => ({ unwrap: () => Promise.resolve(fn(x)) }),
  { isLoading: false },
];
vi.mock("@api/productHubDraftNotes", () => ({
  productHubDraftNotesApi: {
    endpoints: { getHubDraftNotes: { useQueryState: () => ({ data: { notes: s.notes } }) } },
  },
  useGetHubDraftNotesQuery: () => ({ data: { notes: s.notes, owner: s.owner } }),
  useAddHubDraftNoteMutation: mutation(x => s.add(x)),
  useReplyHubDraftNoteMutation: mutation(x => s.reply(x)),
  useResolveHubDraftNoteMutation: mutation(x => s.resolve(x)),
}));
// The round card is the interview's own (covered in answerFirst.test.tsx).
vi.mock("../home/AnswerFirst", () => ({
  RoundOneByOne: ({ batch }: { batch: { text: string }[] }) => (
    <div data-testid="round">{batch.map(b => b.text).join(" | ")}</div>
  ),
}));
vi.mock("@ally-ui-mono/ui-shared", () => ({
  Modal: ({
    open,
    children,
    primaryButtonText,
    onRequestSubmit,
  }: {
    open: boolean;
    children: React.ReactNode;
    primaryButtonText: string;
    onRequestSubmit: () => void;
  }) =>
    open ? (
      <div role="dialog">
        {children}
        <button type="button" onClick={onRequestSubmit}>
          {primaryButtonText}
        </button>
      </div>
    ) : null,
}));

const { IdeaDraft, draftLines, draftSections, hasDraft } = await import("../home/IdeaDraft");

const row = (over: Record<string, unknown> = {}) => ({
  pieceId: "p1",
  piece: "Problem & evidence",
  key: "who",
  label: "Names the user group it affects",
  also: null,
  status: "settled",
  quote: "Trainers running weekly cohorts.",
  chips: ["Your words, 10 Dec"],
  canReopen: true,
  ...over,
});

const interview = (over: Record<string, unknown> = {}) =>
  ({
    ideaId: "i1",
    ideaState: "in_interview",
    working: false,
    opportunityReady: false,
    canAcceptOpportunity: false,
    pieces: [
      {
        id: "p1",
        key: "opportunity_case",
        name: "Problem & evidence",
        state: "open",
        checks: 3,
        met: 1,
        status: "now",
        needed: true,
      },
      {
        id: "p2",
        key: "prd",
        name: "Requirements & scope",
        state: "locked",
        checks: 1,
        met: 1,
        status: "locked",
        needed: true,
      },
      {
        id: "p3",
        key: "strategy_fit",
        name: "Strategy fit",
        state: "open",
        checks: 2,
        met: 0,
        status: "not_needed",
        needed: false,
      },
    ],
    checks: {
      rows: [
        row(),
        row({ key: "pain", status: "confirm", quote: "They chase learners one by one." }),
        row({
          key: "why",
          status: "open",
          quote: null,
          label: "Clear about why it matters",
          chips: [],
        }),
        row({
          pieceId: "p2",
          piece: "Requirements & scope",
          key: "story",
          quote: "Filter by Not started.",
        }),
      ],
      settled: 2,
      total: 4,
      toConfirm: 1,
      needYou: 0,
    },
    batch: [{ id: "q1", text: "What counts as not started?", piece: "Problem & evidence" }],
    ...over,
  }) as never;

const draw = (data = interview()) =>
  render(
    <MemoryRouter initialEntries={["/product-hub/ideas/i1"]}>
      <Routes>
        <Route path="/product-hub/ideas/:id" element={<IdeaDraft data={data} />} />
        <Route path="/product-hub/roadmap/:code" element={<p>opportunity page</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  for (const f of [s.accept, s.add, s.reply, s.resolve]) f.mockReset();
  s.notes = [];
  s.owner = null;
});

const note = (over: Record<string, unknown> = {}) => ({
  id: "n1",
  kind: "comment",
  pieceId: "p1",
  quote: "weekly cohorts",
  body: "Kriti’s team added cohort filters.",
  by: { userId: 7, name: "Sandeep" },
  at: "2026-12-11T10:00:00Z",
  mine: false,
  hub: null,
  resolvedAt: null,
  canResolve: false,
  replies: [],
  ...over,
});

describe("the draft PRD (revamp R5)", () => {
  it("has a section per needed piece, each with where it stands", () => {
    const sections = draftSections(interview());
    expect(sections.map(x => [x.name, x.state])).toEqual([
      ["Problem & evidence", "needs_you"],
      ["Requirements & scope", "settled"],
    ]);
    // Without the waiting question, a proposed line makes it "confirm or edit".
    expect(draftSections(interview({ batch: [] }))[0].state).toBe("confirm");
  });

  it("shows only once something is written or asked, and never while research runs", () => {
    expect(hasDraft(interview())).toBe(true);
    expect(hasDraft(interview({ working: true }))).toBe(false);
    expect(hasDraft(interview({ ideaState: "opportunity" }))).toBe(false);
    expect(
      hasDraft(
        interview({
          batch: [],
          checks: { rows: [row({ quote: null, status: "open" })], settled: 0, total: 1 },
        }),
      ),
    ).toBe(false);
  });

  it("reads each section's text and sources, what's still open, and asks in place", () => {
    draw();
    expect(screen.getByTestId("idea-draft-settled").textContent).toBe("2 of 4 settled");
    expect(screen.getByText("1 question ↓")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open in chat" }).getAttribute("href")).toBe(
      "/product-hub/ideas/i1?draft=1",
    );
    const [problem, reqs] = screen.getAllByTestId("idea-draft-section");
    expect(within(problem).getByTestId("idea-draft-state").textContent).toBe("Needs you");
    expect(problem.textContent).toMatch(/Trainers running weekly cohorts\.Your words, 10 Dec/);
    expect(problem.textContent).toMatch(
      /one by one\.Your words, 10 Dec · Proposed · confirm or edit/,
    );
    // 12-14: an open check reads as the question it still asks (an unknown key: its label).
    expect(problem.textContent).toMatch(/Still needed: Clear about why it matters/);
    expect(within(problem).getByTestId("round").textContent).toBe("What counts as not started?");
    expect(within(reqs).getByTestId("idea-draft-state").textContent).toBe("Settled");
    expect(within(reqs).queryByTestId("round")).toBeNull();
    // Not every section settled: Make it an Opportunity waits.
    expect((screen.getByTestId("idea-draft-make") as HTMLButtonElement).disabled).toBe(true);
  });

  it("prints a statement once under every check it answers, as a reader names them (12-14)", () => {
    const rows = [
      row({ key: "who_it_affects", quote: "Trainers" }),
      row({ key: "pain_or_gain", quote: "They chase people one by one." }),
      row({ key: "clear_why", quote: "They chase people  one by one." }),
      row({ key: "success_signal", quote: null, status: "open" }),
    ];
    const { said, open } = draftLines(rows as never);
    expect(said.map(l => [l.headings.join(" · "), l.text])).toEqual([
      ["Who it's for", "Trainers"],
      ["The problem · Why it matters", "They chase people one by one."],
    ]);
    expect(open).toEqual(["How would we know it worked?"]);
  });

  it("names a check the way a reader would wherever it heads a section (12-14)", async () => {
    const { checkHeading } = await import("../copy");
    expect(checkHeading("pain_or_gain", "Names a real pain or a real gain")).toBe("The problem");
    expect(checkHeading("new_check", "Some new check")).toBe("Some new check");
  });

  it("makes it an Opportunity once every section is settled, after a check", async () => {
    s.accept.mockReturnValue({ code: "OPP-0201" });
    draw(interview({ opportunityReady: true, canAcceptOpportunity: true, batch: [] }));
    fireEvent.click(screen.getByTestId("idea-draft-make"));
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toMatch(/It gets an OPP code/);
    expect(dialog.textContent).toMatch(/All 2 PRD sections settled/);
    fireEvent.click(within(dialog).getByRole("button", { name: "Make it an Opportunity" }));
    await waitFor(() => expect(screen.getByText("opportunity page")).toBeTruthy());
    expect(s.accept).toHaveBeenCalledWith("i1");
  });
});

describe("the draft's margin (revamp R6)", () => {
  it("marks each open note's text in the draft and shows its thread, the Hub's answer too", () => {
    s.notes = [
      note(),
      note({
        id: "n2",
        kind: "hub",
        quote: "one by one",
        body: "Do they use WhatsApp?",
        mine: true,
        by: { userId: 1, name: "Gopi" },
        hub: {
          status: "answered",
          answer: "Mostly WhatsApp.",
          citations: [{ label: "Interviews" }],
        },
        canResolve: true,
      }),
      note({ id: "n3", quote: "Filter by", resolvedAt: "2026-12-11T11:00:00Z", body: "Done" }),
    ];
    draw();
    const marks = [...document.querySelectorAll("mark")].map(m => m.textContent);
    expect(marks).toEqual(["weekly cohorts", "one by one"]);
    const threads = screen.getAllByTestId("draft-note");
    expect(threads).toHaveLength(2);
    expect(threads[0].textContent).toMatch(/Sandeep · Kriti’s team added cohort filters\./);
    expect(threads[0].textContent).toMatch(/Comment for people · the Hub doesn’t reply/);
    expect(within(threads[0]).queryByRole("button", { name: "Resolve" })).toBeNull();
    expect(threads[1].textContent).toMatch(
      /You · Do they use WhatsApp\?.*Mostly WhatsApp\.Interviews/,
    );
    fireEvent.click(within(threads[1]).getByRole("button", { name: "Resolve" }));
    expect(s.resolve).toHaveBeenCalledWith({ ideaId: "i1", noteId: "n2" });
    // Resolved threads fold under one line.
    fireEvent.click(screen.getByRole("button", { name: "1 resolved" }));
    expect(screen.getAllByTestId("draft-note")).toHaveLength(3);
  });

  it("select text, Ask the Hub: the question goes with the text and its section", async () => {
    s.add.mockReturnValue({ id: "n9" });
    draw(interview({ batch: [] }));
    const p = screen.getByText("Trainers running weekly cohorts.");
    const range = document.createRange();
    range.setStart(p.firstChild!, 17);
    range.setEnd(p.firstChild!, 31);
    Object.assign(range, { getBoundingClientRect: () => ({ top: 100, left: 40 }) });
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.mouseUp(p);
    fireEvent.click(within(screen.getByTestId("draft-selection")).getByText("Ask the Hub"));
    const box = screen.getByRole("textbox", { name: "Ask the Hub about this" });
    expect(screen.getByTestId("draft-note-composer").textContent).toMatch(/“weekly cohorts”/);
    fireEvent.change(box, { target: { value: "Which cohorts?" } });
    fireEvent.click(screen.getByRole("button", { name: "Ask" }));
    await waitFor(() =>
      expect(s.add).toHaveBeenCalledWith({
        ideaId: "i1",
        kind: "hub",
        body: "Which cohorts?",
        quote: "weekly cohorts",
        pieceId: "p1",
      }),
    );
    await waitFor(() => expect(screen.queryByTestId("draft-note-composer")).toBeNull());
  });

  it("someone else's draft: read it, see what the owner was asked; no answering, chat or Make", () => {
    s.owner = { userId: 1, name: "Gopi" };
    draw(interview({ mine: false }));
    expect(screen.queryByTestId("round")).toBeNull();
    expect(screen.getByTestId("idea-draft-asked").textContent).toBe(
      "Asked the owner: What counts as not started?",
    );
    expect(screen.queryByTestId("idea-draft-make")).toBeNull();
    expect(screen.queryByRole("link", { name: "Open in chat" })).toBeNull();
    expect(screen.getByTestId("idea-draft-owner").textContent).toBe(
      "Gopi’s draft · you can comment or ask the Hub",
    );
  });
});
