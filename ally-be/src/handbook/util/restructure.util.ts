import {
  HANDBOOK_IA_MAX_CHILDREN,
  HANDBOOK_MIN_NOTES_PER_CHAPTER,
  HANDBOOK_RESTRUCTURE_MAX_OP_SHARE,
  HANDBOOK_SPLIT_MIN_NOTES,
  HANDBOOK_TITLE_MAX_WORDS,
} from '../constants/handbook-generation.constants';
import {
  HandbookGateCode,
  HandbookRedirectReason,
} from '../enum/handbook.enum';
import {
  cleanTitle,
  ensureBrief,
  levelFromChildren,
  OutlineNode,
  prerequisitesInOrder,
  readingOrder,
  slugify,
  titleWords,
  validateOutline,
} from './outline.util';
import { SnapshotRow } from './run.util';

/**
 * Restructure on small inputs (plans/book-ai §7.4), as pure functions.
 *
 * A model proposes outline operations (add, split, merge, move, rename, delete); these functions
 * decide. Every operation is checked against the tree as it stands after the operations before it
 * (references, node types, at most 9 children, titles ≤ 7 words, a stated reason for every move),
 * the plan is rate-limited, and the finished tree must not break an information-architecture
 * limit (3 levels, 4–9 children, no prerequisite cycle) that the starting tree kept: when it does,
 * the last accepted operation is dropped and the plan tried again, until it holds. Node ids never
 * change; a tombstoned node keeps its id and says where its key points went.
 */

export type NodeType = 'section' | 'subsection' | 'chapter';

/** A node of the working tree as the planner sees it. Ids, titles, briefs and key point ids. */
export interface SimNode {
  id: string;
  parentId: string | null;
  type: NodeType;
  title: string;
  slug: string;
  brief: string;
  level: string;
  position: number;
  prerequisiteIds: string[];
  noteIds: string[];
  hidden: boolean;
  status: 'active' | 'tombstoned';
  mergedIntoId: string | null;
  /** Set by the plan: what happened to this node. */
  created?: boolean;
  renamed?: boolean;
  briefChanged?: boolean;
  moved?: boolean;
  notesChanged?: boolean;
}

export interface PartSpec {
  title: string;
  brief: string;
}

/** An operation on node ids. `required` marks a fix code must make (exempt from the rate limit). */
export type RestructureOp =
  | {
      op: 'add';
      group: string;
      parent: string;
      after: string | null;
      title: string;
      brief: string;
      required?: boolean;
    }
  | {
      op: 'split';
      node: string;
      parts: [PartSpec, PartSpec];
      required?: boolean;
    }
  | {
      op: 'merge';
      node: string;
      into: string;
      title?: string;
      brief?: string;
      required?: boolean;
    }
  | {
      op: 'move';
      node: string;
      to: string;
      after: string | null;
      reason: string;
      required?: boolean;
    }
  | {
      op: 'rename';
      node: string;
      title: string;
      brief?: string;
      required?: boolean;
    }
  | { op: 'delete'; node: string; required?: boolean };

export interface RestructureContext {
  /** Orphan groups the model may turn into chapters: id → key point ids. */
  groups: Map<string, string[]>;
  /** Split a chapter's key points in two (deterministic, e.g. 2-means on their embeddings). */
  partition: (noteIds: string[]) => [string[], string[]];
  /** A chapter's level from its key points. */
  levelOf: (noteIds: string[]) => string;
  newId: () => string;
  /** Operations allowed this run (required ones are exempt). */
  limit: number;
}

export type RejectReason =
  | 'unknown_node'
  | 'wrong_type'
  | 'hidden'
  | 'too_many_children'
  | 'bad_title'
  | 'missing_reason'
  | 'too_few_key_points'
  | 'no_change'
  | 'group_used'
  | 'rate_limit'
  | 'ia_limits';

