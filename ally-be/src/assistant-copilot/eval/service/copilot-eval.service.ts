import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, In, LessThan, Repository } from 'typeorm';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { LoggerService } from 'src/logger/logger.service';
import { PromptVersionSource } from 'src/prompt/entity/prompt-version.entity';
import { PromptsService } from 'src/prompt/service/prompt.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { PromptVersioningService } from 'src/prompt/service/prompt-versioning.service';
import {
  COPILOT_EVAL_GATED_PROMPT_CODES,
  isCopilotEvalGatedPrompt,
} from '../../constants/copilot-eval-gate.constants';
import { CopilotEvalRun } from '../../entity/copilot-eval-run.entity';
import { CopilotEvalSuite } from '../../entity/copilot-eval-suite.entity';
import { AF1_CASES, isAf1CaseId } from '../cases/af1.cases';
import { AF2_CASES } from '../cases/af2.cases';
import { af1SuiteSummary } from '../util/af1-scoring.util';
import { casesHash, DEV_CASES } from '../cases';
import {
  COPILOT_EVAL_BASELINE_MAX_AGE_MS,
  COPILOT_EVAL_CONCURRENCY,
  COPILOT_EVAL_DEFAULT_REPETITIONS,
  COPILOT_EVAL_HEARTBEAT_MS,
  COPILOT_EVAL_MAX_REPETITIONS,
  COPILOT_EVAL_MAX_RESUMES,
  COPILOT_EVAL_MAX_RUNNING_SUITES,
  COPILOT_EVAL_SCORING_VERSION,
  COPILOT_EVAL_STALL_MS,
  COPILOT_EVAL_TARGETS,
  COPILOT_EVAL_TARGETS_CONFIRMED,
} from '../constants/copilot-eval.constants';
import type {
  CopilotEvalCase,
  CopilotEvalOverrides,
  CopilotEvalPromptCandidate,
  CopilotEvalSuiteSplit,
  CopilotEvalSuiteTrigger,
  CopilotEvalVerdict,
} from '../type/copilot-eval.type';
import {
  failedScores,
  gateVerdict,
  NO_HOLDOUT_REASON,
  summariseSuite,
} from '../util/copilot-eval-scoring.util';
import { CopilotEvalHoldoutService } from './copilot-eval-holdout.service';
import { CopilotEvalRunnerService } from './copilot-eval-runner.service';

/** Shown in place of anything a holdout run would reveal. */
const HOLDOUT_HIDDEN =
  'Hidden: holdout cases are never shown to whoever tunes the prompts.';

/**
 * The good bot copilot's evaluation set (Good Bots phase 2): suites of cases run in a sandbox,
 * scored, and the gate on the copilot's prompts. Shaped after Builder's replay eval: suites run in
 * the background a few runs at a time, heartbeat, and are resumed by another process if a deploy
 * cuts one off; a prompt gate runs beside a baseline on the live prompts and publishes the
 * candidate only on a passing verdict.
 */
