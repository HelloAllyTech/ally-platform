import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubChecksRail, HubInterview, HubQuestionCard } from "@api/productHubInterview";

import {
  answerOf,
  ChecksRail,
  firstDraft,
  RoundAllAtOnce,
  ResearchStrip,
  RoundOneByOne,
  WorkedOut,
} from "../home/AnswerFirst";

const calls = vi.hoisted(() => ({
  answer: vi.fn(),
  round: vi.fn(),
  notQuite: vi.fn(),
  notSure: vi.fn(),
  skip: vi.fn(),
  notQuiteResult: vi.fn((): unknown => ({})),
}));
const mutation = vi.hoisted(() => (fn: ReturnType<typeof vi.fn>) => () => [
  (arg: unknown) => {
    fn(arg);
    return { unwrap: () => Promise.resolve({}) };
  },
  { isLoading: false },
]);
vi.mock("@api/productHubInterview", () => ({
  useAnswerHubQuestionMutation: mutation(calls.answer),
  useAnswerHubRoundMutation: mutation(calls.round),
  useNotQuiteHubCheckMutation: () => [
    (arg: unknown) => {
      calls.notQuite(arg);
      return { unwrap: () => Promise.resolve(calls.notQuiteResult()) };
    },
    { isLoading: false },
  ],
  useNotSureHubQuestionMutation: mutation(calls.notSure),
  useSkipHubQuestionMutation: mutation(calls.skip),
}));
vi.mock("@api/productHub", () => ({ hubErrorMessage: (_e: unknown, f: string) => f }));
vi.mock("../needs-you/PassPanels", () => ({
  PassPanel: () => <div data-testid="pass-panel" />,
}));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const card = (over: Partial<HubQuestionCard> = {}): HubQuestionCard => ({
  id: "q1",
  text: "Who is affected?",
  why: "Names the group.",
  researchNote: null,
  format: "pick_several",
  multi: true,
  options: [
    {
      label: "Ally staff who own a product area",
      description: "e.g. whoever runs Product Hub",
      recommended: true,
      reason: "Your words.",
      sources: ["Your idea"],
    },
    { label: "Platform admins", description: "They edit skills today" },
  ],
  checks: [{ key: "who_it_affects", label: "names the user group it affects" }],
  status: "asked",
  answer: null,
  createdAt: "2026-12-10T08:00:00Z",
  answeredAt: null,
  ...over,
});
const confirm = card({
  id: "q2",
  format: "confirm",
  multi: false,
  options: [],
  researchNote: "Time to edit a prompt drops to under 1 min.",
  sources: ["Skills Store analytics"],
  checks: [{ key: "success_signal", label: "the success signal" }],
});
/** The same, resting on what the person said themselves: that one is picked for them. */
const confirmOwn = { ...confirm, sources: ["Your words, 10 Dec"] };
const open = card({
  id: "q3",
  format: "open",
  multi: false,
  options: [],
  noOptionsReason: "Only you saw it happen.",
  text: "What was the last skill you went looking for?",
});

beforeEach(() => Object.values(calls).forEach(f => f.mockClear()));

