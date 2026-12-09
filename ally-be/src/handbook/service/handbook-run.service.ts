import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AI_TASK_REGISTRY } from 'src/llm/constants/ai-task-registry.constants';
import {
  HANDBOOK_GRADE_TASK_ID,
  HANDBOOK_MIN_NOTES_PER_CHAPTER,
  HANDBOOK_RELATED_MAX,
  HANDBOOK_WAITING_MESSAGE,
  HANDBOOK_WRITE_CONCURRENCY,
  HANDBOOK_WRITE_TASK_ID,
  HandbookVoice,
} from '../constants/handbook-generation.constants';
import { Handbook } from '../entity/handbook.entity';
import { HandbookRun, HandbookRunIssue } from '../entity/handbook-run.entity';
import {
  HandbookErrorCode,
  HandbookGateCode,
  HandbookNodeType,
  HandbookRunKind,
  HandbookRunPhase,
  HandbookRunStatus,
} from '../enum/handbook.enum';
import { buildSkeleton, centroidOf, chapterCount } from '../util/cluster.util';
import { toErrorCode } from '../util/handbook-error.util';
import { inputHash, readingOrder } from '../util/outline.util';
import {
  canTransition,
  changeReason,
  estimateCost,
  mayStartNext,
  RESUMABLE,
  suggestedCap,
  TERMINAL,
  updateIsActionable,
  usd,
  waitingKeyPoints,
} from '../util/run.util';
import { ChapterWork, planChapterWork } from '../util/update.util';
import { dot } from '../util/vector.util';
import {
  GenerationContext,
  HandbookOutlineService,
  mostCommon,
} from './handbook-outline.service';
import { HandbookRestructureService } from './handbook-restructure.service';
import {
  HandbookTreeService,
  queryRows,
  TreeNode,
} from './handbook-tree.service';
import { HandbookVersionService } from './handbook-version.service';
import { HandbookWriterService } from './handbook-writer.service';

/** CONTRACT `Run`. Allow-listed: ids, counts, money, codes. Never key-point text. */
export interface RunView {
  id: string;
  kind: HandbookRunKind;
  status: HandbookRunStatus;
  phase: HandbookRunPhase | null;
  progress: { done: number; total: number } | null;
  spentUsd: number;
  capUsd: number | null;
  keptChapters: number;
  errorCode: string | null;
  issues: HandbookRunIssue[];
  resultVersionId: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

/** CONTRACT `Preview`. Titles and plain reasons only. */
export interface PreviewView {
  runId: string;
  firstGeneration: boolean;
  changed: { nodeId: string; title: string; reason: string }[];
  added: { title: string; reason: string }[];
  merged: { title: string; into: string }[];
  removed: { title: string }[];
  estimate: { lowUsd: number; highUsd: number; chapters: number };
  suggestedCapUsd: number;
  /** An update would change nothing readers see and ask no model: there is nothing to run. */
  nothingToDo: boolean;
  /**
   * Key points no chapter takes in yet (and no new chapter is proposed for). They are waiting for
   * more material on their topic; they are never deleted, and they are not a pending update.
   */
  waiting: { keyPoints: number; message: string | null };
}

const NO_WAITING = { keyPoints: 0, message: null };

const CHAPTER_GATES = new Set<string>([
  HandbookGateCode.DIAGRAM_BROKEN,
  HandbookGateCode.DIAGRAM_ALT_MISSING,
  HandbookGateCode.DEAD_LINK,
  HandbookGateCode.WORD_COUNT,
  HandbookGateCode.MISSING_IN_SHORT,
  HandbookGateCode.MISSING_TAKEAWAYS,
  HandbookGateCode.COPY_OVERLAP,
  HandbookGateCode.SOURCE_REFERENCE,
  HandbookGateCode.VIEWS_FORMAT,
  HandbookGateCode.RAW_HTML,
  HandbookGateCode.MISSING_CHAPTER,
]);

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

const modelFor = (taskId: string): string =>
  AI_TASK_REGISTRY.find((t) => t.id === taskId)?.defaultModel ?? 'gpt-5.4-mini';

/**
 * A generation run as a resumable state machine persisted in `handbook_runs` (plans/book-ai §6,
 * §7, CONTRACT "Generation engine rules"). The phases are sorting → outlining → writing →
 * checking → publishing; every finished step is in the database before the next starts, so a
 * deploy, a crash, the spending limit or a cancel never loses paid work, and nothing is published
 * unless every phase finished and the quality gates passed.
 *
 * Execution happens on the durable queue (`HandbookQueueService`, job type `generate`), never in
 * the request.
 */
@Injectable()
export class HandbookRunService {
  private readonly logger = new Logger(HandbookRunService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Handbook) private readonly books: Repository<Handbook>,
    @InjectRepository(HandbookRun)
    private readonly runs: Repository<HandbookRun>,
    private readonly tree: HandbookTreeService,
    private readonly outline: HandbookOutlineService,
    private readonly writer: HandbookWriterService,
    private readonly versions: HandbookVersionService,
    private readonly restructure: HandbookRestructureService,
  ) {}

