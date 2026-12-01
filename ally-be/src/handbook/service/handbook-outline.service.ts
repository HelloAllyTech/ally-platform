import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { LlmTask } from 'src/learn/enum/llm-task.enum';
import {
  HANDBOOK_NAME_MAX_OUTPUT_TOKENS,
  HANDBOOK_NAMING_NOTES_PER_CHAPTER,
  HANDBOOK_ORDER_MAX_OUTPUT_TOKENS,
  HANDBOOK_ORDER_TASK_ID,
  HANDBOOK_OUTLINE_NAME_TASK_ID,
} from '../constants/handbook-generation.constants';
import {
  buildNameUserPrompt,
  buildOrderUserPrompt,
  buildRootOrderUserPrompt,
  HANDBOOK_NAME_SYSTEM,
  HANDBOOK_ORDER_SYSTEM,
  HANDBOOK_ROOT_ORDER_SYSTEM,
} from '../constants/handbook-generation.prompt';
import { HandbookNode } from '../entity/handbook-node.entity';
import {
  HandbookErrorCode,
  HandbookNodeStatus,
  HandbookNodeType,
} from '../enum/handbook.enum';
import {
  buildSkeleton,
  byCentrality,
  centroidOf,
  SkeletonSection,
} from '../util/cluster.util';
import { HandbookProcessingError } from '../util/handbook-error.util';
import {
  applyOrder,
  clampTitle,
  cleanTitle,
  ensureBrief,
  levelFromChildren,
  levelFromNotes,
  prerequisitesInOrder,
  uniqueSlugs,
} from '../util/outline.util';
import { AssignTarget, assignByMargin } from '../util/update.util';
import { dot, fromBuffer, toBuffer } from '../util/vector.util';
import { HandbookEmbeddingService } from './handbook-embedding.service';
import { HandbookModelService } from './handbook-model.service';
import {
  EngineNote,
  HandbookTreeService,
  queryRows,
  TreeNode,
} from './handbook-tree.service';

/** What a phase needs from the run that drives it. Implemented by `HandbookRunService`. */
export interface GenerationContext {
  handbookId: string;
  runId: string;
  /** Add to the run's spend (persisted at once). */
  spend(usd: number): Promise<void>;
  /** Before every paid step: 'stop' when the run was cancelled or the spending limit is reached. */
  checkpoint(inFlight?: number): Promise<'go' | 'stop'>;
  cursor: Record<string, unknown>;
  saveCursor(): Promise<void>;
}

export interface Assignment {
  /** Chapter id → newly matched key point ids. */
  added: Map<string, string[]>;
  /** Key points that fit no existing chapter: the orphan pool, the restructure step's input. */
  orphans: EngineNote[];
  /** Orphans that matched a chapter strongly but lost on the margin (torn between two). */
  ambiguous: number;
}

const beginnerShare = (levels: string[]) =>
  levels.length
    ? levels.filter((l) => l === 'beginner').length / levels.length
    : 0;

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/**
 * Sorting and outlining (plans/book-ai §6): key points → a three-level skeleton (code, free), then
 * names, briefs, learning order and prerequisites (models), with every rule re-applied in code.
 * Each step is persisted as it finishes, so a stop or a crash resumes without paying twice.
 */
