import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** MESH5 §2e: Models & routing → Proposals. */

const ok = (value: unknown = {}) => ({ unwrap: () => Promise.resolve(value) });
const m = { run: vi.fn(), decide: vi.fn(), add: vi.fn(), remove: vi.fn() };
let overview: any;

vi.mock("@api", () => ({
  useGetWisdomQuery: () => ({ data: overview }),
  useRunWisdomMutation: () => [m.run, { isLoading: false }],
  useDecideWisdomProposalMutation: () => [m.decide, { isLoading: false }],
  useAddPublicBenchmarkMutation: () => [m.add, { isLoading: false }],
  useRemovePublicBenchmarkMutation: () => [m.remove, { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { WisdomPanel } from "../panels/WisdomAdmin";

const score = (over: Record<string, unknown> = {}) => ({
  day: "2026-12-17",
  job: "whatsapp-answer",
  model: "openai/gpt-4.1",
  privacyLevel: "*",
  language: "*",
  source: "live",
  replies: 620,
  accounts: 7,
  enough: true,
  quality: 0.82,
  costPerReplyMicros: 2000,
  latencyP50Ms: 900,
  latencyP95Ms: 2100,
  askedAgainRate: 0.1,
  handedOverRate: 0.02,
  thumbsUp: 3,
  thumbsDown: 1,
  ...over,
});

const proposal = (over: Record<string, unknown> = {}) => ({
  id: "p-1",
  job: "whatsapp-answer",
  fromModel: "openai/gpt-4.1",
  toModel: "google/gemini-2.5-flash",
  why: "cheaper",
  status: "open",
  evidence: [
    { id: "s1", day: "2026-12-17", source: "live", model: "openai/gpt-4.1" },
    { id: "s2", day: "2026-12-17", source: "live", model: "google/gemini-2.5-flash" },
  ],
  expected: { quality: 0.01, costPerReplyMicros: -1500, latencyP50Ms: -200 },
  bots: 12,
  snoozedUntil: null,
  createdAt: "2026-12-18T03:00:00.000Z",
  updatedAt: "2026-12-18T03:00:00.000Z",
  decisions: [],
  ...over,
});

beforeEach(() => {
  Object.values(m).forEach(f => f.mockReset());
  m.decide.mockReturnValue(ok());
  m.run.mockReturnValue(ok({ day: "2026-12-17", proposed: 1 }));
  m.add.mockReturnValue(ok());
  overview = {
    rule: { minReplies: 500, minAccounts: 5 },
    windowDays: 30,
    jobs: ["whatsapp-answer"],
    scores: [
      score(),
      score({
        model: "google/gemini-2.5-flash",
        replies: 120,
        accounts: 2,
        enough: false,
        quality: null,
        costPerReplyMicros: null,
        latencyP50Ms: null,
        latencyP95Ms: null,
      }),
      score({ source: "bench", accounts: 0, replies: 40, quality: 0.9 }),
      score({ language: "hi", privacyLevel: "standard", replies: 300 }),
    ],
    proposals: [proposal()],
    benchmarks: [
      {
        id: "b-1",
        name: "Open leaderboard",
        onDate: "2026-12-01",
        model: "google/gemini-2.5-flash",
        jobType: "answers",
        score: 0.91,
        link: "https://example.org",
        enteredBy: 7,
        updatedAt: "2026-12-02T00:00:00.000Z",
      },
    ],
    history: [],
  };
});

describe("WisdomPanel (MESH5)", () => {
  it("states the evidence rule and hides numbers below it", () => {
    render(<WisdomPanel />);
    expect(screen.getByTestId("wisdom-rule")).toHaveTextContent(
      "at least 500 scored replies from at least 5 accounts",
    );
    const table = screen.getByTestId("wisdom-scores");
    expect(within(table).getByText("Not enough evidence yet")).toBeInTheDocument();
    // The counts still show; the hidden row's numbers don't.
    expect(within(table).getByText("120")).toBeInTheDocument();
    expect(within(table).getByText("82%")).toBeInTheDocument();
    // The rollup only, until asked: the Hindi row is hidden.
    expect(within(table).queryByText("300")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Show by privacy level and language"));
    expect(within(screen.getByTestId("wisdom-scores")).getByText("300")).toBeInTheDocument();
  });

  it("labels each source: real use, test bench, public benchmark with its name and date", () => {
    render(<WisdomPanel />);
    expect(screen.getAllByText(/Real use · 2026-12-17/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Test bench · 2026-12-17/)).toBeInTheDocument();
    expect(
      screen.getByText(/Public benchmark · Open leaderboard · 2026-12-01/),
    ).toBeInTheDocument();
  });

  it("shows what would change, the evidence, the bots and the rollback plan", () => {
    render(<WisdomPanel />);
    const card = screen.getByTestId("proposal-p-1");
    expect(card).toHaveTextContent("whatsapp-answer: openai/gpt-4.1 → google/gemini-2.5-flash");
    expect(card).toHaveTextContent("Same quality, cheaper");
    expect(card).toHaveTextContent("Quality +1 points");
    expect(card).toHaveTextContent("Cost per reply −$0.0015");
    expect(card).toHaveTextContent("Would apply to 12 bots still on Standard.");
    expect(card).toHaveTextContent(
      "Roll back puts openai/gpt-4.1 back as the default in one click.",
    );
  });

  it("approves with a note, and an approved proposal offers roll back only", async () => {
    const { rerender } = render(<WisdomPanel />);
    fireEvent.change(screen.getByLabelText("Note (optional)"), {
      target: { value: "Looks right" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await waitFor(() =>
      expect(m.decide).toHaveBeenCalledWith({ id: "p-1", action: "approve", note: "Looks right" }),
    );
    overview.proposals = [
      proposal({
        status: "approved",
        decisions: [
          { action: "approve", byUserId: 9, note: "Looks right", at: "2026-12-18T04:00:00Z" },
        ],
      }),
    ];
    rerender(<WisdomPanel />);
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Roll back" }));
    await waitFor(() =>
      expect(m.decide).toHaveBeenLastCalledWith({ id: "p-1", action: "rollback", note: undefined }),
    );
    expect(screen.getByText(/Approved by user 9 · 2026-12-18 · Looks right/)).toBeInTheDocument();
  });

  it("runs now and says how many proposals it made", async () => {
    render(<WisdomPanel />);
    fireEvent.click(screen.getByRole("button", { name: "Work out scores and proposals now" }));
    expect(await screen.findByText("1 new proposal.")).toBeInTheDocument();
  });
});
