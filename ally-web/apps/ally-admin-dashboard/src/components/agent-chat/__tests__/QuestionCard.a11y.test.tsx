/**
 * The five QuestionCard fixes the accessibility spike required before the interview (P5) builds on
 * the card (plans/assistant-book/accessibility-spike.md Q1–Q5), and the ones folded in with them
 * (Q6, Q7, Q9, Q10). Seeded from the spike's probe, which asserted the gaps; these assert the fixes.
 */
import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import type { AgentChatMessage, CourseCopilotQuestionEvent } from "@types";

import { AgentAnnouncer, announcementFor } from "../AgentAnnouncer";
import { QuestionCard } from "../QuestionCard";

const strings = en.agentChat.question;

const single = (
  overrides: Partial<CourseCopilotQuestionEvent> = {},
): CourseCopilotQuestionEvent => ({
  id: "q1",
  prompt: "Who is this assistant for?",
  kind: "singleSelect",
  options: [
    { id: "o1", label: "Young people", description: "Ages 13 to 24" },
    { id: "o2", label: "Adults", description: "18 and over", recommended: true },
  ],
  allowCustom: true,
  allowNone: false,
  rationale: "It decides the safety setting.",
  ...overrides,
});

describe("QuestionCard accessibility (spike Q1–Q10)", () => {
  it("Q1: the options are a group named by the question; an option's name is its label", () => {
    render(<QuestionCard question={single()} onAnswer={vi.fn()} />);
    const group = screen.getByRole("group", { name: "Who is this assistant for?" });
    expect(group).toBeInTheDocument();
    // Name: label plus "Recommended"; the description is the description, not the name.
    const adults = screen.getByRole("button", { name: `Adults ${strings.recommended}` });
    expect(adults).toHaveAccessibleDescription("18 and over");
    expect(screen.getByRole("button", { name: "Young people" })).toHaveAccessibleDescription(
      "Ages 13 to 24",
    );
  });

  it("Q2: after answering, focus lands on the locked summary, not <body>", async () => {
    render(<QuestionCard question={single()} onAnswer={vi.fn()} />);
    const adults = screen.getByRole("button", { name: `Adults ${strings.recommended}` });
    adults.focus();
    fireEvent.click(adults);
    await waitFor(() => expect(document.activeElement?.textContent).toBe("Adults"));
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveAttribute("tabindex", "-1");
  });

  it("Q3: a finished question is announced once, with its position; streaming says nothing", () => {
    const rows: AgentChatMessage[] = [
      { id: "a1", role: "assistant", content: "", question: single() },
    ];
    const prefix = () => "Question 3 of 5: ";
    expect(announcementFor(rows, prefix)?.text).toBe("Question 3 of 5: Who is this assistant for?");
    expect(
      announcementFor([{ id: "a2", role: "assistant", content: "Hel", isStreaming: true }]),
    ).toBeNull();

    const { rerender } = render(<AgentAnnouncer announcement={null} />);
    const region = screen.getByTestId("agent-announcer");
    expect(region).toHaveAttribute("aria-live", "polite");
    rerender(<AgentAnnouncer announcement={{ key: "a1:q", text: "Question 3 of 5: Who?" }} />);
    expect(region).toHaveTextContent("Question 3 of 5: Who?");
    // The same key again is not news.
    rerender(<AgentAnnouncer announcement={{ key: "a1:q", text: "changed text" }} />);
    expect(region).toHaveTextContent("Question 3 of 5: Who?");
  });

  it("Q3: a resumed thread's last row is history, not read on first render", () => {
    render(<AgentAnnouncer announcement={{ key: "old", text: "Earlier question" }} />);
    expect(screen.getByTestId("agent-announcer")).toHaveTextContent("");
  });

  it("Q4: free text is named by the question, with the Enter hint as its description", () => {
    render(
      <QuestionCard
        question={single({ kind: "freeText", options: [], prompt: "What should we call it?" })}
        onAnswer={vi.fn()}
      />,
    );
    const box = screen.getByRole("textbox", { name: "What should we call it?" });
    expect(box).toHaveAccessibleDescription(strings.enterHint);
  });

  it("Q5: no focus is taken by default (pane mode); focusOnMount focuses the prompt", () => {
    const outside = document.createElement("input");
    document.body.appendChild(outside);
    outside.focus();
    const { unmount } = render(<QuestionCard question={single()} onAnswer={vi.fn()} />);
    expect(document.activeElement).toBe(outside);
    unmount();

    render(<QuestionCard question={single()} onAnswer={vi.fn()} focusOnMount />);
    expect(document.activeElement?.textContent).toBe("Who is this assistant for?");
    outside.remove();
  });

  it("Q6: a refused send says so and puts focus back on the chosen option", async () => {
    const onAnswer = vi.fn().mockResolvedValue(false);
    render(<QuestionCard question={single()} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Young people" }));
    // Carbon's custom-answer input carries its own (empty) alert region; ours has the words.
    expect(await screen.findByText(strings.notSent)).toHaveAttribute("role", "alert");
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Young people" })),
    );
  });

  it("Q7: while a reply streams, options stay in the tab order with the reason", () => {
    const onAnswer = vi.fn();
    render(<QuestionCard question={single()} onAnswer={onAnswer} disabled />);
    const option = screen.getByRole("button", { name: "Young people" });
    expect(option).not.toBeDisabled();
    expect(option).toHaveAttribute("aria-disabled", "true");
    expect(option).toHaveAccessibleDescription(`Ages 13 to 24 ${strings.waitingForReply}`);
    act(() => option.click());
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it("Q9: the multi-select count is announced", () => {
    render(
      <QuestionCard
        question={single({ kind: "multiSelect", allowCustom: false })}
        onAnswer={vi.fn()}
      />,
    );
    expect(screen.getByText(strings.selectedCountLabel(0))).toHaveAttribute("aria-live", "polite");
  });
});
