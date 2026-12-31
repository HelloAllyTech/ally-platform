import { TrackItem } from 'src/track/entity/track-item.entity';
import { TrackItemType } from 'src/track/type/track.type';

/** Characters of course text one answer may read. */
export const COURSE_CHAT_ITEM_TEXT_MAX = 12_000;

/** HTML to plain text: tags out, block ends as line breaks, entities back to characters. */
export function plainTextOf(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<\/(p|div|h[1-6]|li|blockquote|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim();
}

/**
 * What Ally may read to answer a learner's question about an item: only what
 * the learner can already read there, and nothing that answers an assessment.
 * An allowlist per type, so a new content field is invisible until someone
 * decides it is safe:
 *
 *  - ARTICLE: the body and the takeaways (never its inline questions)
 *  - JOURNAL: the prompts
 *  - everything else (quiz, video, roleplay, case, game, sort, branching,
 *    annotation): the title and description only, because their content
 *    carries correct answers
 */
export function learnerSafeItemText(item: TrackItem): string {
  const content = (item.content ?? {}) as Record<string, any>;
  const parts: string[] = [];
  if (item.description) parts.push(plainTextOf(item.description));
  if (item.type === TrackItemType.ARTICLE) {
    if (typeof content.html === 'string') parts.push(plainTextOf(content.html));
    const takeaways = Array.isArray(content.takeaways)
      ? content.takeaways.filter((t: unknown) => typeof t === 'string')
      : [];
    if (takeaways.length) {
      parts.push(
        `Takeaways:\n${takeaways.map((t: string) => `- ${t}`).join('\n')}`,
      );
    }
  } else if (item.type === TrackItemType.JOURNAL) {
    for (const prompt of content.prompts ?? []) {
      if (typeof prompt?.prompt === 'string') {
        parts.push(`Reflection prompt: ${plainTextOf(prompt.prompt)}`);
      }
    }
  }
  const text = parts.filter((part) => part.trim()).join('\n\n');
  return text.length > COURSE_CHAT_ITEM_TEXT_MAX
    ? `${text.slice(0, COURSE_CHAT_ITEM_TEXT_MAX - 1)}…`
    : text;
}
