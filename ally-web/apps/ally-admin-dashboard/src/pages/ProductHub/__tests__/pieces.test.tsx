import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Reads return what the test sets; writes are recorded.
const api = vi.hoisted(() => {
  const mutation = () => {
    const fn = vi.fn();
    return { fn, hook: () => [fn, { isLoading: false }] as const };
  };
  return {
    pieces: { current: undefined as unknown },
    failed: { current: false },
    setUp: mutation(),
    record: mutation(),
    withdraw: mutation(),
    needed: mutation(),
    reopen: mutation(),
    decide: mutation(),
    move: mutation(),
  };
});

vi.mock("@api/productHub", () => ({
  hubErrorMessage: (e: { data?: { message?: string } }, fallback: string) =>
    e?.data?.message ?? fallback,
}));
vi.mock("@api/productHubPieces", () => ({
  useGetHubIdeaPiecesQuery: () => ({
    data: api.failed.current ? undefined : api.pieces.current,
    isLoading: false,
    isError: api.failed.current,
    refetch: vi.fn(),
  }),
  useSetUpHubPiecesMutation: api.setUp.hook,
  useRecordHubEvidenceMutation: api.record.hook,
  useWithdrawHubEvidenceMutation: api.withdraw.hook,
  useSetHubPieceNeededMutation: api.needed.hook,
  useReopenHubPieceMutation: api.reopen.hook,
  useDecideHubProposalMutation: api.decide.hook,
  useMoveHubPieceToCurrentMutation: api.move.hook,
}));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { IdeaPieces } = await import("../home/IdeaPieces");

const resolved = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejected = (error: unknown) => ({ unwrap: () => Promise.reject(error) });

const criterion = (key: string, over: Record<string, unknown> = {}) => ({
  key,
  label: key.replace(/_/g, " "),
  check: `${key} is clear`,
  required: true,
  evidenceRule: "answer",
  answeredBy: "idea_owner",
  verdict: "missing",
  shortfall: null,
  youAnswer: true,
  evidence: [],
  ...over,
});

const piece = (over: Record<string, unknown> = {}) => ({
  id: "ip-case",
  piece: { id: "p-case", key: "opportunity_case", name: "Opportunity case", agent: "idea" },
  requirement: "required",
  needed: true,
  state: "open",
  lockedAt: null,
  criteriaVersion: 1,
  newerVersion: null,
  canReopen: true,
  counts: { total: 2, met: 1, partlyMet: 0, missing: 1, required: 2, requiredMet: 1 },
  criteria: [
    criterion("who_it_affects", {
      verdict: "met",
      evidence: [
        {
          id: "ev-1",
          kind: "answer",
          grade: "met",
          quote: "Trainers in three orgs",
          sourceRef: null,
          sourceLabel: null,
          linkedNote: null,
          recordedBy: "person",
          recordedByName: "Gopi",
          recordedByCheck: null,
          counts: true,
          createdAt: "2026-12-08T09:00:00Z",
          withdrawn: null,
        },
      ],
    }),
    criterion("how_we_know", { evidenceRule: "source" }),
  ],
  otherEvidence: [],
  proposals: [],
  history: [],
  ...over,
});

const view = (over: Record<string, unknown> = {}, pieces = [piece()]) => ({
  ideaId: "i-1",
  pinned: true,
  waitingFor: null,
  summary: { pinned: pieces.length, needed: pieces.length, locked: 0 },
  linkedIdeas: [],
  pieces,
  ...over,
});

const open = (name = /Opportunity case/) => fireEvent.click(screen.getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  api.failed.current = false;
  api.pieces.current = view();
});

