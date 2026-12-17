import {
  plainQuotes,
  speaksAbout,
} from '../../llm-agent/runtime/agent-turn-words.util';

/**
 * FX15 B-C14: a tool's `reason` is shown to the owner, on the change card and in the history, yet
 * every tool asked for it "in the author's terms". The owner read "The author gave the opening
 * hours" and "something the assistant knows": our words for them and for their good bot.
 *
 * One field for every tool whose reason the owner reads, saying who reads it; and a reason that
 * still talks about them, or names their bot by our word for it, is not kept. The change itself
 * is made: only the note goes.
 */
export const OWNER_REASON = {
  type: 'string',
  description:
    'One short line for the history and the card, read by the person you are talking to: ' +
    'say "you" ("You gave the opening hours."), and call their bot "your good bot".',
} as const;

/** Our words for the person and for their bot (`ASSISTANT_COPILOT_TURN_VOCABULARY.userNoun`). */
const NOT_TO_THEM = ['author', 'assistant'] as const;

/** The reason as the owner may read it; null when it speaks about them rather than to them. */
export function ownerReason(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const plain = plainQuotes(text);
  return NOT_TO_THEM.some((noun) => speaksAbout(plain, noun)) ? null : text;
}
