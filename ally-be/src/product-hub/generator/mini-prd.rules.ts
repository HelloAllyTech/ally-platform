import {
  PRD_DOC_HEADINGS,
  PRD_DOC_SECTIONS_V2,
} from '../prd-document/prd-document.constants';
import {
  docSectionsOf,
  sectionMarkdown,
  type PrdDocBody,
} from '../prd-document/prd-document.rules';

/**
 * What the product owner reads beside a draft's case answers before deciding: who can do what,
 * what Ally already has and what is left out. No technical plan: the PRD writer adds it once the
 * draft is accepted. ally-ai holds the same limits (generator/mini_prd.py).
 */
export interface MiniPrd {
  userStories: string[];
  existing: string[];
  notIncluded: string[];
}

export const MINI_PRD_LIMITS = { ITEMS_MAX: 5, TEXT_MAX: 400 } as const;

/** The PRD a rejection is packed with, at most (the newest `PRD_MAX_COUNT` of them). */
export const REJECTED_PRD_LIMITS = {
  PRD_MAX_CHARS: 3000,
  PRD_MAX_COUNT: 60,
} as const;

const lines = (raw: unknown): string[] =>
  (Array.isArray(raw) ? raw : [])
    .filter((x): x is string => typeof x === 'string')
    .map((x) => x.replace(/\s+/g, ' ').trim())
    .filter((x) => !!x && x.length <= MINI_PRD_LIMITS.TEXT_MAX)
    .slice(0, MINI_PRD_LIMITS.ITEMS_MAX);

/** The mini PRD a run sent, or null (an older ally-ai sends none, and the draft still stands). */
export function parseMiniPrd(raw: unknown): MiniPrd | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const out: MiniPrd = {
    userStories: lines(r.userStories),
    existing: lines(r.existing),
    notIncluded: lines(r.notIncluded),
  };
  return out.userStories.length || out.existing.length || out.notIncluded.length
    ? out
    : null;
}

const bullets = (items: string[]) => items.map((x) => `- ${x}`).join('\n');

/** The accepted draft's PRD sections with its mini PRD, so the Roadmap shows what was approved. */
export function withMiniPrd(
  sections: Record<string, string>,
  mini: MiniPrd | null | undefined,
): Record<string, string> {
  if (!mini) return sections;
  const out = { ...sections };
  if (mini.userStories.length) out.userStory = bullets(mini.userStories);
  if (mini.existing.length) out.existing = bullets(mini.existing);
  if (mini.notIncluded.length)
    out.scope = [out.scope, `**Not included**\n\n${bullets(mini.notIncluded)}`]
      .filter(Boolean)
      .join('\n\n');
  return out;
}

const cut = (s: string) => s.slice(0, REJECTED_PRD_LIMITS.PRD_MAX_CHARS);

/** PRD sections as text, in reading order: what the agent reads beside a rejection's reason. */
export function prdSectionsText(sections: Record<string, string>): string {
  return cut(
    PRD_DOC_SECTIONS_V2.filter((k) => sections[k]?.trim())
      .map((k) => `${PRD_DOC_HEADINGS[k]}: ${sections[k].trim()}`)
      .join('\n'),
  );
}

/** A manual Opportunity's PRD version as the same text. */
export const prdBodyText = (body: PrdDocBody): string =>
  prdSectionsText(
    Object.fromEntries(
      docSectionsOf(body).map((k) => [k, sectionMarkdown(body, k, null)]),
    ),
  );
