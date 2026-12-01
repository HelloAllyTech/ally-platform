import { createHash } from 'crypto';
import {
  HANDBOOK_IA_MAX_CHILDREN,
  HANDBOOK_IA_MIN_CHILDREN,
  HANDBOOK_MIN_NOTES_PER_CHAPTER,
  HANDBOOK_START_PATH_MAX,
  HANDBOOK_START_PATH_TARGET,
  HANDBOOK_STYLE_VERSION,
  HANDBOOK_TITLE_MAX_WORDS,
} from '../constants/handbook-generation.constants';
import { HandbookGateCode, HandbookNodeLevel } from '../enum/handbook.enum';

/**
 * Outline rules as code (plans/book-ai §6, §8): titles, slugs, the IA limits, prerequisite order,
 * the Start here path and the idempotency hash. A model proposes; these functions decide.
 */

export interface OutlineNode {
  id: string;
  parentId: string | null;
  type: 'section' | 'subsection' | 'chapter';
  title: string;
  slug: string;
  brief: string;
  level: string;
  position: number;
  prerequisiteIds: string[];
  /** Chapters: how many key points feed it. */
  noteCount?: number;
}

export interface OutlineIssue {
  code: HandbookGateCode;
  nodeId?: string;
  title?: string;
}

const SMALL_WORDS = new Set([
  'a',
  'an',
  'and',
  'or',
  'of',
  'the',
  'to',
  'for',
  'in',
  'on',
  'with',
  'by',
  'at',
  'from',
  'is',
  'are',
]);