describe("answer-first cards (chunk 10q)", () => {
  it("an option card has the best guess picked, Recommended with its reason and source", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[card(), confirm]} />);
    const picked = screen.getByRole("checkbox", { name: /Ally staff/ });
    expect(picked.getAttribute("aria-checked")).toBe("true");
    expect(within(picked).getByText("Recommended")).toBeTruthy();
    expect(within(picked).getByText("Your idea")).toBeTruthy();
    expect(
      screen.getByText("Question 1 of 1 · settles Names the user group it affects"),
    ).toBeTruthy();
    expect(screen.getByText("Then 1 to confirm")).toBeTruthy();
    // Multi-select: a second pick, then one tap sends both as the owner's answer.
    fireEvent.click(screen.getByRole("checkbox", { name: /Platform admins/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm 2 answers" }));
    expect(calls.answer).toHaveBeenCalledWith(
      expect.objectContaining({
        questionId: "q1",
        answer: "Ally staff who own a product area; Platform admins",
        via: "option",
      }),
    );
  });

  it("own words beside picks are a mixed answer; alone, own words", () => {
    const d = firstDraft(card());
    expect(answerOf(card(), { ...d, own: "Trainers too" })).toEqual({
      answer: "Ally staff who own a product area; Trainers too",
      via: "mixed",
    });
    expect(answerOf(card(), { picked: [], own: "Trainers" })).toEqual({
      answer: "Trainers",
      via: "own_words",
    });
    expect(answerOf(card(), { picked: [], own: "" })).toBeNull();
  });

  it("a single pick is a radio group: picking another replaces it", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[card({ multi: false, format: "pick_one" })]} />);
    fireEvent.click(screen.getByRole("radio", { name: /Platform admins/ }));
    expect(screen.getByRole("radio", { name: /Ally staff/ }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it("a confirm is the same card: the finding is Recommended but theirs to pick (12-23)", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[confirm]} />);
    const c = screen.getByTestId("confirm-card");
    expect(within(c).getByTestId("decision-kind").textContent).toBe("Confirm");
    expect(screen.getByText("Skills Store analytics")).toBeTruthy();
    const found = screen.getByRole("radio", { name: /Time to edit a prompt/ });
    expect(found.getAttribute("aria-checked")).toBe("false");
    expect(within(found).getByText("Recommended")).toBeTruthy();
    // One tap on Confirm can't settle what nobody said.
    expect((screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(found);
    // No "Yes, that's right / Correct it" pair any more (board A).
    expect(screen.queryByRole("button", { name: "Yes, that's right" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(calls.answer).toHaveBeenCalledWith(
      expect.objectContaining({
        questionId: "q2",
        answer: "Time to edit a prompt drops to under 1 min.",
        via: "confirm",
      }),
    );
  });

  it("a confirm lists the alternatives as options; the box corrects it in own words", () => {
    const withAlts = card({
      ...confirm,
      id: "q4",
      options: [{ label: "Target: under 2 min" }, { label: "Measure per product area" }],
    });
    render(<RoundOneByOne ideaId="i-1" batch={[withAlts]} />);
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    fireEvent.click(screen.getByRole("radio", { name: /Measure per product area/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(calls.answer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        questionId: "q4",
        answer: "Measure per product area",
        via: "option",
      }),
    );
    fireEvent.change(screen.getByLabelText("Correct it in your own words"), {
      target: { value: "Under 2 min." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(calls.answer).toHaveBeenLastCalledWith(
      expect.objectContaining({ answer: "Under 2 min.", via: "own_words" }),
    );
  });

  it("the fallback card asks for own words and says why nothing was proposed", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[open]} />);
    expect(screen.getByTestId("no-options-reason").textContent).toMatch(/Only you saw it/);
    const send = screen.getByRole("button", { name: "Confirm" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("In your own words"), { target: { value: "Debrief" } });
    fireEvent.click(send);
    expect(calls.answer).toHaveBeenCalledWith(
      expect.objectContaining({ answer: "Debrief", via: "own_words" }),
    );
  });

  it("Not sure and Skip stay on every card", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[card()]} />);
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    expect(calls.skip).toHaveBeenCalledWith({ ideaId: "i-1", questionId: "q1" });
    fireEvent.click(screen.getByRole("button", { name: "Pass to…" }));
    expect(screen.getByTestId("pass-panel")).toBeTruthy();
  });
});

describe("research behind the question (12-23)", () => {
  const plain = card({
    options: card().options.map(o => ({ ...o, recommended: false })),
  });
  const found = { text: "Two of five trainers ask for it.", sourceLabel: "User interviews" };

  it("says it is still looking, and says nothing once it is done", () => {
    const { rerender } = render(<RoundOneByOne ideaId="i-1" batch={[plain]} looking />);
    expect(screen.getByTestId("still-looking")).toBeTruthy();
    // Nothing is picked, so the hint doesn't claim it is.
    expect(screen.queryByText(/already picked/)).toBeNull();
    rerender(<RoundOneByOne ideaId="i-1" batch={[plain]} />);
    expect(screen.queryByTestId("still-looking")).toBeNull();
  });

  it("a finding that arrives while they type is offered, and never touches their words", () => {
    const { rerender } = render(<RoundOneByOne ideaId="i-1" batch={[plain]} looking />);
    const box = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "Trainers in Pune." } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Platform admins/ }));
    rerender(<RoundOneByOne ideaId="i-1" batch={[{ ...plain, found }]} />);
    expect(box.value).toBe("Trainers in Pune.");
    expect(
      screen.getByRole("checkbox", { name: /Platform admins/ }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(within(screen.getByTestId("found-since")).getByText("User interviews")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to my answer" }));
    expect(box.value).toBe("Trainers in Pune. Two of five trainers ask for it.");
    expect(screen.queryByRole("button", { name: "Add to my answer" })).toBeNull();
  });
});

describe("what was looked up (board F §3)", () => {
  it('is one line, "Looked at N sources · See", that opens the sources and steps', () => {
    const data = {
      research: [
        { text: "Read the Skills Store analytics", sourceLabel: "Skills Store analytics" },
        { text: "Searched past ideas", sourceLabel: "Past ideas" },
        { text: "Checked the analytics again", sourceLabel: "Skills Store analytics" },
      ],
    } as unknown as HubInterview;
    render(<ResearchStrip data={data} />);
    expect(screen.getByTestId("research-count").textContent).toBe("Looked at 3 sources");
    expect(screen.queryByText("Searched past ideas")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "See" }));
    expect(screen.getByText("Past ideas")).toBeTruthy();
    expect(screen.getByText(/Searched past ideas/)).toBeTruthy();
  });
});

