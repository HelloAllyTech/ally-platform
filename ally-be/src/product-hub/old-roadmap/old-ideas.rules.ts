import type { PrdDocSectionKey } from '../prd-document/prd-document.constants';
import { oldPrdSections } from './old-roadmap-prd.rules';
import type { IdeaStage } from 'src/product-planning/util/plan-stage.util';
import { rowIdeaStage } from '../opportunities/old-roadmap-link';
import { isEndPerson } from './old-roadmap-import.rules';
import type { OldItemMaterial } from './old-roadmap.rules';

/**
 * 12-28 (owner): open ideas from the old Roadmap come into the Hub as their writers' notes, so the
 * Hub agent proposes the good ones and the product owners decide. Pure: what a note says, and which
 * items may come. Nothing here, or in `old-ideas.import.ts`, ever writes to the old Roadmap.
 */

/** One note to bring in, by the old Roadmap's own numbers: the words are read from its rows. */
export interface OldIdeaPick {
  /** Usually one item; several become one note (a project filed as many items). */
  codes: string[];
  /** The batch the Hub agent reads it in: 1 first. */
  turn: number;
  /** Needed when several items become one note. */
  title?: string;
  /** Partly built since it was written: what is still missing, so the agent proposes only that. */
  missing?: string;
  /** Looks fully built: what is live. It still comes in, so its writer can find it and say if not. */
  built?: string;
}

/** What the import needs to know about an old item before it reads its words. */
export interface OldIdeaRow {
  id: string;
  code: string;
  type: string;
  stage: string;
  /** Set by hand on the old Roadmap; it wins over `stage`. */
  stageOverride: string | null;
  reviewState: string | null;
  source: string | null;
  createdBy: number | null;
  createdAt: Date;
  sessionId: string | null;
  /** The Hub already has an Opportunity with this number. */
  inHub: boolean;
}

export const OLD_IDEA_LIMITS = {
  /** The whole note; the Hub agent reads this much of one. */
  BODY_MAX: 4000,
  /** One part of its PRD or brief: the main points, not the document. */
  PART_MAX: 600,
  CHECK_MAX: 300,
} as const;

export const oldIdeaRef = (code: string) => `old_roadmap:${code}`;

const CODE = /^OPP-\d{1,8}$/;

/** The list as given, or why it can't be used. A wrong list stops before anything is read. */
export function readPicks(input: unknown): OldIdeaPick[] {
  if (!Array.isArray(input) || !input.length)
    throw new Error('Expected a list of ideas to bring in.');
  const seen = new Set<string>();
  return input.map((raw, i) => {
    const p = raw as Partial<OldIdeaPick>;
    const at = `Item ${i + 1}`;
    const codes = Array.isArray(p?.codes) ? p.codes.map(String) : [];
    if (!codes.length || codes.some((c) => !CODE.test(c)))
      throw new Error(`${at}: needs codes like OPP-0001.`);
    for (const c of codes) {
      if (seen.has(c)) throw new Error(`${at}: ${c} is in the list twice.`);
      seen.add(c);
    }
    if (!Number.isInteger(p.turn) || Number(p.turn) < 1)
      throw new Error(`${at}: needs a turn, 1 or more.`);
    const title = typeof p.title === 'string' ? p.title.trim() : '';
    if (codes.length > 1 && !title)
      throw new Error(`${at}: several items in one note need a title.`);
    const [missing, built] = [p.missing, p.built].map((v) =>
      typeof v === 'string' ? v.trim() : '',
    );
    if (missing && built)
      throw new Error(`${at}: is it built, or is something missing?`);
    if (Math.max(missing.length, built.length) > OLD_IDEA_LIMITS.CHECK_MAX)
      throw new Error(
        `${at}: say what is missing or built in ${OLD_IDEA_LIMITS.CHECK_MAX} characters.`,
      );
    return {
      codes,
      turn: Number(p.turn),
      ...(title ? { title } : {}),
      ...(missing ? { missing } : {}),
      ...(built ? { built } : {}),
    };
  });
}

const SETTLED: Partial<Record<IdeaStage, string>> = {
  released: 'already released',
  building: 'being built',
  not_pursuing: 'turned down on the old Roadmap',
  archived: 'archived on the old Roadmap',
};

/** One being built: it goes to the Roadmap as an Opportunity in Building, not to the agent. */
export interface BuildingPick {
  code: string;
  leaderUserId: number;
}