export interface RestructurePlan {
  /** The whole tree after the plan, tombstones included. */
  nodes: SimNode[];
  applied: RestructureOp[];
  rejected: { op: RestructureOp; reason: RejectReason }[];
}

/** At most this many operations touch the tree in one run (at least one). */
export function restructureLimit(
  activeNodes: number,
  share = HANDBOOK_RESTRUCTURE_MAX_OP_SHARE,
): number {
  return Math.max(1, Math.floor(activeNodes * share));
}

const clone = (n: SimNode): SimNode => ({
  ...n,
  noteIds: [...n.noteIds],
  prerequisiteIds: [...n.prerequisiteIds],
});

/** A title that passes the limits, tidied, or null. Rejected, never cut: the model must comply. */
export function validTitle(raw: unknown): string | null {
  const t = cleanTitle(raw);
  if (!t || titleWords(t) > HANDBOOK_TITLE_MAX_WORDS) return null;
  return t;
}

const CHILD_TYPE: Record<NodeType, NodeType | null> = {
  section: 'subsection',
  subsection: 'chapter',
  chapter: null,
};

function kids(map: Map<string, SimNode>, parentId: string | null): SimNode[] {
  return [...map.values()]
    .filter((n) => n.status === 'active' && n.parentId === parentId)
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

function live(map: Map<string, SimNode>, id: string): SimNode | null {
  const n = map.get(id);
  return n && n.status === 'active' ? n : null;
}

/** Position just after `after` among `parent`'s children (or first). Renumbered at the end. */
function slotAfter(
  map: Map<string, SimNode>,
  parentId: string,
  after: string | null,
): number {
  if (!after) return -0.5;
  const a = live(map, after);
  return a && a.parentId === parentId ? a.position + 0.5 : -0.5;
}

function applyOne(
  map: Map<string, SimNode>,
  op: RestructureOp,
  ctx: RestructureContext,
  used: Set<string>,
): RejectReason | null {
  switch (op.op) {
    case 'add': {
      const parent = live(map, op.parent);
      if (!parent) return 'unknown_node';
      if (parent.type !== 'subsection') return 'wrong_type';
      if (parent.hidden) return 'hidden';
      const notes = ctx.groups.get(op.group);
      if (!notes) return 'unknown_node';
      if (used.has(op.group)) return 'group_used';
      if (notes.length < HANDBOOK_MIN_NOTES_PER_CHAPTER)
        return 'too_few_key_points';
      if (kids(map, parent.id).length >= HANDBOOK_IA_MAX_CHILDREN)
        return 'too_many_children';
      const title = validTitle(op.title);
      if (!title || typeof op.brief !== 'string' || !op.brief.trim())
        return 'bad_title';
      if (op.after) {
        const a = live(map, op.after);
        if (!a || a.parentId !== parent.id) return 'unknown_node';
      }
      const siblings = kids(map, parent.id).map((k) => k.title);
      const id = ctx.newId();
      map.set(id, {
        id,
        parentId: parent.id,
        type: 'chapter',
        title,
        slug: '',
        brief: ensureBrief(op.brief, siblings),
        level: ctx.levelOf(notes),
        position: slotAfter(map, parent.id, op.after),
        prerequisiteIds: [],
        noteIds: [...notes],
        hidden: false,
        status: 'active',
        mergedIntoId: null,
        created: true,
        notesChanged: true,
      });
      used.add(op.group);
      return null;
    }
    case 'split': {
      const n = live(map, op.node);
      if (!n) return 'unknown_node';
      if (n.type !== 'chapter') return 'wrong_type';
      if (n.hidden) return 'hidden';
      if (n.noteIds.length < HANDBOOK_SPLIT_MIN_NOTES)
        return 'too_few_key_points';
      if (kids(map, n.parentId).length >= HANDBOOK_IA_MAX_CHILDREN)
        return 'too_many_children';
      const parts = Array.isArray(op.parts) ? op.parts : [];
      const t1 = validTitle(parts[0]?.title);
      const t2 = validTitle(parts[1]?.title);
      if (!t1 || !t2 || t1.toLowerCase() === t2.toLowerCase())
        return 'bad_title';
      const [p1, p2] = ctx.partition(n.noteIds);
      if (
        p1.length < HANDBOOK_MIN_NOTES_PER_CHAPTER ||
        p2.length < HANDBOOK_MIN_NOTES_PER_CHAPTER
      ) {
        return 'too_few_key_points';
      }
      if (t1 !== n.title) n.renamed = true;
      n.title = t1;
      n.brief = ensureBrief(parts[0].brief, [t2]);
      n.briefChanged = true;
      n.noteIds = [...p1];
      n.notesChanged = true;
      n.level = ctx.levelOf(p1);
      const id = ctx.newId();
      map.set(id, {
        id,
        parentId: n.parentId,
        type: 'chapter',
        title: t2,
        slug: '',
        brief: ensureBrief(parts[1].brief, [t1]),
        level: ctx.levelOf(p2),
        position: n.position + 0.5,
        prerequisiteIds: [...n.prerequisiteIds],
        noteIds: [...p2],
        hidden: false,
        status: 'active',
        mergedIntoId: null,
        created: true,
        notesChanged: true,
      });
      return null;
    }
    case 'merge': {
      const from = live(map, op.node);
      const into = live(map, op.into);
      if (!from || !into || from.id === into.id) return 'unknown_node';
      if (from.type !== into.type || from.type === 'section')
        return 'wrong_type';
      if (from.hidden || into.hidden) return 'hidden';
      let title: string | null = null;
      if (op.title !== undefined && op.title !== null) {
        title = validTitle(op.title);
        if (!title) return 'bad_title';
      }
      if (from.type === 'subsection') {
        const moving = kids(map, from.id);
        const there = kids(map, into.id);
        if (moving.length + there.length > HANDBOOK_IA_MAX_CHILDREN)
          return 'too_many_children';
        const last = there.length ? there[there.length - 1].position : -1;
        moving.forEach((c, i) => {
          c.parentId = into.id;
          c.position = last + 1 + i;
          c.moved = true;
        });
      } else {
        into.noteIds = [...new Set([...into.noteIds, ...from.noteIds])];
        into.notesChanged = true;
        into.level = ctx.levelOf(into.noteIds);
      }
      if (title && title !== into.title) {
        into.title = title;
        into.renamed = true;
      }
      if (typeof op.brief === 'string' && op.brief.trim()) {
        into.brief = ensureBrief(op.brief, []);
        into.briefChanged = true;
      }
      from.noteIds = [];
      from.status = 'tombstoned';
      from.mergedIntoId = into.id;
      return null;
    }
    case 'move': {
      const n = live(map, op.node);
      const to = live(map, op.to);
      if (!n || !to) return 'unknown_node';
      if (n.type === 'section' || CHILD_TYPE[to.type] !== n.type)
        return 'wrong_type';
      if (n.hidden) return 'hidden';
      // Reading-order changes are minimised: a move must say why (§7.4).
      if (
        typeof op.reason !== 'string' ||
        op.reason.trim().split(/\s+/).length < 3
      ) {
        return 'missing_reason';
      }
      if (
        to.id !== n.parentId &&
        kids(map, to.id).length >= HANDBOOK_IA_MAX_CHILDREN
      ) {
        return 'too_many_children';
      }
      if (op.after) {
        const a = live(map, op.after);
        if (!a || a.parentId !== to.id || a.id === n.id) return 'unknown_node';
      }
      const before = kids(map, n.parentId).map((k) => k.id);
      const parentBefore = n.parentId;
      n.parentId = to.id;
      n.position = slotAfter(map, to.id, op.after);
      if (parentBefore === to.id) {
        const after = kids(map, to.id).map((k) => k.id);
        if (after.join() === before.join()) return 'no_change';
      }
      n.moved = true;
      return null;
    }
    case 'rename': {
      const n = live(map, op.node);
      if (!n) return 'unknown_node';
      if (n.hidden) return 'hidden';
      const title = validTitle(op.title);
      if (!title) return 'bad_title';
      const briefGiven = typeof op.brief === 'string' && !!op.brief.trim();
      if (title === n.title && !briefGiven) return 'no_change';
      if (title !== n.title) {
        n.title = title;
        n.renamed = true;
      }
      if (briefGiven) {
        n.brief =
          n.type === 'chapter'
            ? ensureBrief(op.brief, [])
            : String(op.brief).trim();
        n.briefChanged = true;
      }
      return null;
    }
    case 'delete': {
      const n = live(map, op.node);
      if (!n) return 'unknown_node';
      if (n.type !== 'chapter') return 'wrong_type';
      if (n.hidden) return 'hidden';
      n.status = 'tombstoned';
      n.mergedIntoId = null;
      n.noteIds = []; // back to the orphan pool; assignment places them again
      return null;
    }
    default:
      return 'wrong_type';
  }
}

/** A required op, and a delete of a chapter with no key points, never count against the limit. */
function exempt(map: Map<string, SimNode>, op: RestructureOp): boolean {
  if (op.required) return true;
  return op.op === 'delete' && (map.get(op.node)?.noteIds.length ?? 1) === 0;
}

function simulate(
  base: SimNode[],
  ops: RestructureOp[],
  ctx: RestructureContext,
): RestructurePlan {
  const map = new Map(base.map((n) => [n.id, clone(n)]));
  const used = new Set<string>();
  const applied: RestructureOp[] = [];
  const rejected: RestructurePlan['rejected'] = [];
  let budget = ctx.limit;
  for (const op of ops) {
    const free = exempt(map, op);
    if (!free && budget <= 0) {
      rejected.push({ op, reason: 'rate_limit' });
      continue;
    }
    // Check on a copy so a rejected op leaves no trace.
    const trial = new Map([...map].map(([k, v]) => [k, clone(v)]));
    const why = applyOne(trial, op, ctx, used);
    if (why) {
      rejected.push({ op, reason: why });
      continue;
    }
    map.clear();
    for (const [k, v] of trial) map.set(k, v);
    applied.push(op);
    if (!free) budget -= 1;
  }
  return { nodes: [...map.values()], applied, rejected };
}

const asOutline = (n: SimNode): OutlineNode => ({
  id: n.id,
  parentId: n.parentId,
  type: n.type,
  title: n.title,
  // Slug collisions are repaired by `tidy`, never a reason to reject an operation.
  slug: n.id,
  brief: n.brief,
  level: n.level,
  position: n.position,
  prerequisiteIds: n.prerequisiteIds,
  noteCount: n.noteIds.length,
});

/** The tree-shape issues (IA limits, cycles) of the active part of a tree, as stable keys. */
export function shapeIssues(nodes: SimNode[]): Set<string> {
  const active = nodes.filter((n) => n.status === 'active');
  return new Set(
    validateOutline(active.map(asOutline))
      .filter(
        (i) =>
          i.code === HandbookGateCode.IA_LIMITS ||
          i.code === HandbookGateCode.CYCLE,
      )
      .map((i) => `${i.code}:${i.nodeId ?? 'root'}`),
  );
}

/**
 * Apply `ops` in order, each validated, then make sure the finished tree breaks no shape limit the
 * starting tree kept (dropping the last accepted op until it does). The result is tidied:
 * positions renumbered, slugs unique among siblings, prerequisites only pointing backwards (never
 * at a removed node), parent levels recomputed.
 */
export function planRestructure(
  base: SimNode[],
  ops: RestructureOp[],
  ctx: RestructureContext,
): RestructurePlan {
  const baseline = shapeIssues(base);
  let accepted = [...ops];
  const dropped: RestructurePlan['rejected'] = [];
  let res = simulate(base, accepted, ctx);
  for (;;) {
    const issues = shapeIssues(res.nodes);
    const fresh = [...issues].some((k) => !baseline.has(k));
    if (!fresh || !res.applied.length) break;
    const last = res.applied[res.applied.length - 1];
    accepted = accepted.filter((o) => o !== last);
    dropped.push({ op: last, reason: 'ia_limits' });
    res = simulate(base, accepted, ctx);
  }
  tidy(res.nodes);
  return {
    nodes: res.nodes,
    applied: res.applied,
    rejected: [...res.rejected, ...dropped],
  };
}

/** Where a tombstoned node's readers should land: the node it merged into, followed to a live one. */
export function liveTarget(
  byId: Map<string, { status: string; mergedIntoId: string | null }>,
  id: string,
): string | null {
  const seen = new Set<string>();
  let cur: string | null = id;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = byId.get(cur);
    if (!n) return null;
    if (n.status === 'active') return cur;
    cur = n.mergedIntoId;
  }
  return null;
}

