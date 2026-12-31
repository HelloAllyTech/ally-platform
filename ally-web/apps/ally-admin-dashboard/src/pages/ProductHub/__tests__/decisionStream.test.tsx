import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** Decisions as the one inbox: the card an agent posted, one at a time, in its own format. */
const api = vi.hoisted(() => ({
  next: { current: null as unknown },
  others: { current: 0 },
  nextArgs: [] as Array<{ exclude: string[] }>,
  history: { current: [] as unknown[] },
  answer: vi.fn(),
  skip: vi.fn(),
  reopen: vi.fn(),
}));

vi.mock("@api/productHubGenerator", async () => (await import("./generatorMock")).module());
vi.mock("@api/productHub", () => ({
  hubErrorMessage: (_e: unknown, fallback: string) => fallback,
}));
vi.mock("@api/productHubDecisionCards", () => ({
  useGetHubDecisionNextQuery: (arg: { exclude: string[] }) => {
    api.nextArgs.push(arg);
    return { data: api.next.current, isLoading: false, isError: false, refetch: vi.fn() };
  },
  useGetHubDecisionHistoryQuery: () => ({ data: api.history.current }),
  useAnswerHubDecisionCardMutation: () => [api.answer, { isLoading: false }],
  useSkipHubDecisionCardMutation: () => [api.skip, { isLoading: false }],
  useReopenHubDecisionCardMutation: () => [api.reopen, { isLoading: false }],
}));
vi.mock("@api/productHubNeedsYou", () => ({
  useGetHubNeedsYouQuery: () => ({ data: undefined }),
}));
vi.mock("@api/productHubOwnerDecisions", async () =>
  (await import("./ownerDecisionsMock")).module(),
);
vi.mock("../needs-you/decisionRows", () => ({ useOtherWaitingCount: () => api.others.current }));
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { ownerApi } = await import("./ownerDecisionsMock");
const { DecisionStream } = await import("../needs-you/DecisionStream");

const base = {
  id: "c1",
  source: "pm_agent",
  title: "Keep the weekly cadence?",
  context: "Runs are weekly today.",
  format: "pick_one",
  formatConfig: null,
  options: [
    { key: "keep", label: "Keep it", consequence: "Runs stay weekly." },
    { key: "drop", label: "Drop it", consequence: "Runs become monthly." },
  ],
  recommendedKey: "keep",
  recommendedReason: "Weekly keeps the evidence fresh.",
  sources: [
    { label: "Strategy statement", url: "/product-hub/strategy" },
    { label: "Run log", url: "https://example.com/run" },
  ],
  allowFreeText: false,
  allowNotSure: false,
  priority: "blocking",
  status: "open",
  answer: null,
  answeredAt: null,
  createdAt: "2026-12-18T09:00:00Z",
};
const abc = [
  { key: "a", label: "Helplines" },
  { key: "b", label: "Schools" },
  { key: "c", label: "Clinics" },
];

const show = (over: Record<string, unknown> = {}) => {
  api.next.current = { card: { ...base, ...over }, position: 1, total: 3 };
};
const renderIt = () =>
  render(
    <MemoryRouter>
      <DecisionStream whenEmpty={<p>old needs page</p>} />
    </MemoryRouter>,
  );
const decide = () => fireEvent.click(screen.getByRole("button", { name: "Decide" }));
/** Lets the Undo moment pass, so the held answer is sent. */
const sendHeld = async () => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(9000);
  });
};

