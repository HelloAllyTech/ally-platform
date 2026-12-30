import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { StrategyQuestionView } from "@types";

import { questionOf } from "../../../ProductStrategy/__tests__/fixtures";
import { StrategyQuestionCard } from "../components/StrategyQuestionCard";
import { copy } from "../../../ProductStrategy/copy";

const q = copy.questions;

const renderCard = (
  question: StrategyQuestionView,
  props: { sending?: boolean; error?: string } = {},
) => {
  const onAnswer = vi.fn();
  const onOpenEvidence = vi.fn();
  render(
    <StrategyQuestionCard
      question={question}
      onAnswer={onAnswer}
      onOpenEvidence={onOpenEvidence}
      {...props}
    />,
  );
  return { onAnswer, onOpenEvidence, card: screen.getByRole("article") };
};

const submit = () => fireEvent.click(screen.getByRole("button", { name: q.submit }));

describe("StrategyQuestionCard", () => {
  it("says why it asks, what it affects and its evidence, and opens evidence", () => {
    const { onOpenEvidence } = renderCard(questionOf());
    expect(screen.getByText(questionOf().why)).toBeInTheDocument();
    expect(screen.getByText(`${q.why}:`, { exact: false })).toBeInTheDocument();
    expect(screen.getAllByText("Where to play").length).toBeGreaterThan(0);
    fireEvent.click(
      screen.getByRole("button", { name: copy.evidence.open("Practice hours by partner") }),
    );
    expect(onOpenEvidence).toHaveBeenCalledWith("e1");
    // Option-level evidence too, labelled from the card's evidence or by position.
    fireEvent.click(screen.getByRole("button", { name: copy.evidence.open("Source 1") }));
    expect(onOpenEvidence).toHaveBeenCalledWith("e2");
  });

  it("pick one: refuses an empty submit on the card, then sends the picked option", () => {
    const { onAnswer } = renderCard(questionOf());
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent(q.errors.pickOne);
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: /Universities/ }));
    expect(screen.queryByRole("alert")).toBeNull();
    submit();
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { optionId: "b" } });
  });

  it("picks with keys 1–N while the card has focus", () => {
    const { onAnswer, card } = renderCard(questionOf());
    fireEvent.keyDown(card, { key: "3" });
    expect(screen.getByRole("radio", { name: /Both at once/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    fireEvent.keyDown(card, { key: "9" }); // no ninth option: nothing changes
    submit();
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { optionId: "c" } });
  });

  it("marks the contrarian option", () => {
    renderCard(questionOf());
    const option = screen.getByRole("radio", { name: /Both at once/ });
    expect(within(option).getByText(q.contrarian)).toBeInTheDocument();
  });

  it("yes/no sends the option id", () => {
    const { onAnswer } = renderCard(
      questionOf({
        format: "yes_no",
        options: [
          { id: "yes", label: "Yes", consequence: "We keep both." },
          { id: "no", label: "No", consequence: "We drop one." },
        ],
      }),
    );
    fireEvent.click(screen.getByRole("radio", { name: /^2 No/ }));
    submit();
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { optionId: "no" } });
  });

  it("this-or-that sends the pick with how sure (0–1)", () => {
    const { onAnswer } = renderCard(
      questionOf({ format: "this_vs_that", options: questionOf().options.slice(0, 2) }),
    );
    expect(screen.getByText(q.howSure)).toBeInTheDocument();
    expect(screen.getByText(q.howSureValue(50))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Helplines/ }));
    submit();
    expect(onAnswer).toHaveBeenCalledWith({
      kind: "answer",
      choice: { optionId: "a" },
      confidence: 0.5,
    });
  });

  it("pick several: checkboxes, keys toggle, and no more than maxPicks", () => {
    const { onAnswer, card } = renderCard(
      questionOf({ format: "pick_several", formatConfig: { maxPicks: 2 } }),
    );
    expect(screen.getByText(q.pickHint(2))).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Universities/ }));
    fireEvent.keyDown(card, { key: "1" });
    // Two picked: the third is out of reach until one is unpicked.
    expect(screen.getByRole("checkbox", { name: /Both at once/ })).toBeDisabled();
    submit();
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { optionIds: ["b", "a"] } });
  });

  it("rank: reorders with up and down and sends every option in order", () => {
    const { onAnswer } = renderCard(questionOf({ format: "rank" }));
    expect(screen.getByRole("button", { name: q.moveUp("Helplines") })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: q.moveUp("Both at once") }));
    fireEvent.click(screen.getByRole("button", { name: q.moveUp("Both at once") }));
    fireEvent.click(screen.getByRole("button", { name: q.moveDown("Helplines") }));
    submit();
    expect(onAnswer).toHaveBeenCalledWith({
      kind: "answer",
      choice: { order: ["c", "b", "a"] },
    });
  });

  it("scale: the points of a short scale, with its end labels, and a key per point", () => {
    const { onAnswer, card } = renderCard(
      questionOf({
        format: "scale",
        options: [],
        formatConfig: { min: 1, max: 5, minLabel: "Not at all", maxLabel: "Completely" },
      }),
    );
    expect(screen.getByText("Not at all")).toBeInTheDocument();
    expect(screen.getByText("Completely")).toBeInTheDocument();
    submit();
    expect(screen.getByRole("alert")).toHaveTextContent(q.errors.scale);
    fireEvent.keyDown(card, { key: "4" });
    expect(screen.getByRole("radio", { name: "4" })).toHaveAttribute("aria-checked", "true");
    submit();
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { value: 4 } });
  });

  it("allocate: shows a live total and sends only when the points make 100", () => {
    const { onAnswer } = renderCard(questionOf({ format: "allocate" }));
    const points = (label: string) => screen.getByLabelText(q.allocatePoints(label));
    fireEvent.change(points("Helplines"), { target: { value: "60" } });
    fireEvent.change(points("Universities"), { target: { value: "30" } });
    expect(screen.getByText(`${q.allocateTotal(90)} · ${q.allocateLeft(10)}`)).toBeInTheDocument();
    submit();
    expect(screen.getByText(q.errors.allocate)).toBeInTheDocument();
    expect(onAnswer).not.toHaveBeenCalled();
    // Typing a digit in a box is typing, not choosing an option.
    fireEvent.change(points("Both at once"), { target: { value: "10" } });
    expect(screen.getByText(`${q.allocateTotal(100)} · ${q.allocateLeft(0)}`)).toBeInTheDocument();
    submit();
    expect(onAnswer).toHaveBeenCalledWith({
      kind: "answer",
      choice: { allocation: { a: 60, b: 30, c: 10 } },
    });
  });

  it("Something else sends free text only", () => {
    const { onAnswer } = renderCard(questionOf());
    fireEvent.click(screen.getByRole("button", { name: q.somethingElse }));
    fireEvent.click(screen.getByRole("button", { name: q.sendAnswer }));
    expect(screen.getByText(q.somethingElseEmpty)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(q.somethingElseLabel), {
      target: { value: "  Clinics first.  " },
    });
    fireEvent.click(screen.getByRole("button", { name: q.sendAnswer }));
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", freeText: "Clinics first." });
  });

  it("Not sure and Skip send their kinds", () => {
    const { onAnswer } = renderCard(questionOf());
    fireEvent.click(screen.getByRole("button", { name: q.notSure }));
    fireEvent.click(screen.getByRole("button", { name: q.skip }));
    expect(onAnswer).toHaveBeenNthCalledWith(1, { kind: "not_sure" });
    expect(onAnswer).toHaveBeenNthCalledWith(2, { kind: "skip" });
  });

  it("an unknown format is drawn as pick one", () => {
    const { onAnswer } = renderCard(questionOf({ format: "spectrum_map" }));
    fireEvent.click(screen.getByRole("radio", { name: /Helplines/ }));
    submit();
    expect(onAnswer).toHaveBeenCalledWith({ kind: "answer", choice: { optionId: "a" } });
  });

  it("while saving, everything is disabled and keys do nothing; a refusal shows on the card", () => {
    const { onAnswer, card } = renderCard(questionOf(), {
      sending: true,
      error: "That option is not on this card.",
    });
    expect(screen.getByRole("button", { name: q.submit })).toBeDisabled();
    expect(screen.getByRole("button", { name: q.skip })).toBeDisabled();
    expect(screen.getByText(q.sending)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("That option is not on this card.");
    fireEvent.keyDown(card, { key: "1" });
    expect(screen.getByRole("radio", { name: /Helplines/ })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(onAnswer).not.toHaveBeenCalled();
  });
});