function tidy(nodes: SimNode[]): void {
  const map = new Map(nodes.map((n) => [n.id, n]));
  const parents = new Set(
    nodes.filter((n) => n.status === 'active').map((n) => n.parentId),
  );
  for (const p of parents) {
    const list = kids(map, p);
    list.forEach((k, i) => (k.position = i));
    // Slugs: kept unless new, renamed or colliding at the new parent.
    const fixed = list.filter((k) => k.slug && !k.created && !k.renamed);
    const used = new Set<string>();
    const needs: SimNode[] = [];
    for (const k of fixed) {
      if (used.has(k.slug)) needs.push(k);
      else used.add(k.slug);
    }
    for (const k of list) {
      if (!fixed.includes(k)) needs.push(k);
    }
    for (const k of needs.sort((a, b) => a.position - b.position)) {
      const base = k.created || k.renamed ? slugify(k.title) : k.slug;
      let s = base;
      for (let i = 2; used.has(s); i++) s = `${base}-${i}`;
      used.add(s);
      k.slug = s;
    }
  }
  // Prerequisites: a merged one becomes its merge target; a removed one goes; never forwards.
  const active = nodes.filter((n) => n.status === 'active');
  const proposed: Record<string, string[]> = {};
  for (const c of active.filter((n) => n.type === 'chapter')) {
    proposed[c.id] = c.prerequisiteIds
      .map((p) => liveTarget(map, p))
      .filter((p): p is string => !!p && p !== c.id);
  }
  const order = readingOrder(active.map(asOutline)).map((o) => o.id);
  const fixedPre = prerequisitesInOrder(order, proposed);
  for (const c of active.filter((n) => n.type === 'chapter')) {
    c.prerequisiteIds = fixedPre[c.id] ?? [];
  }
  // Parent levels from their children.
  for (const sub of active.filter((n) => n.type === 'subsection')) {
    const l = kids(map, sub.id).map((c) => c.level);
    if (l.length) sub.level = levelFromChildren(l);
  }
  for (const sec of active.filter((n) => n.type === 'section')) {
    const l = kids(map, sec.id).map((c) => c.level);
    if (l.length) sec.level = levelFromChildren(l);
  }
}

