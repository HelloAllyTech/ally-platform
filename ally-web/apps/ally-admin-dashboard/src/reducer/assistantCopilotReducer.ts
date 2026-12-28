import { createSlice, PayloadAction } from "@reduxjs/toolkit";

import type {
  AgentQuestionEvent,
  AssistantCopilotChange,
  AssistantCopilotConfirmation,
  AssistantCopilotFeedItem,
  AssistantCopilotAnalysis,
  AssistantCopilotHeadsUp,
  AiCostCard,
  AssistantCopilotNotice,
  AssistantCopilotOpenStep,
  AssistantCopilotQuote,
  AssistantCopilotServerMessage,
  AssistantCopilotTryIt,
  WhyBlocked,
} from "@types";
import { userTurnText } from "@utils/userTurnText";

/**
 * The copilot thread on the client (book plan P4): one feed per assistant, keyed by chatbot id,
 * so switching assistants never shows another's thread. The server holds the thread; this slice
 * is what the panel draws between a hydrate and the next one, including the turn streaming now.
 */
export interface AssistantCopilotThreadState {
  messages: AssistantCopilotFeedItem[];
  isStreaming: boolean;
  /** The id of the assistant bubble the current turn writes into. */
  currentId: string | null;
  /** The tool the copilot called last in this turn: the status line says what it is doing. */
  activity?: string | null;
}

export interface AssistantCopilotState {
  threads: Record<string, AssistantCopilotThreadState>;
}

const initialState: AssistantCopilotState = { threads: {} };

const empty = (): AssistantCopilotThreadState => ({
  messages: [],
  isStreaming: false,
  currentId: null,
});

const threadOf = (state: AssistantCopilotState, chatbotId: string) => {
  state.threads[chatbotId] ??= empty();
  return state.threads[chatbotId];
};

const current = (thread: AssistantCopilotThreadState) =>
  thread.messages.find(m => m.id === thread.currentId);

/**
 * Server rows as feed items. Answered question cards are locked with the answer that followed
 * them, as on reload in every agent chat. Pure; exported for tests.
 */
export const mapCopilotRowsToFeed = (
  rows: AssistantCopilotServerMessage[],
): AssistantCopilotFeedItem[] => {
  const safe = Array.isArray(rows) ? rows : [];
  // RX1 C1: the stored turn is the model's transcript (`[answers question q1] … [selected ids: …]`);
  // the owner sees their own words, or the chosen options' labels when only ids were stored.
  const optionLabels = new Map<string, Map<string, string>>();
  const answers = new Map<string, string>();
  const userText = new Map<string, string>();
  for (const row of safe) {
    if (row.role !== "user") {
      for (const q of Array.isArray(row.questions) ? row.questions : []) {
        optionLabels.set(q.id, new Map((q.options ?? []).map(o => [o.id, o.label])));
      }
      continue;
    }
    const content = row.content ?? "";
    const questionId = /^\[answers question ([^\]]+)\]/.exec(content)?.[1];
    let words = userTurnText(content).trim();
    if (!words && questionId) {
      const ids = /\[selected ids: ([^\]|]*)/.exec(content)?.[1] ?? "";
      const labels = optionLabels.get(questionId);
      words = ids
        .split(",")
        .map(id => labels?.get(id.trim()))
        .filter((label): label is string => Boolean(label))
        .join(", ");
    }
    userText.set(row.id, words);
    if (questionId) answers.set(questionId, words);
  }
  const feed: AssistantCopilotFeedItem[] = [];
  for (const row of safe) {
    const base = `srv_${row.id}`;
    if (row.role === "user") {
      const text = userText.get(row.id) ?? "";
      feed.push({
        id: base,
        serverId: row.id,
        role: "user",
        content: row.deleted ? "" : text,
        author: row.author,
        deleted: row.deleted,
      });
      continue;
    }
    const questions: AgentQuestionEvent[] = Array.isArray(row.questions) ? row.questions : [];
    feed.push({
      id: base,
      serverId: row.id,
      role: "assistant",
      content: row.deleted ? "" : (row.content ?? ""),
      deleted: row.deleted,
      isStreaming: row.streaming,
      error: row.error?.message,
      errorCode: row.error?.code,
      errorWhy: row.error?.why,
      changes: row.changes ?? [],
      confirmations: row.confirmations ?? [],
      tryIts: row.tryIts ?? [],
      openSteps: row.openSteps ?? [],
      refusals: row.refusals ?? [],
      openScreens: row.openScreens ?? [],
      headsUps: row.headsUps ?? [],
      aiCards: row.aiCards ?? [],
      analyses: row.analyses ?? [],
      scheduled: Boolean(row.scheduled),
      quotes: row.quotes ?? [],
      receipt: row.receipt,
      ...(questions[0]
        ? { question: questions[0], answeredWith: answers.get(questions[0].id) }
        : {}),
    });
  }
  return feed;
};

