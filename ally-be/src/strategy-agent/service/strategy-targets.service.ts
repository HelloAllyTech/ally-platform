import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  STRATEGY_BUDGET,
  STRATEGY_TARGETS,
  STRATEGY_TASK_IDS,
} from '../constants/strategy-agent.constants';
import { renderStrategySummary } from '../engine/strategy-render';
import {
  cleanSortTags,
  cleanTargetFit,
  cleanTargetFocus,
  FIT_TOOL,
  FIT_TOOL_NAME,
  FOCUS_TOOL,
  focusWhere,
  inTargetFocus,
  RESEARCH_ORDER_SQL,
  SORT_TOOL,
  type StrategyTargetFit,
  UNKNOWN_TAGS,
} from '../engine/strategy-targets';
import { StrategyRun } from '../entity/strategy-run.entity';
import { StrategyTargetImport } from '../entity/strategy-target-import.entity';
import { StrategyTargetOrg } from '../entity/strategy-target-org.entity';
import {
  StrategyBudgetLevel,
  StrategyModelRole,
  StrategyRunKind,
  StrategyRunStatus,
  StrategyRunTrigger,
  StrategyTargetOrgType,
  StrategyTargetRegion,
  StrategyTargetResearchStatus,
  StrategyTargetSize,
  StrategyTargetTrains,
} from '../enum/strategy-agent.enum';
import type { StrategyTargetFocus } from '../type/strategy-agent.type';
import { useCheaperModels } from '../util/strategy-budget.util';
import { fenceScrub } from '../util/strategy-fence.util';
import { isUuid } from '../util/strategy-ids.util';
import {
  buildTargetRows,
  classifyTargetColumns,
  foldTargetName,
  mergeTargetRow,
  parseTargetCsv,
  sameTargetByName,
  TargetImportError,
  type TargetColumns,
} from '../util/strategy-targets.util';
import { StrategyAgentBudgetService } from './strategy-agent-budget.service';
import { StrategyAgentSettingsService } from './strategy-agent-settings.service';
import { StrategyEventsService } from './strategy-events.service';
import { StrategyLlmService } from './strategy-llm.service';
import { StrategyModelService } from './strategy-model.service';
import {
  StrategyBudgetStop,
  StrategyRunContext,
  StrategyRunService,
  TARGET_KINDS,
} from './strategy-run.service';

export interface StrategyTargetImportResult {
  dryRun: boolean;
  importId: string | null;
  rowCount: number;
  added: number;
  merged: number;
  skipped: number;
  columns: TargetColumns;
  sortQueued: boolean;
  reason: string | null;
}

export interface StrategyTargetListQuery {
  orgType?: string;
  region?: string;
  sizeBand?: string;
  trainsCounsellors?: string;
  researched?: string;
  inFocus?: string;
  q?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

/** A failed sort or research run is retried on its own at most this often. */
const RETRY_AFTER_MS = 30 * 60 * 1000;
const DIMENSIONS = [
  'orgType',
  'region',
  'sizeBand',
  'trainsCounsellors',
] as const;
const ALLOWED: Record<(typeof DIMENSIONS)[number], string[]> = {
  orgType: Object.values(StrategyTargetOrgType),
  region: Object.values(StrategyTargetRegion),
  sizeBand: Object.values(StrategyTargetSize),
  trainsCounsellors: Object.values(StrategyTargetTrains),
};

const errorText = (error: unknown) =>
  (error instanceof Error ? error.message : String(error)).slice(0, 300);

/** One organisation as the sorter and researcher read it: scrubbed, one line, bounded. */
function describeOrg(org: StrategyTargetOrg): string {
  const parts = [
    org.name,
    org.country ? `country: ${org.country}` : '',
    org.website ? `website: ${org.host ?? org.website}` : '',
    ...Object.entries(org.details ?? {}).map(([k, v]) => `${k}: ${v}`),
  ].filter(Boolean);
  return fenceScrub(parts.join(' | ')).replace(/\s+/g, ' ').slice(0, 500);
}

/** The sorter's user message for one batch. */
function sortBatchText(rows: StrategyTargetOrg[]): string {
  return `<organisations>\n${rows
    .map((o, i) => `${i}. ${describeOrg(o)}`)
    .join(
      '\n',
    )}\n</organisations>\n\nTag all ${rows.length}, then call ${SORT_TOOL.name} once.`;
}

/** The fit researcher's user message for one organisation. */
function researchText(org: StrategyTargetOrg, strategy: string): string {
  return [
    `<organisation>\n${describeOrg(org)}\n</organisation>`,
    `\n<strategy>\n${strategy || 'No strategy written yet.'}\n</strategy>`,
    `\nResearch this organisation, then call ${FIT_TOOL_NAME} once.`,
  ].join('\n');
}

/**
 * Target organisations (chunk 12): the owner's list of organisations Ally wants as clients.
 * An upload is cleaned and stored (people columns never are), a cheap sorter tags every
 * organisation, the agent suggests a segment to start with, and the web researcher scores fit
 * for the owner's focus segment within research's own share of the monthly limit. The strategy
 * agent reads the list through the `target_orgs` tool; the Contacts cross-check below is for the
 * owner's screen only and never reaches a model (CONTEXT.md rule 1).
 */
@Injectable()
export class StrategyTargetsService {
  private readonly logger = LoggerService.getInstance(
    StrategyTargetsService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(StrategyTargetOrg)
    private readonly orgs: Repository<StrategyTargetOrg>,
    @InjectRepository(StrategyTargetImport)
    private readonly imports: Repository<StrategyTargetImport>,
    @InjectRepository(StrategyRun)
    private readonly runRows: Repository<StrategyRun>,
    private readonly settings: StrategyAgentSettingsService,
    private readonly budget: StrategyAgentBudgetService,
    private readonly runs: StrategyRunService,
    private readonly llm: StrategyLlmService,
    private readonly model: StrategyModelService,
    private readonly events: StrategyEventsService,
    private readonly toggles: FeatureToggleService,
  ) {}

