import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  HANDBOOK_MIN_NOTES_PER_CHAPTER,
  HANDBOOK_RESTRUCTURE_BRIEF_CHARS,
  HANDBOOK_RESTRUCTURE_MAX_OUTPUT_TOKENS,
  HANDBOOK_RESTRUCTURE_TASK_ID,
  HANDBOOK_RESTRUCTURE_TOPICS_PER_GROUP,
  HANDBOOK_SPLIT_CANDIDATE_NOTES,
} from '../constants/handbook-generation.constants';
import {
  buildRestructureSystem,
  buildRestructureUserPrompt,
  RestructureInput,
} from '../constants/handbook-generation.prompt';
import { HandbookNode } from '../entity/handbook-node.entity';
import {
  HandbookNodeLevel,
  HandbookNodeStatus,
  HandbookNodeType,
} from '../enum/handbook.enum';
import { balancedClusters, centroidOf } from '../util/cluster.util';
import { levelFromNotes } from '../util/outline.util';
import {
  planRestructure,
  RestructureContext,
  RestructureOp,
  RestructurePlan,
  restructureLimit,
  SimNode,
  thinChapterFixes,
} from '../util/restructure.util';
import { groupOrphans } from '../util/update.util';
import { dot } from '../util/vector.util';
import { HandbookModelService } from './handbook-model.service';
import {
  GenerationContext,
  HandbookOutlineService,
} from './handbook-outline.service';
import {
  EngineNote,
  HandbookTreeService,
  queryRows,
} from './handbook-tree.service';

/** A group of orphan key points, keyed by its smallest key point id (stable within a run). */
export interface OrphanGroup {
  id: string;
  noteIds: string[];
  centroid: Float32Array;
}

/** Everything the planner needs, built from the database for free. */
export interface RestructureSituation {
  base: SimNode[];
  groups: OrphanGroup[];
  thin: string[];
  oversized: string[];
  ctx: RestructureContext;
  similarity: (a: string[], b: string[]) => number;
  noteById: Map<string, EngineNote>;
}

/** What the preview says the restructure step will do (code's plan; the model may add more). */
export interface RestructurePreview {
  merged: { title: string; into: string }[];
  removed: { title: string }[];
  groups: OrphanGroup[];
  /** Chapter id → the chapter that takes its key points. */
  mergedInto: Map<string, string>;
  removedIds: string[];
  /** Whether the run will ask the restructure model (for the estimate). */
  needsModel: boolean;
  noteById: Map<string, EngineNote>;
}

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * Restructure on small inputs (plans/book-ai §7.4, §7.9). The model sees ONLY the outline, chapter
 * briefs (cut short) and summaries of the orphan groups (counts, level mix, topic labels, nearest
 * chapters): never a key point's text, never anything about a source. It proposes operations;
 * `planRestructure` validates every one in code; `thinChapterFixes` adds the merges and deletes
 * code must make for chapters left with too few key points. One model call per run at most, and
 * none when the same situation was already put to it.
 */
