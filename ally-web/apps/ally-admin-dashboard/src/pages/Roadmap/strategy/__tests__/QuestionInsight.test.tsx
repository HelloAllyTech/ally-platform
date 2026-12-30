import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { StrategyQuestionInsight, StrategyQuestionView } from "@types";

import { questionOf } from "../../../ProductStrategy/__tests__/fixtures";
import { StrategyQuestionCard } from "../components/StrategyQuestionCard";
import { copy } from "../../../ProductStrategy/copy";

const t = copy.questions.insight;

const general: StrategyQuestionInsight = {
  kind: "product",
  takeaway: "A wedge is the narrow first use that earns the right to the wider product.",
  detail: "Products that try to serve everyone at launch often serve no one well.",
  concept: "Wedge strategy",
  evidence: [],
};

const renderCard = (question: StrategyQuestionView, sending = false) => {
  const onOpenEvidence = vi.fn();
  const onAnswer = vi.fn();
  render(
    <StrategyQuestionCard
      question={question}
      onAnswer={onAnswer}
      onOpenEvidence={onOpenEvidence}
      sending={sending}
    />,
  );
  return { onOpenEvidence, onAnswer };
};

const insightRegion = () => screen.getByRole("region", { name: t.heading });

describe("A card's insight", () => {
  it("shows the takeaway, its kind and the idea's name on every card that has one", () => {
    renderCard(questionOf({ insight: general }));
    const region = insightRegion();
    expect(within(region).getByText(general.takeaway)).toBeInTheDocument();
    expect(within(region).getByText(t.kind.product)).toBeInTheDocument();
    expect(within(region).getByText("Wedge strategy")).toBeInTheDocument();
    // The detail waits until asked for, so the card stays quick to answer.
    expect(within(region).queryByText(general.detail)).toBeNull();
  });

  it("opens the detail on request and says when it is general knowledge", () => {
    renderCard(questionOf({ insight: general }));
    const more = screen.getByRole("button", { name: t.more });
    expect(more).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(more);
    expect(screen.getByRole("button", { name: t.less })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText(general.detail)).toBeInTheDocument();
    expect(screen.getByText(t.general)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.less }));
    expect(screen.queryByText(general.detail)).toBeNull();
  });

  it("links an insight about Ally to its sources", () => {
    const { onOpenEvidence } = renderCard(
      questionOf({
        insight: {
          kind: "users",
          takeaway: "Most practice happens on weekday evenings.",
          detail: "",
          concept: null,
          evidence: [{ id: "e9", sourceType: "analytics", label: "Practice by hour" }],
        },
      }),
    );
    expect(within(insightRegion()).getByText(t.kind.users)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: t.more }));
    expect(screen.queryByText(t.general)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: copy.evidence.open("Practice by hour") }));
    expect(onOpenEvidence).toHaveBeenCalledWith("e9");
  });

  it("still shows an insight whose kind this screen doesn't know yet", () => {
    renderCard(questionOf({ insight: { ...general, kind: "something_new" } }));
    expect(within(insightRegion()).getByText(general.takeaway)).toBeInTheDocument();
  });

  it("leaves out the block on cards without an insight", () => {
    renderCard(questionOf({ insight: null }));
    expect(screen.queryByRole("region", { name: t.heading })).toBeNull();
    renderCard(questionOf());
    expect(screen.queryByText(t.heading)).toBeNull();
  });

  it("doesn't take over the card's number keys", () => {
    const { onAnswer } = renderCard(questionOf({ insight: general }));
    const more = screen.getByRole("button", { name: t.more });
    more.focus();
    fireEvent.keyDown(more, { key: "2" });
    fireEvent.click(screen.getByRole("button", { name: copy.questions.submit }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { optionId: "b" } });
  });
});
