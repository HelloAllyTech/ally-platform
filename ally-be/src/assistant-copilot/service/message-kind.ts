import { renderAgentAnswer } from '../../llm-agent/runtime/agent-question.util';

/**
 * FX17 F1 (T17-3): what the owner's message is, decided once, before the turn, and passed to
 * every step that cares. Since FX15 F8 ("one box"), whatever is typed while a question card waits
 * is sent with that card's id, so the server used to frame it as the card's answer ("[answers
 * question …]"). A request typed there ("use model X for documents") then went to the waiting
 * step, couldn't be applied, and was dropped. Typed text is only maybe an answer; the model, which
 * reads it, decides, and is told so.
 *
 * - `choice`: one of the card's own options (or "none of these"): an answer.
 * - `interview_action`: skip, resume or revisit: a move in the interview.
 * - `typed_on_card`: typed while a card waits: the answer, or a request of its own.
 * - `free`: typed with no card waiting: may be a request (RX1 C3).
 */
export type CopilotMessageKind =
  | 'choice'
  | 'interview_action'
  | 'typed_on_card'
  | 'free';

export interface CopilotMessageInput {
  message?: string | null;
  questionId?: string | null;
  answer?: {
    selectedOptionIds?: string[];
    customValues?: string[];
    none?: boolean;
  } | null;
  interview?: { skip?: string; resume?: boolean; revisit?: string } | null;
}

export function copilotMessageKind(
  input: CopilotMessageInput,
): CopilotMessageKind {
  if (
    input.interview?.skip ||
    input.interview?.resume ||
    input.interview?.revisit
  )
    return 'interview_action';
  if (input.answer?.selectedOptionIds?.length || input.answer?.none)
    return 'choice';
  if (input.questionId) return 'typed_on_card';
  return 'free';
}

/** The prefix a typed-on-card message carries in the transcript (never "answers question"). */
export const TYPED_ON_CARD_PREFIX = (questionId: string): string =>
  `[typed while question ${questionId} waits] `;

/** In the live turn, beside a typed-on-card message. */
export const TYPED_ON_CARD_BLOCK =
  '<request kind="typed">This was typed while the open question waited. If it answers that ' +
  'question, use it as the answer. If it asks for something else, it is a request of its own: ' +
  'handle it first (do it, refuse it with refuse and its reason, or open its screen with ' +
  'open_screen), do not record it as the answer, and ask the open question again after.</request>';

/** The owner's message as the transcript keeps it, by its kind. */
export function renderCopilotMessage(
  input: CopilotMessageInput,
  kind: CopilotMessageKind,
): string {
  if (kind === 'typed_on_card') {
    const typed = (
      input.message?.trim() || (input.answer?.customValues ?? []).join('\n')
    ).trim();
    return `${TYPED_ON_CARD_PREFIX(String(input.questionId))}${typed}`.trim();
  }
  return renderAgentAnswer({
    message: input.message,
    questionId: input.questionId,
    answer: input.answer,
  });
}