  // -------------------------------------------------------------------------------------------
  // Import

  async importCsv(input: {
    buffer: Buffer;
    fileName: string;
    dryRun: boolean;
    userId: number;
  }): Promise<StrategyTargetImportResult> {
    let csv: ReturnType<typeof parseTargetCsv>;
    let columns: TargetColumns;
    try {
      csv = parseTargetCsv(input.buffer);
      columns = classifyTargetColumns(csv);
    } catch (error) {
      if (error instanceof TargetImportError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
    const built = buildTargetRows(csv, columns);
    const existing = await this.orgs.find({
      select: ['id', 'nameKey', 'host', 'country', 'website', 'details'],
    });
    const byHost = new Map<string, StrategyTargetOrg>();
    const byName = new Map<string, StrategyTargetOrg>();
    for (const org of existing) {
      if (org.host) byHost.set(org.host, org);
      byName.set(`${org.nameKey}|${(org.country ?? '').toLowerCase()}`, org);
    }
    const room = Math.max(0, STRATEGY_TARGETS.MAX_ORGS - existing.length);
    const toInsert: typeof built.rows = [];
    const toUpdate = new Map<string, StrategyTargetOrg>();
    let merged = 0;
    let skipped = built.skipped;
    for (const row of built.rows) {
      const byNameMatch = byName.get(
        `${row.nameKey}|${(row.country ?? '').toLowerCase()}`,
      );
      const match =
        (row.host ? byHost.get(row.host) : undefined) ??
        (byNameMatch && sameTargetByName(byNameMatch, row)
          ? byNameMatch
          : undefined);
      if (match) {
        merged++;
        const target = { ...match, details: { ...(match.details ?? {}) } };
        if (mergeTargetRow(target, row)) {
          Object.assign(match, target);
          toUpdate.set(match.id, match);
          if (match.host) byHost.set(match.host, match);
        }
        continue;
      }
      if (toInsert.length >= room) {
        skipped++;
        continue;
      }
      toInsert.push(row);
    }
    const result: StrategyTargetImportResult = {
      dryRun: input.dryRun,
      importId: null,
      rowCount: csv.rows.length,
      added: toInsert.length,
      merged,
      skipped,
      columns,
      sortQueued: false,
      reason: null,
    };
    if (input.dryRun) return result;

    try {
      await this.dataSource.transaction(async (manager) => {
        const saved = await manager.getRepository(StrategyTargetImport).save(
          manager.getRepository(StrategyTargetImport).create({
            fileName: fenceScrub(input.fileName || 'upload.csv').slice(0, 200),
            rowCount: result.rowCount,
            addedCount: result.added,
            mergedCount: result.merged,
            skippedCount: result.skipped,
            keptColumns: columns.kept,
            droppedColumns: columns.dropped,
            createdBy: input.userId,
          }),
        );
        result.importId = saved.id;
        const repo = manager.getRepository(StrategyTargetOrg);
        for (let i = 0; i < toInsert.length; i += 500) {
          await repo.insert(
            toInsert.slice(i, i + 500).map((row) => ({
              ...row,
              importId: saved.id,
              fitSources: [],
            })),
          );
        }
        for (const org of toUpdate.values()) {
          await repo.update(
            { id: org.id },
            {
              website: org.website,
              host: org.host,
              country: org.country,
              details: org.details,
            },
          );
        }
      });
    } catch (error) {
      if (String((error as { code?: string })?.code) === '23505') {
        throw new BadRequestException(
          'Another upload changed the list at the same time. Try again.',
        );
      }
      throw error;
    }
    this.events.emit({ type: 'state.updated' });
    if (result.added > 0) {
      const queued = await this.runs.request(
        StrategyRunKind.TARGETS_SORT,
        StrategyRunTrigger.MANUAL,
      );
      result.sortQueued = queued.queued;
      result.reason = queued.queued
        ? null
        : (queued.reason ?? 'Sorting will start shortly.');
    }
    return result;
  }

  /** Removes the whole list, its imports and the focus. */
  async clear(): Promise<{ removed: number }> {
    const removed = await this.orgs.count();
    await this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM "strategy_target_orgs"`);
      await manager.query(`DELETE FROM "strategy_target_imports"`);
    });
    await this.settings.patchInternal({
      targetFocus: null,
      targetRecommendation: null,
    });
    this.events.emit({ type: 'state.updated' });
    return { removed };
  }

  // -------------------------------------------------------------------------------------------
  // Reading

  private async counts(focus: StrategyTargetFocus | null) {
    const f = focusWhere(focus);
    const rows: Array<Record<string, string>> = await this.dataSource.query(
      `SELECT COUNT(*)::int AS total,
              COUNT(*) FILTER (WHERE "sortedAt" IS NOT NULL)::int AS sorted,
              COUNT(*) FILTER (WHERE "researchStatus" IN ('done', 'not_found'))::int AS researched,
              COUNT(*) FILTER (WHERE ${focus ? f.sql : 'FALSE'})::int AS "focusCount",
              COUNT(*) FILTER (WHERE ${focus ? f.sql : 'FALSE'}
                AND "researchStatus" IS NOT NULL)::int AS "focusResearched"
         FROM "strategy_target_orgs"`,
      focus ? f.params : [],
    );
    const r = rows?.[0] ?? {};
    return {
      total: Number(r.total ?? 0),
      sorted: Number(r.sorted ?? 0),
      researched: Number(r.researched ?? 0),
      focusCount: Number(r.focusCount ?? 0),
      focusResearched: Number(r.focusResearched ?? 0),
    };
  }

  private async segments(): Promise<
    Record<(typeof DIMENSIONS)[number], Array<{ key: string; count: number }>>
  > {
    const out = {} as Record<
      (typeof DIMENSIONS)[number],
      Array<{ key: string; count: number }>
    >;
    for (const dim of DIMENSIONS) {
      const rows: Array<{ key: string; count: number }> =
        await this.dataSource.query(
          `SELECT "${dim}" AS key, COUNT(*)::int AS count FROM "strategy_target_orgs"
            WHERE "sortedAt" IS NOT NULL AND "${dim}" IS NOT NULL
            GROUP BY "${dim}" ORDER BY count DESC, key`,
        );
      out[dim] = (rows ?? []).map((r) => ({
        key: String(r.key),
        count: Number(r.count),
      }));
    }
    return out;
  }

  /** Why research is not running right now, in plain words; null when it can run. */
  private blockedReason(input: {
    available: boolean;
    paused: boolean;
    focus: StrategyTargetFocus | null;
    focusLeft: number;
    leftUsd: number;
    level: StrategyBudgetLevel;
  }): string | null {
    if (!input.available) {
      return "Web research needs an Anthropic key, and this server doesn't have one.";
    }
    if (input.paused) return 'The agent is paused.';
    if (!input.focus) return 'Pick a focus segment to start research.';
    if (input.focusLeft <= 0) {
      return 'Every organisation in the focus segment has been researched.';
    }
    if (input.level !== StrategyBudgetLevel.NORMAL) {
      return "The month's budget is nearly used up, so research waits until next month.";
    }
    if (input.leftUsd < STRATEGY_TARGETS.MIN_RESEARCH_LEFT_USD) {
      return "This month's research allowance is used up. It starts again next month, or raise the share in Settings.";
    }
    return null;
  }

  async summary(userId: number) {
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    const [
      counts,
      segments,
      research,
      state,
      active,
      last,
      lastImport,
      contacts,
    ] = await Promise.all([
      this.counts(focus),
      this.segments(),
      this.budget.targetResearch(),
      this.budget.state(),
      this.runs.activeTargets(),
      this.runRows.findOne({
        where: { kind: In([...TARGET_KINDS]), finishedAt: Not(IsNull()) },
        order: { finishedAt: 'DESC' },
      }),
      this.imports.findOne({ where: {}, order: { createdAt: 'DESC' } }),
      this.canSeeContacts(userId),
    ]);
    const available = this.llm.webSearchAvailable();
    return {
      ...counts,
      segments,
      focus,
      recommendation: settings.targetRecommendation ?? null,
      research: {
        available,
        share: research.share,
        capUsd: research.capUsd,
        spentUsd: Number(research.spentUsd.toFixed(2)),
        leftUsd: Number(research.leftUsd.toFixed(2)),
        blockedReason: this.blockedReason({
          available,
          paused: settings.paused,
          focus,
          focusLeft: counts.focusCount - counts.focusResearched,
          leftUsd: research.leftUsd,
          level: state.level,
        }),
      },
      activeRun: active
        ? {
            id: active.id,
            kind: active.kind,
            status: active.status,
            startedAt: active.startedAt ?? null,
          }
        : null,
      lastRun: last
        ? {
            id: last.id,
            kind: last.kind,
            status: last.status,
            finishedAt: last.finishedAt ?? null,
            error: last.error ?? null,
          }
        : null,
      lastImport: lastImport
        ? {
            id: lastImport.id,
            fileName: lastImport.fileName,
            rowCount: lastImport.rowCount,
            addedCount: lastImport.addedCount,
            mergedCount: lastImport.mergedCount,
            skippedCount: lastImport.skippedCount,
            keptColumns: lastImport.keptColumns ?? [],
            droppedColumns: lastImport.droppedColumns ?? [],
            createdAt: lastImport.createdAt,
          }
        : null,
      canSeeContacts: contacts,
    };
  }

  async list(query: StrategyTargetListQuery, userId: number) {
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, value: unknown) => {
      params.push(value);
      where.push(sql.replace('?', `$${params.length}`));
    };
    for (const dim of DIMENSIONS) {
      const value = query[dim];
      if (value && ALLOWED[dim].includes(value)) add(`"${dim}" = ?`, value);
    }
    if (query.researched === 'yes') {
      where.push(`"researchStatus" IN ('done', 'not_found')`);
    } else if (query.researched === 'no') {
      where.push(`"researchStatus" IS NULL`);
    }
    if (query.inFocus === 'true') {
      if (!focus) where.push('FALSE');
      else {
        const f = focusWhere(focus, params.length + 1);
        params.push(...f.params);
        where.push(`(${f.sql})`);
      }
    }
    const q = foldTargetName(query.q ?? '').slice(0, 100);
    if (q) add(`"nameKey" LIKE ?`, `%${q.replace(/[%_\\]/g, '\\$&')}%`);
    const pageSize = Math.min(
      STRATEGY_TARGETS.MAX_PAGE_SIZE,
      Math.max(1, Number(query.pageSize) || STRATEGY_TARGETS.PAGE_SIZE),
    );
    const page = Math.max(1, Math.floor(Number(query.page) || 1));
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const order =
      query.sort === 'name'
        ? `"nameKey" ASC, "id"`
        : `"fitScore" DESC NULLS LAST, "nameKey" ASC, "id"`;
    const [rows, totalRows, known] = await Promise.all([
      this.dataSource.query(
        `SELECT * FROM "strategy_target_orgs" ${whereSql} ORDER BY ${order}
          LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
        params,
      ) as Promise<StrategyTargetOrg[]>,
      this.dataSource.query(
        `SELECT COUNT(*)::int AS n FROM "strategy_target_orgs" ${whereSql}`,
        params,
      ) as Promise<Array<{ n: number }>>,
      this.knownOrganisationKeys(userId),
    ]);
    return {
      items: (rows ?? []).map((o) => ({
        id: o.id,
        name: o.name,
        website: o.website ?? null,
        country: o.country ?? null,
        orgType: o.orgType ?? null,
        region: o.region ?? null,
        sizeBand: o.sizeBand ?? null,
        trainsCounsellors: o.trainsCounsellors ?? null,
        sortNote: o.sortNote ?? null,
        fitScore: o.fitScore ?? null,
        fitNote: o.fitNote ?? null,
        fitSources: Array.isArray(o.fitSources) ? o.fitSources : [],
        researchStatus: o.researchStatus ?? null,
        researchedAt: o.researchedAt ?? null,
        inFocus: inTargetFocus(o, focus),
        knownContact: known ? known.has(o.nameKey) : null,
      })),
      total: Number(totalRows?.[0]?.n ?? 0),
      page,
      pageSize,
    };
  }

