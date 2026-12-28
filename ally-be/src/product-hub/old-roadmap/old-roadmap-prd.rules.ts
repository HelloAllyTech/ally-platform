import {
  emptyContent,
  type PrdDocBody,
} from '../prd-document/prd-document.rules';
import type { PrdDocSectionKey } from '../prd-document/prd-document.constants';
import type { OldItemMaterial } from './old-roadmap.rules';

/**
 * An old item's PRD and brief as the Hub's PRD document (pure functions). Text is carried as it was
 * written: nothing is summarised, cut or sent to a model. The plan's PRD wins a section, then the
 * brief fills what it left empty, then the item's own free-text PRD.
 *
 * Not carried, because the Hub's document has no section for them: the technical plan and design,
 * the test plans and the UI notes. They stay on the old item and its Builder session.
 */

/** The Version menu's words, and how a refresh knows the latest version is still the copy's own. */
export const OLD_PRD_LABEL = 'From the old Roadmap';
/**
 * No user has this id. Not `HUB_AGENT_EDIT_USER_ID`: the writer replaces the Hub agent's text, but
 * people wrote or approved this, so it must be kept as a person's edit is.
 */
export const OLD_ROADMAP_EDIT_USER_ID = -1;
export const OLD_ROADMAP_EDIT_NAME = 'the old Roadmap';

export type OldPrdSections = Partial<Record<PrdDocSectionKey, string>>;

const clean = (t: unknown): string => (typeof t === 'string' ? t.trim() : '');
const bullets = (items: unknown[]): string =>
  items
    .map(clean)
    .filter(Boolean)
    .map((t) => `- ${t.replace(/\n/g, '\n  ')}`)
    .join('\n');
const blocks = (...parts: string[]): string =>
  parts.filter(Boolean).join('\n\n');

/** The headings the old free-text PRDs use (`## Summary`, `## To build`, …). */
const SECTION_OF_HEADING: Readonly<Record<string, PrdDocSectionKey>> = {
  summary: 'summary',
  problem: 'problem',
  'exists today': 'existing',
  'to build': 'requirements',
  requirements: 'requirements',
  acceptance: 'acceptance',
  'acceptance criteria': 'acceptance',
  configuration: 'configuration',
  'depends on': 'dependsOn',
  'open questions': 'openQuestions',
};

