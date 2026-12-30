import React from "react";

import { act, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { HubUpdate } from "@api/productHubNeedsYou";

import {
  AnsweredLine,
  DecisionCard,
  type DecisionOption,
  draftAnswer,
  draftSummary,
  firstDraft,
  useUndoableSend,
} from "../components/DecisionCard";
import { splitNeeds } from "../needs-you/needsModel";

/** Board A: one card for every question, confirm, decision and review in the Hub. */
const options: DecisionOption[] = [
  {
    key: "a",
    label: "Counsellors",
    description: "Who writes the notes",
    recommended: true,
    reason: "Your words.",
    sources: ["Your idea"],
  },
  { key: "b", label: "Supervisors" },
  { key: "c", label: "Trainers" },
];

describe("the shared decision card", () => {
  it("draws kind, context, question, options with one Recommended, the box and the moves", () => {
    const pass = vi.fn();
    render(
      <DecisionCard
        kind="question"
        context="Question 1 of 3"
        age="2 h"
        question="Who is affected?"
        hint="Pick one"
        options={options}
        primary={{ label: "Confirm", onConfirm: vi.fn() }}
        moves={[{ label: "Pass to…", tone: "link", onSelect: pass }, false, null]}
      />,
    );
    const card = screen.getByRole("article", { name: "Question: Who is affected?" });
    expect(within(card).getByTestId("decision-kind").textContent).toBe("Question");
    expect(card.textContent).toMatch(/Question 1 of 3/);
    expect(card.textContent).toMatch(/2 h/);
    const rec = within(card).getByRole("radio", { name: /Counsellors/ });
    expect(rec.getAttribute("aria-checked")).toBe("true");
    expect(within(rec).getByText("Recommended")).toBeTruthy();
    expect(within(rec).getByText("Your idea")).toBeTruthy();
    expect(within(card).getAllByText("Recommended")).toHaveLength(1);
    expect(within(card).getByLabelText("Something else, or correct it")).toBeTruthy();
    // Falsy moves are left out.
    fireEvent.click(within(card).getByRole("button", { name: "Pass to…" }));
    expect(pass).toHaveBeenCalled();
  });

  it("sends the picks and own words; Enter in the box confirms", () => {
    const onConfirm = vi.fn();
    render(
      <DecisionCard
        kind="question"
        question="Who is affected?"
        options={options}
        multi
        primary={{ label: d => `Confirm ${d.picked.length}`, onConfirm }}
      />,
    );
    fireEvent.click(screen.getByRole("checkbox", { name: /Trainers/ }));
    const box = screen.getByLabelText("Something else, or correct it");
    fireEvent.change(box, { target: { value: "Admins" } });
    expect(screen.getByRole("button", { name: "Confirm 2" })).toBeTruthy();
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onConfirm).toHaveBeenCalledWith({ picked: ["a", "c"], own: "Admins" });
  });

  it("waits for a choice when nothing is recommended", () => {
    render(
      <DecisionCard
        kind="decision"
        question="Accept it?"
        options={[
          { key: "y", label: "Accept" },
          { key: "n", label: "Decline" },
        ]}
        box={false}
        primary={{ label: "Confirm", ready: d => d.picked.length > 0, onConfirm: vi.fn() }}
      />,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    const confirm = screen.getByRole("button", { name: "Confirm" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Decline/ }));
    expect(confirm.disabled).toBe(false);
  });

  it("summarises and words a draft", () => {
    const d = { ...firstDraft(options, true), own: "Admins" };
    expect(d.picked).toEqual(["a"]);
    expect(draftSummary(options, d)).toBe("Counsellors · Admins");
    expect(draftAnswer(options, d)).toBe("Counsellors; Admins");
  });

  it("folds to one Answered line with Undo", () => {
    const undo = vi.fn();
    render(<AnsweredLine text="Counsellors" title="Who is affected?" onUndo={undo} />);
    const line = screen.getByTestId("decision-answered");
    expect(line.textContent).toMatch(/Answered:\s*Counsellors/);
    fireEvent.click(within(line).getByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalled();
  });

  it("holds a send for a moment; Undo cancels it, time sends it", () => {
    vi.useFakeTimers();
    try {
      const run = vi.fn(() => Promise.resolve());
      const { result } = renderHook(() => useUndoableSend(1000));
      act(() => result.current.schedule("x", run));
      expect(result.current.waiting.has("x")).toBe(true);
      act(() => result.current.undo("x"));
      act(() => vi.advanceTimersByTime(2000));
      expect(run).not.toHaveBeenCalled();
      act(() => result.current.schedule("y", run));
      act(() => vi.advanceTimersByTime(1000));
      expect(run).toHaveBeenCalledTimes(1);
      expect(result.current.waiting.has("y")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends what is held once when the tab is closed or hidden, and asks only then", () => {
    const run = vi.fn(() => Promise.resolve());
    const { result, unmount } = renderHook(() => useUndoableSend(60_000));
    const close = () => {
      const e = new Event("beforeunload", { cancelable: true });
      act(() => void window.dispatchEvent(e));
      return e.defaultPrevented;
    };
    expect(close()).toBe(false);
    act(() => result.current.schedule("x", run));
    expect(close()).toBe(true);
    expect(run).toHaveBeenCalledTimes(1);
    expect(close()).toBe(false);
    act(() => result.current.schedule("y", run));
    const hidden = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    act(() => void document.dispatchEvent(new Event("visibilitychange")));
    hidden.mockRestore();
    expect(run).toHaveBeenCalledTimes(2);
    unmount();
    expect(run).toHaveBeenCalledTimes(2);
  });
});

const update = (over: Partial<HubUpdate>): HubUpdate => ({
  id: "u",
  kind: "leading",
  ideaId: "i1",
  questionId: null,
  actorName: null,
  opportunityId: null,
  opportunityCode: "OPP-0038",
  text: "You lead OPP-0038 now.",
  unread: true,
  createdAt: "2026-12-10T08:00:00Z",
  ...over,
});

describe("Needs you's fold (board B, the toast's rule)", () => {
  it("keeps only real updates; what asks something of me is a card, not an update", () => {
    const out = splitNeeds({
      leaderDecisions: [
        {
          code: "OPP-0038",
          ideaId: "i1",
          title: "Faster notes",
          text: 'OPP-0038 "Faster notes" needs a leader. You choose it.',
          since: "2026-12-10T08:00:00Z",
        },
      ],
      updates: [
        update({ id: "news" }),
        update({
          id: "opp",
          kind: "opportunity",
          text: 'Your idea "Faster notes" is an Opportunity: OPP-0038. Choose its leader.',
        }),
        update({ id: "opp-plain", kind: "opportunity", text: "OPP-0039 is an Opportunity." }),
        update({ id: "pass", kind: "passed_to_you", questionId: "q1" }),
        update({ id: "back", kind: "sent_back", questionId: "q2" }),
        update({ id: "remind", kind: "reminder" }),
        update({ id: "cl", kind: "choose_leader" }),
      ],
    });
    expect(out.decisions.map(d => d.opportunityCode)).toEqual(["OPP-0038"]);
    expect(out.updates.map(u => u.id)).toEqual(["news", "opp-plain"]);
    expect(out.folded.map(u => u.id)).toEqual(["opp", "pass", "back", "remind", "cl"]);
  });

  it("an older ally-be with no list: its choose_leader updates are the decisions", () => {
    const out = splitNeeds({
      updates: [update({ id: "cl", kind: "choose_leader" }), update({ id: "news" })],
    });
    expect(out.decisions.map(d => d.id)).toEqual(["cl"]);
    expect(out.updates.map(u => u.id)).toEqual(["news"]);
  });
});
