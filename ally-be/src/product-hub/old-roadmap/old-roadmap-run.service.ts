import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  actualCallUsd,
  estimateCallMaxUsd,
} from 'src/strategy-agent/util/strategy-ledger';
import type { ProductHubRequirement } from '../constants/product-hub.constants';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import {
  AssessmentRunStatus,
  OLD_ROADMAP_LANDINGS,
  OLD_ROADMAP_LIMITS,
  OldRoadmapLanding,
} from './old-roadmap.constants';
import { OldRoadmapGrader, OldRoadmapGraderPort } from './old-roadmap.grader';
import {
  OldRoadmapReader,
  OldRoadmapRow,
  ReadQuery,
} from './old-roadmap.reader';
import {
  applyGrades,
  buildSources,
  decideLanding,
  hubTypeKey,
  parseModelVerdicts,
  pendingQuestions,
  PieceDef,
  piecesToGrade,
  skipReason,
  sourcesForPiece,
} from './old-roadmap.rules';

/** Characters of prompt wording around the criteria and sources, for the estimate. */
const TEMPLATE_CHARS = 2000;

interface HubModel {
  pieces: Array<PieceDef & { criteriaSetId: string; version: number }>;
  /** typeKey → pieceKey → requirement (missing = not_used). */
  matrix: Record<string, Record<string, ProductHubRequirement>>;
  matrixVersion: number | null;
}

interface RunItemRow {
  id: string;
  opportunityId: string;
  typeKey: string;
  landing: OldRoadmapLanding;
  requirements: Record<string, ProductHubRequirement>;
  ownerUserId: number | null;
}

const money = (n: number) => Math.round(n * 10_000) / 10_000;
const num = (v: unknown) => Number(v ?? 0);

/**
 * The Old Roadmap dry run (docs/product-hub/chunks/chunk-03.md). Started by hand by a Settings
 * editor; reads the old Roadmap through OldRoadmapReader (SELECTs only) and writes nothing but
 * `product_hub_assessment_runs` and `product_hub_assessment_items`. Every statement goes through
 * `dataSource.query`, so a test can see each one.
 */
