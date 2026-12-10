import { en } from "@constants";
import type { AssistantCopilotFeedItem, CourseCopilotSuggestedAction } from "@types";

/**
 * The status line while the copilot works: what it is doing, in the builder's words, from the
 * tool it just called [FP-3136]. A tool this list doesn't know reads "Working…", never its name.
 */
const GROUPS: [keyof typeof en.assistantCopilot.activity, readonly string[]][] = [
  ["testing", ["offer_try_it", "check_session"]],
  ["readingChats", ["read_conversations"]],
  ["readingKnowledge", ["list_knowledge", "read_knowledge", "research_knowledge", "list_chapters"]],
  [
    "editingKnowledge",
    ["add_passage", "move_passage", "edit_passage", "delete_passages", "archive_source"],
  ],
  ["readingHistory", ["read_history", "catch_up", "read_decision_notes"]],
  [
    "looking",
    ["read_config", "read_go_live_checklist", "read_mistakes", "read_recipes", "check_upgrade"],
  ],
  ["noting", ["record_decision"]],
  ["explaining", ["explain_builder"]],
  [
    "changing",
    ["propose_changes", "change_setting", "set_exact_answer", "set_status", "mark_answered"],
  ],
];

export const activityLabel = (tool: string | null | undefined): string => {
  const A = en.assistantCopilot.activity;
  if (!tool) return A.thinking;
  const found = GROUPS.find(([, tools]) => tools.includes(tool));
  if (found) return A[found[0]];
  // A lever's own tool (phase 2): set_<lever>.
  return tool.startsWith("set_") ? A.changing : A.working;
};

/**
 * Suggested replies under the copilot's latest message: the next things a builder usually says,
 * one tap each. None while a card waits for an answer, since the card is the next step then.
 */
export const suggestedReplies = (
  message: AssistantCopilotFeedItem,
): CourseCopilotSuggestedAction[] => {
  const S = en.assistantCopilot.suggest;
  const reply = (label: string) => ({ label, message: label });
  if (message.role !== "assistant" || message.isStreaming || message.error) return [];
  if (message.question && !message.answeredWith) return [];
  if ((message.confirmations ?? []).some(c => !c.answer)) return [];
  if ((message.changes ?? []).length) return [reply(S.tryUpset), reply(S.shorter)];
  if ((message.tryIts ?? []).length) return [reply(S.shorter), reply(S.warmer)];
  if ((message.headsUps ?? []).length) return [reply(S.whatNext)];
  if (!message.content.trim()) return [];
  return [reply(S.whatNext), reply(S.check)];
};