  private async canSeeContacts(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.CRM_CONTACTS)
      .catch(() => false);
  }

  /**
   * Organisations the team already has a contact at, as folded names: for the owner's screen
   * only, and only when they can see Contacts themselves. Never passed to a model.
   */
  private async knownOrganisationKeys(
    userId: number,
  ): Promise<Set<string> | null> {
    if (!(await this.canSeeContacts(userId))) return null;
    const rows: Array<{ organization: string }> = await this.dataSource.query(
      `SELECT DISTINCT "organization" FROM "crm_contacts" WHERE "organization" IS NOT NULL`,
    );
    return new Set(
      (rows ?? []).map((r) => foldTargetName(r.organization)).filter(Boolean),
    );
  }

  // -------------------------------------------------------------------------------------------
  // Focus and research requests

  async setFocus(raw: unknown, userId: number) {
    const focus = cleanTargetFocus(raw);
    await this.settings.patchInternal({ targetFocus: focus });
    this.events.emit({ type: 'state.updated' });
    if (focus) await this.queueResearch(StrategyRunTrigger.MANUAL);
    return this.summary(userId);
  }

  /** Queue a research run when one can do something; otherwise say why not. */
  async queueResearch(
    trigger: StrategyRunTrigger,
  ): Promise<{ queued: boolean; runId: string | null; reason?: string }> {
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    const counts = await this.counts(focus);
    const research = await this.budget.targetResearch();
    const state = await this.budget.state();
    const reason = this.blockedReason({
      available: this.llm.webSearchAvailable(),
      paused: settings.paused && trigger !== StrategyRunTrigger.MANUAL,
      focus,
      focusLeft: counts.focusCount - counts.focusResearched,
      leftUsd: research.leftUsd,
      level: state.level,
    });
    if (reason) return { queued: false, runId: null, reason };
    return this.runs.request(StrategyRunKind.TARGETS_RESEARCH, trigger);
  }

  /**
   * The minute tick: sort anything unsorted first, then research the focus segment at most
   * hourly while research has allowance left. A run that failed waits half an hour.
   */
  async queueDue(now = new Date()): Promise<void> {
    const settings = await this.settings.get();
    if (settings.paused) return;
    if (await this.runs.activeTargets()) return;
    const recentFailure = async (kind: StrategyRunKind) => {
      const last = await this.runs.latest(kind);
      return (
        !!last &&
        [
          StrategyRunStatus.FAILED,
          StrategyRunStatus.BUDGET,
          StrategyRunStatus.ABANDONED,
        ].includes(last.status) &&
        now.getTime() - new Date(last.finishedAt ?? last.createdAt).getTime() <
          RETRY_AFTER_MS
      );
    };
    const unsorted = await this.orgs.count({ where: { sortedAt: IsNull() } });
    if (unsorted > 0) {
      if (!(await recentFailure(StrategyRunKind.TARGETS_SORT))) {
        await this.runs.request(
          StrategyRunKind.TARGETS_SORT,
          StrategyRunTrigger.SCHEDULE,
        );
      }
      return;
    }
    if (!cleanTargetFocus(settings.targetFocus)) return;
    const last = await this.runs.latest(StrategyRunKind.TARGETS_RESEARCH);
    if (
      last &&
      now.getTime() - new Date(last.createdAt).getTime() <
        STRATEGY_TARGETS.RESEARCH_EVERY_MS
    ) {
      return;
    }
    await this.queueResearch(StrategyRunTrigger.SCHEDULE);
  }

  // -------------------------------------------------------------------------------------------
  // The agent's view (the target_orgs tool): organisation names and tags only.

  async forAgent(
    view: string,
    input: { query?: string; orgType?: string; region?: string },
  ) {
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    if (view === 'search') {
      const q = foldTargetName(input.query ?? '').slice(0, 100);
      if (!q) return { ok: false, error: 'Give a few words of the name.' };
      const rows = await this.orgs
        .createQueryBuilder('o')
        .where('o."nameKey" LIKE :q', {
          q: `%${q.replace(/[%_\\]/g, '\\$&')}%`,
        })
        .orderBy('o."fitScore"', 'DESC', 'NULLS LAST')
        .limit(10)
        .getMany();
      return { ok: true, organisations: rows.map((o) => this.agentRow(o)) };
    }
    if (view === 'top') {
      const filter = cleanTargetFocus({
        orgType: input.orgType,
        region: input.region,
      });
      const f = focusWhere(filter);
      const rows: StrategyTargetOrg[] = await this.dataSource.query(
        `SELECT * FROM "strategy_target_orgs"
          WHERE "fitScore" IS NOT NULL AND ${f.sql}
          ORDER BY "fitScore" DESC, "nameKey" LIMIT 15`,
        f.params,
      );
      return { ok: true, organisations: rows.map((o) => this.agentRow(o)) };
    }
    const counts = await this.counts(focus);
    return {
      ok: true,
      onList: counts.total,
      sorted: counts.sorted,
      researched: counts.researched,
      segments: await this.segments(),
      ownerFocus: focus,
      suggestedFocus: settings.targetRecommendation ?? null,
    };
  }

  private agentRow(o: StrategyTargetOrg) {
    return {
      name: o.name,
      country: o.country ?? null,
      orgType: o.orgType ?? null,
      region: o.region ?? null,
      sizeBand: o.sizeBand ?? null,
      trainsCounsellors: o.trainsCounsellors ?? null,
      note: o.sortNote ?? null,
      fitScore: o.fitScore ?? null,
      fitNote: o.fitNote ? o.fitNote.slice(0, 400) : null,
    };
  }

  // -------------------------------------------------------------------------------------------
  // Runs

  /** TARGETS_SORT: tag unsorted organisations in batches, then suggest a segment to start with. */
  async sort(ctx: StrategyRunContext): Promise<void> {
    const settings = await this.settings.get();
    const target = await this.llm.resolveTarget({
      role: StrategyModelRole.INTERPRETER,
      taskId: STRATEGY_TASK_IDS.TARGET_SORTER,
      promptCode: 'strategy_agent_target_sorter',
      choices: settings.models,
      cheaper: true,
    });
    const system = await this.llm.loadPrompt('strategy_agent_target_sorter');
    let failures = 0;
    let tagged = 0;
    for (let batch = 1; batch <= 1000; batch++) {
      const rows = await this.orgs.find({
        where: { sortedAt: IsNull() },
        order: { createdAt: 'ASC', id: 'ASC' },
        take: STRATEGY_TARGETS.SORT_BATCH,
      });
      if (!rows.length) break;
      const result = await ctx.step(`sort ${batch}`, async (log) => {
        const res = await this.llm.structured<{ orgs: unknown[] }>({
          taskId: STRATEGY_TASK_IDS.TARGET_SORTER,
          promptCode: 'strategy_agent_target_sorter',
          target,
          system,
          user: sortBatchText(rows),
          tool: SORT_TOOL,
          ledger: ctx.ledger,
          runId: ctx.run.id,
          role: StrategyModelRole.INTERPRETER,
          maxTokens: 6000,
          validate: (value) =>
            Array.isArray(value?.orgs) && value.orgs.length
              ? null
              : 'Return one entry for every organisation in orgs.',
        });
        log({ status: res.status, orgs: rows.length });
        return res;
      });
      if (result.status === 'budget') throw new StrategyBudgetStop();
      if (result.status === 'failed') {
        failures++;
        if (failures >= 2) throw new Error(result.error);
        continue;
      }
      failures = 0;
      await this.saveSortTags(rows, result.value);
      tagged += rows.length;
      if (batch % 5 === 0) this.events.emit({ type: 'state.updated' });
    }
    await ctx.checkpoint({ tagged });
    if (tagged > 0) await this.suggestFocus(ctx);
    this.events.emit({ type: 'state.updated' });
  }

  /** One call over the segment counts and the strategy so far; the owner decides. */
  private async suggestFocus(ctx: StrategyRunContext): Promise<void> {
    try {
      const settings = await this.settings.get();
      const user = await this.focusText();
      const target = await this.llm.resolveTarget({
        role: StrategyModelRole.WRITER,
        taskId: STRATEGY_TASK_IDS.TARGET_FOCUS,
        promptCode: 'strategy_agent_target_focus',
        choices: settings.models,
        cheaper: useCheaperModels(ctx.level),
      });
      const result = await ctx.step('suggest focus', async (log) => {
        const res = await this.llm.structured<Record<string, unknown>>({
          taskId: STRATEGY_TASK_IDS.TARGET_FOCUS,
          promptCode: 'strategy_agent_target_focus',
          target,
          system: await this.llm.loadPrompt('strategy_agent_target_focus'),
          user,
          tool: FOCUS_TOOL,
          ledger: ctx.ledger,
          runId: ctx.run.id,
          role: StrategyModelRole.WRITER,
          maxTokens: 1500,
        });
        log({ status: res.status });
        return res;
      });
      if (result.status !== 'ok') return;
      await this.saveFocus(result.value);
    } catch (error) {
      if (error instanceof StrategyBudgetStop) throw error;
      // The tags are saved; a missing suggestion only means the owner picks unaided.
      this.logger.warn(
        `[STRATEGY_AGENT] Target focus suggestion failed: ${errorText(error)}`,
      );
    }
  }

  /** TARGETS_RESEARCH: score fit for the next organisations in the owner's focus segment. */
  async research(ctx: StrategyRunContext): Promise<void> {
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    const target = this.llm.webResearchTarget(settings.models, true);
    if (!focus || !target) {
      await ctx.checkpoint({
        skipped: !focus ? 'no focus' : 'no web search',
      });
      return;
    }
    const f = focusWhere(focus);
    const rows: StrategyTargetOrg[] = await this.dataSource.query(
      `SELECT * FROM "strategy_target_orgs"
        WHERE "researchStatus" IS NULL AND ${f.sql}
        ORDER BY ${RESEARCH_ORDER_SQL} LIMIT ${STRATEGY_TARGETS.RESEARCH_PER_RUN}`,
      f.params,
    );
    if (!rows.length) return;
    const system = await this.llm.loadPrompt(
      'strategy_agent_target_researcher',
    );
    const strategy = await this.researchStrategy();
    let done = 0;
    for (const [i, org] of rows.entries()) {
      // Each search is billed by the provider: reserve them before the loop starts.
      if (
        !ctx.ledger.charge(
          STRATEGY_TARGETS.SEARCHES_PER_ORG * STRATEGY_BUDGET.WEB_SEARCH_USD,
        )
      ) {
        throw new StrategyBudgetStop();
      }
      let submitted: unknown = null;
      const outcome = await ctx.step(`research ${i + 1}`, async (log) => {
        const res = await this.llm.research({
          taskId: STRATEGY_TASK_IDS.TARGET_RESEARCHER,
          promptCode: 'strategy_agent_target_researcher',
          target,
          system,
          user: researchText(org, strategy),
          tools: [FIT_TOOL],
          execute: async (name, args) => {
            if (name === FIT_TOOL_NAME) {
              submitted = args;
              return {
                modelResult: JSON.stringify({
                  ok: true,
                  note: 'Recorded. You are done.',
                }),
                summary: 'Recorded the fit',
                ok: true,
              };
            }
            return {
              modelResult: JSON.stringify({
                ok: false,
                error: 'Unknown tool.',
              }),
              summary: `Unknown tool ${name}`,
              ok: false,
            };
          },
          describe: (name) =>
            name === FIT_TOOL_NAME ? 'Recording the fit' : `Running ${name}`,
          ledger: ctx.ledger,
          runId: ctx.run.id,
          webSearchUses: STRATEGY_TARGETS.SEARCHES_PER_ORG,
          maxIterations: STRATEGY_TARGETS.RESEARCH_MAX_ITERATIONS,
        });
        log({ status: res.status, submitted: (submitted as unknown) !== null });
        return res;
      });
      const got = submitted as unknown;
      if (got === null && outcome.status === 'budget') {
        throw new StrategyBudgetStop();
      }
      const fit = await this.saveFit(org.id, got, ctx.run.id);
      if (fit) done++;
      this.events.emit({ type: 'state.updated' });
    }
    await ctx.checkpoint({ researched: done, attempted: rows.length });
  }

  // -------------------------------------------------------------------------------------------
  // Phase inputs and writes shared by both engines (port chunk 17): the in-process runs above call
  // these, and the `ai` engine's graphs reach them through the gateway, so both engines send the
  // same text and store answers through the same cleaners.

  /** The next organisations to tag: their ids (never shown to a model) and the sorter's text. */
  async nextSortBatch(): Promise<{ orgIds: string[]; user: string } | null> {
    const rows = await this.orgs.find({
      where: { sortedAt: IsNull() },
      order: { createdAt: 'ASC', id: 'ASC' },
      take: STRATEGY_TARGETS.SORT_BATCH,
    });
    if (!rows.length) return null;
    return { orgIds: rows.map((o) => o.id), user: sortBatchText(rows) };
  }

  /**
   * The sorter's answer for a batch, by the batch's order. An organisation the sorter skipped is
   * marked unknown, so it is never sent again.
   */
  async saveSortTags(
    batch: Array<Pick<StrategyTargetOrg, 'id'> | string>,
    raw: unknown,
  ): Promise<number> {
    const ids = batch.map((o) => (typeof o === 'string' ? o : o.id));
    const tags = cleanSortTags(raw, ids.length);
    const now = new Date();
    for (const [i, id] of ids.entries()) {
      const t = tags.get(i) ?? UNKNOWN_TAGS;
      await this.orgs.update(
        { id },
        {
          orgType: t.orgType,
          region: t.region,
          sizeBand: t.sizeBand,
          trainsCounsellors: t.trainsCounsellors,
          sortNote: t.note,
          sortedAt: now,
        },
      );
    }
    return ids.length;
  }

  /** The focus suggestion's input: the segment counts and the strategy so far. */
  async focusText(): Promise<string> {
    const combos: Array<{
      orgType: string;
      trains: string;
      region: string;
      n: number;
    }> = await this.dataSource.query(
      `SELECT "orgType", "trainsCounsellors" AS trains, "region", COUNT(*)::int AS n
           FROM "strategy_target_orgs" WHERE "sortedAt" IS NOT NULL
          GROUP BY 1, 2, 3 ORDER BY n DESC LIMIT 60`,
    );
    const snapshot = await this.model.snapshot();
    const strategy = renderStrategySummary(snapshot).slice(0, 4000);
    return [
      '<segments>',
      ...combos.map(
        (c) =>
          `${c.n} × type=${c.orgType} trains_counsellors=${c.trains} region=${c.region}`,
      ),
      '</segments>',
      `\n<strategy>\n${strategy || 'No strategy written yet.'}\n</strategy>`,
      `\nCall ${FOCUS_TOOL.name} once.`,
    ].join('\n');
  }

  /** The agent's suggested focus, cleaned; the owner decides. False when it named no segment. */
  async saveFocus(raw: unknown): Promise<boolean> {
    const focus = cleanTargetFocus(raw);
    if (!focus) return false;
    const counts = await this.counts(focus);
    await this.settings.patchInternal({
      targetRecommendation: {
        ...focus,
        reason: fenceScrub(
          String((raw as Record<string, unknown>)?.reason ?? ''),
        )
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 600),
        count: counts.focusCount,
        at: new Date().toISOString(),
      },
    });
    return true;
  }

  private async researchStrategy(): Promise<string> {
    return renderStrategySummary(await this.model.snapshot()).slice(0, 3000);
  }

  /**
   * The next organisation in the owner's focus to research, with the researcher's text; null when
   * there is no focus or nothing is left. `skip` leaves out the ones this run already tried.
   */
  async nextResearchOrg(
    skip: string[] = [],
  ): Promise<{ orgId: string; user: string } | null> {
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    if (!focus) return null;
    const f = focusWhere(focus);
    const params: unknown[] = [...f.params];
    let notIn = '';
    const valid = skip.filter(isUuid);
    if (valid.length) {
      params.push(valid);
      notIn = ` AND "id" <> ALL($${params.length}::uuid[])`;
    }
    const rows: StrategyTargetOrg[] = await this.dataSource.query(
      `SELECT * FROM "strategy_target_orgs"
        WHERE "researchStatus" IS NULL AND ${f.sql}${notIn}
        ORDER BY ${RESEARCH_ORDER_SQL} LIMIT 1`,
      params,
    );
    if (!rows.length) return null;
    return {
      orgId: rows[0].id,
      user: researchText(rows[0], await this.researchStrategy()),
    };
  }

  /** The researcher's answer for one organisation; no answer marks it failed. */
  async saveFit(
    orgId: string,
    raw: unknown,
    runId: string,
  ): Promise<StrategyTargetFit | null> {
    const fit = raw !== null && raw !== undefined ? cleanTargetFit(raw) : null;
    await this.orgs.update(
      { id: orgId },
      fit
        ? {
            researchStatus: fit.status,
            fitScore: fit.fitScore,
            fitNote: fit.note || null,
            fitSources: fit.sources,
            ...(fit.orgType ? { orgType: fit.orgType } : {}),
            ...(fit.sizeBand ? { sizeBand: fit.sizeBand } : {}),
            ...(fit.trainsCounsellors
              ? { trainsCounsellors: fit.trainsCounsellors }
              : {}),
            researchedAt: new Date(),
            researchRunId: runId,
          }
        : {
            researchStatus: StrategyTargetResearchStatus.FAILED,
            researchedAt: new Date(),
            researchRunId: runId,
          },
    );
    return fit;
  }

  /** Whether an organisation is in the owner's focus and not yet researched (the gateway's check). */
  async researchable(orgId: string): Promise<boolean> {
    if (!isUuid(orgId)) return false;
    const settings = await this.settings.get();
    const focus = cleanTargetFocus(settings.targetFocus);
    if (!focus) return false;
    const org = await this.orgs.findOne({ where: { id: orgId } });
    return !!org && !org.researchStatus && inTargetFocus(org, focus);
  }

  /** Whether every id names an organisation that is not sorted yet (the gateway's check). */
  async allUnsorted(orgIds: string[]): Promise<boolean> {
    if (!orgIds.length || !orgIds.every(isUuid)) return false;
    const n = await this.orgs.count({
      where: { id: In(orgIds), sortedAt: IsNull() },
    });
    return n === orgIds.length;
  }
}
