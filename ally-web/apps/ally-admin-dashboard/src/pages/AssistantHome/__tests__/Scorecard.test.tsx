import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

const h = vi.hoisted(() => ({
  data: { current: null as unknown },
  answer: vi.fn(),
  correct: vi.fn(),
  fine: vi.fn(),
  dismiss: vi.fn(),
}));

const unwrapped = (fn: (args: unknown) => unknown) => (args: unknown) => ({
  unwrap: () => Promise.resolve(fn(args)),
});

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetScorecardQuery: () => ({ data: h.data.current }),
  useAnswerUnansweredMutation: () => [unwrapped(h.answer), { isLoading: false }],
  useCorrectFeedbackMutation: () => [unwrapped(h.correct), { isLoading: false }],
  useMarkFeedbackFineMutation: () => [unwrapped(h.fine), { isLoading: false }],
  useDismissUnansweredMutation: () => [unwrapped(h.dismiss), { isLoading: false }],
}));
vi.mock("../../Analytics/chartKit", () => ({ Sparkline: () => null }));

// eslint-disable-next-line import/first
import { HOME } from "../copy";
// eslint-disable-next-line import/first
import { UX3_COPY } from "../copy/ux3";
// eslint-disable-next-line import/first
import { Scorecard } from "../sections/Scorecard";
// eslint-disable-next-line import/first
import { SUCCESS_MEASURE_COPY } from "../copy/successMeasure";

const t = HOME.scorecard;

const week = (over: Record<string, number | null> = {}) => ({
  conversations: 142,
  answers: 100,
  answeredWithSource: 91,
  declined: 12,
  wrongDeclineSuspected: 0,
  handedOver: 0,
  crisis: 1,
  thumbsUp: 9,
  thumbsDown: 1,
  answeredPct: 91,
  thumbsUpPct: 90,
  ...over,
});

const VIEW = {
  thisWeek: week(),
  lastWeek: week({ conversations: 120, answeredPct: 85, declined: 15 }),
  trend: [],
  unanswered: [{ id: "q1", question: "Do you take insurance?", at: "" }],
  thumbsDown: [
    {
      id: "f1",
      reason: "wrong_info",
      note: "It's 2000",
      at: "",
      reply: "Sessions cost 1500.",
      question: "How much is a session?",
    },
  ],
  checkup: { passed: 18, total: 20, at: "" },
};

