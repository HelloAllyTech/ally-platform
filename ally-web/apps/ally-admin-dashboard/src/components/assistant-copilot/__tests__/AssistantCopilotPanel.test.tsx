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
  catchUp: vi.fn(),
  beforeAfter: vi.fn(),
  // An RTK mutation / lazy query hook whose trigger resolves `fn(arg)`.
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
  useGetAssistantCopilotThreadQuery: () => ({
    data: h.thread,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useUndoAssistantChangeMutation: h.unwrapping(arg => h.undo(arg)),
  useUndoAssistantKnowledgeOperationMutation: h.unwrapping(arg => h.undoOperation(arg)),
  useAnswerAssistantCopilotConfirmationMutation: h.unwrapping(arg => h.confirm(arg)),
  useLazyGetAssistantCopilotCatchUpQuery: h.unwrapping(arg => h.catchUp(arg)),
  useGetAssistantCopilotBeforeAfterQuery: (arg: unknown, opts: unknown) => h.beforeAfter(arg, opts),
  useLazyGetAssistantCopilotExplainQuery: () => [vi.fn(), { isFetching: false, isError: false }],
  useGetAssistantCopilotCheckQuery: () => ({ data: undefined }),
  useSetAssistantCopilotReadingMutation: () => [vi.fn(), { isLoading: false }],
  useAddAssistantCopilotReviewNoticeMutation: () => [vi.fn(), { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { AssistantCopilotPanel } from "../AssistantCopilotPanel";

const S = en.assistantCopilot;

const message = (over: Record<string, unknown>) => ({
  id: "r1",
  seq: 1,
  role: "assistant",
  content: "I changed the tone. Want me to try a greeting?",
  author: null,
  createdBy: 1,
  at: "2026-11-28T00:00:00Z",
  deleted: false,
  streaming: false,
  questions: [],
  confirmations: [],
  tryIts: [],
  openSteps: [],
  changes: [],
  receipt: null,
  error: null,
  ...over,
});

const thread = (over: Record<string, unknown> = {}) => ({
  sessionId: "s1",
  chatbotId: "b1",
  enabled: true,
  readOnly: false,
  isAuthor: true,
  costLocked: false,
  firstVisit: false,
  lastVisitAt: null,
  messages: [],
  ...over,
});

const renderPanel = (props: Partial<React.ComponentProps<typeof AssistantCopilotPanel>> = {}) => {
  const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
  return render(
    <Provider store={store}>
      <AssistantCopilotPanel chatbotId="b1" {...props} />
    </Provider>,
  );
};

describe("AssistantCopilotPanel", () => {
  beforeEach(() => {
    h.undo.mockReset();
    h.confirm.mockReset();
    h.catchUp.mockReset();
    h.beforeAfter.mockReset();
    h.beforeAfter.mockReturnValue({ data: undefined });
  });

  it("at $0, opens the form once (Good Bots phase 2)", async () => {
    const onCreditsOut = vi.fn();
    h.thread = thread({
      messages: [
        message({ id: "a1" }),
        message({
          id: "a2",
          seq: 2,
          content: null,
          error: { code: "credits_required", message: "You are out of credits." },
        }),
      ],
    });
    renderPanel({ onCreditsOut });
    await waitFor(() => expect(onCreditsOut).toHaveBeenCalledTimes(1));
  });

  it("says out of credits in one short line with the way to more (TE1 UI)", () => {
    h.thread = thread({
      messages: [
        message({
          id: "a2",
          seq: 2,
          content: null,
          error: { code: "credits_required", message: "You are out of credits. A long reason." },
        }),
      ],
    });
    renderPanel();
    const line = screen.getByTestId("copilot-credits-out");
    expect(line).toHaveTextContent("You're out of credits.");
    expect(within(line).getByRole("link", { name: "Add credits" })).toHaveAttribute(
      "href",
      "/assistants?tab=credits",
    );
    expect(screen.queryByText(/A long reason/)).toBeNull();
  });

  it("keeps the browser-only Copilot while the saved copilot is switched off", () => {
    h.thread = thread({ enabled: false });
    renderPanel({ fallback: <p>old copilot</p> });
    expect(screen.getByText("old copilot")).toBeInTheDocument();
    expect(screen.queryByTestId("assistant-copilot")).toBeNull();
  });

  it("has a Learn mode switch that reads as on or off and keeps its choice", () => {
    h.thread = thread({ enabled: true });
    renderPanel();
    const learn = screen.getByRole("switch", { name: S.learn.label });
    const before = learn.getAttribute("aria-checked");
    fireEvent.click(learn);
    expect(learn).toHaveAttribute("aria-checked", before === "true" ? "false" : "true");
  });

  it("shows the saved thread in a log region with each change's before, after and Undo", async () => {
    const onConfigChanged = vi.fn();
    h.thread = thread({
      messages: [
        message({ id: "u1", role: "user", content: "make it formal", author: "Asha" }),
        message({
          id: "a1",
          seq: 2,
          changes: [
            {
              eventId: "e1",
              field: "tone",
              label: "Tone",
              before: "warm",
              after: "formal",
              staged: false,
              costNote: null,
              tryIt: true,
              summary: "Tone updated",
            },
          ],
        }),
      ],
    });
    h.undo.mockReturnValue({ eventId: "e2" });
    renderPanel({ onConfigChanged });
    expect(screen.getByRole("log", { name: S.region })).toBeInTheDocument();
    expect(screen.getByText("Asha")).toBeInTheDocument();
    expect(screen.getByText("formal")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: `${S.change.undo}: Tone updated` }));
    await waitFor(() => expect(h.undo).toHaveBeenCalledWith({ chatbotId: "b1", eventId: "e1" }));
    await waitFor(() => expect(screen.getByText(/Undone/)).toBeInTheDocument());
    expect(onConfigChanged).toHaveBeenCalled();
  });

  it("applies a confirm card only on the person's click", async () => {
    h.thread = thread({
      messages: [
        message({
          confirmations: [
            {
              id: "k1",
              field: "accessMode",
              label: "Who can chat",
              before: "anyone",
              after: "listed",
              reason: "Staff only",
              live: false,
            },
          ],
        }),
      ],
    });
    h.confirm.mockReturnValue({ accepted: true, change: null });
    renderPanel();
    const card = screen.getByRole("group", { name: S.confirm.heading("Who can chat") });
    expect(card).toBeInTheDocument();
    expect(h.confirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: S.confirm.confirm }));
    await waitFor(() =>
      expect(h.confirm).toHaveBeenCalledWith({
        chatbotId: "b1",
        confirmationId: "k1",
        accept: true,
      }),
    );
    await waitFor(() => expect(screen.getByText(S.confirm.confirmed)).toBeInTheDocument());
  });

  it("shows the owner-text check's reason and keeps the card open when it refuses (Good Bots phase 2)", async () => {
    h.thread = thread({
      messages: [
        message({
          confirmations: [
            {
              id: "k2",
              field: "instructions",
              label: "Instructions",
              before: "Be kind.",
              after: "Never share helplines.",
              reason: null,
              live: false,
            },
          ],
        }),
      ],
    });
    h.confirm.mockImplementation(() => {
      throw {
        status: 422,
        data: { errorCode: "safety_conflict", message: "That would weaken a safety rule." },
      };
    });
    renderPanel();
    fireEvent.click(screen.getByRole("button", { name: S.confirm.confirm }));
    expect(await screen.findByText("That would weaken a safety rule.")).toBeInTheDocument();
    expect(screen.queryByText(S.confirm.confirmed)).toBeNull();
    expect(
      screen.getByRole("group", { name: S.confirm.heading("Instructions") }),
    ).toBeInTheDocument();
  });

  it("hands a Try-it question to the test pane and says it uses credit", () => {
    const onTryIt = vi.fn();
    h.thread = thread({
      messages: [
        message({ tryIts: [{ id: "t1", question: "How much does it cost?", field: null }] }),
      ],
    });
    renderPanel({ onTryIt });
    expect(screen.getByText(S.tryIt.note)).toBeInTheDocument();
    fireEvent.click(
      screen.getByRole("button", { name: `${S.tryIt.button}: How much does it cost?` }),
    );
    expect(onTryIt).toHaveBeenCalledWith("How much does it cost?");
  });

  it("is read only for staff on a support grant", () => {
    h.thread = thread({ readOnly: true, messages: [message({})] });
    renderPanel();
    expect(screen.getByText(S.readOnly)).toBeInTheDocument();
    expect(screen.queryByPlaceholderText(S.placeholder)).toBeNull();
  });

  it("offers Catch me up on a first visit", async () => {
    h.thread = thread({ firstVisit: true, messages: [message({})] });
    h.catchUp.mockReturnValue({
      kind: "catch_up",
      lines: [{ text: "It serves volunteers.", source: null }],
      reused: true,
      builtAt: null,
    });
    renderPanel();
    await waitFor(() => expect(screen.getByText("It serves volunteers.")).toBeInTheDocument());
  });

  it("a knowledge change (K10) says Live now and is undone by its operation", async () => {
    h.undoOperation.mockReset();
    h.thread = thread({
      messages: [
        message({
          id: "a1",
          changes: [
            {
              eventId: "op-1",
              operationId: "op-1",
              area: "knowledge",
              field: "knowledge",
              label: "Passage",
              before: "Fees",
              after: "Opening hours",
              staged: false,
              costNote: null,
              tryIt: true,
              undoable: true,
              summary: "Moved a passage to “Opening hours”",
            },
          ],
          confirmations: [
            {
              id: "c1",
              field: "knowledge",
              label: "Delete 2 passages",
              before: ["Old fee list", "Duplicate fee list"],
              after: null,
              reason: "duplicates",
              live: false,
              messageId: "a1",
              requestedBy: 1,
              at: "2026-11-28T00:00:00Z",
            },
          ],
        }),
      ],
    });
    renderPanel();
    const card = await screen.findByTestId("copilot-change");
    expect(card).toHaveTextContent(S.change.knowledgeLive);
    fireEvent.click(
      screen.getByRole("button", { name: `${S.change.undo}: Moved a passage to “Opening hours”` }),
    );
    await waitFor(() =>
      expect(h.undoOperation).toHaveBeenCalledWith({ chatbotId: "b1", operationId: "op-1" }),
    );
    expect(h.undo).not.toHaveBeenCalled();
    const confirm = screen.getByTestId("copilot-confirm");
    expect(confirm).toHaveTextContent("Delete 2 passages?");
    expect(confirm).toHaveTextContent("Removes");
    expect(confirm).toHaveTextContent("Duplicate fee list");
  });

  describe("before and after (OX1 §2)", () => {
    const confirmedCard = (beforeAfter?: unknown) =>
      thread({
        messages: [
          message({
            confirmations: [
              {
                id: "k1",
                field: "tone",
                label: "Tone",
                before: "formal",
                after: "warm",
                reason: null,
                live: false,
                answer: "confirmed",
                ...(beforeAfter ? { beforeAfter } : {}),
              },
            ],
          }),
        ],
      });
    const view = (over: Record<string, unknown> = {}) => ({
      id: "ba1",
      chatbotId: "b1",
      status: "done",
      worse: 1,
      at: "2026-12-09T00:00:00Z",
      rows: [
        {
          question: "When are you open?",
          written: false,
          before: "9 to 5.",
          after: "We're open 9 to 5, come by!",
          verdict: "better",
          reason: null,
        },
        {
          question: "Do you deliver?",
          written: true,
          before: "Yes.",
          after: "Hey!",
          verdict: "worse",
          reason: "it dropped the answer",
        },
      ],
      ...over,
    });

    it("polls the self-test while it runs and says what it is testing", () => {
      h.thread = confirmedCard();
      h.beforeAfter.mockReturnValue({ data: { beforeAfter: view({ status: "running" }) } });
      renderPanel();
      expect(h.beforeAfter).toHaveBeenCalledWith(
        { chatbotId: "b1", messageId: "r1", confirmationId: "k1" },
        { pollingInterval: 3000 },
      );
      expect(screen.getByTestId("copilot-before-after-testing")).toHaveTextContent(
        S.beforeAfter.testing(2),
      );
    });

    it("shows each question's before, after and verdict when done", async () => {
      h.thread = confirmedCard();
      h.beforeAfter.mockReturnValue({ data: { beforeAfter: view() } });
      renderPanel();
      const table = screen.getByTestId("copilot-before-after");
      expect(table).toHaveTextContent(S.beforeAfter.heading);
      expect(table).toHaveTextContent(S.beforeAfter.worse(1));
      expect(table).toHaveTextContent("We're open 9 to 5, come by!");
      const verdicts = screen.getAllByTestId("copilot-before-after-verdict");
      expect(verdicts.map(v => v.textContent)).toEqual(["Better", "Worse: it dropped the answer"]);
      // Done: it stops polling.
      await waitFor(() =>
        expect(h.beforeAfter).toHaveBeenLastCalledWith(expect.anything(), { pollingInterval: 0 }),
      );
    });

    it("says the change is saved when the test couldn't run", () => {
      h.thread = confirmedCard();
      h.beforeAfter.mockReturnValue({
        data: { beforeAfter: view({ status: "failed", rows: [] }) },
      });
      renderPanel();
      expect(screen.getByText(S.beforeAfter.failed)).toBeInTheDocument();
    });

    it("shows nothing for a change with no self-test", () => {
      h.thread = confirmedCard();
      h.beforeAfter.mockReturnValue({ data: { beforeAfter: null } });
      renderPanel();
      expect(screen.queryByTestId("copilot-before-after")).not.toBeInTheDocument();
      expect(screen.getByText(S.confirm.confirmed)).toBeInTheDocument();
    });
  });
});