describe("Decisions, one card at a time", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    api.nextArgs.length = 0;
    api.others.current = 0;
    api.history.current = [];
    show();
    api.answer.mockReturnValue({ unwrap: () => Promise.resolve(base) });
    api.skip.mockReturnValue({ unwrap: () => Promise.resolve({ ok: true }) });
    api.reopen.mockReturnValue({ unwrap: () => Promise.resolve(base) });
  });
  afterEach(() => vi.useRealTimers());

  it("counts what waits elsewhere (old kinds, the Hub agent's ideas) in Card 1 of N", () => {
    api.others.current = 4;
    show();
    renderIt();
    expect(screen.getByText(/Card 1 of 7/)).toBeTruthy();
  });

  it("asks whether it solved the problem: an answer, and a note only beside one (12-25)", async () => {
    vi.useFakeTimers();
    show({
      source: "hub_outcome",
      title: "Did this solve the problem? Export scores",
      context: "Problem: Scores are copied by hand.\nBefore: No figure.",
      options: [
        { key: "yes", label: "Yes" },
        { key: "too_early", label: "Too early to tell", consequence: "It is asked once more." },
      ],
      recommendedKey: null,
      recommendedReason: null,
      allowFreeText: true,
      priority: "normal",
    });
    renderIt();
    const card = screen.getByTestId("product-hub-stream-card");
    expect(card.textContent).toContain("After release");
    expect(card.textContent).toContain("Before: No figure.");
    fireEvent.change(screen.getByLabelText("Add a note (optional)"), {
      target: { value: "Most use it" },
    });
    expect((screen.getByRole("button", { name: "Decide" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", optionKey: "yes", text: "Most use it" });
  });

  it("asks whether merged work is live, with no note box (12-30)", async () => {
    vi.useFakeTimers();
    show({
      source: "hub_release",
      title: "Is it live? A list of beds",
      context:
        "Its code last merged on 2 Dec.\nIts result is counted from the day you say it is live.",
      options: [
        { key: "live", label: "Yes, it's live", consequence: "It is marked released today." },
        { key: "not_live", label: "Merged, not live yet" },
        { key: "more", label: "More to build" },
      ],
      recommendedKey: null,
      recommendedReason: null,
      allowFreeText: false,
      priority: "normal",
    });
    renderIt();
    expect(screen.getByTestId("product-hub-stream-card").textContent).toContain("Merged work");
    expect(screen.queryByLabelText("Add a note (optional)")).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: /it's live/ }));
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith(expect.objectContaining({ optionKey: "live" }));
  });

  it("says a question helps write PRDs, and takes an answer in their own words (12-30)", async () => {
    vi.useFakeTimers();
    show({
      source: "hub_prd_question",
      title: "How many beds does a night nurse miss?",
      context: "It sets the size of the step.\n\nYour answer goes into its PRD.",
      options: [
        { key: "a1", label: "One or two", consequence: "The step stays small." },
        { key: "a2", label: "More than five" },
      ],
      recommendedKey: null,
      recommendedReason: null,
      allowFreeText: true,
      allowNotSure: true,
      priority: "normal",
    });
    renderIt();
    const card = screen.getByTestId("product-hub-stream-card");
    expect(card.textContent).toContain("Helps write better PRDs");
    expect(card.textContent).toContain("Your answer goes into its PRD.");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "About three" } });
    fireEvent.click(screen.getByRole("button", { name: "Answer" }));
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith(expect.objectContaining({ text: "About three" }));
  });

  describe("a note that looks like a bug (12-25)", () => {
    const bug = {
      source: "hub_bug_question",
      title: "Your note looks like a bug. Report it?",
      context: "The export shows an error",
      format: "yes_no",
      options: [
        { key: "report", label: "Report bug", consequence: "It goes to Bug Hunter." },
        { key: "not_bug", label: "Not a bug", consequence: "It stays with the other notes." },
      ],
      recommendedKey: null,
      recommendedReason: null,
      sources: [
        { label: "Your note", url: "/product-hub/notes/n1" },
        { label: "Asha's note", url: "/product-hub/notes/n2" },
      ],
      priority: "normal",
    };

    it("shows the note's words and one button per answer, with nothing picked", () => {
      show(bug);
      renderIt();
      const card = screen.getByTestId("product-hub-stream-card");
      expect(card.textContent).toContain("Looks like a bug");
      expect(card.textContent).toContain("The export shows an error");
      expect(card.textContent).toContain("Your answer covers all of these notes.");
      expect(screen.queryByRole("radio")).toBeNull();
      expect(screen.queryByRole("button", { name: "Decide" })).toBeNull();
      expect(screen.getByRole("link", { name: "Your note" }).getAttribute("href")).toBe(
        "/product-hub/notes/n1",
      );
    });

    it.each([
      ["Report bug", "report"],
      ["Not a bug", "not_bug"],
    ])("%s answers in one click, after the Undo moment", async (name, optionKey) => {
      vi.useFakeTimers();
      show(bug);
      renderIt();
      fireEvent.click(screen.getByRole("button", { name }));
      expect(api.answer).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Undo" })).toBeTruthy();
      await sendHeld();
      expect(api.answer).toHaveBeenCalledWith({ id: "c1", optionKey });
    });

    it("says why a card came back", () => {
      show({ ...bug, resumeError: "The bug couldn't be reported. Try again." });
      renderIt();
      expect(screen.getByText("The bug couldn't be reported. Try again.")).toBeTruthy();
    });
  });

  it("shows one card with where it stands, who asked, and what it looked at", () => {
    renderIt();
    expect(screen.getAllByTestId("product-hub-stream-card")).toHaveLength(1);
    expect(screen.getByText(/Card 1 of 3/)).toBeTruthy();
    expect(screen.getByTestId("decision-kind").textContent).toBe("Question from the PM Agent");
    expect(screen.getByText(/An agent is waiting on this/)).toBeTruthy();
    expect(screen.getByText("Run log").closest("a")?.getAttribute("target")).toBe("_blank");
    expect(screen.getByText("Strategy statement").closest("a")?.getAttribute("href")).toBe(
      "/product-hub/strategy",
    );
  });

  it("says so when the agent could not use the earlier answer and the card came back", () => {
    show({ resumeError: "That question was already answered or replaced." });
    renderIt();
    expect(screen.getByText(/Your earlier answer could not be used/)).toBeTruthy();
  });

  it("starts on the recommended option; Decide folds the card to Decided with Undo and sends after the Undo moment", async () => {
    vi.useFakeTimers();
    renderIt();
    decide();
    expect(screen.getByTestId("decision-answered").textContent).toMatch(/Decided:.*Keep it/);
    expect(api.answer).not.toHaveBeenCalled();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", optionKey: "keep", text: undefined });
  });

  it("asks for the next card without the one it just decided", () => {
    renderIt();
    decide();
    expect(api.nextArgs.at(-1)?.exclude).toEqual(["c1"]);
  });

  it("Undo within the moment means the agent is never told", async () => {
    vi.useFakeTimers();
    renderIt();
    decide();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await sendHeld();
    expect(api.answer).not.toHaveBeenCalled();
    expect(screen.queryByTestId("decision-answered")).toBeNull();
  });

  it("says so, and takes the folded line away, when the decision doesn't go through", async () => {
    vi.useFakeTimers();
    api.answer.mockReturnValue({ unwrap: () => Promise.reject(new Error("no")) });
    renderIt();
    decide();
    await sendHeld();
    expect(toast.error).toHaveBeenCalled();
    expect(screen.queryByTestId("decision-answered")).toBeNull();
  });

  it("Next moves it to the back of the queue", async () => {
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(api.skip).toHaveBeenCalledWith("c1"));
  });

  it("offers Not sure only when the card allows it, and sends it as Not sure", async () => {
    renderIt();
    expect(screen.queryByRole("button", { name: "Not sure" })).toBeNull();
    show({ allowNotSure: true });
    vi.useFakeTimers();
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", notSure: true, text: undefined });
  });

  it("pre-picks nothing when the agent has no recommendation, and waits for a choice", async () => {
    vi.useFakeTimers();
    show({ recommendedKey: null, recommendedReason: null, source: "strategy" });
    renderIt();
    expect((screen.getByRole("button", { name: "Decide" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByText("Drop it"));
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", optionKey: "drop", text: undefined });
  });

  it("rank: Decide waits until the options are put in order, then sends the order", async () => {
    vi.useFakeTimers();
    show({ format: "rank", options: abc, recommendedKey: null, recommendedReason: null });
    renderIt();
    expect((screen.getByRole("button", { name: "Decide" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("button", { name: "Move Helplines down" }));
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", order: ["b", "a", "c"], text: undefined });
  });

  it("scale: names the ends, and sends the value chosen", async () => {
    vi.useFakeTimers();
    show({
      format: "scale",
      options: [],
      formatConfig: { min: 1, max: 5, minLabel: "Not at all", maxLabel: "Completely" },
      recommendedKey: null,
      recommendedReason: null,
    });
    renderIt();
    expect(screen.getByText(/1 = Not at all/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Decide" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByRole("radio", { name: "4" }));
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", value: 4, text: undefined });
  });

  it("allocate: shows the running total and sends once the points add up to 100", async () => {
    vi.useFakeTimers();
    show({ format: "allocate", options: abc, recommendedKey: null, recommendedReason: null });
    renderIt();
    const set = (label: string, n: string) =>
      fireEvent.change(screen.getByLabelText(`Points for ${label}`), { target: { value: n } });
    set("Helplines", "60");
    set("Schools", "30");
    expect(screen.getByTestId("decision-allocate-total").textContent).toBe("90 of 100 points");
    expect((screen.getByRole("button", { name: "Decide" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    set("Clinics", "10");
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({
      id: "c1",
      allocation: { a: 60, b: 30, c: 10 },
      text: undefined,
    });
  });

  it("pick several: sends every option picked", async () => {
    vi.useFakeTimers();
    show({
      format: "pick_several",
      options: abc,
      formatConfig: { maxPicks: 2 },
      recommendedKey: null,
      recommendedReason: null,
    });
    renderIt();
    expect(screen.getByText("Pick up to 2.")).toBeTruthy();
    fireEvent.click(screen.getByText("Helplines"));
    fireEvent.click(screen.getByText("Clinics"));
    decide();
    await sendHeld();
    expect(api.answer).toHaveBeenCalledWith({ id: "c1", optionKeys: ["a", "c"], text: undefined });
  });

  it("falls through to what Decisions showed before when no card waits", () => {
    api.next.current = { card: null, position: 0, total: 0 };
    renderIt();
    expect(screen.getByText("old needs page")).toBeTruthy();
    expect(screen.queryByTestId("product-hub-stream-card")).toBeNull();
  });

  it("Decided replaces the card: what I decided, newest first, with Reopen only where the agent can take it back", () => {
    api.others.current = 2;
    api.history.current = [
      {
        ...base,
        id: "h1",
        title: "Reopenable one",
        answer: { optionKey: "keep" },
        answeredAt: "2026-12-20T09:00:00Z",
        canReopen: true,
      },
      {
        ...base,
        id: "h2",
        title: "Acted once",
        answer: { optionKey: "drop" },
        answeredAt: "2026-12-18T09:00:00Z",
        canReopen: false,
      },
    ];
    ownerApi.decided.current = [
      {
        id: "o1",
        status: "accepted",
        title: "Accepted idea",
        decidedAt: "2026-12-21T09:00:00Z",
        assignee: "person",
        assigneeUser: { userId: 9, name: "You" },
        feedback: null,
        code: "OPP-0036",
      },
      {
        id: "o2",
        status: "rejected",
        title: "Rejected idea",
        decidedAt: "2026-12-19T09:00:00Z",
        assignee: null,
        assigneeUser: null,
        feedback: "Too many already.",
        code: null,
      },
    ];
    renderIt();
    fireEvent.click(screen.getByRole("button", { name: "Decided" }));
    const rows = screen.getAllByTestId("decided-row").map(r => r.textContent);
    expect(rows[0]).toMatch(/Accepted idea.*Accepted · led by you.*21 Dec.*Open OPP-0036/);
    expect(rows[1]).toMatch(/Reopenable one.*You picked: Keep it.*Reopen/);
    expect(rows[2]).toMatch(/Rejected idea.*Rejected · “Too many already.”/);
    expect(rows[3]).toMatch(/Acted once.*You picked: Drop it · Already acted on/);
    expect(screen.getAllByRole("button", { name: "Reopen" })).toHaveLength(1);
    // The card is out of sight, not gone: Back returns to it.
    expect(screen.queryByRole("button", { name: "Decide" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "‹ Back to the 5 waiting on you" }));
    expect(screen.queryByTestId("decided-list")).toBeNull();
    expect(screen.getByRole("button", { name: "Decide" })).toBeTruthy();
  });
});