@Injectable()
export class HandbookOutlineService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tree: HandbookTreeService,
    private readonly model: HandbookModelService,
    private readonly embedder: HandbookEmbeddingService,
  ) {}

  // ── Sorting (free) ──────────────────────────────────────────────────────────────────────────

  /**
   * First generation: cluster every key point into the skeleton and store it as placeholder nodes.
   * If an earlier, never-published attempt left a tree built from exactly these key points, reuse
   * it (its names and written chapters too) instead of paying again.
   */
  async sortFirst(
    handbookId: string,
  ): Promise<{ reused: boolean; chapters: number }> {
    const notes = await this.tree.notes(handbookId);
    if (!notes.length)
      throw new HandbookProcessingError(HandbookErrorCode.NO_MATERIAL);

    const existing = await this.tree.activeTree(handbookId);
    if (existing.length) {
      const chapters = existing.filter(
        (n) => n.type === HandbookNodeType.CHAPTER,
      );
      const assigned = new Set(chapters.flatMap((c) => c.noteIds));
      const same =
        assigned.size === notes.length &&
        notes.every((n) => assigned.has(n.id));
      if (same && chapters.every((c) => c.noteIds.length > 0)) {
        return { reused: true, chapters: chapters.length };
      }
      // Leftovers of an attempt that never published: nobody has seen them.
      await this.dataSource.query(
        `UPDATE "handbook_nodes" SET "status" = 'tombstoned', "updated_at" = now()
          WHERE "handbook_id" = $1 AND "status" = 'active'`,
        [handbookId],
      );
    }

    const skeleton = buildSkeleton(notes.map((n) => n.vector));
    const count = await this.dataSource.transaction((m) =>
      this.storeSkeleton(m, handbookId, skeleton, notes),
    );
    return { reused: false, chapters: count };
  }

  /** Placeholder nodes in a default order (beginner-heavy and central first) plus their key points. */
  private async storeSkeleton(
    m: EntityManager,
    handbookId: string,
    skeleton: SkeletonSection[],
    notes: EngineNote[],
  ): Promise<number> {
    const vectors = notes.map((n) => n.vector);
    const levelsOf = (idx: number[]) => idx.map((i) => notes[i].level);
    const sections = [...skeleton].sort(
      (a, b) =>
        beginnerShare(
          levelsOf(
            b.subsections.flatMap((s) => s.chapters.flatMap((c) => c.notes)),
          ),
        ) -
        beginnerShare(
          levelsOf(
            a.subsections.flatMap((s) => s.chapters.flatMap((c) => c.notes)),
          ),
        ),
    );
    const linkNodes: string[] = [];
    const linkNotes: string[] = [];
    let chapterTotal = 0;

    for (const [si, sec] of sections.entries()) {
      const subs = [...sec.subsections].sort(
        (a, b) =>
          beginnerShare(levelsOf(b.chapters.flatMap((c) => c.notes))) -
          beginnerShare(levelsOf(a.chapters.flatMap((c) => c.notes))),
      );
      const chapterLevels: string[] = [];
      const section = await m.save(
        m.create(HandbookNode, {
          handbookId,
          parentId: null,
          type: HandbookNodeType.SECTION,
          slug: `section-${si + 1}`,
          title: `Section ${si + 1}`,
          position: si,
        }),
      );
      for (const [ui, sub] of subs.entries()) {
        const chapters = [...sub.chapters].sort(
          (a, b) =>
            beginnerShare(levelsOf(b.notes)) -
              beginnerShare(levelsOf(a.notes)) ||
            dot(b.centroid, sub.centroid) - dot(a.centroid, sub.centroid),
        );
        const subsection = await m.save(
          m.create(HandbookNode, {
            handbookId,
            parentId: section.id,
            type: HandbookNodeType.SUBSECTION,
            slug: `part-${ui + 1}`,
            title: `Part ${si + 1}.${ui + 1}`,
            position: ui,
          }),
        );
        const levels: string[] = [];
        for (const [ci, ch] of chapters.entries()) {
          const level = levelFromNotes(levelsOf(ch.notes));
          levels.push(level);
          const node = await m.save(
            m.create(HandbookNode, {
              handbookId,
              parentId: subsection.id,
              type: HandbookNodeType.CHAPTER,
              slug: `chapter-${ci + 1}`,
              title: `Chapter ${si + 1}.${ui + 1}.${ci + 1}`,
              brief: '',
              level,
              position: ci,
              prerequisiteIds: [],
            }),
          );
          for (const i of byCentrality(vectors, ch.notes, ch.centroid)) {
            linkNodes.push(node.id);
            linkNotes.push(notes[i].id);
          }
          chapterTotal += 1;
        }
        await m.update(
          HandbookNode,
          { id: subsection.id },
          { level: levelFromChildren(levels) },
        );
        chapterLevels.push(...levels);
      }
      await m.update(
        HandbookNode,
        { id: section.id },
        { level: levelFromChildren(chapterLevels) },
      );
    }

    for (let i = 0; i < linkNodes.length; i += 2_000) {
      await m.query(
        `INSERT INTO "handbook_node_notes" ("node_id", "note_id")
         SELECT unnest($1::uuid[]), unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
        [linkNodes.slice(i, i + 2_000), linkNotes.slice(i, i + 2_000)],
      );
    }
    return chapterTotal;
  }

  /**
   * Update runs: match key points that are in no chapter yet to the chapter whose brief (or key
   * point centroid) they are closest to, with a margin rule (`assignByMargin`): a strong match
   * that clearly beats the runner-up → that chapter changes; otherwise the key point waits in the
   * orphan pool. Assignments are persisted in `handbook_node_notes`; the pool is simply every
   * ready key point no active chapter holds. `apply: false` is the free preview.
   */
  async assign(handbookId: string, apply: boolean): Promise<Assignment> {
    const notes = await this.tree.notes(handbookId);
    const tree = await this.tree.activeTree(handbookId);
    const chapters = tree.filter((n) => n.type === HandbookNodeType.CHAPTER);
    const assigned = new Set(chapters.flatMap((c) => c.noteIds));
    const fresh = notes.filter((n) => !assigned.has(n.id));
    const added = new Map<string, string[]>();
    if (!fresh.length || !chapters.length)
      return { added, orphans: fresh, ambiguous: 0 };

    const vecById = new Map(notes.map((n) => [n.id, n.vector]));
    const briefs = new Map(
      queryRows<{ id: string; e: Buffer | null }>(
        await this.dataSource.query(
          `SELECT "id", "brief_embedding" AS "e" FROM "handbook_nodes" WHERE "id" = ANY($1::uuid[])`,
          [chapters.map((c) => c.id)],
        ),
      ).map((r) => [r.id, r.e ? fromBuffer(r.e) : null]),
    );
    // Hidden chapters take no new material: an admin took them down.
    const targets: AssignTarget[] = chapters
      .filter((c) => !c.hidden)
      .map((c) => ({
        id: c.id,
        brief: briefs.get(c.id) ?? null,
        centroid: c.noteIds.length
          ? centroidOf(
              c.noteIds
                .map((id) => vecById.get(id))
                .filter((v): v is Float32Array => !!v),
            )
          : null,
      }));
    const res = assignByMargin(fresh, targets);
    for (const [k, v] of res.added) added.set(k, v);
    const freshById = new Map(fresh.map((n) => [n.id, n]));
    const orphans = res.orphans.map((id) => freshById.get(id)!);

    if (apply && added.size) {
      const nodeIds: string[] = [];
      const noteIds: string[] = [];
      for (const [nodeId, ids] of added) {
        for (const id of ids) {
          nodeIds.push(nodeId);
          noteIds.push(id);
        }
      }
      await this.dataSource.query(
        `INSERT INTO "handbook_node_notes" ("node_id", "note_id")
         SELECT unnest($1::uuid[]), unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
        [nodeIds, noteIds],
      );
    }
    return { added, orphans, ambiguous: res.ambiguous };
  }

  // ── Outlining (paid) ────────────────────────────────────────────────────────────────────────

  /**
   * Name every chapter (cheap model, one call per subsection), then each section's subsections,
   * order and prerequisites (strong model, one call per section), then the order of the sections
   * (one call). A step is skipped when the tree shows it already done (a chapter with a brief is
   * named; a section with a brief is ordered), so resuming never repeats a paid call.
   */
  async outline(ctx: GenerationContext): Promise<'done' | 'stop'> {
    const notes = await this.tree.notes(ctx.handbookId);
    const noteById = new Map(notes.map((n) => [n.id, n]));
    let tree = await this.tree.activeTree(ctx.handbookId);
    const kids = (id: string | null) =>
      tree
        .filter((n) => n.parentId === id)
        .sort((a, b) => a.position - b.position);

    // 1. Chapter names and briefs, one subsection at a time.
    for (const section of kids(null)) {
      for (const sub of kids(section.id)) {
        const chapters = kids(sub.id);
        if (chapters.every((c) => c.brief.trim())) continue;
        if ((await ctx.checkpoint()) === 'stop') return 'stop';
        await this.nameChapters(ctx, chapters, noteById);
      }
    }
    tree = await this.tree.activeTree(ctx.handbookId);

    // 2. Each section: subsection names, learning order, prerequisites.
    for (const section of kids(null)) {
      if (section.brief.trim()) continue;
      if ((await ctx.checkpoint()) === 'stop') return 'stop';
      await this.orderSection(ctx, section, tree);
    }
    tree = await this.tree.activeTree(ctx.handbookId);

    // 3. The order of the sections themselves.
    const sections = kids(null);
    if (sections.length > 1 && !ctx.cursor.rootOrdered) {
      if ((await ctx.checkpoint()) === 'stop') return 'stop';
      await this.orderRoot(ctx, sections, tree);
    }
    ctx.cursor.rootOrdered = true;
    await ctx.saveCursor();

    await this.finalise(ctx.handbookId);
    return 'done';
  }

  private async nameChapters(
    ctx: GenerationContext,
    chapters: TreeNode[],
    noteById: Map<string, EngineNote>,
  ): Promise<void> {
    const refs = chapters.map((_, i) => `c${i + 1}`);
    const groups = chapters.map((c, i) => ({
      ref: refs[i],
      points: centralNotes(
        c.noteIds,
        noteById,
        HANDBOOK_NAMING_NOTES_PER_CHAPTER,
      ).map((n) => n.text),
    }));
    const res = await this.model.json(
      {
        taskId: HANDBOOK_OUTLINE_NAME_TASK_ID,
        task: LlmTask.HANDBOOK_OUTLINE,
        system: HANDBOOK_NAME_SYSTEM,
        prompt: buildNameUserPrompt(groups),
        maxTokens: HANDBOOK_NAME_MAX_OUTPUT_TOKENS,
        handbookId: ctx.handbookId,
        runId: ctx.runId,
      },
      (raw) => {
        const list = Array.isArray(raw.chapters) ? raw.chapters : [];
        const map = new Map<string, { title: string | null; brief: string }>();
        for (const item of list) {
          const o = (item ?? {}) as Record<string, unknown>;
          if (typeof o.ref === 'string' && refs.includes(o.ref)) {
            map.set(o.ref, {
              title: cleanTitle(o.title),
              brief: typeof o.brief === 'string' ? o.brief : '',
            });
          }
        }
        return map.size >= Math.ceil(refs.length / 2) ? map : null;
      },
    );
    await ctx.spend(res.costUsd);
    if (!res.value) {
      throw new HandbookProcessingError(
        res.errorCode ?? HandbookErrorCode.MODEL_OUTPUT_UNUSABLE,
      );
    }

    // Titles: the model's, clamped to the limit; a missing one falls back to the key points' topic.
    const titles = chapters.map((c, i) => {
      const t = res.value!.get(refs[i])?.title;
      if (t) return clampTitle(t);
      const topics = c.noteIds
        .map((id) => noteById.get(id)?.topicHint)
        .filter(Boolean) as string[];
      return clampTitle(capitalise(mostCommon(topics) ?? c.title));
    });
    const slugs = uniqueSlugs(titles);
    await this.dataSource.transaction(async (m) => {
      for (const [i, c] of chapters.entries()) {
        const neighbours = titles.filter((_, j) => j !== i);
        await m.update(
          HandbookNode,
          { id: c.id },
          {
            title: titles[i],
            slug: `~${c.id}`, // temporary, so renames never collide mid-way
            brief: ensureBrief(res.value!.get(refs[i])?.brief, neighbours),
          },
        );
      }
      for (const [i, c] of chapters.entries()) {
        await m.update(HandbookNode, { id: c.id }, { slug: slugs[i] });
      }
    });
  }

  private async orderSection(
    ctx: GenerationContext,
    section: TreeNode,
    tree: TreeNode[],
  ): Promise<void> {
    const kids = (id: string) =>
      tree
        .filter((n) => n.parentId === id)
        .sort((a, b) => a.position - b.position);
    const subs = kids(section.id);
    const subRef = new Map(subs.map((s, i) => [`s${i + 1}`, s]));
    const chapterRef = new Map<string, TreeNode>();
    let k = 0;
    const payload = subs.map((s, i) => ({
      ref: `s${i + 1}`,
      chapters: kids(s.id).map((c) => {
        const ref = `c${++k}`;
        chapterRef.set(ref, c);
        return { ref, title: c.title, level: c.level, brief: c.brief };
      }),
    }));

    const res = await this.model.json(
      {
        taskId: HANDBOOK_ORDER_TASK_ID,
        task: LlmTask.HANDBOOK_ORDER,
        system: HANDBOOK_ORDER_SYSTEM,
        prompt: buildOrderUserPrompt(payload),
        maxTokens: HANDBOOK_ORDER_MAX_OUTPUT_TOKENS,
        handbookId: ctx.handbookId,
        runId: ctx.runId,
      },
      (raw) => {
        const sec = (raw.section ?? {}) as Record<string, unknown>;
        return cleanTitle(sec.title) ? raw : null;
      },
    );
    await ctx.spend(res.costUsd);
    if (!res.value) {
      throw new HandbookProcessingError(
        res.errorCode ?? HandbookErrorCode.MODEL_OUTPUT_UNUSABLE,
      );
    }
    const raw = res.value;
    const sec = raw.section as Record<string, unknown>;
    const subInfo = new Map<string, Record<string, unknown>>();
    for (const s of Array.isArray(raw.subsections) ? raw.subsections : []) {
      const o = (s ?? {}) as Record<string, unknown>;
      if (typeof o.ref === 'string') subInfo.set(o.ref, o);
    }

    const subOrder = applyOrder([...subRef.keys()], raw.subsectionOrder);
    const subTitles = subOrder.map((ref) =>
      clampTitle(cleanTitle(subInfo.get(ref)?.title) ?? subRef.get(ref)!.title),
    );
    const subSlugs = uniqueSlugs(subTitles);

    // Chapter order inside each subsection, then prerequisites that only point backwards.
    const reading: string[] = [];
    const chapterPositions = new Map<string, number>();
    for (const ref of subOrder) {
      const s = subRef.get(ref)!;
      const mine = [...chapterRef.entries()]
        .filter(([, c]) => c.parentId === s.id)
        .map(([r]) => r);
      const order = applyOrder(mine, subInfo.get(ref)?.chapterOrder);
      order.forEach((r, i) => {
        chapterPositions.set(chapterRef.get(r)!.id, i);
        reading.push(chapterRef.get(r)!.id);
      });
    }
    const proposed: Record<string, string[]> = {};
    const pre = (raw.prerequisites ?? {}) as Record<string, unknown>;
    for (const [ref, list] of Object.entries(pre)) {
      const c = chapterRef.get(ref);
      if (!c || !Array.isArray(list)) continue;
      proposed[c.id] = list
        .map((r) => (typeof r === 'string' ? chapterRef.get(r)?.id : undefined))
        .filter((x): x is string => !!x);
    }
    const prereqs = prerequisitesInOrder(reading, proposed);

    await this.dataSource.transaction(async (m) => {
      await m.update(
        HandbookNode,
        { id: section.id },
        {
          title: clampTitle(cleanTitle(sec.title)!),
          // A section with a brief is "ordered"; resume relies on it never being empty here.
          brief:
            typeof sec.brief === 'string' && sec.brief.trim()
              ? sec.brief.trim()
              : `${clampTitle(cleanTitle(sec.title)!)}.`,
        },
      );
      for (const [i, ref] of subOrder.entries()) {
        const s = subRef.get(ref)!;
        await m.update(HandbookNode, { id: s.id }, { slug: `~${s.id}` });
        await m.update(
          HandbookNode,
          { id: s.id },
          {
            title: subTitles[i],
            brief:
              typeof subInfo.get(ref)?.brief === 'string'
                ? String(subInfo.get(ref)!.brief)
                : '',
            position: i,
          },
        );
      }
      for (const [i, ref] of subOrder.entries()) {
        await m.update(
          HandbookNode,
          { id: subRef.get(ref)!.id },
          { slug: subSlugs[i] },
        );
      }
      for (const [id, position] of chapterPositions) {
        await m.update(
          HandbookNode,
          { id },
          { position, prerequisiteIds: prereqs[id] ?? [] },
        );
      }
    });
  }

  private async orderRoot(
    ctx: GenerationContext,
    sections: TreeNode[],
    tree: TreeNode[],
  ): Promise<void> {
    const refs = sections.map((_, i) => `x${i + 1}`);
    const res = await this.model.json(
      {
        taskId: HANDBOOK_ORDER_TASK_ID,
        task: LlmTask.HANDBOOK_ORDER,
        system: HANDBOOK_ROOT_ORDER_SYSTEM,
        prompt: buildRootOrderUserPrompt(
          sections.map((s, i) => ({
            ref: refs[i],
            title: s.title,
            brief: s.brief,
            subsections: tree
              .filter((n) => n.parentId === s.id)
              .sort((a, b) => a.position - b.position)
              .map((n) => n.title),
          })),
        ),
        maxTokens: HANDBOOK_ORDER_MAX_OUTPUT_TOKENS,
        handbookId: ctx.handbookId,
        runId: ctx.runId,
      },
      (raw) => (Array.isArray(raw.sectionOrder) ? raw.sectionOrder : null),
    );
    await ctx.spend(res.costUsd);
    // Not fatal: the default order (beginner-heavy first) stands if the reply is unusable.
    const order = applyOrder(refs, res.value);
    await this.dataSource.transaction(async (m) => {
      for (const [i, ref] of order.entries()) {
        await m.update(
          HandbookNode,
          { id: sections[refs.indexOf(ref)].id },
          { position: i },
        );
      }
    });
  }

  /** Free tidy-up: section slugs, levels, and brief embeddings for update matching. */
  private async finalise(handbookId: string): Promise<void> {
    const tree = await this.tree.activeTree(handbookId);
    const kids = (id: string | null) =>
      tree
        .filter((n) => n.parentId === id)
        .sort((a, b) => a.position - b.position);
    const sections = kids(null);
    const slugs = uniqueSlugs(sections.map((s) => s.title));
    await this.dataSource.transaction(async (m) => {
      for (const s of sections)
        await m.update(HandbookNode, { id: s.id }, { slug: `~${s.id}` });
      for (const [i, s] of sections.entries()) {
        const subLevels: string[] = [];
        for (const sub of kids(s.id)) {
          const level = levelFromChildren(kids(sub.id).map((c) => c.level));
          subLevels.push(level);
          await m.update(HandbookNode, { id: sub.id }, { level });
        }
        await m.update(
          HandbookNode,
          { id: s.id },
          { slug: slugs[i], level: levelFromChildren(subLevels) },
        );
      }
    });

    await this.embedMissingBriefs(handbookId);
  }

  /** Brief embeddings for chapters that have a brief but none yet (new, renamed or re-scoped). */
  async embedMissingBriefs(handbookId: string): Promise<void> {
    const missing = queryRows<{ id: string; brief: string }>(
      await this.dataSource.query(
        `SELECT "id", "brief" FROM "handbook_nodes"
          WHERE "handbook_id" = $1 AND "status" = $2 AND "type" = 'chapter'
            AND "brief_embedding" IS NULL AND "brief" <> ''`,
        [handbookId, HandbookNodeStatus.ACTIVE],
      ),
    );
    if (!missing.length) return;
    const vectors = await this.embedder.embed(
      missing.map((r) => r.brief),
      { handbookId },
    );
    for (const [i, r] of missing.entries()) {
      await this.dataSource.query(
        `UPDATE "handbook_nodes" SET "brief_embedding" = $2 WHERE "id" = $1`,
        [r.id, toBuffer(vectors[i])],
      );
    }
  }
}

/** A chapter's key points, most central first (the ones that say what it is about). */
export function centralNotes(
  noteIds: string[],
  noteById: Map<string, EngineNote>,
  limit: number,
): EngineNote[] {
  const list = noteIds
    .map((id) => noteById.get(id))
    .filter((n): n is EngineNote => !!n);
  if (list.length <= 1) return list.slice(0, limit);
  const vectors = list.map((n) => n.vector);
  const c = centroidOf(vectors);
  return byCentrality(
    vectors,
    list.map((_, i) => i),
    c,
  )
    .slice(0, limit)
    .map((i) => list[i]);
}

function mostCommon(list: string[]): string | null {
  const counts = new Map<string, number>();
  for (const x of list)
    counts.set(x.toLowerCase(), (counts.get(x.toLowerCase()) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [k, v] of [...counts].sort()) {
    if (v > n) {
      best = k;
      n = v;
    }
  }
  return best;
}

export { mostCommon };