  async book(slug: string): Promise<Handbook> {
    const book = await this.books.findOne({ where: { slug } });
    if (!book) throw new NotFoundException('Handbook not found');
    return book;
  }

  private async requireRun(
    handbookId: string,
    id: string,
  ): Promise<HandbookRun> {
    const run = await this.runs.findOne({ where: { id, handbookId } });
    if (!run) throw new NotFoundException('Update not found');
    return run;
  }

  // ── Read ────────────────────────────────────────────────────────────────────────────────────

  async get(slug: string, id: string): Promise<RunView> {
    const book = await this.book(slug);
    return this.view(await this.requireRun(book.id, id));
  }

  async view(run: HandbookRun): Promise<RunView> {
    const [kept] = queryRows<{ c: number }>(
      await this.dataSource.query(
        `SELECT count(DISTINCT "node_id")::int AS c FROM "handbook_chapter_versions" WHERE "created_in_run" = $1`,
        [run.id],
      ),
    );
    return {
      id: run.id,
      kind: run.kind,
      status: run.status,
      phase: run.phase ?? null,
      progress: run.progress
        ? {
            done: Number(run.progress.done) || 0,
            total: Number(run.progress.total) || 0,
          }
        : null,
      spentUsd: usd(Number(run.spentUsd)),
      capUsd:
        run.capUsd === null || run.capUsd === undefined
          ? null
          : Number(run.capUsd),
      keptChapters: kept?.c ?? 0,
      errorCode: run.errorCode ?? null,
      issues: (run.issues ?? []).map((i) => ({
        code: i.code,
        ...(i.nodeId ? { nodeId: i.nodeId } : {}),
        ...(i.title ? { title: i.title } : {}),
      })),
      resultVersionId: run.resultVersionId ?? null,
      startedAt: run.startedAt ? run.startedAt.toISOString() : null,
      finishedAt: run.finishedAt ? run.finishedAt.toISOString() : null,
    };
  }

  // ── Preview (free) ──────────────────────────────────────────────────────────────────────────