describe("An idea's pieces (chunk 05)", () => {
  it("says why there are no pieces yet, and sets them up on request", async () => {
    api.pieces.current = view({ pinned: false, waitingFor: "type", pieces: [] });
    const { rerender } = render(<IdeaPieces ideaId="i-1" />);
    expect(screen.getByText(/Pick a type first/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Set up pieces" })).toBeNull();

    api.pieces.current = view({ pinned: false, waitingFor: "setup", pieces: [] });
    api.setUp.fn.mockReturnValue(resolved(view()));
    rerender(<IdeaPieces ideaId="i-1" />);
    fireEvent.click(screen.getByRole("button", { name: "Set up pieces" }));
    expect(api.setUp.fn).toHaveBeenCalledWith("i-1");
  });

  it("shows each piece's state and checks met, and its criteria with verdicts and evidence", () => {
    render(<IdeaPieces ideaId="i-1" />);
    expect(screen.getByTestId("hub-pieces-summary").textContent).toBe("0 of 1 pieces locked");
    const row = screen.getByTestId("hub-piece-opportunity_case");
    expect(within(row).getByText("1 of 2 checks met")).toBeTruthy();
    expect(within(row).getByText("Open")).toBeTruthy();
    open();
    const met = screen.getByTestId("hub-criterion-who_it_affects");
    expect(within(met).getByTestId("hub-verdict").textContent).toBe("Met");
    expect(within(met).getByText("Trainers in three orgs")).toBeTruthy();
    expect(within(met).getByText(/Gopi/)).toBeTruthy();
    const missing = screen.getByTestId("hub-criterion-how_we_know");
    expect(within(missing).getByTestId("hub-verdict").textContent).toBe("Missing");
    expect(within(missing).getByText("No evidence yet.")).toBeTruthy();
  });

  it("records a source against a check and says when the piece locks", async () => {
    api.record.fn.mockReturnValue(
      resolved(view({}, [piece({ state: "locked", lockedAt: "2026-12-08T10:00:00Z" })])),
    );
    render(<IdeaPieces ideaId="i-1" />);
    open();
    const crit = screen.getByTestId("hub-criterion-how_we_know");
    fireEvent.click(within(crit).getByRole("button", { name: "Add evidence" }));
    fireEvent.click(within(crit).getByRole("button", { name: "Save" }));
    expect(toast.error).toHaveBeenCalledWith("Say where the source is.");
    fireEvent.change(within(crit).getByLabelText(/Where is it/), {
      target: { value: "https://example.org/survey" },
    });
    fireEvent.click(within(crit).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(api.record.fn).toHaveBeenCalledWith({
        ideaId: "i-1",
        pieceId: "ip-case",
        body: {
          criterionKey: "how_we_know",
          kind: "source",
          grade: "met",
          quote: undefined,
          sourceRef: "https://example.org/survey",
          sourceLabel: undefined,
        },
      }),
    );
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Opportunity case is locked."));
  });

  it("shows the server's sentence when evidence is refused", async () => {
    api.record.fn.mockReturnValue(
      rejected({ data: { message: "That quote isn't in the note word for word." } }),
    );
    render(<IdeaPieces ideaId="i-1" />);
    open();
    const crit = screen.getByTestId("hub-criterion-who_it_affects");
    fireEvent.click(within(crit).getByRole("button", { name: "Add evidence" }));
    fireEvent.change(within(crit).getByLabelText("Your answer"), { target: { value: "x" } });
    fireEvent.click(within(crit).getByRole("button", { name: "Save" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("That quote isn't in the note word for word."),
    );
  });

  it("reopens a locked piece only with the checks and a reason, and says what happens", async () => {
    api.pieces.current = view({}, [piece({ state: "locked", lockedAt: "2026-12-08T10:00:00Z" })]);
    api.reopen.fn.mockReturnValue(resolved(view()));
    render(<IdeaPieces ideaId="i-1" />);
    expect(screen.getByText(/Locked/)).toBeTruthy();
    open();
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Reopen" }));
    const form = screen.getByRole("form", { name: "Reopen Opportunity case" });
    expect(within(form).getByText(/locks again only when new evidence meets them/)).toBeTruthy();
    fireEvent.click(within(form).getByRole("button", { name: "Reopen" }));
    expect(toast.error).toHaveBeenCalledWith("Pick at least one check.");
    fireEvent.click(within(form).getByLabelText("how we know"));
    fireEvent.change(within(form).getByLabelText("Why?"), {
      target: { value: "The survey was withdrawn." },
    });
    fireEvent.click(within(form).getByRole("button", { name: "Reopen" }));
    await waitFor(() =>
      expect(api.reopen.fn).toHaveBeenCalledWith({
        ideaId: "i-1",
        pieceId: "ip-case",
        criterionKeys: ["how_we_know"],
        reason: "The survey was withdrawn.",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Opportunity case is open again."),
    );
  });

  it("without the reopen decision, says who decides and offers no button", () => {
    api.pieces.current = view({}, [
      piece({ state: "locked", lockedAt: "2026-12-08T10:00:00Z", canReopen: false }),
    ]);
    render(<IdeaPieces ideaId="i-1" />);
    open();
    expect(screen.queryByRole("button", { name: "Reopen" })).toBeNull();
    expect(screen.getByText(/decided by the person Settings names/)).toBeTruthy();
  });

  it("an agent's proposal waits for a person: reopen it or keep it locked", async () => {
    api.pieces.current = view({}, [
      piece({
        state: "locked",
        lockedAt: "2026-12-08T10:00:00Z",
        proposals: [
          {
            id: "pr-1",
            kind: "reopen_proposed",
            actor: "agent",
            actorName: null,
            actorCheck: null,
            detail: {
              criterionKeys: ["how_we_know"],
              question: "The survey link is dead. Reopen?",
            },
            status: "open",
            decidedByName: null,
            decidedAt: null,
            at: "2026-12-08T10:00:00Z",
          },
        ],
      }),
    ]);
    api.decide.fn.mockReturnValue(resolved(view()));
    render(<IdeaPieces ideaId="i-1" />);
    // A piece with a proposal waiting starts open: the review card is answered in place.
    const card = screen.getByTestId("hub-proposal");
    expect(within(card).getByTestId("decision-kind").textContent).toBe("Review");
    expect(within(card).getByText(/The survey link is dead. Reopen\?/)).toBeTruthy();
    const keep = within(card).getByRole("radio", { name: /Keep it locked/ });
    expect(keep.getAttribute("aria-checked")).toBe("true");
    expect(within(keep).getByText("Recommended")).toBeTruthy();
    fireEvent.click(within(card).getByRole("button", { name: "Confirm" }));
    expect(api.decide.fn).toHaveBeenCalledWith({
      ideaId: "i-1",
      pieceId: "ip-case",
      proposalId: "pr-1",
      accept: false,
    });
  });

  it("offers the newer criteria version as an explicit move", async () => {
    api.pieces.current = view({}, [piece({ newerVersion: 2 })]);
    api.move.fn.mockReturnValue(
      resolved(view({}, [piece({ criteriaVersion: 2, newerVersion: null })])),
    );
    render(<IdeaPieces ideaId="i-1" />);
    open();
    expect(screen.getByText("Settings has a newer version (2).")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Move to version 2" }));
    expect(api.move.fn).toHaveBeenCalledWith({ ideaId: "i-1", pieceId: "ip-case" });
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Opportunity case is on version 2."),
    );
  });

  it("asks whether a required-if-screens piece is needed", () => {
    api.pieces.current = view({}, [
      piece({
        id: "ip-design",
        piece: { id: "p-d", key: "design_doc", name: "Design doc", agent: "design" },
        requirement: "required_if_ui",
        needed: null,
      }),
    ]);
    api.needed.fn.mockReturnValue(resolved(view()));
    render(<IdeaPieces ideaId="i-1" />);
    open(/Design doc/);
    fireEvent.click(screen.getByLabelText("No"));
    expect(api.needed.fn).toHaveBeenCalledWith({
      ideaId: "i-1",
      pieceId: "ip-design",
      needed: false,
    });
  });

  it("withdraws evidence from an open piece, with a reason", async () => {
    api.withdraw.fn.mockReturnValue(resolved(view()));
    render(<IdeaPieces ideaId="i-1" />);
    open();
    const crit = screen.getByTestId("hub-criterion-who_it_affects");
    fireEvent.click(within(crit).getByRole("button", { name: "Withdraw" }));
    fireEvent.change(within(crit).getByLabelText("Why? (optional)"), {
      target: { value: "Wrong org" },
    });
    fireEvent.click(within(crit).getAllByRole("button", { name: "Withdraw" })[0]);
    await waitFor(() =>
      expect(api.withdraw.fn).toHaveBeenCalledWith({
        ideaId: "i-1",
        pieceId: "ip-case",
        evidenceId: "ev-1",
        reason: "Wrong org",
      }),
    );
  });

  it("says when the pieces couldn't load", () => {
    api.failed.current = true;
    render(<IdeaPieces ideaId="i-1" />);
    expect(screen.getByText(/Couldn't load this idea's pieces/)).toBeTruthy();
  });
});