/** `{"notes":[…],"building":[…]}`: what comes in, and how. A bare list is all notes. */
export function readList(input: unknown): {
  notes: OldIdeaPick[];
  building: BuildingPick[];
} {
  if (Array.isArray(input)) return { notes: readPicks(input), building: [] };
  const o = (input ?? {}) as { notes?: unknown; building?: unknown };
  const building = Array.isArray(o.building) ? o.building : [];
  for (const b of building)
    if (!CODE.test(b?.code) || !Number.isInteger(b?.leaderUserId))
      throw new Error('Each item being built needs a code and who leads it.');
  return { notes: o.notes ? readPicks(o.notes) : [], building };
}

/** Why an item stays behind, or null when it may come. */
export function staysBehind(row: OldIdeaRow | undefined): string | null {
  if (!row) return 'not on the old Roadmap';
  if (row.type === 'bug') return 'a bug, which belongs in Bug Hunter';
  // Their words never reach the Hub agent (CONTEXT.md rule 2).
  if (isEndPerson(row.source)) return "an app user's own report";
  const stage = rowIdeaStage(row);
  if (SETTLED[stage]) return SETTLED[stage];
  if (row.inHub) return 'already on the new Roadmap';
  return null;
}

/** Cut at a word, so a part ends as a sentence would rather than mid-word. */
const cut = (text: string, max: number): string => {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const space = Math.max(head.lastIndexOf(' '), head.lastIndexOf('\n'));
  return `${(space > max / 2 ? head.slice(0, space) : head).trimEnd()}…`;
};

const PARTS: [PrdDocSectionKey, string][] = [
  ['problem', 'Problem'],
  ['users', 'Who it is for'],
  ['goal', 'Goal'],
  ['reach', 'Reach'],
  ['evidence', 'What backs it up'],
  ['success', 'How we would know it worked'],
];

/** The titles of what its PRD asks for: the details stay in the PRD. */
const toBuild = (m: OldItemMaterial): string =>
  (m.planPrd?.requirements ?? [])
    .map((r) => r.title?.trim())
    .filter(Boolean)
    .map((t) => `- ${t}`)
    .join('\n');

const words = (m: OldItemMaterial) =>
  m.description.replace(/\r\n/g, '\n').trim();
export const oldIdeaTitle = (m: OldItemMaterial) =>
  words(m).split('\n', 1)[0].trim();

/**
 * The note: the idea as its writer put it, then the main points of its PRD or brief. A part whose
 * words the idea already says is left out.
 */
export function oldIdeaBody(m: OldItemMaterial): string {
  const text = words(m);
  const title = oldIdeaTitle(m);
  const rest = text.slice(text.split('\n', 1)[0].length).trim();
  const sections = oldPrdSections(m);
  const parts = [
    ...PARTS.map(([key, label]) => [label, sections[key] ?? ''] as const),
    ['What it asks to build', toBuild(m)] as const,
  ]
    .filter(([, body]) => body && !text.includes(body))
    .map(
      ([label, body]) => `${label}:\n${cut(body, OLD_IDEA_LIMITS.PART_MAX)}`,
    );
  // A PRD with none of those parts still says something in its summary.
  if (!parts.length && sections.summary && !text.includes(sections.summary))
    parts.push(cut(sections.summary, OLD_IDEA_LIMITS.PART_MAX * 2));
  return cut(
    [title, rest, ...parts].filter(Boolean).join('\n\n'),
    OLD_IDEA_LIMITS.BODY_MAX,
  );
}

/** Added under the writer's words, and never as theirs: some or all of the idea is live already. */
export function withCheck(
  body: string,
  { missing, built }: Pick<OldIdeaPick, 'missing' | 'built'>,
): string {
  if (!missing && !built) return body;
  const line = `Checked when this moved here (not the writer's words): ${
    built
      ? `this looks already live, so there may be nothing left to build. Live now: ${built}`
      : `part of it is already live. Still missing: ${missing}`
  }`;
  return `${cut(body, OLD_IDEA_LIMITS.BODY_MAX - line.length - 3)}\n\n${line}`;
}

/** Several items as one note: the project's name, then each item's title. */
export function oldProjectBody(
  title: string,
  items: OldItemMaterial[],
): string {
  return cut(
    [
      title,
      `One project, written on the old Roadmap as ${items.length} items:`,
      items.map((m) => `- ${cut(oldIdeaTitle(m), 160)}`).join('\n'),
    ].join('\n\n'),
    OLD_IDEA_LIMITS.BODY_MAX,
  );
}