  /**
   * What an update would do, before any money is spent: embeddings and arithmetic only. Creates a
   * `previewed` run (older unconfirmed previews are cancelled) that `start` then runs.
   */
  async preview(slug: string, userId: number | null): Promise<PreviewView> {
    const book = await this.book(slug);
    const running = await this.runs.findOne({
      where: { handbookId: book.id, status: HandbookRunStatus.RUNNING },
    });
    if (running) {
      throw new ConflictException({
        message: 'An update is already running.', // COPY: needs approval
        code: HandbookErrorCode.RUN_IN_PROGRESS,
      });
    }
    const published = await this.tree.published(book.id);
    // Read before the key points: every key point of these documents is in what this looks at.
    const unconsidered = published
      ? await this.versions.unconsideredSourceIds(book.id)
      : [];
    const notes = await this.tree.notes(book.id);
    if (!notes.length) {
      throw new BadRequestException(
        // COPY: needs approval
        'There are no key points yet. Add documents and wait until they have been read.',
      );
    }
    const firstGeneration = !published;
    const tree = await this.tree.activeTree(book.id);
    const chapters = tree.filter((n) => n.type === HandbookNodeType.CHAPTER);
    const voice = book.voice as HandbookVoice;
    const writeModel = modelFor(HANDBOOK_WRITE_TASK_ID);
    const cheapModel = modelFor(HANDBOOK_GRADE_TASK_ID);

    let result: Omit<PreviewView, 'runId' | 'suggestedCapUsd'>;
    if (firstGeneration) {
      const assigned = new Set(chapters.flatMap((c) => c.noteIds));
      const reusable =
        chapters.length > 0 &&
        assigned.size === notes.length &&
        notes.every((n) => assigned.has(n.id));
      if (reusable) {
        const latest = await this.tree.latestVersions(
          chapters.map((c) => c.id),
        );
        const toWrite = chapters.filter(
          (c) =>
            !c.brief ||
            latest.get(c.id)?.inputHash !==
              inputHash(c.noteIds, c.brief, voice),
        );
        const unnamed = chapters.filter((c) => !c.brief).length;
        const sections = tree
          .filter((n) => n.parentId === null)
          .sort((a, b) => a.position - b.position);
        result = {
          firstGeneration,
          nothingToDo: false,
          waiting: NO_WAITING,
          changed: [],
          added: sections.map((s) => ({
            title: s.title,
            reason: `${countChapters(tree, s.id)} chapters`, // COPY: needs approval
          })),
          merged: [],
          removed: [],
          estimate: estimateCost({
            chaptersToWrite: toWrite.length,
            notesPerChapter: notes.length / Math.max(1, chapters.length),
            outlineChapters: unnamed,
            outlineSections: unnamed ? sections.length : 0,
            rewrites: 0,
            writeModel,
            cheapModel,
          }),
        };
      } else {
        const skeleton = buildSkeleton(notes.map((n) => n.vector));
        let idx = 0;
        const added = skeleton.map((sec) => {
          const noteIdx = sec.subsections.flatMap((s) =>
            s.chapters.flatMap((c) => c.notes),
          );
          const n = sec.subsections.reduce((a, s) => a + s.chapters.length, 0);
          idx += 1;
          const topic = mostCommon(
            noteIdx.map((i) => notes[i].topicHint).filter(Boolean),
          );
          return {
            // Topic hints are admin-only sorting labels; the real titles are written in the run.
            title: topic ? capitalise(topic) : `Section ${idx}`,
            reason: `${n} chapter${n === 1 ? '' : 's'} from ${noteIdx.length} key points`, // COPY: needs approval
          };
        });
        const total = chapterCount(notes.length);
        result = {
          firstGeneration,
          nothingToDo: false,
          waiting: NO_WAITING,
          changed: [],
          added,
          merged: [],
          removed: [],
          estimate: estimateCost({
            chaptersToWrite: total,
            notesPerChapter: notes.length / Math.max(1, total),
            outlineChapters: total,
            outlineSections: skeleton.length,
            rewrites: 0,
            writeModel,
            cheapModel,
          }),
        };
      }
    } else {
      result = await this.updatePreview(book, notes, chapters, {
        writeModel,
        cheapModel,
      });
    }

    // Nothing an update could do: its documents are accounted for, so the Overview stops asking for
    // an update. Their key points are untouched; the ones no chapter took stay waiting.
    if (published && result.nothingToDo) {
      await this.versions.markConsidered(book.id, published.id, unconsidered);
    }

    const suggestedCapUsd = suggestedCap(
      result.estimate.highUsd,
      Number(book.defaultCapUsd),
    );
    const run = await this.dataSource.transaction(async (m) => {
      await m.query(
        `UPDATE "handbook_runs" SET "status" = 'cancelled', "finished_at" = now(), "updated_at" = now()
          WHERE "handbook_id" = $1 AND "status" = 'previewed'`,
        [book.id],
      );
      return m.save(
        m.create(HandbookRun, {
          handbookId: book.id,
          kind: firstGeneration
            ? HandbookRunKind.FIRST
            : HandbookRunKind.UPDATE,
          status: HandbookRunStatus.PREVIEWED,
          preview: {
            changed: result.changed,
            added: result.added,
            merged: result.merged,
            removed: result.removed,
          },
          estimate: { ...result.estimate, suggestedCapUsd },
          cursor: {},
          createdBy: userId,
        }),
      );
    });
    return { runId: run.id, ...result, suggestedCapUsd };
  }

