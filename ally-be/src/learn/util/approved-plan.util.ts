/**
 * A plan the trainer approved (the roleplay agent's plan, Course Copilot's opportunities) is
 * applied to the generated fields in code, so a field prompt cannot drop it.
 */

/** The role instruction's length limit in Studio (the form truncates longer text). */
export const ROLE_INSTRUCTION_MAX_CHARS = 1500;

export const PLAN_MOMENTS_HEADING =
  'Moments you must create in this conversation (bring each one in naturally when the helper ' +
  'gives you room):';
export const PLAN_TEMPTATIONS_HEADING =
  'Temptations (pull the helper towards an unhelpful response and see if they resist):';

const clean = (items?: string[]): string[] =>
  (items ?? []).map((item) => String(item ?? '').trim()).filter(Boolean);

/**
 * The share of the limit the generated role instruction always keeps: who the character is and
 * how they talk is what the actor plays from, so it keeps the larger part; a long plan gives up
 * its trainer notes, then shortens each moment, before the body is squeezed.
 */
const MIN_BODY_SHARE = 0.6;

/**
 * The role instruction with the plan's moments and temptations listed at its end. Already
 * listed: unchanged. Together within the limit: both kept whole. Too long: the moments give up
 * their bracketed notes ("(opportunity to reflect…)") first, then each is shortened at a word,
 * so the generated part keeps at least MIN_BODY_SHARE of the limit; whatever is still over is
 * cut from the generated part at a sentence end.
 */
export function withPlanMoments(
  roleInstruction: string,
  moments?: string[],
  temptations?: string[],
  maxChars = ROLE_INSTRUCTION_MAX_CHARS,
): string {
  const body = String(roleInstruction ?? '').trim();
  const practice = clean(moments);
  const tempt = clean(temptations);
  if (
    (!practice.length && !tempt.length) ||
    body.includes(PLAN_MOMENTS_HEADING) ||
    body.includes(PLAN_TEMPTATIONS_HEADING)
  ) {
    return body;
  }
  const budget =
    maxChars - Math.min(body.length, Math.round(maxChars * MIN_BODY_SHARE)) - 2;
  const section = planSection(practice, tempt, budget);
  const room = maxChars - section.length - 2;
  if (room <= 0) return section.slice(0, maxChars);
  return `${shortenAtSentence(body, room)}\n\n${section}`;
}

/**
 * The moments and temptations section, within `budget` characters: whole, then without the
 * trainer's notes, then each item shortened at a word.
 */
function planSection(
  practice: string[],
  tempt: string[],
  budget: number,
): string {
  const build = (each: (item: string) => string) =>
    [
      ...(practice.length
        ? [PLAN_MOMENTS_HEADING, ...practice.map((m) => `- ${each(m)}`)]
        : []),
      ...(tempt.length
        ? [PLAN_TEMPTATIONS_HEADING, ...tempt.map((m) => `- ${each(m)}`)]
        : []),
    ].join('\n');
  let section = build((m) => m);
  if (section.length > budget) section = build(withoutNote);
  if (section.length > budget) {
    const fixed = build(() => '').length;
    const each = Math.max(
      40,
      Math.floor((budget - fixed) / (practice.length + tempt.length)),
    );
    section = build((m) => clip(withoutNote(m), each));
  }
  return section;
}

/**
 * How long the generated role instruction may be so that withPlanMoments keeps all of it: the
 * limit less the moments section it will add. The writer is told this number, so its text is
 * never cut to make room for the moments.
 */
export function roleInstructionBodyBudget(
  moments?: string[],
  temptations?: string[],
  maxChars = ROLE_INSTRUCTION_MAX_CHARS,
): number {
  const practice = clean(moments);
  const tempt = clean(temptations);
  if (!practice.length && !tempt.length) return maxChars;
  const section = planSection(
    practice,
    tempt,
    maxChars - Math.round(maxChars * MIN_BODY_SHARE) - 2,
  );
  return Math.max(0, maxChars - section.length - 2);
}

/**
 * What a note for the trainer looks like: why the moment is there, not what the character does.
 */
const TRAINER_NOTE =
  /\b(opportunit|chance|invites?|tempts?|practi[sc]e|tests?|core moment|helper|learner|counsell?or|volunteer)/i;

/**
 * A moment without its trailing note for the trainer, bracketed or after a dash:
 * "She cries. (opportunity to reflect)" and "She cries — opens a chance to reflect" -> "She cries".
 * A dash that starts the character's own words is kept.
 */
function withoutNote(item: string): string {
  const bracketed = item.replace(/\s*\([^()]*\)\s*\.?\s*$/, '').trim();
  if (bracketed !== item.trim()) return bracketed || item;
  const dash = item.match(/^(.*\S)\s+[—–-]\s+([^—–]+)$/);
  if (dash && TRAINER_NOTE.test(dash[2])) return dash[1].trim();
  return item;
}

/** At most `max` characters, cut at a word, with an ellipsis when cut. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trim()}…`;
}

/** At most `max` characters, cut after the last full sentence that fits. */
export function shortenAtSentence(text: string, max: number): string {
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const end = Math.max(
    cut.lastIndexOf('. '),
    cut.lastIndexOf('.\n'),
    cut.lastIndexOf('! '),
    cut.lastIndexOf('? '),
  );
  return (end > max / 2 ? cut.slice(0, end + 1) : cut).trim();
}

/**
 * Shortens HTML (the challenge description) to at most `max` characters at the end of a whole
 * block (paragraph, heading, quote or list item, closing the list), so no tag is left open.
 * Prefers the last cut whose text ends on a finished sentence, so it never ends on a heading.
 * Text with no blocks falls back to shortenAtSentence.
 */
export function shortenHtmlAtBlock(html: string, max: number): string {
  if (html.length <= max) return html;
  const visible = (h: string) =>
    h
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const sentenceEnd = /[.!?…]["'”’)\]]*$/;
  const stack: string[] = [];
  const cuts: string[] = [];
  const tags = /<(\/?)(p|ul|ol|li|h[1-6]|blockquote)\b[^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = tags.exec(html)) !== null) {
    const name = m[2].toLowerCase();
    if (!m[1]) {
      stack.push(name);
      continue;
    }
    const at = stack.lastIndexOf(name);
    if (at >= 0) stack.splice(at);
    const pos = m.index + m[0].length;
    const lists = stack.filter((t) => t === 'ul' || t === 'ol');
    // Only cut at a top-level block, or at a list item directly inside top-level lists.
    if (stack.some((t) => t !== 'ul' && t !== 'ol' && t !== 'li')) continue;
    if (stack.length && name !== 'li') continue;
    const cut =
      html.slice(0, pos) +
      lists
        .reverse()
        .map((t) => `</${t}>`)
        .join('');
    if (cut.length > max) break;
    cuts.push(cut);
  }
  const best =
    [...cuts].reverse().find((c) => sentenceEnd.test(visible(c))) ??
    cuts[cuts.length - 1];
  return best ? best.trim() : shortenAtSentence(html, max);
}

/** The approved opening line as an opening dialogue: one line, without wrapping quotes. */
export function approvedOpeningLine(line: string): string {
  return String(line ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
    .replace(/^["“]|["”]$/g, '')
    .trim();
}