// ── Chapters left with too few key points (§7.9) ───────────────────────────────────────────────

/**
 * Code's own fix for every chapter with fewer than the minimum key points left (usually after a
 * document was removed): an empty chapter is deleted (readers land on its parent); a thin one is
 * merged into the most similar chapter, nearest in the tree first. When the parent would drop
 * below 4 children, the merge is paired with merging that subsection into a sibling with room.
 * Every candidate is tried through `planRestructure`, so the IA limits hold; a chapter no
 * candidate can fix stays, and the quality gate holds the version as before.
 *
 * Returns the ops to append (marked `required`), in the order to apply them.
 */
export function thinChapterFixes(
  base: SimNode[],
  ops: RestructureOp[],
  ctx: RestructureContext,
  similarity: (a: string[], b: string[]) => number,
): RestructureOp[] {
  const fixes: RestructureOp[] = [];
  let plan = planRestructure(base, ops, ctx);
  const thinNow = () =>
    plan.nodes
      .filter(
        (n) =>
          n.status === 'active' &&
          n.type === 'chapter' &&
          !n.hidden &&
          n.noteIds.length < HANDBOOK_MIN_NOTES_PER_CHAPTER,
      )
      .sort(
        (a, b) =>
          a.noteIds.length - b.noteIds.length || a.id.localeCompare(b.id),
      );
  const tried = new Set<string>();
  for (
    let t: SimNode | undefined = thinNow()[0];
    t;
    t = thinNow().find((x) => !tried.has(x.id))
  ) {
    tried.add(t.id);
    const byId = new Map(plan.nodes.map((n) => [n.id, n]));
    const sectionOf = (n: SimNode) => byId.get(n.parentId ?? '')?.parentId;
    const others = plan.nodes
      .filter(
        (n) =>
          n.status === 'active' &&
          n.type === 'chapter' &&
          !n.hidden &&
          n.id !== t.id &&
          n.noteIds.length >= HANDBOOK_MIN_NOTES_PER_CHAPTER,
      )
      .map((n) => ({
        n,
        near:
          n.parentId === t.parentId ? 2 : sectionOf(n) === sectionOf(t) ? 1 : 0,
        s: t.noteIds.length ? similarity(t.noteIds, n.noteIds) : 0,
      }))
      .sort(
        (a, b) => b.near - a.near || b.s - a.s || a.n.id.localeCompare(b.n.id),
      )
      .slice(0, 6);

    const candidates: RestructureOp[][] = [];
    if (!t.noteIds.length) candidates.push([{ op: 'delete', node: t.id }]);
    for (const o of others)
      candidates.push([{ op: 'merge', node: t.id, into: o.n.id }]);
    // Paired with folding the (now short) subsection into a sibling subsection with room.
    const parent = byId.get(t.parentId ?? '');
    const sibling = others.find((o) => o.near === 2);
    if (parent) {
      const subs = plan.nodes
        .filter(
          (n) =>
            n.status === 'active' &&
            n.type === 'subsection' &&
            !n.hidden &&
            n.id !== parent.id &&
            n.parentId === parent.parentId,
        )
        .sort((a, b) => a.position - b.position);
      const first: RestructureOp = t.noteIds.length
        ? sibling
          ? { op: 'merge', node: t.id, into: sibling.n.id }
          : { op: 'delete', node: t.id }
        : { op: 'delete', node: t.id };
      if (first.op === 'delete' || sibling) {
        for (const q of subs)
          candidates.push([
            first,
            { op: 'merge', node: parent.id, into: q.id },
          ]);
      }
    }

    for (const cand of candidates) {
      const marked = cand.map(
        (o) => ({ ...o, required: true }) as RestructureOp,
      );
      const trial = planRestructure(base, [...ops, ...fixes, ...marked], ctx);
      if (marked.every((o) => trial.applied.includes(o))) {
        fixes.push(...marked);
        plan = trial;
        break;
      }
    }
  }
  return fixes;
}