/** A title, tidied: one line, no wrapping quotes or trailing full stop. Null when unusable. */
export function cleanTitle(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw
    .replace(/\s+/g, ' ')
    .replace(/^["'“”‘’#*\s]+|["'“”‘’*\s]+$/g, '')
    .replace(/[.:;,]+$/, '')
    .trim();
  if (!t) return null;
  return t;
}

export function titleWords(title: string): number {
  return title.split(/\s+/).filter(Boolean).length;
}

/**
 * A title within the word limit. Too long: cut to the limit and drop dangling small words. The
 * caller prefers to ask the model again; this is the last resort so the limit always holds.
 */
export function clampTitle(
  title: string,
  max = HANDBOOK_TITLE_MAX_WORDS,
): string {
  const words = title.split(/\s+/).filter(Boolean);
  if (words.length <= max) return words.join(' ');
  const cut = words.slice(0, max);
  while (cut.length > 1 && SMALL_WORDS.has(cut[cut.length - 1].toLowerCase())) {
    cut.pop();
  }
  return cut.join(' ').replace(/[.:;,]+$/, '');
}

const NOT_COVERED_RE = /not covered here/i;

/** A brief always ends with an explicit "Not covered here" line; code adds one if the model did not. */
export function ensureBrief(brief: unknown, neighbours: string[]): string {
  let b = typeof brief === 'string' ? brief.replace(/\s+\n/g, '\n').trim() : '';
  if (!NOT_COVERED_RE.test(b)) {
    const others = neighbours.filter(Boolean).slice(0, 4);
    const tail = others.length
      ? `Not covered here: ${others.join('; ')} (see those chapters).`
      : 'Not covered here: topics with their own chapters elsewhere in the handbook.';
    b = b ? `${b}\n${tail}` : tail;
  }
  return b.slice(0, 1_500);
}

export function slugify(title: string): string {
  const s = title
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return s || 'chapter';
}

/** Slugs unique among siblings: `x`, `x-2`, `x-3`… in the order given. */
export function uniqueSlugs(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((t) => {
    const base = slugify(t);
    let s = base;
    for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
    used.add(s);
    return s;
  });
}

/** A chapter's level from its key points' levels. */
export function levelFromNotes(levels: string[]): HandbookNodeLevel {
  if (levels.length === 0) return HandbookNodeLevel.MIXED;
  const share = levels.filter((l) => l === 'beginner').length / levels.length;
  if (share >= 0.7) return HandbookNodeLevel.BEGINNER;
  if (share <= 0.3) return HandbookNodeLevel.INTERMEDIATE;
  return HandbookNodeLevel.MIXED;
}

/** A parent's level from its children's. */
export function levelFromChildren(levels: string[]): HandbookNodeLevel {
  const set = new Set(levels);
  if (set.size === 1) return levels[0] as HandbookNodeLevel;
  return HandbookNodeLevel.MIXED;
}

/**
 * Apply a model's proposed order to `refs`: unknown refs dropped, duplicates ignored, anything it
 * left out appended in the original order. The result is always a permutation of `refs`.
 */
export function applyOrder(refs: string[], proposed: unknown): string[] {
  const known = new Set(refs);
  const out: string[] = [];
  if (Array.isArray(proposed)) {
    for (const r of proposed) {
      if (typeof r === 'string' && known.has(r) && !out.includes(r))
        out.push(r);
    }
  }
  for (const r of refs) if (!out.includes(r)) out.push(r);
  return out;
}

/**
 * Keep only prerequisites that come EARLIER in reading order. That makes a cycle impossible by
 * construction, and "Helpful to have read" never points forward.
 */
export function prerequisitesInOrder(
  readingOrder: string[],
  proposed: Record<string, string[]>,
): Record<string, string[]> {
  const pos = new Map(readingOrder.map((id, i) => [id, i]));
  const out: Record<string, string[]> = {};
  for (const id of readingOrder) {
    const mine = pos.get(id)!;
    const list = (proposed[id] ?? []).filter(
      (p, i, all) => pos.has(p) && pos.get(p)! < mine && all.indexOf(p) === i,
    );
    out[id] = list.slice(0, 4);
  }
  return out;
}

/** Chapters in global reading order (section → subsection → chapter, by position). */
export function readingOrder(nodes: OutlineNode[]): OutlineNode[] {
  const kids = new Map<string | null, OutlineNode[]>();
  for (const n of nodes) {
    const list = kids.get(n.parentId) ?? [];
    list.push(n);
    kids.set(n.parentId, list);
  }
  for (const list of kids.values()) {
    list.sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
  }
  const out: OutlineNode[] = [];
  const walk = (parent: string | null) => {
    for (const n of kids.get(parent) ?? []) {
      if (n.type === 'chapter') out.push(n);
      walk(n.id);
    }
  };
  walk(null);
  return out;
}

/** Whether the prerequisite graph has a cycle (Kahn). Returns the ids on a cycle. */
export function prerequisiteCycle(nodes: OutlineNode[]): string[] {
  const chapters = nodes.filter((n) => n.type === 'chapter');
  const ids = new Set(chapters.map((c) => c.id));
  const indeg = new Map<string, number>();
  const out = new Map<string, string[]>();
  for (const c of chapters) indeg.set(c.id, 0);
  for (const c of chapters) {
    for (const p of c.prerequisiteIds) {
      if (!ids.has(p)) continue;
      indeg.set(c.id, (indeg.get(c.id) ?? 0) + 1);
      out.set(p, [...(out.get(p) ?? []), c.id]);
    }
  }
  const queue = [...indeg].filter(([, d]) => d === 0).map(([id]) => id);
  let seen = 0;
  while (queue.length) {
    const id = queue.shift()!;
    seen += 1;
    for (const next of out.get(id) ?? []) {
      const d = indeg.get(next)! - 1;
      indeg.set(next, d);
      if (d === 0) queue.push(next);
    }
  }
  if (seen === chapters.length) return [];
  return [...indeg].filter(([, d]) => d > 0).map(([id]) => id);
}

/**
 * The IA limits as a check (§6), used by the quality gate. Exactly three levels; at most 9
 * children everywhere; at least 4 wherever the book has enough material for 4 (a book of 6
 * chapters has one subsection, which cannot hold 4 sections); titles ≤ 7 words; every chapter has a
 * brief with "Not covered here", a level, a prerequisite list; slugs unique among siblings;
 * prerequisites form no cycle; every chapter has the minimum key points.
 */
export function validateOutline(nodes: OutlineNode[]): OutlineIssue[] {
  const issues: OutlineIssue[] = [];
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const kids = new Map<string | null, OutlineNode[]>();
  for (const n of nodes) {
    kids.set(n.parentId, [...(kids.get(n.parentId) ?? []), n]);
  }
  const chapters = nodes.filter((n) => n.type === 'chapter').length;
  const subsections = nodes.filter((n) => n.type === 'subsection').length;
  const ia = (n?: OutlineNode) =>
    issues.push({
      code: HandbookGateCode.IA_LIMITS,
      ...(n ? { nodeId: n.id, title: n.title } : {}),
    });

  const expectedChild: Record<string, OutlineNode['type'] | null> = {
    section: 'subsection',
    subsection: 'chapter',
    chapter: null,
  };
  const minFor = (type: OutlineNode['type'] | 'root'): number => {
    if (type === 'subsection')
      return Math.min(HANDBOOK_IA_MIN_CHILDREN, chapters);
    if (type === 'section')
      return Math.min(HANDBOOK_IA_MIN_CHILDREN, subsections);
    if (type === 'root') {
      return subsections >= HANDBOOK_IA_MIN_CHILDREN * HANDBOOK_IA_MIN_CHILDREN
        ? HANDBOOK_IA_MIN_CHILDREN
        : 1;
    }
    return 0;
  };

  const roots = kids.get(null) ?? [];
  if (nodes.length > 0) {
    if (roots.some((r) => r.type !== 'section')) ia();
    if (
      roots.length > HANDBOOK_IA_MAX_CHILDREN ||
      roots.length < minFor('root')
    ) {
      ia();
    }
  }

  for (const n of nodes) {
    if (n.parentId && !byId.has(n.parentId)) ia(n);
    const children = kids.get(n.id) ?? [];
    const want = expectedChild[n.type];
    if (want === null) {
      if (children.length) ia(n);
    } else {
      if (children.some((c) => c.type !== want)) ia(n);
      if (
        children.length > HANDBOOK_IA_MAX_CHILDREN ||
        children.length < Math.max(1, minFor(n.type))
      ) {
        ia(n);
      }
    }
    const slugs = children.map((c) => c.slug);
    if (new Set(slugs).size !== slugs.length) ia(n);
    if (!n.title.trim() || titleWords(n.title) > HANDBOOK_TITLE_MAX_WORDS)
      ia(n);
    if (n.type === 'chapter') {
      if (
        !NOT_COVERED_RE.test(n.brief) ||
        !n.level ||
        !Array.isArray(n.prerequisiteIds)
      ) {
        ia(n);
      }
      if ((n.noteCount ?? 0) < HANDBOOK_MIN_NOTES_PER_CHAPTER) {
        issues.push({
          code: HandbookGateCode.TOO_FEW_KEY_POINTS,
          nodeId: n.id,
          title: n.title,
        });
      }
    }
  }

  for (const id of prerequisiteCycle(nodes)) {
    issues.push({
      code: HandbookGateCode.CYCLE,
      nodeId: id,
      title: byId.get(id)?.title,
    });
  }
  // One IA issue per node is enough to act on.
  const seen = new Set<string>();
  return issues.filter((i) => {
    const key = `${i.code}:${i.nodeId ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The "Start here" path (§6.4): about eight beginner chapters in reading order, chosen across
 * sections for breadth, each only after its prerequisites. Mixed-level chapters fill a short path.
 */
export function startPath(
  nodes: OutlineNode[],
  hidden = new Set<string>(),
): string[] {
  const order = readingOrder(nodes).filter((c) => !hidden.has(c.id));
  const sectionOf = new Map<string, string>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const c of order) {
    let p = byId.get(c.parentId ?? '');
    while (p?.parentId) p = byId.get(p.parentId);
    sectionOf.set(c.id, p?.id ?? '');
  }
  const chosen = new Set<string>();
  const pick = (levels: string[]) => {
    const sections = [...new Set(order.map((c) => sectionOf.get(c.id)!))];
    let progress = true;
    while (chosen.size < HANDBOOK_START_PATH_TARGET && progress) {
      progress = false;
      for (const s of sections) {
        if (chosen.size >= HANDBOOK_START_PATH_TARGET) break;
        const next = order.find(
          (c) =>
            sectionOf.get(c.id) === s &&
            !chosen.has(c.id) &&
            levels.includes(c.level) &&
            c.prerequisiteIds.every((p) => chosen.has(p) || !byId.has(p)),
        );
        if (next) {
          chosen.add(next.id);
          progress = true;
        }
      }
    }
  };
  pick([HandbookNodeLevel.BEGINNER]);
  if (chosen.size < HANDBOOK_START_PATH_TARGET) {
    pick([HandbookNodeLevel.BEGINNER, HandbookNodeLevel.MIXED]);
  }
  return order
    .filter((c) => chosen.has(c.id))
    .map((c) => c.id)
    .slice(0, HANDBOOK_START_PATH_MAX);
}

/**
 * The idempotency key (§7.2): same key points, same brief, same style and voice → same hash → the
 * chapter is not written again and costs nothing.
 */
export function inputHash(
  noteIds: string[],
  brief: string,
  voice: string,
  styleVersion = HANDBOOK_STYLE_VERSION,
): string {
  return createHash('sha256')
    .update([...noteIds].sort().join(','))
    .update('\n')
    .update(brief)
    .update('\n')
    .update(`${styleVersion}:${voice}`)
    .digest('hex');
}
