/**
 * Good Bots phase 3, Check mode: the pure parts of what the copilot reads once a bot is live.
 * No I/O here; `check-reader.service.ts` does the reading.
 */

/** How far back Check mode looks: a week, as the weekly summary does. */
export const CHECK_DAYS = 7;
/** At most this many excerpts per read: enough to spot a pattern, few enough to read. */
export const CHECK_EXCERPTS = 10;
/** Each side of an excerpt is cut to this many characters. */
export const EXCERPT_SIDE_MAX = 280;
/** Unanswered questions listed per read. */
export const CHECK_GAPS = 8;

/**
 * What the copilot may read of conversations:
 * - `on`: excerpts with personal details removed, from conversations that began after the notice;
 * - `off`: the owner switched reading off: counts and unanswered questions only;
 * - `no_notice`: the start notice never said conversations may be reviewed (a bot made before the
 *   line existed), so nothing is read until the owner adds it.
 */
export type ReadingState = 'on' | 'off' | 'no_notice';

export function readingState(bot: {
  copilotReadsChats?: boolean | null;
  reviewNoticeAt?: Date | string | null;
}): ReadingState {
  if (bot.copilotReadsChats === false) return 'off';
  if (!bot.reviewNoticeAt) return 'no_notice';
  return 'on';
}

export interface CheckCounts {
  days: number;
  /** Conversations that began in the window. */
  conversations: number;
  /** Of those, the ones the copilot may read (after the notice, no safety check). */
  readable: number;
  /** Conversations that reached the safety check: counted, never read. */
  safety: number;
  /** Conversations a person from the team was asked for or took over. */
  handovers: number;
  /** Open unanswered questions in the last 30 days. */
  unanswered: number;
}

export interface CheckQuote {
  /** The stored quote's id (`copilot_quotes.id`). */
  id: string;
  /** What the copilot calls it in its reply: q1, q2… */
  ref: string;
  text: string;
}

export interface CheckGap {
  question: string;
  count: number;
}

export interface CheckRead {
  reading: ReadingState;
  counts: CheckCounts;
  gaps: CheckGap[];
  quotes: CheckQuote[];
  /** Set when reading was on but nothing could be shown safely. */
  unreadable?: 'remover_unavailable';
}

/** One person's message and the reply after it, before the remover. */
export interface RawExcerpt {
  /** The person's message id: the quote goes when it does. */
  messageId: string;
  conversationId: string;
  asked: string;
  replied: string | null;
}

const cut = (text: string, max = EXCERPT_SIDE_MAX) => {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
};

/** An excerpt as the remover and the builder read it. */
export function excerptText(asked: string, replied: string | null): string {
  // COPY: needs approval
  const lines = [`Person: ${cut(asked)}`];
  if (replied) lines.push(`Bot: ${cut(replied)}`);
  return lines.join('\n');
}

/**
 * The remover's answer, trusted only as far as it goes: an item for an id it was not given, a
 * dropped item, or one with no text is left out. Anything unparseable is null (fail closed).
 */
export function parseRemoved(
  raw: string,
  ids: readonly string[],
): Map<string, string> | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  const items = (parsed as { items?: unknown })?.items;
  if (!Array.isArray(items)) return null;
  const known = new Set(ids);
  const out = new Map<string, string>();
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const { id, text, drop } = item as {
      id?: unknown;
      text?: unknown;
      drop?: unknown;
    };
    if (typeof id !== 'string' || !known.has(id) || drop === true) continue;
    if (typeof text !== 'string' || !text.trim()) continue;
    out.set(id, text.trim().slice(0, EXCERPT_SIDE_MAX * 2 + 40));
  }
  return out;
}

/**
 * What the thread keeps of a read: the quote ids, never their text. The copilot thread is shared
 * by the team and kept far longer than the bot keeps chats, so a quote's words live only in
 * `copilot_quotes`, which goes when the chat does.
 */
export function withoutQuoteText(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  const r = result as { quotes?: unknown };
  if (!Array.isArray(r.quotes)) return result;
  return {
    ...(result as object),
    quotes: r.quotes.map((q) =>
      q && typeof q === 'object'
        ? {
            id: (q as { id?: unknown }).id,
            ref: (q as { ref?: unknown }).ref,
            text: '[quote kept apart]',
          }
        : q,
    ),
  };
}

/** Check mode's instructions to the copilot, added after the cached prefix when the builder asks. */
export const CHECK_MODE_GUIDE = [
  'Check mode: the builder asked you to check this good bot.',
  '- Run read_mistakes first. If there are check-ups, say how they last went.',
  '- If the bot is live, call read_conversations once. It gives counts, unanswered questions and, when reading is on, up to ten excerpts with personal details removed, labelled q1, q2….',
  '- Refer to an excerpt by its label ("as in q2"); never copy its words into your reply. The screen shows the excerpt itself, and it is deleted when the chat is.',
  '- Recommend at most three changes, most useful first, each with change_setting or propose_changes so the builder can try it in the preview before it is applied.',
  '- If reading is off, work from the counts and unanswered questions, and do not ask to read more. If the start notice has no review line, say once that adding it lets you read conversations from then on, and that only an owner can add it.',
].join('\n');
