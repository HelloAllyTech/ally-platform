import { configureStore } from "@reduxjs/toolkit";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";
import slice from "@reducer/assistantCopilotReducer";
import { visibleLeak } from "@utils/ownerLeak";

const h = vi.hoisted(() => ({
  thread: null as unknown,
  check: undefined as unknown,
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
  useGetAssistantCopilotCheckQuery: () => ({ data: h.check }),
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
    h.check = undefined;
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

  it("has no Learn mode switch: Learn is always on", () => {
    h.thread = thread({ enabled: true });
    renderPanel();
    expect(screen.queryByRole("switch", { name: /learn/i })).toBeNull();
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

  it("RX1 C1: cards, the receipt and the owner's own bubble never show machine text", () => {
    const camp = {
      id: "ea_cf706d1e",
      on: true,
      origin: "copilot",
      question: "When is the next camp?",
      wordings: ["next camp"],
      answers: { en: "On 5 January." },
    };
    h.thread = thread({
      messages: [
        message({
          id: "a0",
          content: "Which languages?",
          questions: [
            {
              id: "q1",
              prompt: "Languages?",
              kind: "multiSelect",
              options: [{ id: "en_hinglish", label: "English and Hinglish" }],
            },
          ],
        }),
        message({
          id: "u1",
          seq: 2,
          role: "user",
          content: "[answers question q1] [selected ids: en_hinglish]",
        }),
        message({
          id: "a1",
          seq: 3,
          // An older card, stored before the server sent plain words.
          changes: [
            {
              eventId: "e1",
              field: "name",
              label: "Name",
              before: { name: "Untitled good bot", nameInChat: null },
              after: { name: "Umeed", nameInChat: null },
              staged: false,
              costNote: null,
              tryIt: false,
              summary: "Name changed",
            },
          ],
          confirmations: [
            {
              id: "k1",
              field: "exactAnswers",
              label: "Exact answers",
              before: [],
              after: [camp],
              reason: null,
              live: true,
            },
            {
              id: "k2",
              field: "exactAnswers",
              label: "Exact answers",
              before: [],
              after: [camp],
              beforeText: "—",
              afterText: "Added: “When is the next camp?”: On 5 January.",
              reason: null,
              live: true,
            },
          ],
          receipt: {
            read: [],
            searched: [],
            changed: [],
            failed: ["Change languages — It couldn’t use that value."],
            warnings: [],
          },
        }),
      ],
    });
    const { container } = renderPanel();
    expect(screen.getByText("Added: “When is the next camp?”: On 5 January.")).toBeInTheDocument();
    expect(screen.getAllByText("English and Hinglish").length).toBeGreaterThan(0);
    expect(screen.getByText("Umeed")).toBeInTheDocument();
    expect(visibleLeak(container.textContent)).toBeNull();
  });

  it("RX1 C6: a refusal shows its fixed line and the button to its screen", () => {
    const onOpenScreen = vi.fn();
    h.thread = thread({
      messages: [
        message({
          id: "a1",
          content: "That one is yours to change.",
          refusals: [
            {
              reason: "crisis_text",
              line: "I don't write the reply to someone who may be at risk. You can change it yourself in Safety.",
              screen: "safety",
              button: "Open Safety",
            },
          ],
        }),
      ],
    });
    renderPanel({ onOpenScreen });
    expect(screen.getByTestId("copilot-notice")).toHaveTextContent(
      "I don't write the reply to someone who may be at risk.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Open Safety" }));
    expect(onOpenScreen).toHaveBeenCalledWith("safety");
  });

  it("RX1 C6: no button where the screen can't open it", () => {
    h.thread = thread({
      messages: [
        message({
          id: "a1",
          openScreens: [
            {
              screen: "contacts",
              name: "Contacts",
              line: "I can't do that from here. It's done in Contacts.",
              button: "Open Contacts",
            },
          ],
        }),
      ],
    });
    renderPanel({ onOpenScreen: vi.fn(), canOpenScreen: () => false });
    expect(screen.getByTestId("copilot-notice")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Open Contacts" })).toBeNull();
  });

  it("RX1 C4: a finished reply is on screen once; the second copy is the screen reader's, clipped", () => {
    const long = `${"Your good bot now answers in English and Hindi. ".repeat(8)}Want to try it?`;
    h.thread = thread({ messages: [message({ id: "a0", content: "Hello." })] });
    const { container, rerender } = renderPanel();
    h.thread = thread({
      messages: [
        message({ id: "a0", content: "Hello." }),
        message({ id: "a1", seq: 2, content: long }),
      ],
    });
    const store = configureStore({ reducer: { assistantCopilot: slice.reducer } });
    rerender(
      <Provider store={store}>
        <AssistantCopilotPanel chatbotId="b1" />
      </Provider>,
    );
    const head = "Your good bot now answers in English and Hindi.";
    const all = container.textContent ?? "";
    // Page text (what the manual tests read) holds it twice: the log, and the live region.
    expect(all.split(head).length - 1).toBeGreaterThanOrEqual(2);
    const announcer = screen.getByTestId("agent-announcer");
    expect(announcer).toHaveClass("ally-sr-only");
    expect(announcer.textContent?.endsWith("…")).toBe(true);
    // What a sighted owner sees: everything but the screen-reader-only text, the reply once.
    const visible = container.cloneNode(true) as HTMLElement;
    visible.querySelectorAll(".ally-sr-only").forEach(node => node.remove());
    expect((visible.textContent ?? "").split(long).length - 1).toBe(1);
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

  it("the weekly check and the catch-up scroll with the conversation, after it (S-159)", async () => {
    window.localStorage.clear();
    h.check = {
      live: true,
      counts: { conversations: 16, unanswered: 0 },
      reading: "on",
      canManage: true,
    };
    h.thread = thread({ firstVisit: true, messages: [message({})] });
    h.catchUp.mockReturnValue({
      kind: "catch_up",
      lines: [{ text: "It serves volunteers.", source: null }],
      reused: true,
      builtAt: null,
    });
    renderPanel();
    const log = screen.getByTestId("copilot-log");
    const card = screen.getByTestId("copilot-check-card");
    // Pinned above the log, the card took most of the panel and left the talk a sliver.
    expect(log).toContainElement(card);
    const lastTurn = log.querySelector(".ally-copilot__turn:last-of-type") as HTMLElement;
    expect(lastTurn.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const catchUp = await screen.findByRole("region", { name: S.catchUp.heading });
    expect(log).toContainElement(catchUp);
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

  // FIX-14DEC (UI10): Settings is where a setting lives; a card links there.
  describe("a change card links to its setting", () => {
    const withChanges = (changes: unknown[]) =>
      (h.thread = thread({ messages: [message({ id: "a1", changes })] }));
    const setting = {
      eventId: "e1",
      field: "tone",
      label: "Tone",
      before: "formal",
      after: "warm",
      staged: false,
      costNote: null,
      tryIt: false,
      summary: "Changed the tone",
    };

    it("Open this setting opens the field; Undo stays beside it", async () => {
      withChanges([setting]);
      const onOpenSetting = vi.fn();
      renderPanel({ onOpenSetting });
      fireEvent.click(await screen.findByRole("button", { name: `${S.change.openSetting}: Tone` }));
      expect(onOpenSetting).toHaveBeenCalledWith("tone");
      expect(
        screen.getByRole("button", { name: `${S.change.undo}: Changed the tone` }),
      ).toBeTruthy();
    });

    it("a setup answer shows the answer and what a yes adds, with no Undo, and opens Your answers", async () => {
      withChanges([
        {
          ...setting,
          eventId: "template:books",
          field: "template:books",
          label: "Can people book a session with you?",
          before: null,
          after: "Yes",
          afterText: "Yes",
          area: "answer",
          note: "I'll add Free times and Booked sessions.",
          undoable: false,
          summary: "Saved your answer: Can people book a session with you?",
        },
      ]);
      const onOpenSetting = vi.fn();
      renderPanel({ onOpenSetting });
      const card = await screen.findByTestId("copilot-change");
      expect(card).toHaveTextContent(S.change.saved);
      expect(card).toHaveTextContent(`${S.change.answer}: Yes`);
      expect(card).toHaveTextContent("I'll add Free times and Booked sessions.");
      expect(card).not.toHaveTextContent(S.change.from);
      expect(screen.queryByRole("button", { name: /^Undo/ })).toBeNull();
      fireEvent.click(screen.getByTestId("copilot-change-open"));
      expect(onOpenSetting).toHaveBeenCalledWith("answers");
    });

    it("SV3-25: a replaced setup answer shows what it was", async () => {
      withChanges([
        {
          ...setting,
          eventId: "template:audience",
          field: "template:audience",
          label: "Who are your events for?",
          before: "women",
          beforeText: "women",
          after: "women and girls over 16",
          afterText: "women and girls over 16",
          area: "answer",
          undoable: false,
          summary: "Saved: Who are your events for?",
        },
      ]);
      renderPanel();
      const card = await screen.findByTestId("copilot-change");
      expect(card).toHaveTextContent(`${S.change.from}: women`);
      expect(card).toHaveTextContent(`${S.change.answer}: women and girls over 16`);
    });

    it("FX15 D-11: a turn that saves and asks next shows the saved card above the question", async () => {
      h.thread = thread({
        messages: [
          message({
            id: "a1",
            content: "Saved. Next one:",
            questions: [
              {
                id: "q2",
                prompt: "Can people book a session with you?",
                kind: "singleSelect",
                options: [
                  { id: "yes", label: "Yes" },
                  { id: "no", label: "No" },
                ],
              },
            ],
            changes: [{ ...setting, summary: "Saved your answer: How can people give?" }],
          }),
        ],
      });
      renderPanel();
      const card = await screen.findByTestId("copilot-change");
      const [question] = await screen.findAllByText("Can people book a session with you?");
      expect(
        card.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getAllByTestId("copilot-change")).toHaveLength(1);
    });

    it("no link without a screen to open, or on a knowledge or batch card", async () => {
      withChanges([setting, { ...setting, eventId: "k1", field: "knowledge", area: "knowledge" }]);
      renderPanel();
      await screen.findAllByTestId("copilot-change");
      expect(screen.queryByTestId("copilot-change-open")).toBeNull();
      cleanup();
      withChanges([{ ...setting, eventId: "k1", field: "knowledge", area: "knowledge" }]);
      renderPanel({ onOpenSetting: vi.fn() });
      await screen.findByTestId("copilot-change");
      expect(screen.queryByTestId("copilot-change-open")).toBeNull();
    });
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