  /**
   * The real plan of an update, free (embeddings and arithmetic): new key points assigned with the
   * margin rule (in memory only), code's merges and removals for chapters left too thin, which
   * chapters change and whether each is revised or written in full, and the groups of new
   * material that may become chapters. The run's restructure step may also split, move or rename
   * (the model decides there, within the per-run limit); everything listed here, it will do.
   */
  private async updatePreview(
    book: Handbook,
    notes: { id: string }[],
    chapters: TreeNode[],
    models: { writeModel: string; cheapModel: string },
  ): Promise<Omit<PreviewView, 'runId' | 'suggestedCapUsd'>> {
    const voice = book.voice as HandbookVoice;
    const assignment = await this.outline.assign(book.id, false);
    const plan = await this.restructure.preview(book.id, assignment.added);
    const latest = await this.tree.latestVersions(chapters.map((c) => c.id));
    const revs = await this.tree.revisionsSinceWrite(chapters.map((c) => c.id));
    const exists = new Set(notes.map((n) => n.id));
    const titleOf = new Map(chapters.map((c) => [c.id, c.title]));
    const gone = new Set([...plan.mergedInto.keys(), ...plan.removedIds]);

    const changed: PreviewView['changed'] = [];
    let writes = 0;
    let revisions = 0;
    let regrades = 0;
    let notesTotal = 0;
    for (const c of chapters) {
      if (gone.has(c.id)) continue;
      const fresh = assignment.added.get(c.id) ?? [];
      const takesIn = [...plan.mergedInto]
        .filter(([, into]) => into === c.id)
        .map(([from]) => from);
      const ids = [
        ...new Set([
          ...c.noteIds,
          ...fresh,
          ...takesIn.flatMap(
            (id) => chapters.find((x) => x.id === id)?.noteIds ?? [],
          ),
        ]),
      ];
      if (!ids.length) continue; // left as is; the quality gate holds it
      const prev = latest.get(c.id);
      const work = planChapterWork({
        noteIds: ids,
        brief: c.brief,
        voice,
        previous: prev
          ? { noteIds: prev.noteIds, inputHash: prev.inputHash }
          : null,
        revisionsSinceWrite: revs.get(c.id) ?? 0,
        exists: (id) => exists.has(id),
      });
      if (work.mode === 'skip') continue;
      const dropped = prev
        ? prev.noteIds.filter((id) => !ids.includes(id)).length
        : 0;
      changed.push({
        nodeId: c.id,
        title: c.title,
        reason: workReason(
          work,
          fresh.length,
          dropped,
          takesIn.map((id) => titleOf.get(id) ?? ''),
        ),
      });
      notesTotal += ids.length;
      if (work.mode === 'revise') revisions += 1;
      else {
        writes += 1;
        if (prev) regrades += 1;
      }
    }

    // A group the restructure step has already seen in this very situation is not asked about
    // again, so it cannot become a chapter: it waits instead of being proposed.
    const proposed = plan.needsModel ? plan.groups : [];
    const added: PreviewView['added'] = proposed.map((g) => ({
      title:
        HandbookRestructureService.groupTitle(g, plan.noteById) ??
        'New material', // COPY: needs approval
      // COPY: needs approval
      reason: `${g.noteIds.length} new key points that fit no chapter yet: a new chapter is proposed`,
    }));
    const restructureCalls = plan.needsModel ? 1 : 0;
    const toWrite = writes + added.length;
    const waiting = waitingKeyPoints(
      assignment.orphans.map((n) => n.id),
      proposed,
    );
    return {
      firstGeneration: false,
      // The restructure step may still be asked about the outline (split, move, rename).
      nothingToDo:
        !plan.needsModel &&
        !updateIsActionable({
          changed,
          added,
          merged: plan.merged,
          removed: plan.removed,
        }),
      waiting: {
        keyPoints: waiting,
        message: waiting > 0 ? HANDBOOK_WAITING_MESSAGE : null,
      },
      changed,
      added,
      merged: plan.merged,
      removed: plan.removed,
      estimate: estimateCost({
        chaptersToWrite: toWrite,
        notesPerChapter: changed.length
          ? notesTotal / changed.length
          : HANDBOOK_MIN_NOTES_PER_CHAPTER,
        outlineChapters: 0,
        outlineSections: 0,
        rewrites: regrades,
        revisions,
        restructureCalls,
        writeModel: models.writeModel,
        cheapModel: models.cheapModel,
      }),
    };
  }

  // ── Start / resume / cancel ─────────────────────────────────────────────────────────────────

  /** Confirm a preview with a spending limit. A second click returns the same run, unchanged. */
  async start(
    slug: string,
    runId: string,
    capUsd: number,
    userId: number | null,
  ): Promise<RunView> {
    const book = await this.book(slug);
    const run = await this.requireRun(book.id, runId);
    if (run.status === HandbookRunStatus.CANCELLED) {
      throw new ConflictException(
        'This preview is out of date. Preview the changes again.',
      ); // COPY: needs approval
    }
    if (run.status !== HandbookRunStatus.PREVIEWED) return this.view(run);
    await this.toRunning(run, {
      capUsd,
      createdBy: userId ?? run.createdBy ?? null,
      fresh: true,
    });
    return this.view(await this.requireRun(book.id, runId));
  }

  /** After the spending limit, a failure or a quality hold. Finished chapters are reused. */
  async resume(slug: string, runId: string, capUsd?: number): Promise<RunView> {
    const book = await this.book(slug);
    const run = await this.requireRun(book.id, runId);
    if (run.status === HandbookRunStatus.RUNNING) return this.view(run);
    if (!RESUMABLE.includes(run.status)) {
      throw new ConflictException('This update cannot be continued.'); // COPY: needs approval
    }
    const cap =
      capUsd ??
      (run.capUsd === null || run.capUsd === undefined
        ? null
        : Number(run.capUsd));
    if (cap !== null && cap <= Number(run.spentUsd)) {
      throw new BadRequestException(
        // COPY: needs approval
        `Set a spending limit above the $${usd(Number(run.spentUsd)).toFixed(2)} already spent.`,
      );
    }
    const cursor: Record<string, unknown> = {
      ...(run.cursor ?? {}),
      recheckOnly: false,
    };
    if (run.status === HandbookRunStatus.HELD) {
      // Rewrite the chapters a gate held, once more; tree-level issues are re-checked as they are.
      // A chapter the admin has hidden since is exempt: hiding is the free way past it.
      const hidden = await this.hiddenIds(book.id);
      cursor.rewrite = [
        ...new Set(
          (run.issues ?? [])
            .filter(
              (i) =>
                i.nodeId && CHAPTER_GATES.has(i.code) && !hidden.has(i.nodeId),
            )
            .map((i) => i.nodeId!),
        ),
      ];
    }
    await this.toRunning(run, { capUsd: cap, cursor });
    return this.view(await this.requireRun(book.id, runId));
  }