// ── Redirects (written when a version is published) ────────────────────────────────────────────

export interface RedirectRow {
  fromPath: string;
  nodeId: string;
  reason: HandbookRedirectReason;
}

/** `section/sub/chapter` paths of a snapshot's nodes (no leading slash). */
export function snapshotPaths(rows: SnapshotRow[]): Map<string, string> {
  const byId = new Map(rows.map((r) => [r.nodeId, r]));
  const out = new Map<string, string>();
  for (const r of rows) {
    const parts = [r.slug];
    const seen = new Set([r.nodeId]);
    let p = r.parentId ? byId.get(r.parentId) : undefined;
    while (p && !seen.has(p.nodeId)) {
      seen.add(p.nodeId);
      parts.unshift(p.slug);
      p = p.parentId ? byId.get(p.parentId) : undefined;
    }
    out.set(r.nodeId, parts.join('/'));
  }
  return out;
}

/**
 * Where a node that is not in `next` should send readers: the node it merged into (followed to
 * one in `next`) → `merged`; else its nearest ancestor (in `prev`) that is in `next` → `removed`.
 */
export function redirectTarget(
  nodeId: string,
  prevParent: Map<string, string | null>,
  inNext: Set<string>,
  mergedInto: Map<string, string | null>,
): { nodeId: string; reason: HandbookRedirectReason } | null {
  const seen = new Set<string>();
  let cur: string | null | undefined = mergedInto.get(nodeId);
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    if (inNext.has(cur))
      return { nodeId: cur, reason: HandbookRedirectReason.MERGED };
    cur = mergedInto.get(cur);
  }
  let p = prevParent.get(nodeId);
  const seenP = new Set<string>();
  while (p && !seenP.has(p)) {
    seenP.add(p);
    if (inNext.has(p))
      return { nodeId: p, reason: HandbookRedirectReason.REMOVED };
    const m = liveIn(p, inNext, mergedInto);
    if (m) return { nodeId: m, reason: HandbookRedirectReason.REMOVED };
    p = prevParent.get(p);
  }
  return null;
}