describe("the round on one screen", () => {
  it('"Send N answers" sends every ready card with how it was answered', () => {
    const one = vi.fn();
    render(<RoundAllAtOnce ideaId="i-1" batch={[card(), confirmOwn, open]} onOneByOne={one} />);
    // Two questions and the confirm card: the title counts what is on screen (12-10 check).
    expect(
      screen.getByText("2 questions and 1 to confirm left · answer them in one go"),
    ).toBeTruthy();
    expect(screen.getByText("2 of 3 ready")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Send 2 answers" }));
    expect(calls.round).toHaveBeenCalledWith({
      ideaId: "i-1",
      answers: [
        expect.objectContaining({ questionId: "q1", via: "option" }),
        expect.objectContaining({ questionId: "q2", via: "confirm" }),
      ],
    });
    fireEvent.click(screen.getByRole("button", { name: "Answer one at a time" }));
    expect(one).toHaveBeenCalled();
  });
});

describe("what was worked out, and the checks", () => {
  const rail: HubChecksRail = {
    settled: 1,
    total: 3,
    toConfirm: 1,
    needYou: 1,
    rows: [
      {
        pieceId: "p1",
        piece: "Opportunity case",
        key: "pain_or_gain",
        label: "names a real pain or a real gain",
        also: null,
        status: "settled",
        quote: "Finding a skill takes three steps.",
        chips: ["Your idea"],
        canReopen: true,
      },
      {
        pieceId: "p1",
        piece: "Opportunity case",
        key: "strategic_fit",
        label: "serves a named Ally goal or bet",
        also: "also Strategy fit",
        status: "needs_you",
        quote: null,
        chips: [],
        canReopen: false,
      },
      {
        pieceId: "p1",
        piece: "Opportunity case",
        key: "success_signal",
        label: "says how we'd know it worked",
        also: null,
        status: "confirm",
        quote: null,
        chips: [],
        canReopen: false,
      },
    ],
  };

  it('lists settled checks with their sources; "Not quite" sends one back', async () => {
    render(<WorkedOut ideaId="i-1" rail={rail} />);
    expect(screen.getByTestId("checks-count").textContent).toBe(
      "1 of 3 settled · 1 to confirm · 1 needs you",
    );
    expect(screen.getByText("Your idea")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Not quite" }));
    // "Not quite" opens the shared card: ask again is picked, the box says what's wrong.
    const nq = screen.getByTestId("not-quite-card");
    expect(
      within(nq)
        .getByRole("radio", { name: /ask me again/ })
        .getAttribute("aria-checked"),
    ).toBe("true");
    fireEvent.click(within(nq).getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(calls.notQuite).toHaveBeenCalledWith({
        ideaId: "i-1",
        ideaPieceId: "p1",
        criterionKey: "pain_or_gain",
      }),
    );
  });

  it('"Not quite" with words answers the check when it is asked again', async () => {
    calls.notQuiteResult.mockReturnValueOnce({
      batch: [card({ id: "q9", checks: [{ key: "pain_or_gain", label: "pain" }] })],
      current: null,
    });
    render(<WorkedOut ideaId="i-1" rail={rail} />);
    fireEvent.click(screen.getByRole("button", { name: "Not quite" }));
    fireEvent.change(screen.getByLabelText("Say what's wrong, or correct it"), {
      target: { value: "It's four steps, not three." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await waitFor(() =>
      expect(calls.answer).toHaveBeenCalledWith({
        ideaId: "i-1",
        questionId: "q9",
        answer: "It's four steps, not three.",
        via: "own_words",
      }),
    );
  });

  it("the rail shows each check once, with its twin and what it waits for", () => {
    render(<ChecksRail rail={rail} />);
    const aside = screen.getByRole("complementary", { name: "Checks" });
    expect(within(aside).getByText("Checks · 1 of 3 settled")).toBeTruthy();
    expect(aside.textContent).toMatch(
      /Serves a named Ally goal or bet · also Strategy fit · needs you/,
    );
  });
});

describe("prod test 12-11", () => {
  it("a. the round's header and its Send button count the same cards", () => {
    const q = (id: string) => card({ id, multi: false, format: "pick_one" });
    const c = (id: string) => ({ ...confirmOwn, id });
    render(
      <RoundAllAtOnce
        ideaId="i-1"
        batch={[q("a"), q("b"), c("c"), c("d"), c("e")]}
        onOneByOne={vi.fn()}
      />,
    );
    // Prod said "then send all 2" over "Send 5 answers".
    expect(screen.getByText(/then send all 5\./)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send 5 answers" })).toBeTruthy();
    expect(screen.queryByText(/send all 2/)).toBeNull();
  });

  it("b. a re-asked confirm card starts on an answer in their words, and a click on it keeps it", () => {
    // Asked again after "Not quite": no finding of its own, only alternatives.
    const reasked = card({
      id: "q9",
      format: "confirm",
      multi: false,
      researchNote: null,
      options: [
        { label: "Supervisors in the pilot", recommended: true, sources: ["Your words, 10 Dec"] },
        { label: "Every supervisor" },
      ],
    });
    render(<RoundOneByOne ideaId="i-1" batch={[reasked]} />);
    const picked = screen.getByRole("radio", { name: /Supervisors in the pilot/ });
    expect(picked.getAttribute("aria-checked")).toBe("true");
    const send = screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
    expect(send.disabled).toBe(false);
    // A click on the picked answer, or anywhere in the card, doesn't clear it.
    fireEvent.click(picked);
    fireEvent.click(screen.getByText(reasked.text));
    expect(picked.getAttribute("aria-checked")).toBe("true");
    expect(send.disabled).toBe(false);
    fireEvent.click(send);
    expect(calls.answer).toHaveBeenCalledWith(
      expect.objectContaining({ questionId: "q9", answer: "Supervisors in the pilot" }),
    );
  });

  it("b. a confirm card starts on nothing unless its answer is in their own words", () => {
    const reasked = card({
      id: "q8",
      format: "confirm",
      multi: false,
      researchNote: null,
      options: [{ label: "Hindi pilot only" }, { label: "Everyone" }],
    });
    expect(firstDraft(reasked).picked).toEqual([]);
    expect(firstDraft(confirm).picked).toEqual([]);
    // Partly theirs, partly found: still theirs to pick.
    const mixed = { ...confirm, sources: ["Your idea", "Roadmap search"] };
    expect(firstDraft(mixed).picked).toEqual([]);
    expect(answerOf(confirmOwn, firstDraft(confirmOwn))).toEqual({
      answer: confirm.researchNote,
      via: "confirm",
    });
  });
});
