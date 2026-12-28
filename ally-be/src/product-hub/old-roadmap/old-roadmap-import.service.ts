import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  actualCallUsd,
  estimateCallMaxUsd,
} from 'src/strategy-agent/util/strategy-ledger';
import type { IdeaState } from '../capture/capture.constants';
import { meetsLock, pieceOutcomes, planPins } from '../pieces/pieces.rules';
import type { CriterionRow } from '../pieces/pieces.store';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  IMPORT_CHECK,
  IMPORT_COUNTS,
  IMPORT_LIMITS,
  IMPORT_TICK,
  IMPORT_WITHDRAW_REASON,
  ImportCount,
  ImportStatus,
  ImportTrigger,
} from './old-roadmap-import.constants';
import {
  changedSince,
  dryRunGradeUsable,
  factsHash,
  gradedHash,
  hubOwns,
  ideaText,
  isEndPerson,
  prefillEvidence,
  stateFor,
  textHash,
  importOwner,
} from './old-roadmap-import.rules';
import {
  IMPORT_STORE,
  ImportRow,
  ImportStorePort,
  ImportTx,
  ReviewItem,
  ReviewRun,
} from './old-roadmap-import.store';
import {
  HubModel,
  OldRoadmapRunService,
  sameVersions,
} from './old-roadmap-run.service';
import { oldPrdSections, type OldPrdSections } from './old-roadmap-prd.rules';
import { OLD_ROADMAP_LIMITS, OldRoadmapLanding } from './old-roadmap.constants';
import { OldRoadmapGrader, OldRoadmapGraderPort } from './old-roadmap.grader';
import { OldRoadmapReader, OldRoadmapRow } from './old-roadmap.reader';
import {
  applyGrades,
  buildSources,
  decideLanding,
  hubTypeKey,
  OldItemMaterial,
  parseModelVerdicts,
  piecesToGrade,
  publicLanding,
  sourcesForPiece,
  StoredVerdict,
} from './old-roadmap.rules';

/** Characters of prompt wording around the criteria and sources, for the reservation. */
const TEMPLATE_CHARS = 2000;

type Counts = Partial<Record<ImportCount, number>>;

class CapReached extends Error {}
class GradingFailed extends Error {}

/** One refresh's state while it runs. */
interface Run {
  id: string;
  hub: HubModel;
  model: string;
  review: ReviewRun | null;
  reviewSameVersions: boolean;
  typeIds: Map<string, string>;
  /** Who may own a new idea: real users among the items' owners and creators, and the product owner. */
  owners?: { productOwnerUserId: number | null; users: Set<number> };
  imports: Map<string, ImportRow>;
  now: Date;
  spent: number;
  reserved: number;
  largest: number;
  stop: ImportStatus | null;
}

interface Grade {
  verdicts: StoredVerdict[];
  gradedHash: string;
  costUsd: number;
  called: boolean;
  reused: boolean;
}

/** End-person items bring only a pointer, so no document either (CONTEXT.md rule 2). */
const prdOf = (
  row: Pick<OldRoadmapRow, 'source'>,
  material: OldItemMaterial,
): OldPrdSections => (isEndPerson(row.source) ? {} : oldPrdSections(material));

const money = (n: number) => Math.round(n * 10_000) / 10_000;

/**
 * The one-way, re-runnable copy of the old Roadmap into the Hub (chunk 10a). The old Roadmap
 * stays the record everyone edits; this reads it (OldRoadmapReader: SELECTs only) and never writes
 * back. Each run is a refresh: it adds items not yet copied, updates changed ones (re-grading
 * only an item whose graded text changed, with chunk 03's grader and mapping), closes ones archived
 * or declined since, and leaves alone anything the Hub owns now (started, closed, answered; see
 * `hubOwns`). The first run honours the latest dry run's review (lands as, leave out) and takes
 * over its grades where the item hasn't changed since.
 *
 * Imported items land quietly (HP9): Not started, Closed or an Opportunity, marked with their old
 * code; no question, notification, Needs-you item or email is ever created, whoever owns them.
 * Opportunities keep their old `OPP-` code (inserted as is; `nextval` is never called here).
 * Every item is one transaction under its idea's lock, so a refresh cut off by a deploy leaves
 * every item either copied or untouched, and the next refresh carries on.
 */