function liveIn(
  id: string,
  inNext: Set<string>,
  mergedInto: Map<string, string | null>,
): string | null {
  const seen = new Set<string>();
  let cur: string | null | undefined = mergedInto.get(id);
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    if (inNext.has(cur)) return cur;
    cur = mergedInto.get(cur);
  }
  return null;
}

/**
 * The redirects a switch from `prev` to `next` needs, for every chapter path readers knew: a
 * chapter still there under a new path → `moved`; one merged away → `merged` (to the chapter that
 * took its key points); one removed → `removed` (to its section or subsection). A path that is
 * live again in `next` needs none (live paths always win).
 */
export function redirectsFor(
  prev: SnapshotRow[],
  next: SnapshotRow[],
  mergedInto: Map<string, string | null>,
): RedirectRow[] {
  const prevPaths = snapshotPaths(prev);
  const nextPaths = snapshotPaths(next);
  const livePaths = new Set(
    next.map((r) => nextPaths.get(r.nodeId)!.toLowerCase()),
  );
  const inNext = new Set(next.map((r) => r.nodeId));
  const prevParent = new Map(prev.map((r) => [r.nodeId, r.parentId]));
  const out: RedirectRow[] = [];
  for (const r of prev) {
    if (r.type !== 'chapter') continue;
    const from = prevPaths.get(r.nodeId)!;
    if (livePaths.has(from.toLowerCase())) continue;
    if (inNext.has(r.nodeId)) {
      out.push({
        fromPath: from,
        nodeId: r.nodeId,
        reason: HandbookRedirectReason.MOVED,
      });
      continue;
    }
    const t = redirectTarget(r.nodeId, prevParent, inNext, mergedInto);
    if (t) out.push({ fromPath: from, ...t });
  }
  return out;
}

/** Chapters of `prev` that left the tree by a merge (for the version summary's `merged`). */
export function mergedChapterIds(
  prev: SnapshotRow[] | null,
  next: SnapshotRow[],
  mergedInto: Map<string, string | null>,
): Set<string> {
  const inNext = new Set(next.map((r) => r.nodeId));
  const out = new Set<string>();
  for (const r of prev ?? []) {
    if (r.type !== 'chapter' || inNext.has(r.nodeId)) continue;
    if (liveIn(r.nodeId, inNext, mergedInto)) out.add(r.nodeId);
  }
  return out;
}