@Injectable()
export class HandbookRestructureService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tree: HandbookTreeService,
    private readonly model: HandbookModelService,
    private readonly outline: HandbookOutlineService,
  ) {}

  // ── The situation (free) ────────────────────────────────────────────────────────────────────

  /**
   * The working tree as planner nodes (tombstones included, so old prerequisites resolve), the
   * orphan pool grouped, and the flagged chapters. `extra` adds key points in memory only (the
   * preview's not-yet-persisted assignment).
   */
  async situation(
    handbookId: string,
    extra: Map<string, string[]> = new Map(),
  ): Promise<RestructureSituation> {
    const notes = await this.tree.notes(handbookId);
    const noteById = new Map(notes.map((n) => [n.id, n]));
    const all = await this.dataSource
      .getRepository(HandbookNode)
      .find({ where: { handbookId } });
    const active = await this.tree.activeTree(handbookId);
    const notesOf = new Map(active.map((n) => [n.id, n.noteIds]));
    const base: SimNode[] = all.map((n) => ({
      id: n.id,
      parentId: n.parentId ?? null,
      type: n.type,
      title: n.title,
      slug: n.slug,
      brief: n.brief,
      level: n.level,
      position: n.position,
      prerequisiteIds: n.prerequisiteIds ?? [],
      noteIds: [
        ...new Set([...(notesOf.get(n.id) ?? []), ...(extra.get(n.id) ?? [])]),
      ].sort(),
      hidden: n.hidden,
      status: n.status === HandbookNodeStatus.ACTIVE ? 'active' : 'tombstoned',
      mergedIntoId: n.mergedIntoId ?? null,
    }));

    const placed = new Set(
      base.filter((n) => n.status === 'active').flatMap((n) => n.noteIds),
    );
    const pool = notes.filter((n) => !placed.has(n.id));
    const groups: OrphanGroup[] = groupOrphans(pool).map((g) => ({
      id: g.noteIds[0],
      noteIds: g.noteIds,
      centroid: g.centroid,
    }));

    const chapters = base.filter(
      (n) => n.status === 'active' && n.type === 'chapter' && !n.hidden,
    );
    const thin = chapters
      .filter((c) => c.noteIds.length < HANDBOOK_MIN_NOTES_PER_CHAPTER)
      .map((c) => c.id);
    const oversized = chapters
      .filter((c) => c.noteIds.length >= HANDBOOK_SPLIT_CANDIDATE_NOTES)
      .map((c) => c.id);

    const vectorsOf = (ids: string[]) =>
      ids
        .map((id) => noteById.get(id)?.vector)
        .filter((v): v is Float32Array => !!v);
    const ctx: RestructureContext = {
      groups: new Map(groups.map((g) => [g.id, g.noteIds])),
      partition: (ids) => partitionInTwo(ids, noteById),
      levelOf: (ids) =>
        levelFromNotes(
          ids.map((id) => noteById.get(id)?.level).filter(Boolean) as string[],
        ),
      newId: () => randomUUID(),
      limit: restructureLimit(base.filter((n) => n.status === 'active').length),
    };
    const similarity = (a: string[], b: string[]) => {
      const va = vectorsOf(a);
      const vb = vectorsOf(b);
      return va.length && vb.length ? dot(centroidOf(va), centroidOf(vb)) : -1;
    };
    return { base, groups, thin, oversized, ctx, similarity, noteById };
  }

  /** The preview: what code will merge and remove, and the groups that may become chapters. */
  async preview(
    handbookId: string,
    extra: Map<string, string[]>,
  ): Promise<RestructurePreview> {
    const s = await this.situation(handbookId, extra);
    const fixes = thinChapterFixes(s.base, [], s.ctx, s.similarity);
    const plan = planRestructure(s.base, fixes, s.ctx);
    const title = new Map(s.base.map((n) => [n.id, n.title]));
    const merged: RestructurePreview['merged'] = [];
    const removed: RestructurePreview['removed'] = [];
    const mergedInto = new Map<string, string>();
    const removedIds: string[] = [];
    for (const op of plan.applied) {
      const node = s.base.find((n) => n.id === (op as { node: string }).node);
      if (op.op === 'merge' && node?.type === 'chapter') {
        merged.push({ title: node.title, into: title.get(op.into) ?? '' });
        mergedInto.set(node.id, op.into);
      } else if (op.op === 'delete' && node) {
        removed.push({ title: node.title });
        removedIds.push(node.id);
      }
    }
    const fingerprint = situationFingerprint(s);
    const [last] = queryRows<{ f: string | null }>(
      await this.dataSource.query(
        `SELECT "cursor"->>'restructureFingerprint' AS f FROM "handbook_runs"
          WHERE "handbook_id" = $1 AND "cursor" ? 'restructureFingerprint'
          ORDER BY "created_at" DESC LIMIT 1`,
        [handbookId],
      ),
    );
    const needsModel =
      (s.groups.length > 0 || s.thin.length > 0 || s.oversized.length > 0) &&
      last?.f !== fingerprint;
    return {
      merged,
      removed,
      groups: s.groups,
      mergedInto,
      removedIds,
      needsModel,
      noteById: s.noteById,
    };
  }

  /** A plain title for a group in the preview: its most common topic label. Admin-only. */
  static groupTitle(
    g: OrphanGroup,
    noteById: Map<string, { topicHint: string }>,
  ): string | null {
    const counts = new Map<string, number>();
    for (const id of g.noteIds) {
      const t = noteById.get(id)?.topicHint?.trim().toLowerCase();
      if (t) counts.set(t, (counts.get(t) ?? 0) + 1);
    }
    const best = [...counts].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    )[0];
    return best ? capitalise(best[0]) : null;
  }

  // ── The run's step ──────────────────────────────────────────────────────────────────────────

  /**
   * Plan and apply this run's restructure, once. The model's operations are kept in the run's
   * cursor before anything is applied (a crash never pays twice), and the tree changes plus the
   * "restructured" mark are one transaction (a crash applies all or nothing). Afterwards the pool
   * is assigned again (new chapters may now fit it) and new briefs are embedded.
   */
  async run(ctx: GenerationContext): Promise<'done' | 'stop'> {
    if (ctx.cursor.restructured) return 'done';
    const s = await this.situation(ctx.handbookId);
    const needModel =
      s.groups.length > 0 || s.thin.length > 0 || s.oversized.length > 0;

    let modelOps = decodeOps(ctx.cursor.restructureOps);
    if (needModel && modelOps === null) {
      const fingerprint = situationFingerprint(s);
      const [last] = queryRows<{ f: string | null }>(
        await this.dataSource.query(
          `SELECT "cursor"->>'restructureFingerprint' AS f FROM "handbook_runs"
            WHERE "handbook_id" = $1 AND "id" <> $2 AND "cursor" ? 'restructureFingerprint'
            ORDER BY "created_at" DESC LIMIT 1`,
          [ctx.handbookId, ctx.runId],
        ),
      );
      if (last?.f === fingerprint) {
        modelOps = []; // the same situation was already put to the model: nothing new to ask
      } else {
        if ((await ctx.checkpoint()) === 'stop') return 'stop';
        modelOps = await this.ask(ctx, s);
      }
      ctx.cursor.restructureFingerprint = fingerprint;
      ctx.cursor.restructureOps = modelOps;
      await ctx.saveCursor();
    }
    modelOps = modelOps ?? [];

    const fixes = thinChapterFixes(s.base, modelOps, s.ctx, s.similarity);
    const plan = planRestructure(s.base, [...modelOps, ...fixes], s.ctx);
    ctx.cursor.restructured = true;
    ctx.cursor.restructureApplied = plan.applied.length;
    await this.dataSource.transaction(async (m) => {
      await this.persist(m, ctx.handbookId, s.base, plan);
      await m.query(
        `UPDATE "handbook_runs" SET "cursor" = $2::jsonb, "updated_at" = now() WHERE "id" = $1`,
        [ctx.runId, JSON.stringify(ctx.cursor)],
      );
    });
    if (plan.applied.length) {
      await this.outline.assign(ctx.handbookId, true);
      await this.outline.embedMissingBriefs(ctx.handbookId);
    }
    return 'done';
  }

  /** The one model call: outline + briefs + group summaries in, operations out. */
  private async ask(
    ctx: GenerationContext,
    s: RestructureSituation,
  ): Promise<RestructureOp[]> {
    const { input, refs } = restructureInput(s);
    const res = await this.model.json(
      {
        taskId: HANDBOOK_RESTRUCTURE_TASK_ID,
        task: LlmTask.HANDBOOK_RESTRUCTURE,
        system: buildRestructureSystem(s.ctx.limit),
        prompt: buildRestructureUserPrompt(input),
        maxTokens: HANDBOOK_RESTRUCTURE_MAX_OUTPUT_TOKENS,
        handbookId: ctx.handbookId,
        runId: ctx.runId,
      },
      (raw) =>
        Array.isArray(raw.operations) ? parseOps(raw.operations, refs) : null,
    );
    await ctx.spend(res.costUsd);
    // Not fatal: an unusable reply changes nothing beyond the merges code must make anyway.
    return res.value ?? [];
  }

  /** Write the plan: node rows (stable ids, temporary slugs first), then key point links. */
  private async persist(
    m: EntityManager,
    handbookId: string,
    base: SimNode[],
    plan: RestructurePlan,
  ): Promise<void> {
    const before = new Map(base.map((n) => [n.id, n]));
    const changed = plan.nodes.filter((n) => {
      const b = before.get(n.id);
      return (
        !b ||
        b.parentId !== n.parentId ||
        b.slug !== n.slug ||
        b.title !== n.title ||
        b.brief !== n.brief ||
        b.level !== n.level ||
        b.position !== n.position ||
        b.status !== n.status ||
        b.mergedIntoId !== n.mergedIntoId ||
        b.prerequisiteIds.join() !== n.prerequisiteIds.join()
      );
    });
    if (!changed.length) return;
    for (const n of changed.filter((x) => !before.has(x.id))) {
      await m.insert(HandbookNode, {
        id: n.id,
        handbookId,
        parentId: n.parentId,
        type: n.type as HandbookNodeType,
        slug: `~${n.id}`,
        title: n.title,
        brief: n.brief,
        level: n.level as HandbookNodeLevel,
        position: n.position,
        prerequisiteIds: n.prerequisiteIds,
        status: HandbookNodeStatus.ACTIVE,
      });
    }
    // Temporary slugs so swaps and moves never trip the sibling-unique index mid-way.
    await m.query(
      `UPDATE "handbook_nodes" SET "slug" = '~' || "id"::text WHERE "id" = ANY($1::uuid[])`,
      [changed.map((n) => n.id)],
    );
    for (const n of changed) {
      const b = before.get(n.id);
      await m.update(
        HandbookNode,
        { id: n.id },
        {
          parentId: n.parentId,
          title: n.title,
          brief: n.brief,
          level: n.level as HandbookNodeLevel,
          position: n.position,
          prerequisiteIds: n.prerequisiteIds,
          status:
            n.status === 'active'
              ? HandbookNodeStatus.ACTIVE
              : HandbookNodeStatus.TOMBSTONED,
          mergedIntoId: n.mergedIntoId,
          ...(b && b.brief !== n.brief ? { briefEmbedding: null } : {}),
        },
      );
    }
    for (const n of changed.filter((x) => x.status === 'active')) {
      await m.update(HandbookNode, { id: n.id }, { slug: n.slug });
    }
    // Tombstones keep a readable slug too (paths of old versions are rebuilt from snapshots).
    for (const n of changed.filter((x) => x.status !== 'active')) {
      await m.update(
        HandbookNode,
        { id: n.id },
        { slug: before.get(n.id)?.slug ?? n.slug },
      );
    }

    // Key point links: removals first (a key point moving from A to B), then additions.
    const linkChanges = plan.nodes.filter(
      (n) => n.noteIds.join() !== (before.get(n.id)?.noteIds.join() ?? ''),
    );
    for (const n of linkChanges) {
      const keep = n.status === 'active' ? n.noteIds : [];
      await m.query(
        `DELETE FROM "handbook_node_notes" WHERE "node_id" = $1 AND NOT ("note_id" = ANY($2::uuid[]))`,
        [n.id, keep],
      );
    }
    for (const n of linkChanges.filter((x) => x.status === 'active')) {
      await m.query(
        `INSERT INTO "handbook_node_notes" ("node_id", "note_id")
         SELECT $1::uuid, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
        [n.id, n.noteIds],
      );
    }
  }
}

/** Two halves of a chapter's key points by embedding (2-means), each ≥ the minimum. Repeatable. */
export function partitionInTwo(
  ids: string[],
  noteById: Map<string, { vector: Float32Array }>,
): [string[], string[]] {
  const sorted = [...ids].filter((id) => noteById.has(id)).sort();
  if (sorted.length < 2 * HANDBOOK_MIN_NOTES_PER_CHAPTER) return [sorted, []];
  const groups = balancedClusters(
    sorted.map((id) => noteById.get(id)!.vector),
    2,
    HANDBOOK_MIN_NOTES_PER_CHAPTER,
    sorted.length - HANDBOOK_MIN_NOTES_PER_CHAPTER,
  );
  const [a, b] = groups.map((g) => g.map((i) => sorted[i]));
  return [a ?? [], b ?? []];
}

/** Stable across runs while the pool, the flagged chapters and the outline stay the same. */
export function situationFingerprint(s: RestructureSituation): string {
  const outline = s.base
    .filter((n) => n.status === 'active')
    .map((n) => `${n.id}:${n.parentId}:${n.title}`)
    .sort();
  return createHash('sha256')
    .update(
      JSON.stringify([
        s.groups.map((g) => g.noteIds),
        s.thin,
        s.oversized,
        outline,
      ]),
    )
    .digest('hex');
}

/**
 * The model's input: refs for every node and group, briefs cut short, groups summarised. Key
 * point TEXT never enters it: groups carry a count, level mix, topic labels and nearest chapters.
 */
export function restructureInput(s: RestructureSituation): {
  input: RestructureInput;
  refs: Map<string, string>;
} {
  const refs = new Map<string, string>();
  const refOf = new Map<string, string>();
  const active = s.base.filter((n) => n.status === 'active');
  const kids = (id: string | null) =>
    active
      .filter((n) => n.parentId === id)
      .sort((a, b) => a.position - b.position);
  let x = 0;
  let u = 0;
  let c = 0;
  const sections = kids(null).map((sec) => {
    const sr = `x${++x}`;
    refs.set(sr, sec.id);
    refOf.set(sec.id, sr);
    return {
      ref: sr,
      title: sec.title,
      subsections: kids(sec.id).map((sub) => {
        const ur = `s${++u}`;
        refs.set(ur, sub.id);
        refOf.set(sub.id, ur);
        return {
          ref: ur,
          title: sub.title,
          chapters: kids(sub.id).map((ch) => {
            const cr = `c${++c}`;
            refs.set(cr, ch.id);
            refOf.set(ch.id, cr);
            return {
              ref: cr,
              title: ch.title,
              level: ch.level,
              keyPoints: ch.noteIds.length,
              brief:
                ch.brief.length > HANDBOOK_RESTRUCTURE_BRIEF_CHARS
                  ? `${ch.brief.slice(0, HANDBOOK_RESTRUCTURE_BRIEF_CHARS).trim()}…`
                  : ch.brief,
            };
          }),
        };
      }),
    };
  });
  const chapters = active.filter(
    (n) => n.type === 'chapter' && !n.hidden && n.noteIds.length,
  );
  const centroids = new Map(
    chapters.map((ch) => [
      ch.id,
      centroidOf(
        ch.noteIds
          .map((id) => s.noteById.get(id)?.vector)
          .filter((v): v is Float32Array => !!v),
      ),
    ]),
  );
  const groups = s.groups.map((g, i) => {
    const ref = `g${i + 1}`;
    refs.set(ref, g.id);
    const levels = g.noteIds.map((id) => s.noteById.get(id)?.level);
    const beginners = levels.filter((l) => l === 'beginner').length;
    const topics = new Map<string, number>();
    for (const id of g.noteIds) {
      const t = s.noteById.get(id)?.topicHint?.trim().toLowerCase();
      if (t) topics.set(t, (topics.get(t) ?? 0) + 1);
    }
    return {
      ref,
      keyPoints: g.noteIds.length,
      levels: `${beginners} beginner, ${levels.length - beginners} intermediate`,
      topics: [...topics]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, HANDBOOK_RESTRUCTURE_TOPICS_PER_GROUP)
        .map(([t]) => t),
      nearest: chapters
        .map((ch) => ({ id: ch.id, s: dot(g.centroid, centroids.get(ch.id)!) }))
        .sort((a, b) => b.s - a.s || a.id.localeCompare(b.id))
        .slice(0, 3)
        .map((n) => refOf.get(n.id)!)
        .filter(Boolean),
    };
  });
  const flags = [
    ...s.thin.map((id) => ({
      ref: refOf.get(id)!,
      problem: 'thin' as const,
      keyPoints: s.base.find((n) => n.id === id)!.noteIds.length,
    })),
    ...s.oversized.map((id) => ({
      ref: refOf.get(id)!,
      problem: 'oversized' as const,
      keyPoints: s.base.find((n) => n.id === id)!.noteIds.length,
    })),
  ].filter((f) => f.ref);
  return {
    input: {
      sections,
      flags,
      groups,
      minKeyPoints: HANDBOOK_MIN_NOTES_PER_CHAPTER,
    },
    refs,
  };
}

const str = (v: unknown): string | undefined =>
  typeof v === 'string' ? v : undefined;

/** The model's operations with refs turned into ids. Anything malformed or unknown is dropped. */
export function parseOps(
  list: unknown[],
  refs: Map<string, string>,
): RestructureOp[] {
  const id = (v: unknown) => (typeof v === 'string' ? refs.get(v) : undefined);
  const out: RestructureOp[] = [];
  for (const item of list) {
    const o = (item ?? {}) as Record<string, unknown>;
    switch (o.op) {
      case 'add': {
        const group = id(o.group);
        const parent = id(o.parent);
        if (!group || !parent) break;
        out.push({
          op: 'add',
          group,
          parent,
          after: id(o.after) ?? null,
          title: str(o.title) ?? '',
          brief: str(o.brief) ?? '',
        });
        break;
      }
      case 'split': {
        const node = id(o.node);
        const parts = Array.isArray(o.parts) ? o.parts : [];
        if (!node || parts.length !== 2) break;
        const p = parts.map((x) => {
          const r = (x ?? {}) as Record<string, unknown>;
          return { title: str(r.title) ?? '', brief: str(r.brief) ?? '' };
        });
        out.push({ op: 'split', node, parts: [p[0], p[1]] });
        break;
      }
      case 'merge': {
        const node = id(o.node);
        const into = id(o.into);
        if (!node || !into) break;
        out.push({
          op: 'merge',
          node,
          into,
          ...(str(o.title) ? { title: str(o.title) } : {}),
          ...(str(o.brief) ? { brief: str(o.brief) } : {}),
        });
        break;
      }
      case 'move': {
        const node = id(o.node);
        const to = id(o.to);
        if (!node || !to) break;
        out.push({
          op: 'move',
          node,
          to,
          after: id(o.after) ?? null,
          reason: str(o.reason) ?? '',
        });
        break;
      }
      case 'rename': {
        const node = id(o.node);
        if (!node) break;
        out.push({
          op: 'rename',
          node,
          title: str(o.title) ?? '',
          ...(str(o.brief) ? { brief: str(o.brief) } : {}),
        });
        break;
      }
      case 'delete': {
        const node = id(o.node);
        if (node) out.push({ op: 'delete', node });
        break;
      }
      default:
        break;
    }
  }
  return out;
}

/** Operations kept in the run's cursor (ids and AI-written titles/briefs only). */
function decodeOps(v: unknown): RestructureOp[] | null {
  return Array.isArray(v) ? (v as RestructureOp[]) : null;
}