@Injectable()
export class OldRoadmapImportService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    OldRoadmapImportService.name,
  );
  /** Refreshes this process is working on. A row `running` with no worker here was cut off. */
  private readonly active = new Set<string>();
  /** The refresh this process started last, so a test (or a script) can wait for it. */
  current: Promise<ImportStatus> | null = null;

  constructor(
    @Inject(IMPORT_STORE) private readonly store: ImportStorePort,
    private readonly access: ProductHubAccessService,
    private readonly reader: OldRoadmapReader,
    private readonly runs: OldRoadmapRunService,
    private readonly toggles: FeatureToggleService,
    @Optional()
    @Inject(OldRoadmapGrader)
    private readonly grader: OldRoadmapGraderPort,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      IMPORT_TICK.interval,
      IMPORT_TICK.task,
      async () => {
        await this.dailyTick();
      },
    );
  }

  // ── The daily refresh ─────────────────────────────────────────────────────────

  /**
   * Runs a refresh once a day only when it is switched on (env), a first import exists and
   * someone holds PRODUCT_HUB. Otherwise it reads nothing more and stops (CONTEXT rule 9).
   */
  async dailyTick(): Promise<string | null> {
    if (process.env[IMPORT_TICK.env]?.trim() !== 'true') return null;
    if (!(await this.store.importedCount())) return null;
    const holders = await this.toggles
      .listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
      .catch(() => [] as number[]);
    if (!holders.length) return null;
    try {
      const { refreshId } = await this.begin('scheduled', null);
      return refreshId;
    } catch (error) {
      this.logger.warn(
        `[PRODUCT_HUB_OLD_ROADMAP_IMPORT] daily refresh skipped: ${(error as Error)?.message ?? error}`,
      );
      return null;
    }
  }

  // ── Starting and stopping ─────────────────────────────────────────────────────

  /** "Bring them over" the first time, "Refresh" after: the same run. Settings editors only. */
  async start(actor: number): Promise<{ refreshId: string }> {
    await this.access.assertEdit(actor);
    return this.begin('manual', actor);
  }

  async stop(refreshId: string, actor: number): Promise<void> {
    await this.access.assertEdit(actor);
    if (!(await this.store.stop(refreshId))) {
      throw new NotFoundException('That refresh is not running.');
    }
    if (!this.active.has(refreshId))
      await this.store.finish(refreshId, 'stopped');
  }

  async status(actor: number) {
    await this.access.assertEdit(actor);
    await this.store.closeStale(this.active);
    const history = await this.store.history(IMPORT_LIMITS.HISTORY);
    const imported = await this.store.importedCount();
    const lastDone =
      history.find((h) => h.status !== 'running' && h.status !== 'failed') ??
      null;
    return {
      imported,
      latest: history[0] ?? null,
      lastRefreshedAt: lastDone?.finishedAt ?? null,
      history,
      dailyRefresh: process.env[IMPORT_TICK.env]?.trim() === 'true',
      capUsd: IMPORT_LIMITS.RUN_CAP_USD,
    };
  }

  /** Starts a refresh and returns once it is recorded; the copying carries on in the background. */
  private async begin(trigger: ImportTrigger, actor: number | null) {
    await this.store.closeStale(this.active);
    if (await this.store.running()) {
      throw new ConflictException(
        'A refresh is already running. Wait for it to finish, or stop it first.',
      );
    }
    const run = await this.prepare();
    const rows = await this.store.readOnly((q) => this.reader.listItems(q));
    try {
      run.id = await this.store.insertRefresh({
        trigger,
        startedBy: actor,
        reviewRunId: run.review?.id ?? null,
        model: run.model,
        capUsd: IMPORT_LIMITS.RUN_CAP_USD,
        itemCount: rows.length,
      });
    } catch (error) {
      // The partial unique index on a running refresh: another instance started one just now.
      if ((error as { code?: string })?.code === '23505') {
        throw new ConflictException(
          'A refresh is already running. Wait for it to finish, or stop it first.',
        );
      }
      throw error;
    }
    this.active.add(run.id);
    // Not awaited: one owner-started (or daily) job, bounded by the cap and CONCURRENCY.
    this.current = this.process(run, rows).finally(() =>
      this.active.delete(run.id),
    );
    void this.current;
    return { refreshId: run.id };
  }

  private async prepare(): Promise<Run> {
    const hub = await this.runs.loadHubModel();
    const review = await this.store.reviewRun();
    const current = Object.fromEntries(
      hub.pieces.map((p) => [
        p.key,
        { criteriaSetId: p.criteriaSetId, version: p.version },
      ]),
    );
    return {
      id: '',
      hub,
      model: await this.graderPort().model(),
      review,
      reviewSameVersions:
        !!review &&
        sameVersions(review, {
          criteriaVersions: current,
          matrixVersion: hub.matrixVersion,
        }),
      typeIds: await this.store.typeIds(),
      imports: new Map(
        (await this.store.imports()).map((i) => [i.oldItemId, i]),
      ),
      now: new Date(),
      spent: 0,
      reserved: 0,
      largest: 0,
      stop: null,
    };
  }

  // ── The run ───────────────────────────────────────────────────────────────────

  /** Copies every item. Exposed for tests, which await it. */
  async process(run: Run, rows: OldRoadmapRow[]): Promise<ImportStatus> {
    run.owners ??= await this.store.owners(
      rows.flatMap((r) => [r.ownerUserId ?? 0, r.createdBy]),
    );
    const seen = new Set(rows.map((r) => r.id));
    const gone = [...run.imports.values()].filter(
      (i) => !seen.has(i.oldItemId) && !i.goneAt,
    );
    const tasks: Array<() => Promise<Counts>> = [
      ...rows.map((row) => () => this.copyOne(run, row)),
      ...gone.map((i) => () => this.closeGone(run, i)),
    ];
    let next = 0;
    const worker = async () => {
      while (next < tasks.length) {
        const i = next++;
        if (run.stop || (await this.store.status(run.id)) !== 'running') {
          run.stop = run.stop ?? 'stopped';
          await this.store.addCounts(run.id, { notReached: 1 }, 0);
          continue;
        }
        let counts: Counts;
        let cost = 0;
        try {
          const out = await tasks[i]();
          counts = out;
          cost = (out as Counts & { costUsd?: number }).costUsd ?? 0;
        } catch (error) {
          if (error instanceof CapReached) {
            run.stop = 'stopped_at_cap';
            counts = { notReached: 1 };
          } else {
            this.logger.warn(
              `[PRODUCT_HUB_OLD_ROADMAP_IMPORT ${run.id}] ${(error as Error)?.message ?? error}`,
            );
            counts = { failed: 1 };
            cost =
              error instanceof GradingFailed ? Number(error.message) || 0 : 0;
          }
        }
        const clean: Counts = {};
        for (const k of IMPORT_COUNTS) if (counts[k]) clean[k] = counts[k];
        await this.store.addCounts(run.id, clean, cost);
      }
    };
    let status: ImportStatus;
    try {
      await Promise.all(
        Array.from(
          { length: Math.min(IMPORT_LIMITS.CONCURRENCY, tasks.length) || 1 },
          worker,
        ),
      );
      status = run.stop ?? 'done';
    } catch (error) {
      this.logger.error(
        `[PRODUCT_HUB_OLD_ROADMAP_IMPORT ${run.id}] failed: ${(error as Error)?.message ?? error}`,
      );
      status = 'failed';
    }
    await this.store.finish(run.id, status);
    this.logger.info(`[PRODUCT_HUB_OLD_ROADMAP_IMPORT ${run.id}] ${status}`);
    return status;
  }

  /** Where one item lands now: the dry run owner's "Lands as" wins over the rules. */
  private landingOf(
    run: Run,
    row: OldRoadmapRow,
  ): { landing: OldRoadmapLanding; review: ReviewItem | null } {
    const decision = decideLanding(row.facts, run.now);
    const review = run.review?.items.get(row.id) ?? null;
    const override = review?.overrideLanding
      ? publicLanding(review.overrideLanding, review.landingReason)
      : null;
    return { landing: override ?? decision.landing, review };
  }

  private async copyOne(
    run: Run,
    row: OldRoadmapRow,
  ): Promise<Counts & { costUsd?: number }> {
    const { landing, review } = this.landingOf(run, row);
    const typeKey = hubTypeKey(row.type);
    const typeId = run.typeIds.get(typeKey) ?? null;
    const facts = {
      factsHash: factsHash(row, landing),
      lastTouchedAt: row.facts.lastTouchedAt,
    };
    const prev = run.imports.get(row.id);

    if (!prev) {
      if (review?.leftOut) return { leftOut: 1 };
      const ownerUserId = importOwner(
        row,
        (id) => !!run.owners?.users.has(id),
        run.owners?.productOwnerUserId ?? null,
      );
      if (ownerUserId === null)
        throw new Error(
          `${row.code} has no owner who is a person, and no product owner is set in Settings`,
        );
      const material = await this.store.readOnly((q) =>
        this.reader.material(row, q),
      );
      const text = ideaText(row, material.description);
      const grade = await this.gradeIfIdea(
        run,
        row,
        landing,
        typeKey,
        material,
        review,
      );
      const state = stateFor(landing);
      await this.store.write(null, async (tx) => {
        const ideaId = await tx.insertIdea({
          ...text,
          state,
          typeId,
          ownerUserId,
          oldRoadmapCode: row.code,
        });
        if (landing === 'opportunity')
          await this.ensureOpportunity(tx, ideaId, row.code, run.now);
        if (grade)
          await this.prefill(tx, ideaId, typeId, row.code, grade.verdicts);
        await tx.savePrd(ideaId, prdOf(row, material), row.facts.lastTouchedAt);
        await tx.upsertImport({
          oldItemId: row.id,
          code: row.code,
          ideaId,
          landing,
          landedState: state,
          ...facts,
          textHash: textHash(text.title, text.words),
          gradedHash: grade?.gradedHash ?? null,
          verdicts: grade?.verdicts ?? [],
          costUsd: grade?.costUsd ?? 0,
          refreshId: run.id,
        });
      });
      return {
        added: 1,
        regraded: grade?.called ? 1 : 0,
        reused: grade?.reused ? 1 : 0,
        costUsd: grade?.costUsd ?? 0,
      };
    }

    const changed = !!prev.goneAt || changedSince(prev, facts);
    // Items copied before the copy carried PRDs still owe theirs, changed or not.
    const owesPrd =
      !prev.hasPrdDocument && (row.facts.hasPrd || row.facts.hasBrief);
    if (!changed && !owesPrd) return { unchanged: 1 };

    const material = await this.store.readOnly((q) =>
      this.reader.material(row, q),
    );
    const prd = prdOf(row, material);
    const savePrd = (tx: ImportTx) =>
      tx.savePrd(prev.ideaId, prd, row.facts.lastTouchedAt);
    if (!changed) {
      const saved =
        Object.keys(prd).length > 0 &&
        (await this.store.write(prev.ideaId, savePrd));
      return saved ? { updated: 1 } : { unchanged: 1 };
    }
    const text = ideaText(row, material.description);
    // The idea's text follows the old item only while nobody changed it in the Hub.
    const textOurs = textHash(prev.title, prev.words) === prev.textHash;
    const textChanged = prev.title !== text.title || prev.words !== text.words;
    const writeText = textOurs && textChanged;

    if (hubOwns(prev)) {
      const saved = await this.store.write(prev.ideaId, async (tx) => {
        if (writeText) await tx.updateIdea(prev.ideaId, text);
        await tx.upsertImport({
          ...this.carry(prev),
          ...facts,
          textHash: writeText
            ? textHash(text.title, text.words)
            : prev.textHash,
          costUsd: 0,
          refreshId: run.id,
        });
        return savePrd(tx);
      });
      return writeText || saved ? { updated: 1 } : { kept: 1 };
    }

    const state = stateFor(landing);
    const sources = buildSources(material);
    const needsGrade =
      landing === 'idea' &&
      !isEndPerson(row.source) &&
      gradedHash(typeKey, sources) !== prev.gradedHash;
    const grade = needsGrade
      ? await this.gradeIfIdea(run, row, landing, typeKey, material, review)
      : null;
    const raced = await this.store.write(prev.ideaId, async (tx) => {
      // Someone may have started or closed it since this refresh read it: then the Hub owns it.
      const idea = await tx.pieces(prev.ideaId).idea();
      if (!idea || idea.state !== prev.state) return true;
      const patch: { title?: string; words?: string; state?: IdeaState } = {};
      if (writeText) Object.assign(patch, text);
      if (prev.state !== state) patch.state = state;
      await tx.updateIdea(prev.ideaId, patch);
      if (landing === 'opportunity') {
        await this.ensureOpportunity(tx, prev.ideaId, row.code, run.now);
      }
      if (grade) {
        await this.prefill(tx, prev.ideaId, typeId, row.code, grade.verdicts);
      }
      await tx.upsertImport({
        ...this.carry(prev),
        landing,
        landedState: state,
        ...facts,
        textHash: writeText ? textHash(text.title, text.words) : prev.textHash,
        gradedHash: grade?.gradedHash ?? prev.gradedHash,
        verdicts: grade?.verdicts ?? prev.verdicts,
        costUsd: grade?.costUsd ?? 0,
        refreshId: run.id,
      });
      await savePrd(tx);
      return false;
    });
    if (raced) return { kept: 1, costUsd: grade?.costUsd ?? 0 };
    const closedNow = state === 'closed' && prev.state !== 'closed';
    return {
      ...(closedNow ? { closed: 1 } : { updated: 1 }),
      regraded: grade?.called ? 1 : 0,
      reused: grade?.reused ? 1 : 0,
      costUsd: grade?.costUsd ?? 0,
    };
  }

  /** An item deleted from the old Roadmap since it was copied: Closed, if the copy still owns it. */
  private async closeGone(run: Run, prev: ImportRow): Promise<Counts> {
    const owned = !hubOwns(prev);
    await this.store.write(prev.ideaId, async (tx) => {
      if (owned && prev.state !== 'closed') {
        await tx.updateIdea(prev.ideaId, { state: 'closed' });
        await tx.upsertImport({
          ...this.carry(prev),
          landing: 'closed',
          landedState: 'closed',
          costUsd: 0,
          refreshId: run.id,
        });
      }
      await tx.touchImport(prev.oldItemId, {
        factsHash: prev.factsHash,
        lastTouchedAt: prev.lastTouchedAt,
        refreshId: run.id,
        goneAt: run.now,
      });
    });
    return owned && prev.state !== 'closed' ? { closed: 1 } : { kept: 1 };
  }

  private carry(prev: ImportRow) {
    return {
      oldItemId: prev.oldItemId,
      code: prev.code,
      ideaId: prev.ideaId,
      landing: prev.landing,
      landedState: prev.landedState,
      factsHash: prev.factsHash,
      lastTouchedAt: prev.lastTouchedAt,
      textHash: prev.textHash,
      gradedHash: prev.gradedHash,
      verdicts: prev.verdicts,
    };
  }

  /** An imported Opportunity keeps its old code: inserted as is, never from the sequence. */
  private async ensureOpportunity(
    tx: ImportTx,
    ideaId: string,
    code: string,
    at: Date,
  ) {
    const opp = tx.pieces(ideaId).opportunity();
    if (!(await opp.find()) && !(await tx.codeTaken(code)))
      await opp.insert(code, at);
  }

  // ── Grading (chunk 03's mapping and grader) ───────────────────────────────────

  private async gradeIfIdea(
    run: Run,
    row: OldRoadmapRow,
    landing: OldRoadmapLanding,
    typeKey: string,
    material: OldItemMaterial,
    review: ReviewItem | null,
  ): Promise<Grade | null> {
    if (landing !== 'idea' || isEndPerson(row.source)) return null;
    const pieces = piecesToGrade(run.hub.pieces, run.hub.matrix[typeKey] ?? {});
    const sources = buildSources(material);
    const hash = gradedHash(typeKey, sources);
    if (
      review &&
      run.review &&
      dryRunGradeUsable(
        review,
        {
          createdAt: run.review.createdAt,
          sameVersions: run.reviewSameVersions,
        },
        { typeKey, lastTouchedAt: row.facts.lastTouchedAt },
      )
    ) {
      return {
        verdicts: review.verdicts,
        gradedHash: hash,
        costUsd: 0,
        called: false,
        reused: true,
      };
    }
    const withSources = pieces.filter(
      (p) => sourcesForPiece(sources, p.key).length > 0,
    );
    if (!withSources.length) {
      return {
        verdicts: applyGrades(pieces, sources, []),
        gradedHash: hash,
        costUsd: 0,
        called: false,
        reused: false,
      };
    }
    const system = await this.graderPort().render(withSources, sources);
    const reserve = Math.max(
      run.largest,
      estimateCallMaxUsd(
        run.model,
        system.length + TEMPLATE_CHARS,
        OLD_ROADMAP_LIMITS.MAX_OUTPUT_TOKENS,
      ),
    );
    if (run.spent + run.reserved + reserve > IMPORT_LIMITS.RUN_CAP_USD) {
      throw new CapReached();
    }
    run.reserved += reserve;
    let costUsd = 0;
    let text: string;
    try {
      const result = await this.graderPort().grade({
        system,
        runId: run.id,
        opportunityId: row.id,
      });
      costUsd = actualCallUsd(
        result.model,
        result.inputTokens,
        result.outputTokens,
        result.cachedTokens,
      );
      text = result.text;
    } finally {
      run.reserved -= reserve;
    }
    run.spent += costUsd;
    run.largest = Math.max(run.largest, costUsd);
    const parsed = parseModelVerdicts(text);
    if (!parsed) throw new GradingFailed(String(money(costUsd)));
    return {
      verdicts: applyGrades(pieces, sources, parsed),
      gradedHash: hash,
      costUsd: money(costUsd),
      called: true,
      reused: false,
    };
  }

  /**
   * Pre-fills what the grade found (HP9). Pins the idea's pieces at today's criteria if it has none
   * yet (HP5: pinned once, then fixed). On each OPEN piece, replaces only the evidence the copy
   * recorded before; a person's answers, other checks' evidence and locked pieces are never
   * touched. Then code's lock rule runs, as for any code check (no Opportunity is generated: the
   * idea is Not started, and chunk 08's rule acts only on ideas In interview).
   */
  private async prefill(
    tx: ImportTx,
    ideaId: string,
    typeId: string | null,
    code: string,
    verdicts: StoredVerdict[],
  ) {
    const ptx = tx.pieces(ideaId);
    let pieces = await ptx.pieces();
    if (!pieces.length && typeId) {
      const matrix = await ptx.currentMatrixForType(typeId);
      if (matrix?.cells.length) {
        const sets = await ptx.currentSets(matrix.cells.map((c) => c.pieceId));
        await ptx.insertPieces(
          matrix.matrixVersionId,
          planPins(matrix.cells, sets, new Set()),
        );
        pieces = await ptx.pieces();
      }
    }
    const fill = prefillEvidence(code, verdicts);
    const before = await ptx.evidence();
    for (const piece of pieces) {
      if (piece.state !== 'open') continue;
      const criteria: CriterionRow[] = await ptx.criteria([
        piece.criteriaSetId,
      ]);
      const keys = new Set(criteria.map((c) => c.key));
      await ptx.withdrawEvidence(
        before
          .filter(
            (e) =>
              e.ideaPieceId === piece.id &&
              e.recordedBy === 'code_check' &&
              e.recordedByCheck === IMPORT_CHECK &&
              !e.withdrawnAt,
          )
          .map((e) => e.id),
        null,
        IMPORT_WITHDRAW_REASON,
      );
      for (const e of fill) {
        if (e.pieceKey !== piece.pieceKey || !keys.has(e.criterionKey))
          continue;
        await ptx.insertEvidence({
          ideaPieceId: piece.id,
          criterionKey: e.criterionKey,
          criteriaSetId: piece.criteriaSetId,
          kind: e.kind,
          grade: e.grade,
          quote: e.quote,
          sourceRef: e.sourceRef,
          sourceLabel: e.sourceLabel,
          linkedIdeaId: null,
          recordedBy: 'code_check',
          recordedByUserId: null,
          recordedByCheck: IMPORT_CHECK,
          counts: true,
        });
      }
      const rules = criteria.map((c) => ({
        key: c.key,
        label: c.label,
        required: c.required,
        evidenceRule: c.evidenceRule,
        answeredBy: c.answeredBy,
        expertiseTagId: c.expertiseTagId,
      }));
      const evidence = (await ptx.evidence()).filter(
        (e) => e.ideaPieceId === piece.id,
      );
      if (meetsLock(rules, pieceOutcomes(rules, evidence))) {
        await ptx.updatePiece(piece.id, {
          state: 'locked',
          lockedAt: new Date(),
        });
        await ptx.insertEvent({
          ideaPieceId: piece.id,
          kind: 'locked',
          actor: 'code_check',
          actorUserId: null,
          actorCheck: 'lock_rule',
          detail: { criteriaSetId: piece.criteriaSetId, by: IMPORT_CHECK },
          status: null,
        });
      }
    }
  }

  private graderPort(): OldRoadmapGraderPort {
    if (!this.grader) throw new Error('No grader is configured.');
    return this.grader;
  }
}
