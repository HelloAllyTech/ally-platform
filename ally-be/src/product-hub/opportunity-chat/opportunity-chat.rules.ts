/**
 * Revamp R9: an Opportunity's chat, reopened. A message that changes what a PRD section says gets a
 * suggested edit (from someone who may edit the PRD); anything else gets the Hub's answer.
 */
export const OPPORTUNITY_CHAT_LIMITS = {
  BODY_MAX: 4000,
  /** Messages shown, newest kept. */
  LIST_MAX: 200,
  /** A reply still working after this was cut (a deploy, a crash): it shows as failed. */
  STALE_WORKING_MS: 5 * 60 * 1000,
  /** Each section's Markdown as the model reads it. */
  SECTION_MAX: 3000,
  MAX_OUTPUT_TOKENS: 4000,
  TIMEOUT_MS: 45_000,
} as const;

export const OPPORTUNITY_CHAT_TASK_ID = 'product-hub-opportunity-chat';
export const OPPORTUNITY_CHAT_PROVIDER = 'gemini';
export const OPPORTUNITY_CHAT_MODEL = 'gemini-2.5-flash';

export interface ChatSection {
  key: string;
  heading: string;
  markdown: string;
}

/** What the model suggests: one line to the person, the section, its whole new Markdown. */
export interface ChatSuggestion {
  reply: string;
  section: string;
  markdown: string;
  also: string | null;
}

/** The PRD's sections as the prompt shows them. */
export function sectionsBlock(sections: ChatSection[]): string {
  return sections
    .map(
      (s) =>
        `### ${s.key} — ${s.heading}\n${s.markdown.slice(0, OPPORTUNITY_CHAT_LIMITS.SECTION_MAX)}`,
    )
    .join('\n\n');
}

/**
 * The model's answer, kept only when it names a section the PRD has, gives new Markdown that
 * differs from the section, and says something to the person. Anything else is no suggestion.
 */
export function readSuggestion(
  text: string,
  sections: ChatSection[],
): ChatSuggestion | null {
  let raw: unknown;
  try {
    raw = JSON.parse(
      text
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/```$/, ''),
    );
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if (o.changes !== true) return null;
  const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const section = sections.find((s) => s.key === str(o.section));
  const markdown = str(o.markdown);
  const reply = str(o.reply);
  if (!section || !markdown || !reply) return null;
  if (markdown === section.markdown.trim()) return null;
  const also = str(o.also);
  return {
    reply: reply.slice(0, 600),
    section: section.key,
    markdown,
    also: also ? also.slice(0, 400) : null,
  };
}

/** The words the Hub agent gets for a message that isn't a change. */
export function hubWords(input: {
  code: string;
  title: string;
  ideaId: string;
  body: string;
}): string {
  return `About the Opportunity ${input.code} "${input.title}" (idea ${input.ideaId}), someone writes: ${input.body}`;
}
