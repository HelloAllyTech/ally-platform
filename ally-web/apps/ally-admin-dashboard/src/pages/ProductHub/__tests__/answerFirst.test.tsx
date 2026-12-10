import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { HubChecksRail, HubQuestionCard } from "@api/productHubInterview";

import {
  answerOf,
  ChecksRail,
  firstDraft,
  RoundAllAtOnce,
  RoundOneByOne,
  WorkedOut,
} from "../home/AnswerFirst";

const calls = vi.hoisted(() => ({
  answer: vi.fn(),
  round: vi.fn(),
  notQuite: vi.fn(),
  notSure: vi.fn(),
  skip: vi.fn(),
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
  useNotQuiteHubCheckMutation: mutation(calls.notQuite),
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
    expect(answerOf(card(), { picked: [], own: "Trainers", correcting: false })).toEqual({
      answer: "Trainers",
      via: "own_words",
    });
    expect(answerOf(card(), { picked: [], own: "", correcting: false })).toBeNull();
  });

  it("a single pick is a radio group: picking another replaces it", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[card({ multi: false, format: "pick_one" })]} />);
    fireEvent.click(screen.getByRole("radio", { name: /Platform admins/ }));
    expect(screen.getByRole("radio", { name: /Ally staff/ }).getAttribute("aria-checked")).toBe(
      "false",
    );
  });

  it('a confirm card: "Yes, that\'s right" sends the statement; "Correct it" sends own words', () => {
    render(<RoundOneByOne ideaId="i-1" batch={[confirm]} />);
    expect(screen.getByTestId("confirm-card")).toBeTruthy();
    expect(screen.getByText("Skills Store analytics")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Yes, that's right" }));
    expect(calls.answer).toHaveBeenCalledWith(
      expect.objectContaining({
        questionId: "q2",
        answer: "Time to edit a prompt drops to under 1 min.",
        via: "confirm",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Correct it" }));
    fireEvent.change(screen.getByLabelText(/Correct it: edit the sentence/), {
      target: { value: "Under 2 min." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
    expect(calls.answer).toHaveBeenLastCalledWith(
      expect.objectContaining({ answer: "Under 2 min.", via: "own_words" }),
    );
  });

  it('"Correct it" offers quick fixes from the same option set; one tap fills the answer', () => {
    const withFixes = card({
      ...confirm,
      id: "q4",
      options: [{ label: "Target: under 2 min" }, { label: "Measure per product area" }],
    });
    render(<RoundOneByOne ideaId="i-1" batch={[withFixes]} />);
    expect(screen.queryByTestId("quick-fixes")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Correct it" }));
    const fixes = within(screen.getByTestId("quick-fixes"));
    expect(fixes.getByText("Quick fixes")).toBeTruthy();
    fireEvent.click(fixes.getByRole("button", { name: "Measure per product area" }));
    expect(
      (screen.getByLabelText(/Correct it: edit the sentence/) as HTMLTextAreaElement).value,
    ).toBe("Measure per product area");
    fireEvent.click(screen.getByRole("button", { name: "Save correction" }));
    expect(calls.answer).toHaveBeenLastCalledWith(
      expect.objectContaining({
        questionId: "q4",
        answer: "Measure per product area",
        via: "own_words",
      }),
    );
  });

  it("the fallback card asks for own words and says why nothing was proposed", () => {
    render(<RoundOneByOne ideaId="i-1" batch={[open]} />);
    expect(screen.getByTestId("no-options-reason").textContent).toMatch(/Only you saw it/);
    const send = screen.getByRole("button", { name: "Confirm 1 answer" });
    expect((send as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Your own answer"), { target: { value: "Debrief" } });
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

describe("the round on one screen", () => {
  it('"Send N answers" sends every ready card with how it was answered', () => {
    const one = vi.fn();
    render(<RoundAllAtOnce ideaId="i-1" batch={[card(), confirm, open]} onOneByOne={one} />);
    // Two questions; the confirm card is counted apart (board: Remaining).
    expect(screen.getByText("2 questions left · answer them in one go")).toBeTruthy();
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

  it('lists settled checks with their sources; "Not quite" sends one back', () => {
    render(<WorkedOut ideaId="i-1" rail={rail} />);
    expect(screen.getByTestId("checks-count").textContent).toBe(
      "1 of 3 settled · 1 to confirm · 1 needs you",
    );
    expect(screen.getByText("Your idea")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Not quite" }));
    expect(calls.notQuite).toHaveBeenCalledWith({
      ideaId: "i-1",
      ideaPieceId: "p1",
      criterionKey: "pain_or_gain",
    });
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