  /**
   * A held update, checked again with NO model calls: the quality gates re-run over the chapter
   * versions already written (an admin may have hidden the problem chapters meanwhile), then the
   * version publishes or stays held. Runs on the durable queue like any run, so a deploy midway
   * never strands it; `recheckOnly` makes the worker skip straight to checking.
   */
  async recheck(slug: string, runId: string): Promise<RunView> {
    const book = await this.book(slug);
    const run = await this.requireRun(book.id, runId);
    if (run.status === HandbookRunStatus.RUNNING) return this.view(run);
    if (run.status !== HandbookRunStatus.HELD) {
      throw new ConflictException(
        'Only an update held by a quality check can be checked again.', // COPY: needs approval
      );
    }
    await this.toRunning(run, {
      capUsd:
        run.capUsd === null || run.capUsd === undefined
          ? null
          : Number(run.capUsd),
      cursor: { ...(run.cursor ?? {}), rewrite: [], recheckOnly: true },
    });
    return this.view(await this.requireRun(book.id, runId));
  }

  private async hiddenIds(handbookId: string): Promise<Set<string>> {
    return new Set(
      queryRows<{ id: string }>(
        await this.dataSource.query(
          `SELECT "id" FROM "handbook_nodes" WHERE "handbook_id" = $1 AND "hidden"`,
          [handbookId],
        ),
      ).map((r) => r.id),
    );
  }

  async cancel(slug: string, runId: string): Promise<RunView> {
    const book = await this.book(slug);
    const run = await this.requireRun(book.id, runId);
    if (TERMINAL.includes(run.status)) return this.view(run);
    await this.dataSource.query(
      `UPDATE "handbook_runs" SET "status" = 'cancelled', "finished_at" = now(), "updated_at" = now()
        WHERE "id" = $1 AND "status" = ANY($2::text[])`,
      [
        run.id,
        Object.values(HandbookRunStatus).filter((s) =>
          canTransition(s, HandbookRunStatus.CANCELLED),
        ),
      ],
    );
    // A queued job for it will find it cancelled and stop; a running one stops at the next chapter.
    return this.view(await this.requireRun(book.id, runId));
  }

