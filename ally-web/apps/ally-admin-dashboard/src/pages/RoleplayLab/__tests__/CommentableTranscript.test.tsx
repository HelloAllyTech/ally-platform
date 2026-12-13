import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockAddComment = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAddRoleplayLabCommentMutation: () => [mockAddComment, { isLoading: false }],
}));

import { CommentableTranscript } from "../CommentableTranscript";

const lines = [
  {
    seq: 1,
    t: 1,
    speaker: "player" as const,
    text: "Hi Priya, what brings you in?",
    interrupted: false,
  },
  {
    seq: 2,
    t: 4,
    speaker: "character" as const,
    text: "I guess... exams. I can't sleep.",
    interrupted: false,
  },
];

const saved = {
  id: "c1",
  runId: "r12",
  startSeq: 2,
  startOffset: 11,
  endSeq: 2,
  endOffset: 16,
  quote: "exams",
  speaker: "character" as const,
  body: "Good: she names it",
  createdAt: "2026-12-01T10:12:00.000Z",
  by: { id: 7, name: "Asha" },
};

const lineText = (seq: number) =>
  document.querySelector(`[data-line-text="${seq}"]`) as HTMLElement;

/** Select from `start` characters into line `from` to `end` into line `to`, as a mouse drag would. */
const select = (from: number, start: number, to: number, end: number) => {
  const range = document.createRange();
  range.setStart(lineText(from).firstChild as Text, start);
  range.setEnd(lineText(to).firstChild as Text, end);
  const selection = window.getSelection() as Selection;
  selection.removeAllRanges();
  selection.addRange(range);
  fireEvent.mouseUp(lineText(to));
};

describe("CommentableTranscript", () => {
  beforeEach(() => {
    mockAddComment.mockReset();
    window.getSelection()?.removeAllRanges();
  });

  it("shows the conversation, the hint, and each comment under its words", () => {
    render(
      <CommentableTranscript
        runRef="LAB-001-R12"
        lines={lines}
        comments={[saved]}
        youLabel="Player"
      />,
    );
    expect(
      screen.getByText("1 comment · Select any words to comment on them."),
    ).toBeInTheDocument();
    expect(screen.getByText("Player")).toBeInTheDocument();
    expect(screen.getByText("exams", { selector: "mark" })).toBeInTheDocument();
    const card = screen.getByRole("listitem", { name: "On “exams”" });
    expect(within(card).getByText("Good: she names it")).toBeInTheDocument();
    expect(within(card).getByText(/^Asha · /)).toBeInTheDocument();
    // The highlighted line still reads as one piece of text.
    expect(lineText(2).textContent).toBe(lines[1].text);
  });

  it("comments on selected words: select, press Comment, write, save", async () => {
    mockAddComment.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          ...saved,
          id: "c2",
          startSeq: 1,
          startOffset: 10,
          endOffset: 29,
          endSeq: 1,
          quote: "what brings you in?",
          speaker: "player",
          body: "Open question, nice",
        }),
    });
    render(
      <CommentableTranscript runRef="LAB-001-R12" lines={lines} comments={[]} youLabel="You" />,
    );
    expect(screen.getByText("Select any words to comment on them.")).toBeInTheDocument();

    // A trailing space in the selection is left out.
    select(1, 9, 1, 29);
    await userEvent.click(
      await screen.findByRole("button", { name: "Comment on the selected words" }),
    );
    const box = screen.getByRole("form", { name: "Your comment" });
    expect(within(box).getByText("On “what brings you in?”")).toBeInTheDocument();
    expect(screen.getByText("what brings you in?", { selector: "mark" })).toBeInTheDocument();

    await userEvent.type(
      within(box).getByRole("textbox", { name: "Your comment" }),
      "Open question, nice",
    );
    await userEvent.click(within(box).getByRole("button", { name: "Comment" }));

    expect(mockAddComment).toHaveBeenCalledWith({
      ref: "LAB-001-R12",
      startSeq: 1,
      startOffset: 10,
      endSeq: 1,
      endOffset: 29,
      body: "Open question, nice",
    });
    await waitFor(() =>
      expect(screen.queryByRole("form", { name: "Your comment" })).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Open question, nice")).toBeInTheDocument();
    expect(
      screen.getByText("1 comment · Select any words to comment on them."),
    ).toBeInTheDocument();
  });

  it("saves with Ctrl+Enter, asks for words first, and says when saving failed", async () => {
    mockAddComment.mockReturnValue({ unwrap: () => Promise.reject(new Error("500")) });
    render(
      <CommentableTranscript runRef="LAB-001-R12" lines={lines} comments={[]} youLabel="You" />,
    );
    select(1, 0, 2, 7);
    await userEvent.click(
      await screen.findByRole("button", { name: "Comment on the selected words" }),
    );
    const input = screen.getByRole("textbox", { name: "Your comment" });

    await userEvent.type(input, "{Control>}{Enter}{/Control}");
    expect(screen.getByText("Write a comment first.")).toBeInTheDocument();
    expect(mockAddComment).not.toHaveBeenCalled();

    await userEvent.type(input, "Too quick{Control>}{Enter}{/Control}");
    expect(mockAddComment).toHaveBeenCalledWith(
      expect.objectContaining({ startSeq: 1, startOffset: 0, endSeq: 2, endOffset: 7 }),
    );
    expect(await screen.findByText("Your comment wasn't saved. Try again.")).toBeInTheDocument();
  });

  it("cancels with Esc", async () => {
    render(
      <CommentableTranscript runRef="LAB-001-R12" lines={lines} comments={[]} youLabel="You" />,
    );
    select(2, 18, 2, 31);
    await userEvent.click(
      await screen.findByRole("button", { name: "Comment on the selected words" }),
    );
    await userEvent.type(screen.getByRole("textbox", { name: "Your comment" }), "{Escape}");
    expect(screen.queryByRole("form", { name: "Your comment" })).not.toBeInTheDocument();
    expect(screen.queryByText("I can't sleep", { selector: "mark" })).not.toBeInTheDocument();
  });

  it("offers nothing for a selection of blanks or outside the conversation", async () => {
    render(
      <>
        <p>Elsewhere on the page</p>
        <CommentableTranscript runRef="LAB-001-R12" lines={lines} comments={[]} youLabel="You" />
      </>,
    );
    const settle = () => new Promise(resolve => setTimeout(resolve, 0));
    select(2, 10, 2, 11);
    await settle();
    expect(
      screen.queryByRole("button", { name: "Comment on the selected words" }),
    ).not.toBeInTheDocument();
    const outside = document.createRange();
    outside.selectNodeContents(screen.getByText("Elsewhere on the page"));
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(outside);
    fireEvent.mouseUp(document.body);
    await settle();
    expect(
      screen.queryByRole("button", { name: "Comment on the selected words" }),
    ).not.toBeInTheDocument();
  });
});