@Injectable()
export class OldRoadmapRunService {
  private readonly logger = new Logger(OldRoadmapRunService.name);
  /** Runs this process is working on. A row `running` with no worker here was interrupted. */
  private readonly active = new Set<string>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ProductHubAccessService,
    private readonly reader: OldRoadmapReader,
    @Optional()
    @Inject(OldRoadmapGrader)
    private readonly grader: OldRoadmapGraderPort,
  ) {}

  private get query(): ReadQuery {
    return (sql, params) => this.dataSource.query(sql, params);
  }

  // ── Starting ──────────────────────────────────────────────────────────────────

  /**
   * Starts a run and returns once its items are recorded; grading carries on in the background
   * of this one request. Refuses while another run is going, and when the estimate is over the
   * cap.
   */
  async start(actor: number): Promise<{ runId: string; estimateUsd: number }> {
    await this.access.assertEdit(actor);
    await this.closeInterruptedRuns();
    const running = await this.query(
      `SELECT "id" FROM "product_hub_assessment_runs" WHERE "status" = 'running' LIMIT 1`,
    );
    if (running.length) {
      throw new ConflictException(
        'A check is already running. Wait for it to finish, or stop it first.',
      );
    }

    const hub = await this.loadHubModel();
    if (!hub.pieces.length) {
      throw new BadRequestException(
        'Hub Settings have no pieces with criteria yet, so there is nothing to check against.',
      );
    }
    const rows = await this.reader.listItems(this.query);
    const now = new Date();

    const planned = rows.map((row) => {
      const decision = decideLanding(row.facts, now);
      const typeKey = hubTypeKey(row.type);
      const requirements = hub.matrix[typeKey] ?? {};
      return {
        row,
        decision,
        typeKey,
        requirements,
        skip: skipReason(decision.landing, row.source),
      };
    });
    const toGrade = planned.filter((p) => !p.skip);

    const model = await this.graderPort().model();
    const criteriaChars = hub.pieces
      .flatMap((p) => p.criteria)
      .reduce((n, c) => n + c.label.length + c.check.length + 40, 0);
    const perItem = estimateCallMaxUsd(
      model,
      TEMPLATE_CHARS + criteriaChars + OLD_ROADMAP_LIMITS.ITEM_CHARS_MAX,
      OLD_ROADMAP_LIMITS.MAX_OUTPUT_TOKENS,
    );
    const estimateUsd = money(perItem * toGrade.length);
    if (estimateUsd > OLD_ROADMAP_LIMITS.RUN_CAP_USD) {
      throw new BadRequestException(
        `This check could cost up to $${estimateUsd.toFixed(2)} on ${model}, over the $${OLD_ROADMAP_LIMITS.RUN_CAP_USD} limit. Pick a cheaper model for "Product Hub: grade an old Roadmap item" in the Skills Store, then try again.`,
      );
    }

    const criteriaVersions = Object.fromEntries(
      hub.pieces.map((p) => [
        p.key,
        { criteriaSetId: p.criteriaSetId, version: p.version },
      ]),
    );
    const runId: string = await this.dataSource.transaction(async (m) => {
      const [run] = await m.query(
        `INSERT INTO "product_hub_assessment_runs"
           ("status", "criteriaVersions", "matrixVersion", "model", "capUsd", "estimateUsd",
            "itemCount", "toGradeCount", "startedBy")
         VALUES ('running', $1, $2, $3, $4, $5, $6, $7, $8) RETURNING "id"`,
        [
          JSON.stringify(criteriaVersions),
          hub.matrixVersion,
          model,
          OLD_ROADMAP_LIMITS.RUN_CAP_USD,
          estimateUsd,
          rows.length,
          toGrade.length,
          actor,
        ],
      );
      for (const p of planned) {
        await m.query(
          `INSERT INTO "product_hub_assessment_items"
             ("runId", "opportunityId", "code", "title", "oldType", "oldStage", "oldPlanStage",
              "oldReviewState", "ownerUserId", "typeKey", "landing", "landingReason",
              "alsoMatched", "requirements", "skipReason")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
          [
            run.id,
            p.row.id,
            p.row.code,
            p.row.title,
            p.row.type,
            p.row.stage,
            p.row.planStage,
            p.row.reviewState,
            p.row.ownerUserId ?? p.row.createdBy,
            p.typeKey,
            p.decision.landing,
            p.decision.reason,
            JSON.stringify(p.decision.alsoMatched),
            JSON.stringify(p.requirements),
            p.skip,
          ],
        );
      }
      return run.id as string;
    });

    this.active.add(runId);
    // Deliberately not awaited: the run outlives this request. It is one owner-started job,
    // bounded by the cap and by CONCURRENCY, and stops at the first refusal.
    void this.process(
      runId,
      hub,
      toGrade.map((p) => p.row),
      model,
    ).finally(() => this.active.delete(runId));
    return { runId, estimateUsd };
  }

  /** Grades every item still to grade. Exposed for tests, which await it. */
  async process(
    runId: string,
    hub: HubModel,
    rows: OldRoadmapRow[],
    model: string,
  ): Promise<AssessmentRunStatus> {
    const cap: number = OLD_ROADMAP_LIMITS.RUN_CAP_USD;
    let spent = 0;
    let reserved = 0;
    /** The dearest call so far. Each new call reserves at least this, so calls in flight can't
     *  together pass the cap even when the provider counts more than the prompt-size estimate. */
    let largest = 0;
    let stop: AssessmentRunStatus | null = null;
    const items = await this.query(
      `SELECT "id", "opportunityId", "typeKey", "landing", "requirements", "ownerUserId"
         FROM "product_hub_assessment_items"
        WHERE "runId" = $1 AND "skipReason" IS NULL AND "graded" = false`,
      [runId],
    );
    const byOpp = new Map<string, RunItemRow>(
      items.map((i: RunItemRow) => [i.opportunityId, i]),
    );
    const owners = await this.names(
      items.map((i: RunItemRow) => i.ownerUserId),
    );
    const queue = rows.filter((r) => byOpp.has(r.id));

    const gradeOne = async (row: OldRoadmapRow) => {
      const item = byOpp.get(row.id)!;
      const pieces = piecesToGrade(hub.pieces, item.requirements);
      try {
        const material = await this.reader.material(row, this.query);
        const sources = buildSources(material);
        const withSources = pieces.filter(
          (p) => sourcesForPiece(sources, p.key).length > 0,
        );
        let text = '{"verdicts": []}';
        let costUsd = 0;
        if (withSources.length) {
          const system = await this.graderPort().render(withSources, sources);
          const reserve = Math.max(
            largest,
            estimateCallMaxUsd(
              model,
              system.length,
              OLD_ROADMAP_LIMITS.MAX_OUTPUT_TOKENS,
            ),
          );
          if (spent + reserved + reserve > cap) {
            stop = stop ?? 'stopped_at_cap';
            return;
          }
          reserved += reserve;
          try {
            const result = await this.graderPort().grade({
              system,
              runId,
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
            reserved -= reserve;
          }
          spent += costUsd;
          largest = Math.max(largest, costUsd);
        }
        const parsed = parseModelVerdicts(text);
        if (!parsed) {
          await this.query(
            `UPDATE "product_hub_assessment_items"
                SET "skipReason" = 'grading_failed', "costUsd" = $2, "updatedAt" = now()
              WHERE "id" = $1`,
            [item.id, money(costUsd)],
          );
          await this.addCost(runId, costUsd, 0);
          return;
        }
        const verdicts = applyGrades(pieces, sources, parsed);
        const owner = item.ownerUserId
          ? {
              userId: item.ownerUserId,
              name: owners.get(item.ownerUserId) ?? null,
            }
          : { userId: null, name: null };
        const questions = pendingQuestions(
          item.landing,
          pieces,
          item.requirements,
          verdicts,
          owner,
        );
        await this.query(
          `UPDATE "product_hub_assessment_items"
              SET "graded" = true, "verdicts" = $2, "pendingQuestions" = $3, "sources" = $4,
                  "costUsd" = $5, "updatedAt" = now()
            WHERE "id" = $1`,
          [
            item.id,
            JSON.stringify(verdicts),
            JSON.stringify(questions),
            JSON.stringify(
              sources.map(({ id, kind, label }) => ({ id, kind, label })),
            ),
            money(costUsd),
          ],
        );
        await this.addCost(runId, costUsd, 1);
      } catch (error) {
        this.logger.warn(
          `[product-hub dry run ${runId}] ${row.code}: ${(error as Error)?.message ?? error}`,
        );
        await this.query(
          `UPDATE "product_hub_assessment_items"
              SET "skipReason" = 'grading_failed', "updatedAt" = now()
            WHERE "id" = $1`,
          [item.id],
        );
      }
    };

    let next = 0;
    const worker = async () => {
      while (!stop && next < queue.length) {
        const row = queue[next++];
        if (await this.stopRequested(runId)) {
          stop = 'stopped';
          return;
        }
        await gradeOne(row);
      }
    };
    try {
      await Promise.all(
        Array.from(
          { length: Math.min(OLD_ROADMAP_LIMITS.CONCURRENCY, queue.length) },
          worker,
        ),
      );
    } catch (error) {
      stop = 'failed';
      this.logger.error(
        `[product-hub dry run ${runId}] failed: ${(error as Error)?.message ?? error}`,
      );
    }

    const status: AssessmentRunStatus = stop ?? 'done';
    await this.query(
      `UPDATE "product_hub_assessment_items"
          SET "skipReason" = 'not_reached', "updatedAt" = now()
        WHERE "runId" = $1 AND "skipReason" IS NULL AND "graded" = false`,
      [runId],
    );
    await this.query(
      `UPDATE "product_hub_assessment_runs"
          SET "status" = $2, "finishedAt" = now(), "updatedAt" = now()
        WHERE "id" = $1 AND "status" IN ('running', 'stopped')`,
      [runId, status],
    );
    return status;
  }

  async stopRun(runId: string, actor: number): Promise<void> {
    await this.access.assertEdit(actor);
    const updated = await this.query(
      `UPDATE "product_hub_assessment_runs" SET "status" = 'stopped', "updatedAt" = now()
        WHERE "id" = $1 AND "status" = 'running' RETURNING "id"`,
      [runId],
    );
    if (!updated.length) {
      throw new NotFoundException('That check is not running.');
    }
    if (!this.active.has(runId)) {
      await this.query(
        `UPDATE "product_hub_assessment_runs" SET "finishedAt" = now() WHERE "id" = $1`,
        [runId],
      );
    }
  }

  // ── Reading ───────────────────────────────────────────────────────────────────

  async runs(actor: number) {
    await this.access.assertEdit(actor);
    await this.closeInterruptedRuns();
    const rows = await this.query(
      `SELECT * FROM "product_hub_assessment_runs" ORDER BY "createdAt" DESC LIMIT 20`,
    );
    return rows.map((r: any) => this.runView(r));
  }

  /** A run with counts by landing (the owner's override wins) and its cost. */
  async summary(runId: string, actor: number) {
    await this.access.assertEdit(actor);
    await this.closeInterruptedRuns();
    const [run] = await this.query(
      `SELECT * FROM "product_hub_assessment_runs" WHERE "id" = $1`,
      [runId],
    );
    if (!run) throw new NotFoundException('That check was not found.');
    const counts = await this.query(
      `SELECT COALESCE("overrideLanding", "landing") AS "landing",
              count(*)::int AS "items",
              count(*) FILTER (WHERE "leftOut")::int AS "leftOut",
              count(*) FILTER (WHERE "graded")::int AS "graded",
              count(*) FILTER (WHERE "landingReason" = 'thin_and_stale')::int AS "thinAndStale"
         FROM "product_hub_assessment_items" WHERE "runId" = $1
        GROUP BY 1`,
      [runId],
    );
    const met = await this.query(
      `SELECT count(*) FILTER (WHERE v->>'verdict' = 'met')::int AS "met",
              count(*) FILTER (WHERE v->>'verdict' = 'partly_met')::int AS "partlyMet",
              count(*)::int AS "total"
         FROM "product_hub_assessment_items" i, jsonb_array_elements(i."verdicts") v
        WHERE i."runId" = $1 AND i."graded"`,
      [runId],
    );
    const byLanding = Object.fromEntries(
      OLD_ROADMAP_LANDINGS.map((l) => {
        const row = counts.find((c: any) => c.landing === l);
        return [
          l,
          {
            items: num(row?.items),
            leftOut: num(row?.leftOut),
            graded: num(row?.graded),
          },
        ];
      }),
    );
    return {
      ...this.runView(run),
      byLanding,
      thinAndStale: counts.reduce(
        (n: number, c: any) => n + num(c.thinAndStale),
        0,
      ),
      criteria: {
        met: num(met[0]?.met),
        partlyMet: num(met[0]?.partlyMet),
        total: num(met[0]?.total),
      },
    };
  }

  async items(
    runId: string,
    actor: number,
    filter: { landing?: string; offset?: number },
  ) {
    await this.access.assertEdit(actor);
    const landing = OLD_ROADMAP_LANDINGS.includes(
      filter.landing as OldRoadmapLanding,
    )
      ? filter.landing
      : null;
    const offset = Math.max(0, Math.floor(filter.offset ?? 0));
    const rows = await this.query(
      `SELECT "id", "code", "title", "oldType", "oldStage", "oldPlanStage", "oldReviewState",
              "landing", "overrideLanding", "landingReason", "graded", "skipReason", "leftOut",
              "looksRight", jsonb_array_length("pendingQuestions")::int AS "questions",
              (SELECT count(*) FROM jsonb_array_elements("verdicts") v
                WHERE v->>'verdict' = 'met')::int AS "met",
              jsonb_array_length("verdicts")::int AS "criteria",
              count(*) OVER ()::int AS "total"
         FROM "product_hub_assessment_items"
        WHERE "runId" = $1 AND ($2::text IS NULL OR COALESCE("overrideLanding", "landing") = $2)
        ORDER BY "code" ASC
        LIMIT $3 OFFSET $4`,
      [runId, landing, OLD_ROADMAP_LIMITS.PAGE_SIZE, offset],
    );
    return {
      total: num(rows[0]?.total),
      offset,
      items: rows.map(({ total, ...r }: any) => {
        void total;
        return {
          ...r,
          effectiveLanding: r.overrideLanding ?? r.landing,
        };
      }),
    };
  }

  /** One item, with its pieces in Settings order and each criterion's label. */
  async item(runId: string, itemId: string, actor: number) {
    await this.access.assertEdit(actor);
    const [row] = await this.query(
      `SELECT i.*, r."criteriaVersions" FROM "product_hub_assessment_items" i
         JOIN "product_hub_assessment_runs" r ON r."id" = i."runId"
        WHERE i."id" = $1 AND i."runId" = $2`,
      [itemId, runId],
    );
    if (!row)
      throw new NotFoundException('That item was not found in this check.');
    const setIds = Object.values(
      (row.criteriaVersions ?? {}) as Record<string, { criteriaSetId: string }>,
    ).map((v) => v.criteriaSetId);
    const hub = await this.loadHubModel(setIds);
    const names = await this.names([row.ownerUserId]);
    const verdicts = (row.verdicts ?? []) as ReturnType<typeof applyGrades>;
    return {
      id: row.id,
      code: row.code,
      title: row.title,
      oldType: row.oldType,
      oldStage: row.oldStage,
      oldPlanStage: row.oldPlanStage,
      oldReviewState: row.oldReviewState,
      owner: row.ownerUserId
        ? { userId: row.ownerUserId, name: names.get(row.ownerUserId) ?? null }
        : null,
      typeKey: row.typeKey,
      landing: row.landing,
      overrideLanding: row.overrideLanding,
      effectiveLanding: row.overrideLanding ?? row.landing,
      landingReason: row.landingReason,
      alsoMatched: row.alsoMatched ?? [],
      graded: row.graded,
      skipReason: row.skipReason,
      leftOut: row.leftOut,
      looksRight: row.looksRight,
      costUsd: num(row.costUsd),
      sources: row.sources ?? [],
      pendingQuestions: row.pendingQuestions ?? [],
      pieces: hub.pieces
        .filter((p) => row.requirements?.[p.key])
        .map((p) => ({
          key: p.key,
          name: p.name,
          requirement: row.requirements[p.key] as ProductHubRequirement,
          criteria: p.criteria.map((c) => {
            const v = verdicts.find(
              (x) => x.pieceKey === p.key && x.criterionKey === c.key,
            );
            return {
              key: c.key,
              label: c.label,
              required: c.required,
              evidenceRule: c.evidenceRule,
              verdict: v?.verdict ?? null,
              evidence: v?.evidence ?? [],
              reason: v?.reason ?? null,
              note: v?.note ?? null,
            };
          }),
        })),
    };
  }

  /** The owner's review of one item: lands as, leave out, looks right. Nothing else changes. */
  async review(
    runId: string,
    itemId: string,
    actor: number,
    input: {
      landsAs?: OldRoadmapLanding | null;
      leftOut?: boolean;
      looksRight?: boolean;
    },
  ) {
    await this.access.assertEdit(actor);
    if (
      input.landsAs != null &&
      !OLD_ROADMAP_LANDINGS.includes(input.landsAs)
    ) {
      throw new BadRequestException(
        'Lands as must be a note, an Opportunity or an idea.',
      );
    }
    const updated = await this.query(
      `UPDATE "product_hub_assessment_items"
          SET "overrideLanding" = CASE WHEN $3::boolean THEN $4::varchar ELSE "overrideLanding" END,
              "leftOut" = COALESCE($5::boolean, "leftOut"),
              "looksRight" = COALESCE($6::boolean, "looksRight"),
              "reviewedBy" = $7, "reviewedAt" = now(), "updatedAt" = now()
        WHERE "id" = $1 AND "runId" = $2 RETURNING "id"`,
      [
        itemId,
        runId,
        input.landsAs !== undefined,
        input.landsAs ?? null,
        input.leftOut ?? null,
        input.looksRight ?? null,
        actor,
      ],
    );
    if (!updated.length) {
      throw new NotFoundException('That item was not found in this check.');
    }
    return this.item(runId, itemId, actor);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────

  private graderPort(): OldRoadmapGraderPort {
    if (!this.grader) throw new Error('No grader is configured.');
    return this.grader;
  }

  private async stopRequested(runId: string): Promise<boolean> {
    const [run] = await this.query(
      `SELECT "status" FROM "product_hub_assessment_runs" WHERE "id" = $1`,
      [runId],
    );
    return run?.status !== 'running';
  }

  private async addCost(runId: string, usd: number, graded: number) {
    await this.query(
      `UPDATE "product_hub_assessment_runs"
          SET "costUsd" = "costUsd" + $2, "gradedCount" = "gradedCount" + $3, "updatedAt" = now()
        WHERE "id" = $1`,
      [runId, money(usd), graded],
    );
  }

  /**
   * A run left `running` that this process isn't working on, with no write for a while, was cut
   * off by a restart. Close it so a new run can start; its graded items are kept.
   */
  private async closeInterruptedRuns() {
    const stale = await this.query(
      `SELECT "id" FROM "product_hub_assessment_runs"
        WHERE "status" = 'running' AND "updatedAt" < now() - ($1 || ' minutes')::interval`,
      [String(OLD_ROADMAP_LIMITS.STALE_RUN_MINUTES)],
    );
    for (const run of stale) {
      if (this.active.has(run.id)) continue;
      await this.query(
        `UPDATE "product_hub_assessment_runs"
            SET "status" = 'interrupted', "finishedAt" = now(), "updatedAt" = now()
          WHERE "id" = $1 AND "status" = 'running'`,
        [run.id],
      );
    }
  }

  private runView(r: any) {
    return {
      id: r.id,
      status: r.status as AssessmentRunStatus,
      model: r.model ?? null,
      capUsd: num(r.capUsd),
      estimateUsd: num(r.estimateUsd),
      costUsd: num(r.costUsd),
      itemCount: num(r.itemCount),
      toGradeCount: num(r.toGradeCount),
      gradedCount: num(r.gradedCount),
      matrixVersion: r.matrixVersion ?? null,
      criteriaVersions: r.criteriaVersions ?? {},
      startedBy: r.startedBy,
      createdAt: r.createdAt,
      finishedAt: r.finishedAt ?? null,
    };
  }

  private async names(ids: Array<number | null | undefined>) {
    const unique = [...new Set(ids.filter((id): id is number => !!id))];
    if (!unique.length) return new Map<number, string>();
    const rows = await this.query(
      'SELECT "id", "name" FROM "users" WHERE "id" = ANY($1)',
      [unique],
    );
    return new Map<number, string>(
      rows.map((r: any) => [Number(r.id), r.name ?? '']),
    );
  }

  /**
   * Hub Settings as the dry run needs them: the current criteria of each piece that isn't
   * archived (or the given criteria versions, to show an old run as it was graded), and the
   * current matrix. Reads Hub tables only.
   */
  async loadHubModel(criteriaSetIds?: string[]): Promise<HubModel> {
    const sets = await this.query(
      criteriaSetIds?.length
        ? `SELECT s."id", s."version", p."key", p."name", p."id" AS "pieceId", p."position"
             FROM "product_hub_criteria_sets" s JOIN "product_hub_pieces" p ON p."id" = s."pieceId"
            WHERE s."id" = ANY($1) ORDER BY p."position" ASC`
        : `SELECT s."id", s."version", p."key", p."name", p."id" AS "pieceId", p."position"
             FROM "product_hub_criteria_sets" s JOIN "product_hub_pieces" p ON p."id" = s."pieceId"
            WHERE s."isCurrent" AND p."archivedAt" IS NULL ORDER BY p."position" ASC`,
      criteriaSetIds?.length ? [criteriaSetIds] : [],
    );
    const setIds = sets.map((s: any) => s.id);
    const [criteria, expertise, cells, [matrix]] = await Promise.all([
      setIds.length
        ? this.query(
            `SELECT c."criteriaSetId", c."key", c."label", c."check", c."answeredBy",
                    c."evidenceRule", c."required", t."name" AS "tagName"
               FROM "product_hub_criteria" c
               LEFT JOIN "product_hub_expertise_tags" t ON t."id" = c."expertiseTagId"
              WHERE c."criteriaSetId" = ANY($1) ORDER BY c."position" ASC`,
            [setIds],
          )
        : Promise.resolve([]),
      this.query(
        `SELECT e."pieceId", t."name" FROM "product_hub_piece_expertise" e
           JOIN "product_hub_expertise_tags" t ON t."id" = e."tagId"
          ORDER BY e."position" ASC`,
      ),
      this.query(
        `SELECT t."key" AS "typeKey", p."key" AS "pieceKey", c."requirement"
           FROM "product_hub_matrix_cells" c
           JOIN "product_hub_matrix_versions" v ON v."id" = c."matrixVersionId" AND v."isCurrent"
           JOIN "product_hub_types" t ON t."id" = c."typeId"
           JOIN "product_hub_pieces" p ON p."id" = c."pieceId"`,
      ),
      this.query(
        `SELECT "version" FROM "product_hub_matrix_versions" WHERE "isCurrent" LIMIT 1`,
      ),
    ]);
    const matrixMap: HubModel['matrix'] = {};
    for (const c of cells) {
      (matrixMap[c.typeKey] ??= {})[c.pieceKey] = c.requirement;
    }
    return {
      matrixVersion: matrix?.version ?? null,
      matrix: matrixMap,
      pieces: sets.map((s: any) => ({
        key: s.key,
        name: s.name,
        criteriaSetId: s.id,
        version: s.version,
        expertiseNames: expertise
          .filter((e: any) => e.pieceId === s.pieceId)
          .map((e: any) => e.name),
        criteria: criteria
          .filter((c: any) => c.criteriaSetId === s.id)
          .map((c: any) => ({
            key: c.key,
            label: c.label,
            check: c.check,
            answeredBy: c.answeredBy,
            expertiseTagName: c.tagName ?? null,
            evidenceRule: c.evidenceRule,
            required: !!c.required,
          })),
      })),
    };
  }
}