describe("Scorecard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    h.data.current = VIEW;
  });

  it("says this week in plain words, against last week", () => {
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByTestId("scorecard-headline").textContent).toBe(
      "142 conversations. 91% answered with a source. 12 questions it didn't know.",
    );
    expect(screen.getByText("vs 120 last week")).toBeTruthy();
    expect(screen.getByText("vs 85% last week")).toBeTruthy();
    expect(screen.getByText("Last checkup: 18 of 20 answered well")).toBeTruthy();
  });

  it("says how many need a fix while the checkup is below the publish gate (Q3-fast)", () => {
    h.data.current = {
      ...VIEW,
      checkup: { passed: 5, total: 14, at: "", ready: false, needFix: 9 },
    };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByTestId("overview-need-fix").textContent).toBe("9 need a fix");
  });

  it("shows the empty state with no conversations this week", () => {
    h.data.current = { ...VIEW, thisWeek: week({ conversations: 0 }) };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByText(t.empty)).toBeTruthy();
  });

  it("shows booking steps apart, with nothing to Answer (Q3d)", () => {
    h.data.current = {
      ...VIEW,
      bookingProblems: [
        { id: "b1", question: "Yes go ahead.", at: "" },
        { id: "b2", question: "11 works for me", at: "" },
      ],
    };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    const unknown = screen.getByTestId("overview-unanswered");
    expect(unknown.textContent).toContain("Do you take insurance?");
    expect(unknown.textContent).not.toContain("Yes go ahead.");
    const booking = screen.getByTestId("overview-booking-problems");
    expect(booking.textContent).toContain(t.bookingTitle);
    expect(booking.textContent).toContain("“Yes go ahead.”");
    expect(booking.textContent).toContain("“11 works for me”");
    expect(booking.textContent).not.toContain(t.answerIt);
    // One Answer it: the real question's.
    expect(screen.getAllByText(t.answerIt)).toHaveLength(1);
  });

  it("has no booking group when there's nothing in it", () => {
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.queryByTestId("overview-booking-problems")).toBeNull();
  });

  it("Answer it saves the owner's answer", async () => {
    h.answer.mockReturnValue({ ok: true });
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    fireEvent.click(screen.getByText(t.answerIt));
    fireEvent.change(screen.getByLabelText(t.yourAnswer), {
      target: { value: "We give a receipt to claim." },
    });
    fireEvent.click(screen.getByText(t.save));
    await waitFor(() =>
      expect(h.answer).toHaveBeenCalledWith({
        id: "b1",
        questionId: "q1",
        text: "We give a receipt to claim.",
        // "Also add to checkup" is ticked by default (chunk 20d-2).
        addToCheckup: true,
      }),
    );
    expect(await screen.findByText(t.saved)).toBeTruthy();
  });

  it("It shouldn't answer this dismisses a question it didn't know (RX1 K9)", async () => {
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "It shouldn't answer this" }));
    await waitFor(() => expect(h.dismiss).toHaveBeenCalledWith({ id: "b1", questionId: "q1" }));
  });

  it("a thumbs-down shows what they asked, what it said and why; Correct this and It was fine", async () => {
    h.correct.mockReturnValue({ ok: true });
    h.fine.mockReturnValue({ ok: true });
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByText("“How much is a session?”")).toBeTruthy();
    expect(screen.getByText(/Wrong information · It's 2000/)).toBeTruthy();
    fireEvent.click(screen.getByText(t.fine));
    await waitFor(() => expect(h.fine).toHaveBeenCalledWith({ id: "b1", feedbackId: "f1" }));
    fireEvent.click(screen.getByText(t.correct));
    fireEvent.change(screen.getByLabelText(t.yourAnswer), {
      target: { value: "A session is Rs. 2,000." },
    });
    fireEvent.click(screen.getByText(t.save));
    await waitFor(() =>
      expect(h.correct).toHaveBeenCalledWith({
        id: "b1",
        feedbackId: "f1",
        text: "A session is Rs. 2,000.",
        addToCheckup: true,
      }),
    );
  });

  it("a viewer sees the lists without the actions", () => {
    render(<Scorecard botId="b1" canEdit={false} go={vi.fn()} />);
    expect(screen.queryByText(t.answerIt)).toBeNull();
    expect(screen.queryByText(t.correct)).toBeNull();
    expect(screen.getByText("“Do you take insurance?”")).toBeTruthy();
  });

  it("puts the small-number note under the real counts, never above them (FX1 U19)", () => {
    h.data.current = { ...VIEW, thisWeek: week({ conversations: 4, declined: 4, handedOver: 2 }) };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    const note = screen.getByTestId("scorecard-few");
    const counts = document.querySelector(".ally-score__stats")!;
    expect(note.textContent).toBe(UX3_COPY.thisWeek.few);
    // The counts come first in the page; the note follows them.
    expect(counts.compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("before it's on, the empty week says to turn it on, never to share the link (FX1 U20)", () => {
    h.data.current = { ...VIEW, thisWeek: week({ conversations: 0 }) };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} notOn />);
    expect(screen.getByText(UX3_COPY.notOnYet.empty)).toBeTruthy();
    expect(screen.queryByText(/Share your link/)).toBeNull();
  });

  it("doesn't repeat the empty line when How it's doing already says it (TE1 UI audit W4)", () => {
    h.data.current = { ...VIEW, thisWeek: week({ conversations: 0 }) };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} notOn emptySaidAbove />);
    expect(screen.queryByText(UX3_COPY.notOnYet.empty)).toBeNull();
  });
});

