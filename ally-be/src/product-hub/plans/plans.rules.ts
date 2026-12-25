/**
 * Plans saved from Claude Code (12-23, Sandeep): where they live, what a plan file looks like and
 * what the Hub copies from one. Pure rules, defined once.
 *
 * A plan is a Markdown file on the `plans` branch of the private repository, pushed there by the
 * `save-plan` skill. The Hub copies each file in once, as a note from its author marked as a plan:
 * its title and its Summary section, never the whole plan.
 */
import { CAPTURE_LIMITS } from '../capture/capture.constants';

/** Where saved plans live: a branch of their own, like the changelog's, so a save needs no review. */
export const PLAN_SOURCE = {
  REPO: 'ally-private',
  BRANCH: 'plans',
  DIR: 'plans',
} as const;

export const PLAN_LIMITS = {
  /** New plans copied in on one tick; the rest wait for the next one. */
  IMPORT_BATCH: 20,
  /** A file larger than this is not read. A plan is prose: a megabyte of it is something else. */
  FILE_MAX_BYTES: 400_000,
  TITLE_MAX: 160,
  /** `product_hub_notes.sourceRef` is varchar(200). */
  REF_MAX: 200,
} as const;

const REF_PREFIX = 'plan:';

/** The note's `sourceRef` for a plan file: the same for the same file, so it is copied in once. */
export const planRef = (path: string): string => `${REF_PREFIX}${path}`;

/** The plan file a note was copied from, or null when the note is no plan. */
export const planPathOf = (
  sourceRef: string | null | undefined,
): string | null =>
  sourceRef?.startsWith(REF_PREFIX) ? sourceRef.slice(REF_PREFIX.length) : null;

const PLAN_PATH = /^plans\/[A-Za-z0-9][A-Za-z0-9._/-]*\.md$/;

/** A plan file: Markdown under `plans/`, at any depth, never a folder's README. */
export function isPlanPath(path: string): boolean {
  if (!PLAN_PATH.test(path) || path.includes('..')) return false;
  if (/(^|\/)readme\.md$/i.test(path)) return false;
  return planRef(path).length <= PLAN_LIMITS.REF_MAX;
}

export interface ParsedPlan {
  title: string;
  /** Lower case. Who saved it: the email they sign in to Ally admin with. */
  authorEmail: string;
  /** The Summary section, or the start of the plan when it has none. */
  summary: string;
}

export type PlanProblem =
  | 'It has no header naming its author.'
  | 'Its author is not an email address.'
  | 'It has no words to copy.';

const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

const unquote = (v: string): string =>
  v
    .trim()
    .replace(/^(["'])(.*)\1$/, '$2')
    .trim();

/** The `key: value` lines between the two `---` lines at the top, and the text after them. */
function splitHeader(text: string): {
  header: Map<string, string>;
  body: string;
} | null {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines[0]?.trim() !== '---') return null;
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) return null;
  const header = new Map<string, string>();
  for (const line of lines.slice(1, end)) {
    const at = line.indexOf(':');
    if (at <= 0) continue;
    header.set(
      line.slice(0, at).trim().toLowerCase(),
      unquote(line.slice(at + 1)),
    );
  }
  return { header, body: lines.slice(end + 1).join('\n') };
}

/** The text under `## Summary`, up to the next heading of its level or higher. */
function summarySection(body: string): string | null {
  const lines = body.split('\n');
  const start = lines.findIndex((l) => /^#{1,2}\s+summary\s*$/i.test(l.trim()));
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^#{1,2}\s+\S/.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).join('\n').trim() || null;
}

const firstHeading = (body: string): string | null =>
  /^#\s+(.+)$/m.exec(body)?.[1]?.trim() || null;

/** `plans/2026-12-23-faster-onboarding.md` → "faster onboarding". */
export const titleFromPath = (path: string): string =>
  (path.split('/').pop() ?? path)
    .replace(/\.md$/i, '')
    .replace(/^\d{4}-\d{2}-\d{2}-?/, '')
    .replace(/[-_]+/g, ' ')
    .trim() || 'Plan';

/**
 * What the Hub copies from a plan file. The author is required (a note has an author); the title
 * falls back to the plan's first heading, then its file name; the summary falls back to the start
 * of the plan, so a file written by hand is still read.
 */
export function parsePlan(
  text: string,
  path: string,
):
  | { ok: true; plan: ParsedPlan }
  | { ok: false; problem: PlanProblem; authorEmail?: string } {
  const split = splitHeader(text);
  const author = split?.header.get('author');
  if (!split || !author)
    return { ok: false, problem: 'It has no header naming its author.' };
  if (!EMAIL.test(author))
    return { ok: false, problem: 'Its author is not an email address.' };
  const summary = summarySection(split.body) ?? split.body.trim();
  if (!summary)
    return {
      ok: false,
      problem: 'It has no words to copy.',
      authorEmail: author.toLowerCase(),
    };
  const title = (
    split.header.get('title') ||
    firstHeading(split.body) ||
    titleFromPath(path)
  )
    .replace(/\s+/g, ' ')
    .slice(0, PLAN_LIMITS.TITLE_MAX)
    .trim();
  return {
    ok: true,
    plan: { title, authorEmail: author.toLowerCase(), summary },
  };
}

/**
 * The note's words: the title on its own line (a note's title is its first words), then the
 * summary, in at most a note's length. A longer summary is cut and says so.
 */
export function planNoteBody(plan: ParsedPlan): string {
  const max = CAPTURE_LIMITS.WORDS_MAX;
  const body = `${plan.title}\n\n${plan.summary}`;
  return body.length <= max ? body : `${body.slice(0, max - 1).trimEnd()}…`;
}

/** What a person reads when a plan was left out: the same words for the same file and reason. */
export const planLeftOutText = (path: string, reason: string): string =>
  `A plan saved from Claude Code wasn't added to the Hub: "${titleFromPath(path).slice(0, 120)}". ${reason}`;
