/**
 * Good Bots phase 5, the Reply style lever: how a good bot's replies read. Length, lists or prose,
 * emoji and reading level reach the model as a few lines beside the owner's instructions; length
 * also caps the reply; on WhatsApp a long reply can go as a few short messages. Every part is
 * optional, and an unset part changes nothing (today's replies).
 */
export const REPLY_LENGTHS = ['short', 'medium', 'long'] as const;
export const REPLY_LAYOUTS = ['prose', 'lists'] as const;
export const READING_LEVELS = ['simple', 'everyday', 'expert'] as const;

export interface ReplyStyle {
  length?: (typeof REPLY_LENGTHS)[number] | null;
  layout?: (typeof REPLY_LAYOUTS)[number] | null;
  emoji?: boolean | null;
  readingLevel?: (typeof READING_LEVELS)[number] | null;
  splitOnWhatsApp?: boolean | null;
}

export const REPLY_STYLE_PARTS = [
  'length',
  'layout',
  'emoji',
  'readingLevel',
  'splitOnWhatsApp',
] as const;

/** The most characters a reply of each length keeps (never above the platform's own cap). */
export const LENGTH_CAPS: Record<
  (typeof REPLY_LENGTHS)[number],
  number | null
> = { short: 500, medium: 900, long: null };

const isRecord = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/** What is wrong with a stored or written value, in plain words; null when it is fine. */
export function replyStyleProblem(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (!isRecord(value)) {
    return 'Reply style needs { length, layout, emoji, readingLevel, splitOnWhatsApp }.';
  }
  const unknown = Object.keys(value).filter(
    (k) => !(REPLY_STYLE_PARTS as readonly string[]).includes(k),
  );
  if (unknown.length) return `Reply style has no part called ${unknown[0]}.`;
  const choice = (key: string, values: readonly string[]) => {
    const v = value[key];
    return v === undefined || v === null || values.includes(v as string)
      ? null
      : `${key} is one of ${values.join(', ')}.`;
  };
  const flag = (key: string) => {
    const v = value[key];
    return v === undefined || v === null || typeof v === 'boolean'
      ? null
      : `${key} is true or false.`;
  };
  return (
    choice('length', REPLY_LENGTHS) ??
    choice('layout', REPLY_LAYOUTS) ??
    choice('readingLevel', READING_LEVELS) ??
    flag('emoji') ??
    flag('splitOnWhatsApp')
  );
}

/** A stored value read safely: anything malformed counts as unset. */
export function replyStyleOf(value: unknown): ReplyStyle {
  return isRecord(value) && !replyStyleProblem(value)
    ? (value as ReplyStyle)
    : {};
}

const LENGTH_LINES = {
  short: 'Keep replies short: two or three sentences.',
  medium: 'Keep replies to a short paragraph or two.',
  long: 'Give a full answer when the question needs one.',
} as const;
const LAYOUT_LINES = {
  prose: 'Write in plain sentences, without lists.',
  lists: 'Use a short list when you give steps or options.',
} as const;
const READING_LINES = {
  simple:
    'Use simple, everyday words and short sentences, as for someone reading in a second language.',
  everyday: 'Use everyday words, and explain any technical term you need.',
  expert:
    'You may use the field’s own terms: the people you talk to know them.',
} as const;

/** The lines the model gets beside the owner's instructions; empty when nothing is set. */
export function replyStyleLines(value: unknown): string {
  const style = replyStyleOf(value);
  const lines = [
    style.length ? LENGTH_LINES[style.length] : '',
    style.layout ? LAYOUT_LINES[style.layout] : '',
    style.emoji === true
      ? 'You may use an emoji now and then, where it fits.'
      : style.emoji === false
        ? 'Don’t use emoji.'
        : '',
    style.readingLevel ? READING_LINES[style.readingLevel] : '',
  ].filter(Boolean);
  return lines.length ? `How your replies read:\n${lines.join('\n')}` : '';
}

/** The reply cap for its length: the platform's cap, lowered for short and medium. */
export function replyStyleMaxChars(value: unknown, cap: number): number {
  const length = replyStyleOf(value).length;
  const own = length ? LENGTH_CAPS[length] : null;
  return own ? Math.min(cap, own) : cap;
}

/** Whether a WhatsApp reply may go as a few short messages. */
export const splitsOnWhatsApp = (value: unknown): boolean =>
  replyStyleOf(value).splitOnWhatsApp === true;

/**
 * A long reply as at most `max` messages of about `target` characters, split between paragraphs,
 * then between sentences; never inside a sentence unless one sentence is longer than a message.
 * A reply that fits in one message stays one.
 */
export function splitReply(
  text: string,
  { target = 450, max = 3 }: { target?: number; max?: number } = {},
): string[] {
  const whole = text.trim();
  if (whole.length <= target || max < 2) return [whole];
  // Each piece with what joins it to the one before: a paragraph break, or a space between two
  // sentences of the same paragraph.
  const pieces = whole.split(/\n{2,}/).flatMap((paragraph) => {
    const p = paragraph.trim();
    const parts =
      p.length <= target
        ? [p]
        : (p.match(/[^.!?।]+[.!?।]+["')\]]*\s*|[^.!?।]+$/g) ?? [p]);
    return parts
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t, i) => ({ text: t, sep: i === 0 ? '\n\n' : ' ' }));
  });
  const out: string[] = [];
  let current = '';
  for (const { text: piece, sep } of pieces) {
    if (current && current.length + sep.length + piece.length > target) {
      out.push(current);
      current = piece;
    } else {
      current = current ? `${current}${sep}${piece}` : piece;
    }
  }
  if (current) out.push(current);
  if (out.length <= max) return out;
  // More than `max`: the rest goes in the last message, so nothing is lost.
  return [...out.slice(0, max - 1), out.slice(max - 1).join('\n\n')];
}