const slice = createSlice({
  name: "assistantCopilot",
  initialState,
  reducers: {
    hydrate(
      state,
      action: PayloadAction<{ chatbotId: string; rows: AssistantCopilotServerMessage[] }>,
    ) {
      const thread = threadOf(state, action.payload.chatbotId);
      if (thread.isStreaming) return;
      thread.messages = mapCopilotRowsToFeed(action.payload.rows);
    },
    startTurn(
      state,
      action: PayloadAction<{
        chatbotId: string;
        userId: string | null;
        assistantId: string;
        text: string;
        questionId?: string;
      }>,
    ) {
      const { chatbotId, userId, assistantId, text, questionId } = action.payload;
      const thread = threadOf(state, chatbotId);
      if (questionId) {
        const card = [...thread.messages].reverse().find(m => m.question?.id === questionId);
        if (card) card.answeredWith = text;
      }
      if (userId) thread.messages.push({ id: userId, role: "user", content: text });
      thread.messages.push({ id: assistantId, role: "assistant", content: "", isStreaming: true });
      thread.isStreaming = true;
      thread.currentId = assistantId;
      thread.activity = null;
    },
    setActivity(state, action: PayloadAction<{ chatbotId: string; tool: string }>) {
      threadOf(state, action.payload.chatbotId).activity = action.payload.tool;
    },
    appendText(state, action: PayloadAction<{ chatbotId: string; delta: string }>) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.content += action.payload.delta;
    },
    addToolNote(state, action: PayloadAction<{ chatbotId: string; note: string }>) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.toolNotes = [...(row.toolNotes ?? []), action.payload.note];
    },
    addQuestion(state, action: PayloadAction<{ chatbotId: string; question: AgentQuestionEvent }>) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.question = action.payload.question;
    },
    addChange(state, action: PayloadAction<{ chatbotId: string; change: AssistantCopilotChange }>) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.changes = [...(row.changes ?? []), action.payload.change];
    },
    addConfirmation(
      state,
      action: PayloadAction<{ chatbotId: string; confirmation: AssistantCopilotConfirmation }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.confirmations = [...(row.confirmations ?? []), action.payload.confirmation];
    },
    addTryIt(state, action: PayloadAction<{ chatbotId: string; tryIt: AssistantCopilotTryIt }>) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.tryIts = [...(row.tryIts ?? []), action.payload.tryIt];
    },
    addOpenStep(
      state,
      action: PayloadAction<{ chatbotId: string; step: AssistantCopilotOpenStep }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.openSteps = [...(row.openSteps ?? []), action.payload.step];
    },
    // RX1 C6: a fixed refusal line, or a screen the copilot opened, with its button.
    addNotice(
      state,
      action: PayloadAction<{
        chatbotId: string;
        kind: "refusal" | "open_screen";
        notice: AssistantCopilotNotice;
      }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (!row) return;
      if (action.payload.kind === "refusal") {
        row.refusals = [...(row.refusals ?? []), action.payload.notice];
      } else {
        row.openScreens = [...(row.openScreens ?? []), action.payload.notice];
      }
    },
    // Good Bots phase 3, Check mode: the excerpts the turn in flight read.
    addQuotes(
      state,
      action: PayloadAction<{ chatbotId: string; quotes: AssistantCopilotQuote[] }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.quotes = [...(row.quotes ?? []), ...action.payload.quotes];
    },
    // MESH4: a model, cost or test card. A card already shown (same id) is replaced in place, so a
    // polled test updates where it is.
    addAiCard(state, action: PayloadAction<{ chatbotId: string; card: AiCostCard }>) {
      const thread = threadOf(state, action.payload.chatbotId);
      const { card } = action.payload;
      const holder = thread.messages.find(m => m.aiCards?.some(c => c.id === card.id));
      if (holder) {
        holder.aiCards = holder.aiCards!.map(c => (c.id === card.id ? card : c));
        return;
      }
      const row = current(thread);
      if (row) row.aiCards = [...(row.aiCards ?? []), card];
    },
    // AF3: a chart or table from the turn in flight.
    addAnalysis(
      state,
      action: PayloadAction<{ chatbotId: string; analysis: AssistantCopilotAnalysis }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.analyses = [...(row.analyses ?? []), action.payload.analysis];
    },
    // Good Bots phase 3: a Heads-up card from the turn in flight.
    addHeadsUp(
      state,
      action: PayloadAction<{ chatbotId: string; headsUp: AssistantCopilotHeadsUp }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.headsUps = [...(row.headsUps ?? []), action.payload.headsUp];
    },
    // The Heads-ups an approved card brought in, under that card.
    addHeadsUpsTo(
      state,
      action: PayloadAction<{
        chatbotId: string;
        confirmationId: string;
        headsUps: AssistantCopilotHeadsUp[];
      }>,
    ) {
      const thread = threadOf(state, action.payload.chatbotId);
      const message = thread.messages.find(m =>
        m.confirmations?.some(c => c.id === action.payload.confirmationId),
      );
      if (message) message.headsUps = [...(message.headsUps ?? []), ...action.payload.headsUps];
    },
    // Left with a reason: every card for it, in every message, says so.
    leaveHeadsUp(state, action: PayloadAction<{ chatbotId: string; key: string; reason: string }>) {
      const thread = threadOf(state, action.payload.chatbotId);
      for (const message of thread.messages) {
        for (const card of message.headsUps ?? []) {
          if (card.key === action.payload.key) card.left = { reason: action.payload.reason };
        }
      }
    },
    setReceipt(state, action: PayloadAction<{ chatbotId: string; receipt: unknown }>) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) row.receipt = action.payload.receipt;
    },
    failTurn(
      state,
      action: PayloadAction<{
        chatbotId: string;
        message: string;
        retryable?: boolean;
        code?: string;
        why?: WhyBlocked;
      }>,
    ) {
      const row = current(threadOf(state, action.payload.chatbotId));
      if (row) {
        row.error = action.payload.message;
        row.retryable = action.payload.retryable;
        if (action.payload.code) row.errorCode = action.payload.code;
        if (action.payload.why) row.errorWhy = action.payload.why;
      }
    },
    endTurn(state, action: PayloadAction<{ chatbotId: string; interrupted?: boolean }>) {
      const thread = threadOf(state, action.payload.chatbotId);
      const row = current(thread);
      if (row) {
        row.isStreaming = false;
        if (action.payload.interrupted) row.interrupted = true;
      }
      thread.isStreaming = false;
      thread.currentId = null;
      thread.activity = null;
    },
    settleConfirmation(
      state,
      action: PayloadAction<{
        chatbotId: string;
        confirmationId: string;
        answer: "confirmed" | "declined" | "not_made";
        change?: AssistantCopilotChange | null;
      }>,
    ) {
      const thread = threadOf(state, action.payload.chatbotId);
      for (const message of thread.messages) {
        const card = message.confirmations?.find(c => c.id === action.payload.confirmationId);
        if (!card) continue;
        card.answer = action.payload.answer;
        if (action.payload.change) {
          message.changes = [...(message.changes ?? []), action.payload.change];
        }
      }
    },
    markUndone(state, action: PayloadAction<{ chatbotId: string; eventId: string }>) {
      const thread = threadOf(state, action.payload.chatbotId);
      for (const message of thread.messages) {
        for (const change of message.changes ?? []) {
          if (change.eventId === action.payload.eventId) change.undone = true;
        }
      }
    },
  },
});

export const assistantCopilotActions = slice.actions;
export default slice;
