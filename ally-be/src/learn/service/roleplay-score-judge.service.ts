import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AppConfigService } from 'src/config/config.service';
import { LlmModelTier } from 'src/llm/constants/llm-tier.constants';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  RoleplayScoreJudgment,
  RoleplayScoreJudgmentStatus,
} from '../entity/roleplay-score-judgment.entity';
import { BehaviorInstructionCategory } from '../enum/behavior-instruction.enum';
import { LlmTask } from '../enum/llm-task.enum';
import { ScenarioSessionStatus } from '../enum/scenario-session-status.enum';
import { resolveBehaviorInstructionScore } from '../util/scenario-behavior-instructions.util';
import {
  combineRuns,
  formatTranscript,
  parseJudgeAnswer,
  rubricForJudge,
  scoreFromVerdicts,
  ScoringBehaviour,
  TranscriptMessage,
} from '../util/roleplay-score-v2.util';
import { renderTemplate } from '../util/autofill-shared.util';

const JUDGE_PROMPT = 'roleplay_scoring_session_judge';
const TASK_ID = 'roleplay-scoring-session-judge';
/** Wait this long after a session ends: its last messages and events arrive a beat later. */
const SETTLE_MINUTES = 3;
/** Only sessions that ended this recently are drained (a deploy doesn't judge all history). */
const LOOKBACK_HOURS = 48;
const DRAIN_BATCH = 20;
const MAX_ATTEMPTS = 3;
/**
 * Output cap. On gpt-5-family models it also counts reasoning tokens, and the shared 4,096 of
 * the field-autofill path left nothing for the answer on a 25-line conversation.
 */
const JUDGE_MAX_TOKENS = 16_000;
const JUDGE_TIMEOUT_MS = 180_000;

interface Subject {
  scenarioSessionId?: string;
  scenarioReportId?: string;
  scenarioId: number;
  tenantId: string | null;
  v1Score: number | null;
  eventsScore: number;
  occurredAt: Date | null;
  messages: TranscriptMessage[];
}

/**
 * Scoring v2 (Roleplay Pilot phase 4), shadow mode. Every ended learner session is judged once
 * over its whole conversation against the roleplay's rubric (each behaviour decided once) and
 * the result stored in roleplay_score_judgments. It never writes `scenario_sessions.score` —
 * the end-of-session event stays its only writer — so v1 and v2 can be compared on real data
 * before anything switches. Runs in ally-be after the session, so the voice turn is untouched.
 *
 * Scenario Report runs (a simulated good or poor helper) go through the same judge on demand,
 * which is how the tester checks that v2 tells a good learner from a poor one.
 */
@Injectable()
export class RoleplayScoreJudgeService implements OnApplicationBootstrap {
  private readonly logger = LoggerService.getInstance(
    RoleplayScoreJudgeService.name,
  );
  private draining = false;

