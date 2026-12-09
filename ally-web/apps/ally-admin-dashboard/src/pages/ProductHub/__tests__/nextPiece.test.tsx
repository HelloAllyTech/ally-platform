import React from "react";

import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The idea page names the next piece the idea's type actually needs (never a piece it doesn't
 * need), says nothing about a next piece when there is none, and the case-so-far checklist
 * refreshes with the header.
 */
const api = vi.hoisted(() => ({
  view: { current: undefined as unknown },
  pieces: { current: undefined as unknown },
  refetch: vi.fn(),
}));

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubInterview", () => ({
  useGetHubInterviewQuery: () => ({ data: api.view.current, isLoading: false }),
  useStartHubInterviewMutation: () => [vi.fn(), { isLoading: false }],
  useAnswerHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSkipHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useTakeBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useAnswerHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useNotSureHeldQuestionMutation: () => [vi.fn(), { isLoading: false }],
  usePassHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useSendBackHubQuestionMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubPassPeopleQuery: () => ({ data: { people: [] }, isLoading: false }),
}));
vi.mock("@api/productHubIdeas", () => ({
  useHubIdeaActionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("@api/productHubPieces", () => ({
  useGetHubIdeaPiecesQuery: () => ({
    data: api.pieces.current,
    refetch: api.refetch,
    isUninitialized: false,
  }),
}));
// Chunk 10f: the composer agent (the Hub setting), off.
vi.mock("@api/productHubFrontDoor", () => ({
  useSendHubComposerMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerAgentQuery: () => ({ data: { on: false } }),
  useSendHubComposerTurnMutation: () => [vi.fn(), { isLoading: false }],
  useGetHubComposerTurnsQuery: () => ({ data: undefined }),
  useUndoHubComposerActionMutation: () => [vi.fn(), { isLoading: false }],
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { IdeaInterview } = await import("../home/IdeaInterview");
const { CaseProgress, CaseSoFar } = await import("../home/CaseSoFar");

const piece = (
  id: string,
  key: string,
  name: string,
  status: string,
  needed: boolean | null,
  state = "open",
) => ({ id, key, name, state, checks: 2, met: 0, status, needed });

const view = (over: Record<string, unknown> = {}) => ({
  ideaId: "i1",
  ideaState: "in_interview",
  piece: {
    id: "p1",
    key: "opportunity_case",
    name: "Opportunity case",
    state: "open",
    checks: 4,
    met: 2,
  },
  waitingFor: null,
  working: false,
  lastRun: null,
  current: null,
  history: [],
  research: [],
  conflicts: [],
  betDecisions: [],
  ...over,
});

const crit = (key: string, label: string, verdict: string) => ({
  key,
  label,
  check: "",
  required: true,
  evidenceRule: "answer",
  answeredBy: "idea_owner",
  verdict,
  shortfall: null,
  youAnswer: true,
  evidence: [],
});

beforeEach(() => {
  vi.clearAllMocks();
  api.pieces.current = undefined;
});

describe("the next piece on the progress line", () => {
  it("never names a piece the idea's type doesn't need", () => {
    render(
      <CaseProgress
        data={
          view({
            pieces: [
              piece("p1", "opportunity_case", "Opportunity case", "now", true),
              piece("p2", "strategy_fit", "Strategy fit", "not_needed", false),
              piece("p3", "prd", "PRD", "not_needed", false),
            ],
          }) as never
        }
      />,
    );
    expect(screen.getByTestId("case-progress").textContent).toBe(
      "Problem & evidence: 2 of 4 settled · about 2 more questions",
    );
  });

  it("names the next needed piece, skipping one that isn't needed", () => {
    render(
      <CaseProgress
        data={
          view({
            pieces: [
              piece("p1", "opportunity_case", "Opportunity case", "now", true),
              piece("p2", "strategy_fit", "Strategy fit", "not_needed", false),
              piece("p3", "prd", "PRD", "later", true),
            ],
          }) as never
        }
      />,
    );
    expect(screen.getByTestId("case-progress").textContent).toBe(
      "Problem & evidence: 2 of 4 settled · about 2 more questions, then PRD",
    );
  });

  it("an older ally-be without `needed` still drops a piece it marks not needed", () => {
    render(
      <CaseProgress
        data={
          view({
            pieces: [
              {
                ...piece("p1", "opportunity_case", "Opportunity case", "now", true),
                needed: undefined,
              },
              { ...piece("p2", "strategy_fit", "Strategy fit", "later", false) },
            ],
          }) as never
        }
      />,
    );
    expect(screen.getByTestId("case-progress").textContent).not.toContain("Strategy fit");
  });

  it("says nothing about a next piece once the last one locked", () => {
    render(
      <CaseProgress
        data={
          view({
            piece: {
              id: "p1",
              key: "opportunity_case",
              name: "Opportunity case",
              state: "locked",
              checks: 4,
              met: 4,
            },
            pieces: [
              piece("p1", "opportunity_case", "Opportunity case", "locked", true, "locked"),
              piece("p2", "strategy_fit", "Strategy fit", "not_needed", false),
            ],
          }) as never
        }
      />,
    );
    expect(screen.getByTestId("case-progress").textContent).toBe(
      "Problem & evidence: 4 of 4 settled",
    );
  });
});

describe("the case so far", () => {
  it("refreshes its checklist when the header's count moves", () => {
    api.pieces.current = {
      ideaId: "i1",
      pieces: [
        { id: "p1", state: "open", criteria: [crit("a", "A", "met"), crit("b", "B", "missing")] },
      ],
    };
    const { rerender } = render(<CaseSoFar ideaId="i1" data={view() as never} />);
    expect(api.refetch).not.toHaveBeenCalled();
    rerender(<CaseSoFar ideaId="i1" data={view() as never} />);
    expect(api.refetch).not.toHaveBeenCalled();
    rerender(
      <CaseSoFar
        ideaId="i1"
        data={
          view({
            piece: {
              id: "p1",
              key: "opportunity_case",
              name: "Opportunity case",
              state: "open",
              checks: 4,
              met: 3,
            },
          }) as never
        }
      />,
    );
    expect(api.refetch).toHaveBeenCalledTimes(1);
  });

  it("a check settled by code shows that source's quote, not the earlier answer", () => {
    const ev = (over: Record<string, unknown>) => ({
      kind: "answer",
      grade: "met",
      quote: "It supports the partner-retention goal",
      recordedBy: "person",
      recordedByName: null,
      sourceLabel: null,
      sourceRef: null,
      counts: true,
      withdrawn: null,
      ...over,
    });
    api.pieces.current = {
      ideaId: "i1",
      pieces: [
        {
          id: "p1",
          state: "locked",
          criteria: [
            {
              ...crit("names_bet", "Names a bet", "met"),
              evidence: [
                ev({}),
                ev({
                  kind: "source",
                  recordedBy: "code_check",
                  quote: "Outside the bets: funders ask for it (accepted by Pat)",
                  sourceLabel: "Pat's decision",
                }),
              ],
            },
          ],
        },
      ],
    };
    render(<CaseSoFar ideaId="i1" data={view() as never} />);
    const row = within(screen.getByTestId("case-so-far")).getAllByRole("listitem")[0];
    expect(row.textContent).toContain("Outside the bets: funders ask for it");
    expect(row.textContent).not.toContain("partner-retention");
  });

  it("a met check rests on its met source, not an earlier partly met one", () => {
    // Prod 12-09: "Checked against what Ally won't do" showed met, citing an unrelated
    // hypothesis bet the judge had graded partly met before it found the non-goal.
    const ev = (over: Record<string, unknown>) => ({
      kind: "source",
      grade: "met",
      quote: "",
      recordedBy: "judge",
      recordedByName: null,
      sourceLabel: null,
      sourceRef: null,
      counts: true,
      withdrawn: null,
      ...over,
    });
    api.pieces.current = {
      ideaId: "i1",
      pieces: [
        {
          id: "p1",
          state: "locked",
          criteria: [
            {
              ...crit("wont_do_check", "Checked against what Ally won't do", "met"),
              evidenceRule: "source",
              evidence: [
                ev({
                  grade: "partly_met",
                  quote: "Pause or deprioritise new Course Copilot roadmap items",
                  sourceLabel: "Strategy · Bets and coherent actions (hypothesis)",
                }),
                ev({ kind: "answer", quote: "No. None of the non-goals applies." }),
                ev({
                  quote: "Ally will explicitly not pursue serving consumer users",
                  sourceLabel: "Strategy · What we won't do (decided)",
                }),
              ],
            },
          ],
        },
      ],
    };
    render(<CaseSoFar ideaId="i1" data={view() as never} />);
    const row = within(screen.getByTestId("case-so-far")).getAllByRole("listitem")[0];
    expect(row.textContent).toContain("explicitly not pursue serving consumer users");
    expect(row.textContent).toContain("What we won't do");
    expect(row.textContent).not.toContain("Course Copilot");
  });

  it("marks a check the product owner is deciding as with them, and says the owner waits", () => {
    const strategy = {
      id: "p2",
      key: "strategy_fit",
      name: "Strategy fit",
      state: "open",
      checks: 2,
      met: 0,
    };
    api.pieces.current = {
      ideaId: "i1",
      pieces: [
        {
          id: "p2",
          state: "open",
          criteria: [
            crit(
              "names_bet",
              "Names a strategy bet, or why it is worth doing outside them",
              "partly_met",
            ),
            crit("wont_do_check", "Checked against what Ally won't do", "met"),
          ],
        },
      ],
    };
    const data = view({
      piece: strategy,
      pieces: [
        piece("p1", "opportunity_case", "Opportunity case", "locked", true, "locked"),
        piece("p2", "strategy_fit", "Strategy fit", "now", true),
      ],
      betDecisions: [
        {
          id: "b1",
          piece: "Strategy fit",
          check: "Names a strategy bet",
          criterionKey: "names_bet",
          status: "open",
          decider: "Pat",
          decidedBy: null,
          reason: "worth it for funders",
          note: null,
          createdAt: "2026-12-08T03:00:00Z",
          decidedAt: null,
        },
      ],
    });
    render(<CaseSoFar ideaId="i1" data={data as never} />);
    const rows = within(screen.getByTestId("case-so-far"))
      .getAllByRole("listitem")
      .map(li => li.textContent);
    expect(rows[0]).toContain("With Pat");

    api.view.current = data;
    render(<IdeaInterview ideaId="i1" />);
    expect(
      screen.getByText("Waiting for Pat. Nothing is needed from you until they answer."),
    ).toBeTruthy();
  });
});
