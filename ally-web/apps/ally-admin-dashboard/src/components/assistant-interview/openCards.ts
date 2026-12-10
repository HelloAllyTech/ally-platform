import type { AssistantCopilotConfirmation, AssistantCopilotFeedItem } from "@types";

/**
 * The change cards from the copilot's latest turn that nobody has answered yet (the first draft is
 * one): shown above the question, because nothing on them is saved until Approve.
 */
export const openCards = (
  messages: AssistantCopilotFeedItem[],
): { card: AssistantCopilotConfirmation; messageId?: string }[] => {
  const out: { card: AssistantCopilotConfirmation; messageId?: string }[] = [];
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === "user") break;
    for (const card of m.confirmations ?? []) {
      if (!card.answer) out.unshift({ card, messageId: m.serverId });
    }
  }
  return out;
};
