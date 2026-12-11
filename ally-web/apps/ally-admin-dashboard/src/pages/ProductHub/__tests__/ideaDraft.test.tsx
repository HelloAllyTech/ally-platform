import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ accept: vi.fn() }));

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

const { IdeaDraft, draftSections, hasDraft } = await import("../home/IdeaDraft");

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

beforeEach(() => s.accept.mockReset());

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
      "/product-hub/ideas/i1?view=chat",
    );
    const [problem, reqs] = screen.getAllByTestId("idea-draft-section");
    expect(within(problem).getByTestId("idea-draft-state").textContent).toBe("Needs you");
    expect(problem.textContent).toMatch(/Trainers running weekly cohorts\.Your words, 10 Dec/);
    expect(problem.textContent).toMatch(
      /one by one\.Your words, 10 Dec · Proposed · confirm or edit/,
    );
    expect(problem.textContent).toMatch(/Still open: clear about why it matters\./);
    expect(within(problem).getByTestId("round").textContent).toBe("What counts as not started?");
    expect(within(reqs).getByTestId("idea-draft-state").textContent).toBe("Settled");
    expect(within(reqs).queryByTestId("round")).toBeNull();
    // Not every section settled: Make it an Opportunity waits.
    expect((screen.getByTestId("idea-draft-make") as HTMLButtonElement).disabled).toBe(true);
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