/** Free text by its `##` headings. Text under no known heading stays in Summary, heading and all. */
export function sectionsOfText(prd: string): OldPrdSections {
  const parts: { key: PrdDocSectionKey; lines: string[] }[] = [
    { key: 'summary', lines: [] },
  ];
  let fenced = false;
  for (const line of prd.replace(/\r\n/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const heading = fenced ? null : /^##\s+(.+?)\s*#*\s*$/.exec(line);
    const key = heading && SECTION_OF_HEADING[heading[1].toLowerCase()];
    if (key) parts.push({ key, lines: [] });
    else if (heading) parts.push({ key: 'summary', lines: [line] });
    else parts[parts.length - 1].lines.push(line);
  }
  const out: OldPrdSections = {};
  for (const p of parts) {
    const text = p.lines.join('\n').trim();
    if (text) out[p.key] = blocks(out[p.key] ?? '', text);
  }
  return out;
}

const EVIDENCE_SOURCE: Readonly<Record<string, string>> = {
  admin: 'said by the person who filed it',
  user_interviews: 'user interview',
  wiki: 'Ally wiki',
  codebase: 'code',
  strategy: 'strategy',
  roadmap: 'Roadmap',
  analytics: 'analytics',
};

function briefSections(b: NonNullable<OldItemMaterial['brief']>) {
  const reach = [
    clean(b.reach?.howMany) && `How many: ${clean(b.reach?.howMany)}`,
    clean(b.reach?.howOften) && `How often: ${clean(b.reach?.howOften)}`,
  ].filter(Boolean) as string[];
  const out: OldPrdSections = {
    goal: bullets(
      (b.strategicFit ?? []).map((f) =>
        [clean(f.goal), clean(f.why)].filter(Boolean).join(': '),
      ),
    ),
    reach: bullets(reach),
    evidence: bullets(
      (b.evidence ?? []).map((e) => {
        if (!clean(e.claim)) return '';
        const from = [
          EVIDENCE_SOURCE[e.source] ?? clean(e.source),
          clean(e.ref),
        ].filter(Boolean);
        return `${clean(e.claim)}${from.length ? ` (${from.join(': ')})` : ''}`;
      }),
    ),
    success: clean(b.successMetric),
    assumptions: bullets(b.assumptions ?? []),
    alternatives: bullets(b.alternativesDropped ?? []),
  };
  return out;
}

function planSections(p: NonNullable<OldItemMaterial['planPrd']>) {
  const requirements = (p.requirements ?? [])
    .map((r) => {
      const title = clean(r.title);
      const body = blocks(
        clean(r.description),
        clean(r.details),
        bullets(r.acceptanceCriteria ?? []),
      );
      return blocks(title ? `**${title}**` : '', body);
    })
    .filter(Boolean)
    .join('\n\n');
  const texts = (items?: { text?: string }[]) =>
    bullets((items ?? []).map((i) => i?.text));
  const out: OldPrdSections = {
    summary: clean(p.summary),
    problem: clean(p.problem),
    users: clean(p.usersAndContext),
    existing: clean(p.existingBehaviour),
    goal: clean(p.goals),
    scope: clean(p.nonGoals) && `**Not doing**\n\n${clean(p.nonGoals)}`,
    requirements,
    assumptions: texts(p.assumptions),
    openQuestions: texts(p.openQuestions),
  };
  return out;
}

/** Every section the old item can fill; empty when it has no PRD and no brief worth carrying. */
export function oldPrdSections(m: OldItemMaterial): OldPrdSections {
  const plan = m.planPrd ? planSections(m.planPrd) : {};
  const brief = m.brief ? briefSections(m.brief) : {};
  const text = clean(m.prd) ? sectionsOfText(clean(m.prd)) : {};
  // Both can hold assumptions, and the plan's goals and the brief's strategy fit say different
  // things: keep both sides.
  const both: OldPrdSections = {
    ...(plan.goal && brief.goal
      ? { goal: `${plan.goal}\n\n**Strategy fit**\n\n${brief.goal}` }
      : {}),
    ...(plan.assumptions && brief.assumptions
      ? { assumptions: `${plan.assumptions}\n${brief.assumptions}` }
      : {}),
  };
  const out: OldPrdSections = {};
  for (const from of [both, plan, brief, text])
    for (const [k, v] of Object.entries(from) as [PrdDocSectionKey, string][])
      if (v && !out[k]) out[k] = v;
  return out;
}

/** The version body: the sections as kept text, in the Hub's current layout. */
export function oldPrdBody(sections: OldPrdSections, at: Date): PrdDocBody {
  return {
    content: emptyContent(),
    sources: {},
    evidenceToGather: [],
    checks: 0,
    pieces: 0,
    layout: 2,
    edits: Object.fromEntries(
      Object.entries(sections).map(([k, markdown]) => [
        k,
        {
          markdown,
          userId: OLD_ROADMAP_EDIT_USER_ID,
          name: OLD_ROADMAP_EDIT_NAME,
          at: at.toISOString(),
        },
      ]),
    ),
  };
}

/** Whether a stored version already says exactly this. */
export function sameOldPrd(
  body: Pick<PrdDocBody, 'edits'> | null | undefined,
  sections: OldPrdSections,
): boolean {
  const was = Object.entries(body?.edits ?? {}).map(([k, e]) => [
    k,
    e?.markdown,
  ]);
  const now = Object.entries(sections);
  return (
    was.length === now.length &&
    now.every(([k, text]) => was.some(([w, t]) => w === k && t === text))
  );
}
