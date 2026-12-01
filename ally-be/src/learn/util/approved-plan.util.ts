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
 * The role instruction with the plan's moments and temptations listed at its end. Already
 * listed: unchanged. Too long together: the generated part is shortened at a sentence end, so
 * the moments always fit within the limit.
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
  const section = [
    ...(practice.length
      ? [PLAN_MOMENTS_HEADING, ...practice.map((m) => `- ${m}`)]
      : []),
    ...(tempt.length
      ? [PLAN_TEMPTATIONS_HEADING, ...tempt.map((m) => `- ${m}`)]
      : []),
  ].join('\n');
  const room = maxChars - section.length - 2;
  if (room <= 0) return section.slice(0, maxChars);
  return `${shortenAtSentence(body, room)}\n\n${section}`;
}

/** At most `max` characters, cut after the last full sentence that fits. */
function shortenAtSentence(text: string, max: number): string {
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

/** The approved opening line as an opening dialogue: one line, without wrapping quotes. */
export function approvedOpeningLine(line: string): string {
  return String(line ?? '')
    .replace(/\s*\n\s*/g, ' ')
    .trim()
    .replace(/^["“]|["”]$/g, '')
    .trim();
}
