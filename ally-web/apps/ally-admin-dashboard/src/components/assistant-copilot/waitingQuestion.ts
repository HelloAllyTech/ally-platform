/** What `waitingQuestion` reads from each feed item. */
interface FeedTurn {
  role: string;
  question?: unknown;
  answeredWith?: unknown;
  answeredAnswer?: unknown;
}

/**
 * The question card the message box answers, if one still waits: the newest question, not
 * answered, and not written past. AF3 (browser run): a free-text reply left a question unmarked,
 * and every later message was sent as its answer, so the Copilot refused what it does every day.
 */
export const waitingQuestion = <T extends FeedTurn>(messages: readonly T[]): T | undefined => {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "user") return undefined;
    if (m.role === "assistant" && m.question) {
      return m.answeredWith || m.answeredAnswer ? undefined : m;
    }
  }
  return undefined;
};
