import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

const h = vi.hoisted(() => ({
  status: null as unknown,
  write: vi.fn(),
  test: vi.fn(),
  passage: vi.fn(),
  unwrapping: (fn: (arg: unknown) => unknown) => () => [
    (arg: unknown) => ({ unwrap: () => Promise.resolve(fn(arg)) }),
    { isLoading: false, isFetching: false },
  ],
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetFirstWinStatusQuery: () => ({ data: h.status }),
  useWriteFirstWinQuestionsMutation: h.unwrapping(arg => h.write(arg)),
  useTestBotDraftMutation: h.unwrapping(arg => h.test(arg)),
  useLazyGetCopilotPassageQuery: h.unwrapping(arg => h.passage(arg)),
}));

// eslint-disable-next-line import/first
import { FirstWinCard, INTERVIEW_COPY as IV } from "..";

const F = IV.firstWin;
void en;

beforeEach(() => {
  h.write.mockReset();
  h.test.mockReset();
  h.passage.mockReset();
  h.status = {
    source: { id: "d1", title: "volunteer guide", status: "processing" },
    progress: { ready: 12, total: 40 },
    questions: [],
  };
});

const renderCard = (onWrong = vi.fn()) => {
  render(<FirstWinCard chatbotId="b1" draftId="dr1" onWrong={onWrong} onSkip={vi.fn()} />);
  return { onWrong };
};

describe("FirstWinCard (story B10)", () => {
  it("names the source, says it costs a little credit, and how much is read", () => {
    renderCard();
    expect(screen.getByText(F.card("volunteer guide"))).toBeInTheDocument();
    expect(screen.getByText(F.cost)).toBeInTheDocument();
    expect(screen.getByText(F.stillReading(12, 40))).toBeInTheDocument();
  });

  it("counts passages, not pages (FX21 TA-15: a 3-page PDF said 0 of 9 pages)", () => {
    renderCard();
    expect(screen.getByText(/Still reading: 12 of 40 passages\./)).toBeInTheDocument();
    expect(screen.queryByText(/of 40 pages/)).toBeNull();
  });

  it("nothing ready yet: it waits, and offers no questions", () => {
    h.status = { ...(h.status as object), progress: { ready: 0, total: 40 } };
    renderCard();
    expect(screen.getByText(F.waiting)).toBeInTheDocument();
    expect(screen.queryByText(F.getQuestions)).toBeNull();
  });

  it("a question shows the real answer with the passage it came from", async () => {
    h.write.mockReturnValue({
      ...(h.status as object),
      questions: [{ question: "When are shifts?", passageId: "c1" }],
    });
    h.test.mockReturnValue({
      reply: "Shifts run 6 to 10 pm.",
      citations: [{ chunk_id: "c1", document_title: "volunteer guide" }],
    });
    h.passage.mockReturnValue({
      passage: {
        id: "c1",
        sourceId: "d1",
        sourceTitle: "volunteer guide",
        section: "Shifts",
        text: "Evening shifts run from 6 to 10 pm.",
      },
    });
    const { onWrong } = renderCard();
    fireEvent.click(screen.getByTestId("first-win-get"));
    fireEvent.click(await screen.findByRole("button", { name: "When are shifts?" }));
    expect(await screen.findByText("Shifts run 6 to 10 pm.")).toBeInTheDocument();
    expect(screen.getByTestId("first-win-passage")).toHaveTextContent(
      "Evening shifts run from 6 to 10 pm.",
    );
    expect(h.test).toHaveBeenCalledWith({ id: "dr1", message: "When are shifts?" });
    fireEvent.click(screen.getByRole("button", { name: F.wrong }));
    expect(onWrong).toHaveBeenCalledWith(expect.stringContaining("When are shifts?"));
  });

  it("no questions could be written: the author can still ask their own", async () => {
    h.write.mockReturnValue({ ...(h.status as object), questions: [] });
    renderCard();
    fireEvent.click(screen.getByTestId("first-win-get"));
    expect(await screen.findByText(F.none)).toBeInTheDocument();
    expect(screen.getByLabelText(F.ownLabel)).toBeInTheDocument();
  });
});
