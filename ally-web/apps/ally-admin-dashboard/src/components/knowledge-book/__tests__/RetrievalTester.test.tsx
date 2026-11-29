import React from "react";

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { book, rejects } from "./apiMock";
import { BOT } from "./fixtures";

vi.mock("@api", async () => (await import("./apiMock")).apiMock());

const { RetrievalTester, decisionLine } = await import("../RetrievalTester");

const hit = (over: Record<string, unknown> = {}) => ({
  chunkId: "c1",
  chapterId: "ch1",
  chapterTitle: "Fees",
  documentId: "doc",
  documentTitle: "Price list",
  text: "Fees are 250 rupees a session.",
  similarity: 0.612,
  tokenCount: 20,
  rank: 1,
  strongEnough: true,
  cited: true,
  ...over,
});

const result = (over: Record<string, unknown> = {}) => ({
  question: "How much?",
  decision: "answers",
  reason: "above_threshold",
  topSimilarity: 0.612,
  thresholds: {
    minSimilarity: 0.35,
    declineSimilarity: 0.42,
    similarityBand: 0.08,
    maxPassages: 8,
  },
  answerMode: "documents_only",
  meaning: "on",
  hits: [
    hit(),
    hit({
      chunkId: "c2",
      rank: 2,
      similarity: 0.39,
      strongEnough: false,
      cited: false,
      chapterTitle: null,
      text: "We are a helpline.",
    }),
  ],
  ...over,
});

const ask = async (question: string) => {
  fireEvent.change(screen.getByLabelText("A question someone might ask"), {
    target: { value: question },
  });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Try it" }));
  });
};

describe("RetrievalTester (K8, book plan P8)", () => {
  beforeEach(() => book.reset());

  it("is folded away until asked for, with help for what it does", () => {
    render(<RetrievalTester botId={BOT} chapters={[]} sources={[]} canEdit />);
    expect(screen.queryByLabelText("A question someone might ask")).toBeNull();
    expect(screen.getByRole("button", { name: "Try a question" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    // Its help button has a name of its own, so the toggle's name is unique.
    expect(screen.getAllByRole("button", { name: "Try a question" })).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Try a question" }));
    expect(screen.getByRole("region", { name: "Question tester" })).toBeTruthy();
  });

  it("ranks the passages with chapter and score, marks the ones it would use, and says it would answer", async () => {
    book.answers.try = result();
    render(<RetrievalTester botId={BOT} chapters={[]} sources={[]} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Try a question" }));
    await ask("How much?");
    expect(book.calls).toContainEqual({ name: "try", arg: { id: BOT, question: "How much?" } });
    expect(screen.getByTestId("tester-decision")).toHaveTextContent(
      "It would answer from the passages marked “Would be used”.",
    );
    const rows = within(screen.getByTestId("tester-result")).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("#1");
    expect(rows[0]).toHaveTextContent("Score 0.61");
    expect(rows[0]).toHaveTextContent("Would be used");
    expect(rows[0]).toHaveTextContent("In Fees");
    expect(rows[1]).toHaveTextContent("Too far to answer from");
    expect(rows[1]).toHaveTextContent("Not in a chapter");
    expect(within(rows[1]).queryByText("Would be used")).toBeNull();
    // A result opens to edit like any passage.
    expect(within(rows[0]).getByRole("button", { name: /^Edit/ })).toBeTruthy();
  });

  it("says why it would decline, in scores", () => {
    expect(
      decisionLine(
        result({ decision: "declines", reason: "below_threshold", topSimilarity: 0.38 }) as never,
      ),
    ).toBe("It would say it doesn’t know: the closest passage scores 0.38, under 0.42.");
    expect(decisionLine(result({ reason: "meaning_paused" }) as never)).toMatch(/no credits/);
  });

  it("offers no editing to someone who can only read, and says so when it fails", async () => {
    book.answers.try = result();
    const { unmount } = render(
      <RetrievalTester botId={BOT} chapters={[]} sources={[]} canEdit={false} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Try a question" }));
    await ask("How much?");
    expect(screen.queryByRole("button", { name: /^Edit/ })).toBeNull();
    unmount();

    book.answers.try = rejects({ status: 500 });
    render(<RetrievalTester botId={BOT} chapters={[]} sources={[]} canEdit />);
    fireEvent.click(screen.getByRole("button", { name: "Try a question" }));
    await ask("How much?");
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t try that question.");
  });
});