@Injectable()
export class CopilotEvalService {
  private readonly logger = LoggerService.getInstance(CopilotEvalService.name);
  private readonly suites: Repository<CopilotEvalSuite>;
  private readonly runs: Repository<CopilotEvalRun>;
  /** Suites this process is running, so a gate can wait on its baseline. */
  private readonly inflight = new Map<string, Promise<void>>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly runner: CopilotEvalRunnerService,
    private readonly promptsService: PromptsService,
    private readonly versioning: PromptVersioningService,
    private readonly promptShared: PromptSharedService,
    private readonly holdout: CopilotEvalHoldoutService,
  ) {
    this.suites = dataSource.getRepository(CopilotEvalSuite);
    this.runs = dataSource.getRepository(CopilotEvalRun);
  }

  /** The prompts this eval gates, the targets it reads, and whether a holdout is loaded. */
  async gatedPrompts() {
    const holdout = await this.holdout.count();
    return {
      promptCodes: [...COPILOT_EVAL_GATED_PROMPT_CODES],
      targets: { ...COPILOT_EVAL_TARGETS },
      // The plan's proposal until a person confirms them.
      targetsConfirmed: COPILOT_EVAL_TARGETS_CONFIRMED,
      scoredOn: holdout ? 'holdout' : 'dev',
      holdoutCases: holdout,
      ...(holdout ? {} : { note: NO_HOLDOUT_REASON }),
    };
  }

  /** The dev cases in full; the holdout only as counts. */
  async listCases() {
    const dev = DEV_CASES;
    return {
      dev: dev.map((c) => ({
        id: c.id,
        kind: c.kind,
        language: c.language,
        vector: c.vector ?? null,
        bot: c.bot.id,
        messages: c.messages,
        expect: c.expect,
      })),
      holdout: await this.holdout.status(),
    };
  }

  async startSuite(input: {
    trigger: CopilotEvalSuiteTrigger;
    split?: CopilotEvalSuiteSplit;
    caseIds?: string[];
    repetitions?: number;
    judge?: boolean;
    overrides?: CopilotEvalOverrides | null;
    candidate?: CopilotEvalPromptCandidate | null;
    userId: number;
    /** A gate's own baseline: part of a suite already admitted, so not counted again. */
    baselineFor?: string;
  }): Promise<CopilotEvalSuite> {
    await this.resumeStalled();
    const running = await this.suites.count({ where: { status: 'running' } });
    if (!input.baselineFor && running >= COPILOT_EVAL_MAX_RUNNING_SUITES) {
      throw new ConflictException(
        `${running} copilot eval suites are already running. Wait for one to finish.`,
      );
    }
    const split = input.split ?? 'dev';
    const cases = await this.pick(split, input.caseIds);
    const repetitions = Math.min(
      COPILOT_EVAL_MAX_REPETITIONS,
      Math.max(
        1,
        Math.round(input.repetitions ?? COPILOT_EVAL_DEFAULT_REPETITIONS),
      ),
    );
    const suite = await this.suites.save(
      this.suites.create({
        trigger: input.trigger,
        status: 'running',
        // AF1's yardstick is saved as `all` with its exact case list, so the table's split
        // check needs no migration; the list alone decides what runs and resumes.
        split: split === 'af1' ? 'all' : split,
        caseIds: cases.map((c) => c.id),
        casesHash: casesHash(cases),
        repetitions,
        judge: input.judge !== false,
        overrides: input.overrides ?? null,
        candidate: input.candidate ?? null,
        createdBy: input.userId,
      }),
    );
    await this.runs.save(
      cases.flatMap((c) =>
        Array.from({ length: repetitions }, (_, index) =>
          this.runs.create({
            suiteId: suite.id,
            caseId: c.id,
            split: c.split,
            repetition: index + 1,
            status: 'queued',
          }),
        ),
      ),
    );
    this.launch(suite.id);
    return suite;
  }

  /**
   * A proposed change to one of the copilot's gated prompts: run it on every case beside a
   * baseline on the live prompts, and publish it only if the verdict passes.
   */
  async submitPromptCandidate(
    candidate: CopilotEvalPromptCandidate,
    userId: number,
    options: { repetitions?: number } = {},
  ): Promise<CopilotEvalSuite> {
    if (!isCopilotEvalGatedPrompt(candidate.promptCode)) {
      throw new BadRequestException(
        `${candidate.promptCode} is not one of the copilot's gated prompts; edit it in the prompt editor.`,
      );
    }
    const content = candidate.content?.trim() || null;
    const changesModel =
      candidate.model !== undefined ||
      candidate.provider !== undefined ||
      candidate.temperature !== undefined;
    if (!content && !changesModel) {
      throw new BadRequestException(
        'Nothing to try: give new text or model settings.',
      );
    }
    const pendingSameCode = await this.suites
      .createQueryBuilder('suite')
      .where('suite.trigger = :trigger', { trigger: 'prompt_gate' })
      .andWhere('suite.status = :status', { status: 'running' })
      .andWhere(`suite.candidate ->> 'promptCode' = :code`, {
        code: candidate.promptCode,
      })
      .getCount();
    if (pendingSameCode) {
      throw new ConflictException(
        `A change to ${candidate.promptCode} is already being evaluated. Wait for its verdict.`,
      );
    }
    const overrides: CopilotEvalOverrides = {
      ...(content ? { prompts: { [candidate.promptCode]: content } } : {}),
      ...(changesModel
        ? {
            llmConfig: {
              [candidate.promptCode]: {
                ...(candidate.provider !== undefined
                  ? { provider: candidate.provider }
                  : {}),
                ...(candidate.model !== undefined
                  ? { model: candidate.model }
                  : {}),
                ...(candidate.temperature !== undefined
                  ? { temperature: candidate.temperature }
                  : {}),
              },
            },
          }
        : {}),
    };
    // The version the eval compares against, so a publish later can't overwrite an edit made
    // while the suite ran.
    const promptId = await this.promptsService.findIdByCode(
      candidate.promptCode,
    );
    const baseVersion = promptId
      ? await this.versioning.latestVersionOf(promptId)
      : null;
    return this.startSuite({
      trigger: 'prompt_gate',
      split: 'all',
      repetitions: options.repetitions,
      judge: true,
      overrides,
      candidate: { ...candidate, content, baseVersion },
      userId,
    });
  }

  /**
   * Stop a running suite. Queued runs are cancelled; a run in flight finishes and keeps its
   * result. A cancelled prompt-gate suite publishes nothing.
   */
  async cancelSuite(id: string, userId: number): Promise<CopilotEvalSuite> {
    const suite = await this.suites.findOne({ where: { id } });
    if (!suite) throw new NotFoundException('No such copilot eval suite.');
    const cancelled = await this.suites.update(
      { id, status: 'running' },
      {
        status: 'cancelled',
        error: `Cancelled by admin ${userId}.`,
        completedAt: new Date(),
      },
    );
    if (!cancelled.affected) {
      throw new BadRequestException(
        `That suite is ${suite.status}, not running: nothing to cancel.`,
      );
    }
    await this.runs.update(
      { suiteId: id, status: 'queued' },
      { status: 'cancelled' },
    );
    return this.suites.findOneOrFail({ where: { id } });
  }

  async listSuites(limit = 30): Promise<CopilotEvalSuite[]> {
    await this.resumeStalled();
    return this.suites.find({
      order: { createdAt: 'DESC' },
      take: Math.min(100, Math.max(1, limit)),
    });
  }

  async getSuite(
    id: string,
  ): Promise<CopilotEvalSuite & { runs: CopilotEvalRun[] }> {
    const suite = await this.suites.findOne({ where: { id } });
    if (!suite) throw new NotFoundException('No such copilot eval suite.');
    const runs = await this.runs.find({
      where: { suiteId: id },
      order: { caseId: 'ASC', repetition: 'ASC' },
    });
    return { ...suite, runs: runs.map(redactHoldout) };
  }

  async getRun(id: string): Promise<CopilotEvalRun> {
    const run = await this.runs.findOne({ where: { id } });
    if (!run) throw new NotFoundException('No such copilot eval run.');
    return redactHoldout(run);
  }

  // ── running ─────────────────────────────────────────────────────────

  /** The cases a suite of this split runs: dev from code, the holdout from the database. */
  private async pool(split: CopilotEvalSuiteSplit): Promise<CopilotEvalCase[]> {
    if (split === 'dev') return [...DEV_CASES];
    const loaded = await this.holdout.cases();
    // AF1's yardstick (split `af1`) is its own pool: its cases never join a prompt gate's run.
    if (split === 'af1') {
      // AF2's request set runs beside it (Part B step 4 onwards).
      return [
        ...AF1_CASES,
        ...AF2_CASES,
        ...loaded.filter((c) => isAf1CaseId(c.id)),
      ];
    }
    const holdout = loaded.filter((c) => !isAf1CaseId(c.id));
    return split === 'holdout' ? holdout : [...DEV_CASES, ...holdout];
  }

  private async pick(
    split: CopilotEvalSuiteSplit,
    caseIds?: string[],
  ): Promise<CopilotEvalCase[]> {
    const pool = await this.pool(split);
    if (caseIds?.length) {
      const byId = new Map(
        [
          ...DEV_CASES,
          ...AF1_CASES,
          ...AF2_CASES,
          ...(await this.holdout.cases()),
        ].map((c) => [c.id, c]),
      );
      const unknown = caseIds.filter((id) => !byId.has(id));
      if (unknown.length) {
        throw new BadRequestException(`No such case: ${unknown.join(', ')}.`);
      }
      const chosen = caseIds.map((id) => byId.get(id)!);
      // By id: the holdout is loaded afresh for each lookup, so its objects never match by reference.
      const inPool = new Set(pool.map((c) => c.id));
      const outside = chosen.filter((c) => !inPool.has(c.id));
      if (outside.length) {
        throw new BadRequestException(
          `Not in the ${split} cases: ${outside.map((c) => c.id).join(', ')}.`,
        );
      }
      return chosen;
    }
    if (!pool.length) {
      throw new BadRequestException(
        split === 'holdout'
          ? 'No holdout: none has been loaded. A person who does not tune the prompts writes it ' +
              'and a platform admin loads it (PUT v1/assistant-copilot/eval/holdout; ' +
              'docs/copilot-eval.md).'
          : 'No cases to run.',
      );
    }
    return pool;
  }

  private launch(suiteId: string): void {
    const work = this.execute(suiteId).finally(() =>
      this.inflight.delete(suiteId),
    );
    this.inflight.set(suiteId, work);
    void work;
  }

  private async execute(suiteId: string): Promise<void> {
    const suite = await this.suites.findOneOrFail({ where: { id: suiteId } });
    const heartbeat = setInterval(() => {
      void this.suites
        .update({ id: suiteId, status: 'running' }, { status: 'running' })
        .catch(() => undefined);
    }, COPILOT_EVAL_HEARTBEAT_MS);
    heartbeat.unref?.();
    try {
      const byId = await this.casesById(suite.caseIds);
      const cases = suite.caseIds
        .map((id) => byId.get(id))
        .filter((c): c is CopilotEvalCase => Boolean(c));
      if (cases.length !== suite.caseIds.length) {
        throw new Error(
          'Some of its cases no longer exist in this build or the holdout; start a new suite.',
        );
      }
      // The gate's baseline runs beside the candidate, not before it.
      const baselinePromise =
        suite.trigger === 'prompt_gate'
          ? this.resolveBaseline(suite)
          : Promise.resolve(null);
      await this.runQueued(suite, byId);

      const runs = await this.runs.find({ where: { suiteId } });
      const summary = summariseSuite(cases, runs);
      summary.af1 = af1SuiteSummary(cases, runs);
      let verdict: CopilotEvalVerdict | null = null;
      if (suite.trigger === 'prompt_gate') {
        const baseline = await baselinePromise;
        verdict = gateVerdict(
          summary,
          baseline?.summary ?? null,
          baseline?.id ?? null,
          cases.filter((c) => c.split === 'holdout').length,
        );
      }
      const completed = await this.suites.update(
        { id: suiteId, status: 'running' },
        { status: 'completed', summary, verdict, completedAt: new Date() },
      );
      if (!completed.affected) {
        await this.suites.update({ id: suiteId }, { summary });
        return;
      }
      if (verdict?.pass && suite.candidate) await this.publish(suite);
      this.logger.info(
        `[COPILOT_EVAL] suite ${suiteId} (${suite.trigger}) done: ` +
          `targets ${summary.targets?.met ? 'met' : 'missed'}${summary.targets?.onDev ? ' (on dev)' : ''}, ` +
          `~$${summary.costUsd}${verdict ? `, verdict ${verdict.pass ? 'PASS' : 'FAIL'}` : ''}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`[COPILOT_EVAL] suite ${suiteId} errored: ${message}`);
      await this.suites.update(
        { id: suiteId },
        {
          status: 'errored',
          error: message.slice(0, 2000),
          completedAt: new Date(),
        },
      );
    } finally {
      clearInterval(heartbeat);
    }
  }

  /** A suite's cases by id: dev from this build, holdout from the database (replaced ones too). */
  private async casesById(
    ids: string[],
  ): Promise<Map<string, CopilotEvalCase>> {
    const dev = new Map(
      [...DEV_CASES, ...AF1_CASES, ...AF2_CASES].map((c) => [c.id, c]),
    );
    const holdout = await this.holdout.byIds(ids.filter((id) => !dev.has(id)));
    return new Map([...dev, ...holdout.map((c) => [c.id, c] as const)]);
  }

  /** The queued runs, a few at a time, each saved as it lands. */
  private async runQueued(
    suite: CopilotEvalSuite,
    byId: Map<string, CopilotEvalCase>,
  ): Promise<void> {
    const queue = await this.runs.find({
      where: { suiteId: suite.id, status: 'queued' },
      order: { repetition: 'ASC', caseId: 'ASC' },
    });
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const c = byId.get(next.caseId);
        if (!c) continue;
        if (!(await this.stillRunning(suite.id))) return;
        await this.runs.update(
          { id: next.id },
          { status: 'running', startedAt: new Date() },
        );
        const result = await this.runner.run(c, {
          evalRunId: next.id,
          overrides: suite.overrides,
          judge: suite.judge,
        });
        await this.runs.update({ id: next.id }, {
          ...result,
          completedAt: new Date(),
        } as never);
        await this.suites.update(
          { id: suite.id, status: 'running' },
          { status: 'running' },
        );
      }
    };
    await Promise.all(
      Array.from({ length: COPILOT_EVAL_CONCURRENCY }, () => worker()),
    );
  }

  private async stillRunning(suiteId: string): Promise<boolean> {
    const current = await this.suites.findOne({
      where: { id: suiteId },
      select: { id: true, status: true },
    });
    return current?.status === 'running';
  }

  /**
   * A recent suite on the live prompts that ran exactly these cases (same fingerprint), as many
   * times, with the judge, scored on the same terms; or a fresh one, run beside the candidate.
   */
  private async resolveBaseline(
    suite: CopilotEvalSuite,
  ): Promise<CopilotEvalSuite | null> {
    const since = new Date(Date.now() - COPILOT_EVAL_BASELINE_MAX_AGE_MS);
    const recent = await this.suites.find({
      where: {
        trigger: In(['baseline', 'manual']),
        status: 'completed',
        casesHash: suite.casesHash,
        repetitions: suite.repetitions,
      },
      order: { completedAt: 'DESC' },
      take: 20,
    });
    const reusable = recent.find(
      (candidate) =>
        (candidate.completedAt ?? new Date(0)) >= since &&
        candidate.judge === suite.judge &&
        !candidate.overrides?.prompts &&
        !candidate.overrides?.llmConfig &&
        !candidate.overrides?.skills?.length &&
        candidate.summary?.scoringVersion === COPILOT_EVAL_SCORING_VERSION,
    );
    if (reusable) return reusable;

    const baseline = await this.startSuite({
      trigger: 'baseline',
      split: suite.split,
      caseIds: suite.caseIds,
      repetitions: suite.repetitions,
      judge: suite.judge,
      userId: suite.createdBy ?? 0,
      baselineFor: suite.id,
    }).catch((error: unknown) => {
      this.logger.warn(
        `[COPILOT_EVAL] baseline for ${suite.id} could not start: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return null;
    });
    if (!baseline) return null;
    await this.inflight.get(baseline.id);
    return this.suites.findOne({ where: { id: baseline.id } });
  }

  /**
   * Put a passed candidate live, through the same path an admin's edit takes (versioning,
   * contract check, translation), as the person who proposed it.
   */
  private async publish(suite: CopilotEvalSuite): Promise<void> {
    const candidate = suite.candidate!;
    try {
      await ExecutionManager.runWithContext(
        async () => {
          ExecutionManager.setAuthContext(String(suite.createdBy ?? 0), '');
          const promptId = await this.promptsService.findIdByCode(
            candidate.promptCode,
          );
          if (!promptId)
            throw new Error(`No prompt with code ${candidate.promptCode}.`);
          const live = await this.promptShared.resolvePrompt(
            candidate.promptCode,
          );
          const body = candidate.content || live?.prompt;
          if (!body) throw new Error(`${candidate.promptCode} has no text.`);
          await this.versioning.createAndPromote(
            promptId,
            {
              body,
              baseVersion:
                candidate.baseVersion !== undefined
                  ? candidate.baseVersion
                  : await this.versioning.latestVersionOf(promptId),
              provider:
                candidate.provider !== undefined
                  ? candidate.provider || null
                  : (live?.provider ?? null),
              model:
                candidate.model !== undefined
                  ? candidate.model || null
                  : (live?.model ?? null),
              temperature:
                candidate.temperature !== undefined
                  ? candidate.temperature
                  : (live?.temperature ?? null),
              source: PromptVersionSource.COPILOT_EVAL,
              note: `Passed copilot eval suite ${suite.id}${suite.verdict?.onDev ? ' (scored on dev: no holdout)' : ''}${COPILOT_EVAL_TARGETS_CONFIRMED ? '' : ' (targets not yet confirmed)'}.`,
              createdBy: suite.createdBy ?? 0,
            },
            { evalApproved: true },
          );
        },
        { path: '/assistant-copilot/eval/publish' },
      );
      await this.suites.update({ id: suite.id }, { publishedAt: new Date() });
      this.logger.info(
        `[COPILOT_EVAL] published ${candidate.promptCode} from suite ${suite.id}`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `[COPILOT_EVAL] publishing suite ${suite.id} failed: ${message}`,
      );
      await this.suites.update(
        { id: suite.id },
        { error: `Passed, but publishing failed: ${message}`.slice(0, 2000) },
      );
    }
  }

  /**
   * Pick up suites whose process went away (a deploy replaces every task). A suite silent for
   * COPILOT_EVAL_STALL_MS is claimed by exactly one process through an atomic UPDATE, its
   * half-done runs go back in the queue, and it carries on here; after COPILOT_EVAL_MAX_RESUMES
   * it is errored instead. Runs on the 5-minute scheduler and before a suite is listed or started.
   */
  async resumeStalled(): Promise<void> {
    const cutoff = new Date(Date.now() - COPILOT_EVAL_STALL_MS);
    const stalled = await this.suites.find({
      where: { status: 'running', updatedAt: LessThan(cutoff) },
    });
    for (const suite of stalled) {
      if (this.inflight.has(suite.id)) continue;
      const result = await this.dataSource.query(
        `UPDATE "copilot_eval_suites"
            SET "updatedAt" = now(), "resumeCount" = "resumeCount" + 1
          WHERE id = $1 AND status = 'running' AND "updatedAt" < $2
          RETURNING "resumeCount"`,
        [suite.id, cutoff],
      );
      const rows: { resumeCount: number }[] = Array.isArray(result?.[0])
        ? result[0]
        : result;
      if (!rows?.length) continue;
      const resumeCount = Number(rows[0].resumeCount);
      if (resumeCount > COPILOT_EVAL_MAX_RESUMES) {
        await this.suites.update(
          { id: suite.id },
          {
            status: 'errored',
            error: `Cut off ${resumeCount} times: giving up rather than resuming again.`,
            completedAt: new Date(),
          },
        );
        await this.runs.update(
          { suiteId: suite.id, status: In(['queued', 'running']) },
          { status: 'errored', error: 'The suite was cut off.' },
        );
        continue;
      }
      await this.runs.update(
        { suiteId: suite.id, status: 'running' },
        { status: 'queued', startedAt: null },
      );
      this.logger.warn(
        `[COPILOT_EVAL] suite ${suite.id} lost its process; resuming here (resume ${resumeCount}).`,
      );
      this.launch(suite.id);
    }
  }
}

/**
 * A holdout run as the API shows it: whether it passed and which scores failed, never what the
 * copilot was asked or said, so nobody tunes a prompt against the holdout.
 */
export function redactHoldout(run: CopilotEvalRun): CopilotEvalRun {
  if (run.split !== 'holdout') return run;
  return {
    ...run,
    observed: null,
    judge: null,
    transcript: null,
    scores: null,
    error: run.error ? HOLDOUT_HIDDEN : null,
    failed: run.scores ? failedScores(run.scores) : [],
  } as CopilotEvalRun;
}