/** Good Bots phase 2: the Scorecard leads with the success measure. */
describe("Scorecard: the success measure", () => {
  const c = SUCCESS_MEASURE_COPY;
  const measure = (over: Record<string, unknown> = {}) => ({
    measure: "answered",
    label: "Answered",
    counts: "Conversations where it answered and never said it didn’t know.",
    unit: "conversations",
    suggested: false,
    why: null,
    available: true,
    thisWeek: { count: 34, base: 52, rate: 65 },
    lastWeek: { count: 24, base: 40, rate: 60 },
    change: 5,
    thin: false,
    ...over,
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("comes first, with its name, the number, the change from last week and what counts", () => {
    h.data.current = { ...VIEW, measure: measure() };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    const card = screen.getByTestId("overview-success-measure");
    const week = screen.getByTestId("overview-this-week");
    expect(card.compareDocumentPosition(week) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.textContent).toContain("Answered");
    expect(screen.getByTestId("success-measure-number").textContent).toBe("65%");
    expect(screen.getByText("34 of 52 conversations this week")).toBeTruthy();
    expect(screen.getByTestId("success-measure-change").textContent).toBe(
      "Up 5 points from last week",
    );
    expect(card.textContent).toContain(c.whatCounts);
    expect(card.textContent).toContain("never said it didn’t know");
    expect(screen.queryByText(c.suggestedTag)).toBeNull();
  });

  it("gives the count and says why there's no rate under 10 conversations", () => {
    h.data.current = {
      ...VIEW,
      measure: measure({
        thisWeek: { count: 3, base: 4, rate: null },
        change: null,
        thin: true,
      }),
    };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByTestId("success-measure-number").textContent).toBe("3");
    expect(screen.getByTestId("success-measure-thin").textContent).toBe(c.thin);
    // No change in points without two rates: last week's number instead.
    expect(screen.getByTestId("success-measure-change").textContent).toBe("Last week: 60%");
  });

  it("shows a suggested measure as suggested, and why", () => {
    h.data.current = {
      ...VIEW,
      measure: measure({ suggested: true, why: "It answers questions." }),
    };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByText(c.suggestedTag)).toBeTruthy();
    expect(screen.getByTestId("success-measure-suggested").textContent).toContain(
      "It answers questions.",
    );
  });

  it("gives booked as entries, and sessions only from 10 started", () => {
    h.data.current = {
      ...VIEW,
      measure: measure({
        measure: "booked",
        label: "Booked",
        unit: "entries",
        thisWeek: { count: 12, base: 50, rate: 20 },
        lastWeek: { count: 8, base: 40, rate: 20 },
        change: 0,
      }),
    };
    const { unmount } = render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByTestId("success-measure-number").textContent).toBe("12");
    expect(
      screen.getByText("Entries this week, from 50 conversations. 20% of them added one."),
    ).toBeTruthy();
    expect(screen.getByText(c.same)).toBeTruthy();
    unmount();

    h.data.current = {
      ...VIEW,
      measure: measure({
        measure: "session_finished",
        label: "Session finished",
        unit: "sessions",
        thisWeek: { count: null, base: 6, rate: null },
        lastWeek: { count: null, base: 0, rate: null },
        change: null,
        thin: true,
      }),
    };
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.getByTestId("success-measure-number").textContent).toBe("—");
    expect(
      screen.getByText("6 sessions started this week. Numbers show once 10 have started."),
    ).toBeTruthy();
    expect(screen.queryByTestId("success-measure-thin")).toBeNull();
  });

  it("draws nothing for an older server", () => {
    h.data.current = VIEW;
    render(<Scorecard botId="b1" canEdit go={vi.fn()} />);
    expect(screen.queryByTestId("overview-success-measure")).toBeNull();
  });
});