  constructor(
    private readonly completion: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    private readonly config: AppConfigService,
    @InjectRepository(RoleplayScoreJudgment)
    private readonly judgments: Repository<RoleplayScoreJudgment>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  onApplicationBootstrap(): void {
    scheduledTaskRegistry.register('5min', 'roleplay-scoring-v2', async () => {
      if (this.config.roleplayScoringV2Mode === 'off') return;
      await this.drain();
    });
  }

  /**
   * Judge the sessions that ended and settled since the last tick and have no judgment yet (or
   * only failed ones under the attempt cap). One at a time: the job is not urgent, and a burst
   * of sessions should not become a burst of model calls.
   */
  async drain(limit = DRAIN_BATCH): Promise<number> {
    if (this.draining) return 0;
    this.draining = true;
    let done = 0;
    try {
      const rows: Array<{ id: string }> = await this.dataSource.query(
        `SELECT s."id" FROM "scenario_sessions" s
         WHERE s."status" = $1
           AND s."endedAt" < now() - make_interval(mins => $2)
           AND s."endedAt" > now() - make_interval(hours => $3)
           AND NOT EXISTS (
             SELECT 1 FROM "roleplay_score_judgments" j
             WHERE j."scenarioSessionId" = s."id"
               AND (j."status" <> $4 OR j."attempts" >= $5)
           )
         ORDER BY s."endedAt" ASC
         LIMIT $6`,
        [
          ScenarioSessionStatus.ENDED,
          SETTLE_MINUTES,
          LOOKBACK_HOURS,
          RoleplayScoreJudgmentStatus.FAILED,
          MAX_ATTEMPTS,
          limit,
        ],
      );
      for (const row of rows) {
        await this.judgeSession(row.id).catch((error) =>
          this.logger.warn(
            `[scoring-v2] session ${row.id} not judged: ${(error as Error)?.message}`,
          ),
        );
        done += 1;
      }
      if (rows.length) {
        this.logger.info(`[scoring-v2] drain judged ${done} session(s)`);
      }
    } finally {
      this.draining = false;
    }
    return done;
  }

  async judgeSession(
    scenarioSessionId: string,
  ): Promise<RoleplayScoreJudgment> {
    const [session]: Array<{
      scenarioId: number;
      tenantId: string | null;
      score: number | null;
      endedAt: Date | null;
    }> = await this.dataSource.query(
      `SELECT "scenarioId", "tenant_id" AS "tenantId", "score", "endedAt"
       FROM "scenario_sessions" WHERE "id" = $1`,
      [scenarioSessionId],
    );
    if (!session) throw new Error(`session ${scenarioSessionId} not found`);
    const messages: Array<{ senderId: number; content: string }> =
      await this.dataSource.query(
        `SELECT "senderId", "content" FROM "scenario_session_messages"
         WHERE "scenarioSessionId" = $1
         ORDER BY "startSeconds" ASC NULLS LAST, "id" ASC`,
        [scenarioSessionId],
      );
    const [events]: Array<{ total: number | null }> =
      await this.dataSource.query(
        `SELECT COALESCE(SUM("score"), 0)::int AS "total"
         FROM "scenario_session_events" WHERE "scenarioSessionId" = $1`,
        [scenarioSessionId],
      );
    return this.judge({
      scenarioSessionId,
      scenarioId: session.scenarioId,
      tenantId: session.tenantId ?? null,
      v1Score: session.score ?? null,
      eventsScore: Number(events?.total ?? 0),
      occurredAt: session.endedAt ?? null,
      // sender -1 is the AI client; anyone else is the learner.
      messages: messages.map((m) => ({
        role: Number(m.senderId) === -1 ? 'client' : 'helper',
        content: m.content,
      })),
    });
  }

  /**
   * A Scenario Report run: a simulated helper's whole session. Its events are not stored, so v2
   * here is behaviour points only (v1's finalScore includes events).
   */
  async judgeReport(scenarioReportId: string): Promise<RoleplayScoreJudgment> {
    const [report]: Array<{
      scenarioId: number;
      finalScore: string | null;
      endedAt: Date | null;
    }> = await this.dataSource.query(
      `SELECT "scenarioId", "metadata"->>'finalScore' AS "finalScore", "endedAt"
       FROM "scenario_reports" WHERE "id" = $1`,
      [scenarioReportId],
    );
    if (!report) throw new Error(`report ${scenarioReportId} not found`);
    const lines: Array<{ role: string; content: string }> =
      await this.dataSource.query(
        `SELECT "role", "content" FROM "scenario_report_transcripts"
         WHERE "scenarioReportId" = $1 AND "deletedAt" IS NULL
         ORDER BY "startSeconds" ASC NULLS LAST, "createdAt" ASC`,
        [scenarioReportId],
      );
    const v1 = report.finalScore == null ? null : Number(report.finalScore);
    return this.judge({
      scenarioReportId,
      scenarioId: report.scenarioId,
      tenantId: null,
      v1Score: Number.isFinite(v1) ? v1 : null,
      eventsScore: 0,
      occurredAt: report.endedAt ?? null,
      messages: lines.map((l) => ({
        role: l.role?.toUpperCase() === 'COUNSELOR' ? 'helper' : 'client',
        content: l.content,
      })),
    });
  }

  private async judge(subject: Subject): Promise<RoleplayScoreJudgment> {
    const behaviours = await this.rubric(subject.scenarioId);
    const transcript = formatTranscript(subject.messages);
    const base = {
      tenantId: subject.tenantId,
      scenarioSessionId: subject.scenarioSessionId ?? null,
      scenarioReportId: subject.scenarioReportId ?? null,
      scenarioId: subject.scenarioId,
      v1Score: subject.v1Score,
      eventsScore: subject.eventsScore,
      lines: transcript.lines,
      helperLines: transcript.helperLines,
      occurredAt: subject.occurredAt,
    };

    if (!behaviours.length || !transcript.helperLines) {
      return this.save({
        ...base,
        status: RoleplayScoreJudgmentStatus.SKIPPED,
        judgeModel: '',
        error: !behaviours.length
          ? 'the roleplay has no scoring rubric'
          : 'the helper never spoke',
        ...scoreFromVerdicts([], [], subject.eventsScore),
        verdicts: [],
      });
    }

    let judgeModel = this.config.llmTiers[LlmModelTier.REASONING] ?? '';
    const failed = (error: string) =>
      this.save({
        ...base,
        status: RoleplayScoreJudgmentStatus.FAILED,
        judgeModel,
        error: error.slice(0, 500),
        ...scoreFromVerdicts([], [], subject.eventsScore),
        score: null,
        percent: null,
        verdicts: [],
      });
    const template = await this.prompts.getPromptByCode(JUDGE_PROMPT);
    if (!template) return failed(`prompt ${JUDGE_PROMPT} not found`);
    const prompt = renderTemplate(template, {
      scenario: await this.scenarioContext(subject.scenarioId),
      transcript: transcript.text,
      behaviours: rubricForJudge(behaviours),
    });
    const runs = this.config.roleplayScoringV2Runs;
    // The runs are independent reads of the same conversation, side by side; the vote below
    // keeps one run's flip on a heavy row from moving the learner's score.
    const answers = await Promise.all(
      Array.from({ length: runs }, () => this.oneRun(prompt, subject)),
    );
    const usable = answers
      .filter((a): a is { model: string; raw: string } => 'raw' in a)
      .map((a) => ({
        model: a.model,
        ...parseJudgeAnswer(a.raw, behaviours, transcript.lines),
      }))
      .filter((a) => a.answered > 0);
    judgeModel =
      usable[0]?.model || answers.find((a) => a.model)?.model || judgeModel;
    if (!usable.length) {
      const errors = answers
        .map((a) =>
          'error' in a ? a.error : 'the judge answered no rubric behaviour',
        )
        .filter(Boolean);
      return failed(errors[0] ?? 'the judge answered nothing usable');
    }

    const verdicts = combineRuns(
      behaviours,
      usable.map((u) => u.verdicts),
    );
    const v2 = scoreFromVerdicts(behaviours, verdicts, subject.eventsScore);
    const notes = [
      usable.length < runs
        ? `${usable.length} of ${runs} judge runs answered`
        : '',
      usable.some((u) => u.answered < u.asked)
        ? 'a judge run left behaviours unanswered (they move no points)'
        : '',
    ].filter(Boolean);
    return this.save({
      ...base,
      status: RoleplayScoreJudgmentStatus.SCORED,
      judgeModel,
      judgeRuns: usable.length,
      error: notes.length ? notes.join('; ') : null,
      ...v2,
      verdicts,
    });
  }

  /** One judge call. Never throws: a failure comes back as its reason. */
  private async oneRun(
    prompt: string,
    subject: Subject,
  ): Promise<
    { model: string; raw: string } | { model?: string; error: string }
  > {
    try {
      const response = await this.completion.complete({
        taskId: TASK_ID,
        task: LlmTask.ROLEPLAY_SCORING_SESSION_JUDGE,
        promptCode: JUDGE_PROMPT,
        prompt,
        maxTokens: JUDGE_MAX_TOKENS,
        jsonMode: true,
        timeoutMs: JUDGE_TIMEOUT_MS,
        usageMetadata: {
          scenarioId: subject.scenarioId,
          scenarioSessionId: subject.scenarioSessionId,
          scenarioReportId: subject.scenarioReportId,
        },
        ...(subject.scenarioSessionId
          ? { scenarioSessionId: subject.scenarioSessionId }
          : {}),
      });
      if (response.stopReason === 'max_tokens') {
        return {
          model: response.model,
          error: `the judge ran out of output tokens (${JUDGE_MAX_TOKENS}) before answering`,
        };
      }
      return { model: response.model, raw: response.text };
    } catch (error) {
      return {
        error: `judge call failed: ${(error as Error)?.message ?? error}`,
      };
    }
  }

  /** Insert, or overwrite this subject's row for the same judge model (a retry). */
  private async save(
    row: Partial<RoleplayScoreJudgment> & { judgeModel: string },
  ): Promise<RoleplayScoreJudgment> {
    const existing = await this.judgments.findOne({
      where: row.scenarioSessionId
        ? {
            scenarioSessionId: row.scenarioSessionId,
            judgeModel: row.judgeModel,
          }
        : {
            scenarioReportId: row.scenarioReportId!,
            judgeModel: row.judgeModel,
          },
    });
    if (existing) {
      return this.judgments.save({
        ...existing,
        ...row,
        attempts: existing.attempts + 1,
      });
    }
    return this.judgments.save(this.judgments.create({ ...row, attempts: 1 }));
  }

  /** The roleplay's rubric: each behaviour instruction with its names and resolved points. */
  async rubric(scenarioId: number): Promise<ScoringBehaviour[]> {
    const rows: Array<{
      id: string;
      category: BehaviorInstructionCategory;
      score: number | null;
      name: string | null;
    }> = await this.dataSource.query(
      `SELECT sbi."id", sbi."category", sbi."score", b."name"
       FROM "scenario_behavior_instructions" sbi
       LEFT JOIN "scenario_behavior_instruction_behaviors" sbib
         ON sbib."scenarioBehaviorInstructionId" = sbi."id"
       LEFT JOIN "behaviors" b ON b."id" = sbib."behaviorId"
       WHERE sbi."scenarioId" = $1 AND sbi."deletedAt" IS NULL
       ORDER BY sbi."createdAt" ASC, b."name" ASC`,
      [scenarioId],
    );
    const byId = new Map<string, ScoringBehaviour>();
    for (const r of rows) {
      const entry =
        byId.get(r.id) ??
        ({
          id: r.id,
          category: r.category,
          points: resolveBehaviorInstructionScore(r.category, r.score),
          names: [],
        } as ScoringBehaviour);
      if (r.name && !entry.names.includes(r.name)) entry.names.push(r.name);
      byId.set(r.id, entry);
    }
    return [...byId.values()].filter((b) => b.names.length > 0);
  }

  private async scenarioContext(scenarioId: number): Promise<string> {
    const [s]: Array<{
      title: string | null;
      description: string | null;
      client: string | null;
      competency: string | null;
    }> = await this.dataSource.query(
      `SELECT s."title", s."description", s."metadata"->>'name' AS "client", c."name" AS "competency"
       FROM "scenarios" s LEFT JOIN "competencies" c ON c."id" = s."competencyId"
       WHERE s."id" = $1`,
      [scenarioId],
    );
    const text = (html: string | null) =>
      (html ?? '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 1500);
    return [
      `Title: ${text(s?.title) || '(none)'}`,
      `The client: ${text(s?.client) || '(unnamed)'}`,
      `The skill practised: ${text(s?.competency) || '(not set)'}`,
      `What the learner was told: ${text(s?.description) || '(nothing)'}`,
    ].join('\n');
  }
}
