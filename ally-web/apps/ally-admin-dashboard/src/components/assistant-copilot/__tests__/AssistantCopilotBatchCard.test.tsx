import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";

const h = vi.hoisted(() => ({
  thread: null as unknown,
  undo: vi.fn(),
  undoOperation: vi.fn(),
  confirm: vi.fn(),
  beforeAfter: vi.fn(),
  unwrapping: (fn: (arg: unknown) => unknown) => () => [
    (arg: unknown) => ({ unwrap: () => Promise.resolve(fn(arg)) }),
    { isLoading: false, isFetching: false },
  ],
}));

vi.mock("react-markdown", () => ({
  default: ({ children }: { children: string }) => <div>{children}</div>,
}));
vi.mock("remark-gfm", () => ({ default: () => undefined }));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetAssistantCopilotCheckQuery: () => ({ data: undefined }),
  useSetAssistantCopilotReadingMutation: () => [vi.fn(), { isLoading: false }],
  useAddAssistantCopilotReviewNoticeMutation: () => [vi.fn(), { isLoading: false }],
  useGetAssistantCopilotThreadQuery: () => ({
    data: h.thread,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useUndoAssistantChangeMutation: h.unwrapping(arg => h.undo(arg)),
  useUndoAssistantKnowledgeOperationMutation: h.unwrapping(arg => h.undoOperation(arg)),
  useAnswerAssistantCopilotConfirmationMutation: h.unwrapping(arg => h.confirm(arg)),
  useLazyGetAssistantCopilotCatchUpQuery: h.unwrapping(() => ({ lines: [] })),
  useGetAssistantCopilotBeforeAfterQuery: (arg: unknown, opts: unknown) => h.beforeAfter(arg, opts),
}));

// eslint-disable-next-line import/first
import { AssistantCopilotPanel } from "../AssistantCopilotPanel";

const S = en.assistantCopilot;

const parts = [
  { field: "purposeNote", label: "What it is for", before: null, after: "Answers patients" },
  { field: "introduction", label: "Greeting", before: "Hi!", after: "Hello, I am Saathi." },
];

const withCard = (card: Record<string, unknown>) => ({
  sessionId: "s1",
  chatbotId: "b1",
  enabled: true,
  readOnly: false,
  isAuthor: true,
  costLocked: false,
  firstVisit: false,
  lastVisitAt: null,
  messages: [
    {
      id: "r1",
      seq: 1,
      role: "assistant",
      content: "Here is a first draft.",
      author: null,
      createdBy: 1,
      at: "2026-12-09T00:00:00Z",
      deleted: false,
      streaming: false,
      questions: [],
      confirmations: [card],
      tryIts: [],
      openSteps: [],
      changes: [],
      receipt: null,
      error: null,
    },
  ],
});

const batchCard = {
  id: "c1",
  field: "batch",
  label: "First draft",
  before: null,
  after: null,
  reason: null,
  live: false,
  parts,
};

const renderPanel = () => {
  const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
  return render(
    <Provider store={store}>
      <AssistantCopilotPanel chatbotId="b1" />
    </Provider>,
  );
};

describe("the copilot's batch card (Good Bots phase 2)", () => {
  beforeEach(() => {
    h.confirm.mockReset();
    h.undoOperation.mockReset();
    h.beforeAfter.mockReset();
    h.beforeAfter.mockReturnValue({ data: undefined });
  });

  it("lists every setting on the card with what it becomes, and approves them together", async () => {
    h.thread = withCard(batchCard);
    h.confirm.mockReturnValue({
      accepted: true,
      change: {
        eventId: "e1",
        operationId: "op1",
        area: "setting",
        field: "batch",
        label: "First draft",
        before: null,
        after: null,
        parts,
        staged: false,
        costNote: null,
        tryIt: true,
        summary: "First draft: 2 changes",
      },
    });
    renderPanel();
    const card = screen.getByRole("group", { name: S.confirm.batchHeading("First draft", 2) });
    const list = within(card).getByTestId("copilot-batch-parts");
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText("Hello, I am Saathi.")).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: S.confirm.confirm }));
    await waitFor(() =>
      expect(h.confirm).toHaveBeenCalledWith({
        chatbotId: "b1",
        confirmationId: "c1",
        accept: true,
      }),
    );
    await waitFor(() => expect(screen.getByText(S.confirm.confirmed)).toBeInTheDocument());
  });

  it("says why the whole card was refused and keeps it open", async () => {
    h.thread = withCard(batchCard);
    h.confirm.mockImplementation(() => {
      throw {
        status: 422,
        data: {
          errorCode: "batch_part_refused",
          message: "Nothing was changed. Greeting: Only an Author can change that.",
        },
      };
    });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: S.confirm.confirm }));
    expect(
      await screen.findByText("Nothing was changed. Greeting: Only an Author can change that."),
    ).toBeInTheDocument();
    expect(screen.queryByText(S.confirm.confirmed)).toBeNull();
  });
});