  /** previewed/paused/failed/held → running, and a queue job. Single-flight per book (DB index). */
  private async toRunning(
    run: HandbookRun,
    opts: {
      capUsd: number | null;
      createdBy?: number | null;
      cursor?: Record<string, unknown>;
      fresh?: boolean;
    },
  ): Promise<void> {
    if (!canTransition(run.status, HandbookRunStatus.RUNNING)) {
      throw new ConflictException('This update cannot be started.'); // COPY: needs approval
    }
    try {
      await this.dataSource.transaction(async (m) => {
        const res = await m.query(
          `UPDATE "handbook_runs"
              SET "status" = 'running', "cap_usd" = $3, "error_code" = NULL, "issues" = '[]',
                  "finished_at" = NULL, "updated_at" = now(),
                  "started_at" = coalesce("started_at", now()),
                  "cursor" = coalesce($4::jsonb, "cursor"),
                  "created_by" = coalesce($5, "created_by"),
                  "phase" = CASE WHEN $6 THEN 'sorting' ELSE "phase" END
            WHERE "id" = $1 AND "status" = $2 RETURNING "id"`,
          [
            run.id,
            run.status,
            opts.capUsd,
            opts.cursor ? JSON.stringify(opts.cursor) : null,
            opts.createdBy ?? null,
            !!opts.fresh,
          ],
        );
        if (!queryRows(res).length)
          throw new ConflictException(
            'This update changed. Refresh and try again.',
          );
        await m.query(
          `INSERT INTO "handbook_jobs" ("handbook_id", "type", "run_id") VALUES ($1, 'generate', $2)
           ON CONFLICT DO NOTHING`,
          [run.handbookId, run.id],
        );
      });
    } catch (error) {
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException({
          message: 'An update is already running.', // COPY: needs approval
          code: HandbookErrorCode.RUN_IN_PROGRESS,
        });
      }
      throw error;
    }
  }

  /** The queue gave up on a run's job (it died with its lease too many times). */
  async failFromQueue(runId: string, code: HandbookErrorCode): Promise<void> {
    await this.dataSource.query(
      `UPDATE "handbook_runs" SET "status" = 'failed', "error_code" = $2, "finished_at" = now(), "updated_at" = now()
        WHERE "id" = $1 AND "status" = 'running'`,
      [runId, code],
    );
  }

  // ── Execute (queue worker) ──────────────────────────────────────────────────────────────────

  /**
   * Run (or resume) a run to its next resting state. Safe to call any number of times: it does
   * nothing unless the run is `running`, and every phase skips what is already done.
   */
  async execute(runId: string): Promise<void> {
    const run = await this.runs.findOne({ where: { id: runId } });
    if (!run || run.status !== HandbookRunStatus.RUNNING) return;
    const book = await this.books.findOneOrFail({
      where: { id: run.handbookId },
    });
    const ctx = this.context(run);

    try {
      if (ctx.cursor.recheckOnly) {
        // POST runs/:id/recheck: the gates again over what is written. No model, no money.
        await this.checkAndPublish(run.id, book);
        return;
      }
      if (!ctx.cursor.sorted) {
        await this.setPhase(run.id, HandbookRunPhase.SORTING);
        // Read before sorting reads the key points. Kept in the cursor, so a resume or a recheck
        // marks exactly these documents, and only once the run has finished.
        ctx.cursor.consideredSources =
          await this.versions.unconsideredSourceIds(book.id);
        if (run.kind === HandbookRunKind.FIRST)
          await this.outline.sortFirst(book.id);
        else await this.outline.assign(book.id, true);
        ctx.cursor.sorted = true;
        await ctx.saveCursor();
      }
      if (run.kind === HandbookRunKind.FIRST && !ctx.cursor.outlined) {
        await this.setPhase(run.id, HandbookRunPhase.OUTLINING);
        if ((await this.outline.outline(ctx)) === 'stop') return;
        ctx.cursor.outlined = true;
        await ctx.saveCursor();
      }
      if (run.kind === HandbookRunKind.UPDATE && !ctx.cursor.restructured) {
        // §7.4: add / split / merge / move / rename / delete, on small inputs, validated in code.
        await this.setPhase(run.id, HandbookRunPhase.OUTLINING);
        if ((await this.restructure.run(ctx)) === 'stop') return;
      }

      await this.setPhase(run.id, HandbookRunPhase.WRITING);
      if ((await this.writeAll(ctx, book)) === 'stop') return;

      await this.checkAndPublish(run.id, book);
    } catch (error) {
      const code = toErrorCode(error);
      // Ids and a fixed code only.
      this.logger.warn(`handbook run ${run.id} failed: ${code}`);
      await this.finish(run.id, HandbookRunStatus.FAILED, { errorCode: code });
    }
  }

  /** Checking and publishing: free, so only a cancel stops them. */
  private async checkAndPublish(runId: string, book: Handbook): Promise<void> {
    await this.setPhase(runId, HandbookRunPhase.CHECKING);
    // Checking and publishing are free, so only a cancel stops them. (The spending limit stops
    // new work; once every chapter is written, the run finishes.)
    if ((await this.status(runId)) !== HandbookRunStatus.RUNNING) return;
    const run = await this.runs.findOneOrFail({ where: { id: runId } });
    const considered = (
      Array.isArray(run.cursor?.consideredSources)
        ? run.cursor.consideredSources
        : []
    ).filter((x): x is string => typeof x === 'string');
    const { rows, issues } = await this.versions.check(book.id, book.slug);
    const same = await this.versions.sameAsPublished(book.id, rows);
    if (same) {
      // Nothing readers would see has changed: no new version, nothing spent beyond this point.
      // The run did look at every document, so their key points that no chapter took in are now
      // waiting, not pending.
      await this.finish(runId, HandbookRunStatus.DONE, {
        resultVersionId: same.id,
      });
      // Only a run that really finished counts: a cancel that landed first marks nothing.
      if ((await this.status(runId)) === HandbookRunStatus.DONE) {
        await this.versions.markConsidered(book.id, same.id, considered);
      }
      return;
    }
    const draft = await this.versions.createDraft(book.id, runId, rows);
    if (issues.length) {
      await this.finish(runId, HandbookRunStatus.HELD, {
        resultVersionId: draft.id,
        issues,
        errorCode: HandbookErrorCode.GATE_FAILED,
      });
      return;
    }
    await this.setPhase(runId, HandbookRunPhase.PUBLISHING);
    const spent = Number(
      (await this.runs.findOneOrFail({ where: { id: runId } })).spentUsd,
    );
    await this.versions.publish(book.id, draft.id, spent, considered);
    await this.finish(runId, HandbookRunStatus.DONE, {
      resultVersionId: draft.id,
    });
  }

  /**
   * Write every chapter that needs it, in reading order, a few at a time. A chapter whose
   * `input_hash` matches its newest version is skipped at zero cost; the spending limit and a
   * cancel are checked before each chapter starts, so a stop always lands on a chapter boundary
   * with every finished chapter stored.
   */
  private async writeAll(
    ctx: GenerationContext,
    book: Handbook,
  ): Promise<'done' | 'stop'> {
    const voice = book.voice as HandbookVoice;
    const tree = await this.tree.activeTree(book.id);
    const order = readingOrder(tree).map(
      (o) => tree.find((n) => n.id === o.id)!,
    );
    const notes = await this.tree.notes(book.id);
    const noteById = new Map(notes.map((n) => [n.id, n]));
    const latest = await this.tree.latestVersions(order.map((c) => c.id));
    const rewrite = new Set<string>(
      (ctx.cursor.rewrite as string[] | undefined) ?? [],
    );

    const revs = await this.tree.revisionsSinceWrite(order.map((c) => c.id));

    // §7.3: per chapter, skip (unchanged hash, free), revise (only the changed key points) or
    // write in full (new, gate retry, removed document, brief/voice change, big change, compaction).
    const todo: { node: TreeNode; work: ChapterWork }[] = [];
    const retitles: TreeNode[] = [];
    for (const c of order) {
      if (!c.noteIds.length) continue; // nothing to ground it on: the gate holds it instead
      const prev = latest.get(c.id);
      const work = planChapterWork({
        noteIds: c.noteIds,
        brief: c.brief,
        voice,
        previous: prev
          ? { noteIds: prev.noteIds, inputHash: prev.inputHash }
          : null,
        revisionsSinceWrite: revs.get(c.id) ?? 0,
        exists: (id) => noteById.has(id),
        forceRewrite: rewrite.has(c.id) && !c.hidden,
      });
      if (work.mode !== 'skip') todo.push({ node: c, work });
      else if (prev && prev.title !== c.title) retitles.push(c);
    }
    // A renamed chapter with unchanged content: same text, new title, graded small. Free.
    for (const c of retitles) {
      if ((await this.status(ctx.runId)) !== HandbookRunStatus.RUNNING)
        return 'stop';
      await this.writer.retitle(c, latest.get(c.id)!, ctx.runId);
    }

    const [{ c: doneBefore }] = queryRows<{ c: number }>(
      await this.dataSource.query(
        `SELECT count(DISTINCT "node_id")::int AS c FROM "handbook_chapter_versions" WHERE "created_in_run" = $1`,
        [ctx.runId],
      ),
    );
    const progress = { done: doneBefore, total: doneBefore + todo.length };
    await this.saveProgress(ctx.runId, progress);
    if (!todo.length) return 'done';

    // Related chapters from key-point centroids: free, no model.
    const centroid = new Map(
      order.map((c) => [
        c.id,
        centroidOf(
          c.noteIds
            .map((id) => noteById.get(id)?.vector)
            .filter((v): v is Float32Array => !!v),
        ),
      ]),
    );
    const related = (id: string, prereqs: string[]) =>
      order
        .filter(
          (o) => o.id !== id && !prereqs.includes(o.id) && o.noteIds.length,
        )
        .map((o) => ({
          id: o.id,
          s: dot(centroid.get(id)!, centroid.get(o.id)!),
        }))
        .sort((a, b) => b.s - a.s || a.id.localeCompare(b.id))
        .slice(0, HANDBOOK_RELATED_MAX)
        .map((x) => x.id);
    const paths = HandbookTreeService.paths(tree);

    const run = await this.runs.findOneOrFail({ where: { id: ctx.runId } });
    const estimate = (run.estimate ?? {}) as {
      highUsd?: number;
      chapters?: number;
    };
    let perChapter =
      estimate.chapters && estimate.highUsd
        ? estimate.highUsd / Math.max(1, estimate.chapters)
        : 0;
    ctxPerChapter.set(ctx.runId, perChapter);
    const startSpent = Number(run.spentUsd);
    let written = 0;
    let next = 0;
    let inFlight = 0;
    let stopped = false;
    let failure: unknown = null;

    const worker = async () => {
      while (next < todo.length && !stopped && !failure) {
        if ((await ctx.checkpoint(inFlight)) === 'stop') {
          stopped = true;
          return;
        }
        if (next >= todo.length || stopped || failure) return;
        const { node, work } = todo[next++];
        inFlight += 1;
        try {
          await this.writer.write(ctx, {
            bookSlug: book.slug,
            bookTitle: book.title,
            voice,
            node,
            tree,
            noteById,
            paths,
            relatedIds: related(node.id, node.prerequisiteIds),
            previous: latest.get(node.id) ?? null,
            ...(work.mode === 'revise'
              ? { revise: { added: work.added, removed: work.removed } }
              : {}),
          });
          written += 1;
          progress.done += 1;
          rewrite.delete(node.id);
          ctx.cursor.rewrite = [...rewrite];
          await ctx.saveCursor();
          await this.saveProgress(ctx.runId, progress);
          const [now] = queryRows<{ s: string }>(
            await this.dataSource.query(
              `SELECT "spent_usd" AS s FROM "handbook_runs" WHERE "id" = $1`,
              [ctx.runId],
            ),
          );
          perChapter = (Number(now.s) - startSpent) / written;
          ctxPerChapter.set(ctx.runId, perChapter);
        } catch (error) {
          failure = failure ?? error;
        } finally {
          inFlight -= 1;
        }
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(HANDBOOK_WRITE_CONCURRENCY, todo.length) },
        () => worker(),
      ),
    );
    ctxPerChapter.delete(ctx.runId);
    if (failure) throw failure;
    return stopped ? 'stop' : 'done';
  }

  // ── Context and persistence helpers ─────────────────────────────────────────────────────────

  private context(run: HandbookRun): GenerationContext {
    const cursor: Record<string, unknown> = { ...(run.cursor ?? {}) };
    const ds = this.dataSource;
    const pause = () =>
      this.finish(run.id, HandbookRunStatus.PAUSED_CAP, {
        errorCode: HandbookErrorCode.CAP_REACHED,
      });
    return {
      handbookId: run.handbookId,
      runId: run.id,
      cursor,
      async spend(amount: number) {
        if (!amount) return;
        await ds.query(
          `UPDATE "handbook_runs" SET "spent_usd" = "spent_usd" + $2, "updated_at" = now() WHERE "id" = $1`,
          [run.id, amount],
        );
      },
      async saveCursor() {
        await ds.query(
          `UPDATE "handbook_runs" SET "cursor" = $2::jsonb, "updated_at" = now() WHERE "id" = $1`,
          [run.id, JSON.stringify(cursor)],
        );
      },
      async checkpoint(inFlight = 0) {
        const [r] = queryRows<{
          status: string;
          spent: string;
          cap: string | null;
        }>(
          await ds.query(
            `SELECT "status", "spent_usd" AS spent, "cap_usd" AS cap FROM "handbook_runs" WHERE "id" = $1`,
            [run.id],
          ),
        );
        if (!r || r.status !== HandbookRunStatus.RUNNING) return 'stop';
        const cap = r.cap === null ? null : Number(r.cap);
        if (
          !mayStartNext(
            Number(r.spent),
            cap,
            inFlight,
            ctxPerChapter.get(run.id) ?? 0,
          )
        ) {
          await pause();
          return 'stop';
        }
        return 'go';
      },
    };
  }

  private async status(runId: string): Promise<string | undefined> {
    const [r] = queryRows<{ status: string }>(
      await this.dataSource.query(
        `SELECT "status" FROM "handbook_runs" WHERE "id" = $1`,
        [runId],
      ),
    );
    return r?.status;
  }

  private async setPhase(
    runId: string,
    phase: HandbookRunPhase,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "handbook_runs" SET "phase" = $2, "updated_at" = now() WHERE "id" = $1 AND "status" = 'running'`,
      [runId, phase],
    );
  }

  private async saveProgress(
    runId: string,
    progress: { done: number; total: number },
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "handbook_runs" SET "progress" = $2::jsonb, "updated_at" = now() WHERE "id" = $1`,
      [runId, JSON.stringify(progress)],
    );
  }

  /** Leave `running` for a resting state. Only from `running`: a cancel always wins. */
  private async finish(
    runId: string,
    status: HandbookRunStatus,
    extra: {
      resultVersionId?: string;
      issues?: HandbookRunIssue[];
      errorCode?: string;
    },
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "handbook_runs"
          SET "status" = $2, "finished_at" = now(), "updated_at" = now(),
              "result_version_id" = coalesce($3, "result_version_id"),
              "issues" = coalesce($4::jsonb, "issues"),
              "error_code" = $5
        WHERE "id" = $1 AND "status" = 'running'`,
      [
        runId,
        status,
        extra.resultVersionId ?? null,
        extra.issues ? JSON.stringify(extra.issues) : null,
        extra.errorCode ?? null,
      ],
    );
  }
}

/** Measured cost per chapter of each run in this process, for reserving in-flight chapters. */
const ctxPerChapter = new Map<string, number>();

function countChapters(
  tree: { id: string; parentId: string | null; type: string }[],
  id: string,
): number {
  const kids = tree.filter((n) => n.parentId === id);
  return kids.reduce(
    (a, k) => a + (k.type === 'chapter' ? 1 : countChapters(tree, k.id)),
    0,
  );
}

/** One plain reason line for a chapter in the update preview. `// COPY: needs approval` */
export function workReason(
  work: ChapterWork,
  added: number,
  dropped: number,
  takesIn: string[],
): string {
  const parts: string[] = [];
  if (takesIn.length) {
    parts.push(`takes in ${takesIn.map((t) => `“${t}”`).join(', ')}`);
  }
  const base = changeReason(
    added,
    dropped,
    work.mode === 'write' && work.reason === 'brief_or_voice',
  );
  if (added || dropped || !takesIn.length) parts.unshift(base);
  let line = parts.join('; ');
  if (work.mode === 'write') {
    if (work.reason === 'new') return 'Not written yet';
    if (work.reason === 'removed_document')
      line = `${line}; written again without the removed document's key points`;
    else if (work.reason === 'compaction')
      line = `${line}; a full rewrite after several revisions`;
    else if (work.reason === 'large_change')
      line = `${line}; written again in full`;
  }
  return line[0].toUpperCase() + line.slice(1);
}
