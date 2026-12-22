import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { AppConfigService } from 'src/config/config.service';
import { LlmCompletionService } from 'src/llm-agent/service/llm-completion.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  renderPrompt,
  ROLEPLAY_INTEGRITY_SCREEN,
  ROLEPLAY_INTEGRITY_VERIFY,
} from 'src/prompt/contracts';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import {
  IntegrityFlag,
  IntegrityReviewStatus,
} from '../enum/integrity-review.enum';
import { LlmTask } from '../enum/llm-task.enum';
import { ScenarioSessionStatus } from '../enum/scenario-session-status.enum';
import {
  decideFlag,
  needsSecondRead,
  parseRead,
  ReadAnswer,
  RulesLevel,
  ScreenVerdict,
  VerifyVerdict,
} from '../util/integrity-review.util';

/** Wait this long after a session ends: its last messages arrive a beat later. */
const SETTLE_MINUTES = 3;
/** New sessions are picked up from this window; older ones only through a backfill. */
const LOOKBACK_HOURS = 48;
const CONCURRENCY = 4;
const MAX_ATTEMPTS = 3;
/** A claim older than this belongs to a process that died. */
const STALE_MINUTES = 15;
/** Fewer learner messages than this is too little to judge. */
const MIN_LEARNER_TURNS = 2;
const MAX_TRANSCRIPT_CHARS = 60_000;
/** Also counts reasoning tokens on gpt-5-family models. */
const MAX_TOKENS = 8_000;
const TIMEOUT_MS = 180_000;

const LEVEL_RANK: Record<RulesLevel, number> = {
  clear: 0,
  watch: 1,
  flagged: 2,
};

export interface IntegrityEvidence {
  line: number;
  text: string;
}

interface Outcome {
  flag: IntegrityFlag;
  reason: string | null;
  evidence: IntegrityEvidence[];
  rulesLevel: RulesLevel | null;
  screenVerdict: string | null;
  verifyVerdict: string | null;
  screenModel: string | null;
  verifyModel: string | null;
}

/**
 * After-session integrity review: did the learner answer for themselves? Every ended roleplay
 * gets one flag from three layers — the live monitor's text rules (free), a first model read,
 * and a stronger second read only where something is in doubt. Admins read it in the roleplay
 * session logs. It never changes a score, a certificate or anything the learner sees.
 */
@Injectable()
export class IntegrityReviewService implements OnApplicationBootstrap {
  private readonly logger = LoggerService.getInstance(
    IntegrityReviewService.name,
  );
  private draining = false;

  constructor(
    private readonly completion: LlmCompletionService,
    private readonly prompts: PromptSharedService,
    private readonly ai: AiService,
    private readonly config: AppConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  onApplicationBootstrap(): void {
    scheduledTaskRegistry.register(
      '5min',
      'roleplay-integrity-review',
      async () => {
        if (!this.config.roleplayIntegrityReview) return;
        await this.enqueueRecent();
        await this.drain();
      },
    );
  }

  /** Queue the sessions that ended and settled lately and have no review yet. */
  async enqueueRecent(): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO "scenario_session_integrity_reviews" ("scenarioSessionId", "tenant_id")
       SELECT s."id", s."tenant_id" FROM "scenario_sessions" s
        WHERE s."status" = $1
          AND s."endedAt" < now() - make_interval(mins => $2)
          AND s."endedAt" > now() - make_interval(hours => $3)
       ON CONFLICT ("scenarioSessionId") DO NOTHING`,
      [ScenarioSessionStatus.ENDED, SETTLE_MINUTES, LOOKBACK_HOURS],
    );
  }

  /**
   * Queue past sessions of one tenant's roleplays. `recheck` also re-queues reviewed ones
   * (after a prompt or model change). Returns how many were queued; the work runs behind.
   */
  async backfill(
    tenantId: string,
    scenarioIds: number[],
    recheck = false,
  ): Promise<{ queued: number }> {
    const rows: Array<{ scenarioSessionId: string }> =
      await this.dataSource.query(
        `WITH queued AS (
           INSERT INTO "scenario_session_integrity_reviews" ("scenarioSessionId", "tenant_id")
           SELECT s."id", s."tenant_id" FROM "scenario_sessions" s
            WHERE s."status" = $1 AND s."tenant_id" = $2 AND s."scenarioId" = ANY($3::int[])
           ON CONFLICT ("scenarioSessionId") DO UPDATE
             SET "status" = $4, "attempts" = 0, "updatedAt" = now()
             WHERE $5::boolean
           RETURNING "scenarioSessionId"
         ) SELECT "scenarioSessionId" FROM queued`,
        [
          ScenarioSessionStatus.ENDED,
          tenantId,
          scenarioIds,
          IntegrityReviewStatus.PENDING,
          recheck,
        ],
      );
    void this.drain().catch((error) =>
      this.logger.warn(`[integrity] backfill drain: ${String(error)}`),
    );
    return { queued: rows.length };
  }

  /** How far the queue has got for one tenant. */
  async progress(tenantId: string): Promise<Record<string, number>> {
    const rows: Array<{ key: string; count: string }> =
      await this.dataSource.query(
        `SELECT COALESCE("flag", "status") AS "key", COUNT(*) AS "count"
           FROM "scenario_session_integrity_reviews"
          WHERE "tenant_id" = $1 GROUP BY 1`,
        [tenantId],
      );
    return Object.fromEntries(rows.map((r) => [r.key, Number(r.count)]));
  }

  /** Work the queue until it is empty. */
  async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      const worker = async () => {
        for (let id = await this.claim(); id; id = await this.claim()) {
          await this.review(id);
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
    } finally {
      this.draining = false;
    }
  }

  /** Take one waiting session, safely across instances. */
  private async claim(): Promise<string | null> {
    const result = await this.dataSource.query(
      `UPDATE "scenario_session_integrity_reviews" r
          SET "status" = $1, "attempts" = r."attempts" + 1, "updatedAt" = now()
        WHERE r."scenarioSessionId" = (
          SELECT "scenarioSessionId" FROM "scenario_session_integrity_reviews"
           WHERE ("status" = $2 AND ("attempts" = 0 OR "updatedAt" < now() - interval '5 minutes'))
              OR ("status" = $1 AND "updatedAt" < now() - make_interval(mins => $3))
           ORDER BY "createdAt" ASC
           FOR UPDATE SKIP LOCKED LIMIT 1
        )
        RETURNING r."scenarioSessionId"`,
      [
        IntegrityReviewStatus.RUNNING,
        IntegrityReviewStatus.PENDING,
        STALE_MINUTES,
      ],
    );
    // TypeORM answers an UPDATE with [rows, count].
    const rows: Array<{ scenarioSessionId: string }> = Array.isArray(result[0])
      ? result[0]
      : result;
    return rows[0]?.scenarioSessionId ?? null;
  }

  /** One claimed session. Never throws: a failure goes back to the queue. */
  async review(sessionId: string): Promise<void> {
    try {
      const outcome = await this.judge(sessionId);
      await this.dataSource.query(
        `UPDATE "scenario_session_integrity_reviews"
            SET "status" = $2, "flag" = $3, "reason" = $4, "evidence" = $5::jsonb,
                "rulesLevel" = $6, "screenVerdict" = $7, "verifyVerdict" = $8,
                "screenModel" = $9, "verifyModel" = $10, "error" = NULL, "updatedAt" = now()
          WHERE "scenarioSessionId" = $1`,
        [
          sessionId,
          IntegrityReviewStatus.DONE,
          outcome.flag,
          outcome.reason,
          JSON.stringify(outcome.evidence),
          outcome.rulesLevel,
          outcome.screenVerdict,
          outcome.verifyVerdict,
          outcome.screenModel,
          outcome.verifyModel,
        ],
      );
    } catch (error) {
      const message = ((error as Error)?.message ?? String(error)).slice(
        0,
        500,
      );
      this.logger.warn(
        `[integrity] session ${sessionId} not reviewed: ${message}`,
      );
      await this.dataSource.query(
        `UPDATE "scenario_session_integrity_reviews"
            SET "status" = CASE WHEN "attempts" >= $2 THEN $3 ELSE $4 END,
                "flag" = CASE WHEN "attempts" >= $2 THEN $5 ELSE "flag" END,
                "error" = $6, "updatedAt" = now()
          WHERE "scenarioSessionId" = $1`,
        [
          sessionId,
          MAX_ATTEMPTS,
          IntegrityReviewStatus.DONE,
          IntegrityReviewStatus.PENDING,
          IntegrityFlag.NOT_CHECKED,
          message,
        ],
      );
    }
  }

  private async judge(sessionId: string): Promise<Outcome> {
    const [session]: Array<{
      scenarioId: number;
      title: string | null;
      liveLevel: RulesLevel | null;
    }> = await this.dataSource.query(
      `SELECT ss."scenarioId", sc."title", i."level" AS "liveLevel"
         FROM "scenario_sessions" ss
         LEFT JOIN "scenarios" sc ON sc."id" = ss."scenarioId"
         LEFT JOIN "scenario_session_integrity" i ON i."scenarioSessionId" = ss."id"
        WHERE ss."id" = $1`,
      [sessionId],
    );
    if (!session) throw new Error(`session ${sessionId} not found`);
    const messages: Array<{ senderId: number; content: string }> =
      await this.dataSource.query(
        `SELECT "senderId", "content" FROM "scenario_session_messages"
          WHERE "scenarioSessionId" = $1
          ORDER BY "startSeconds" ASC NULLS LAST, "id" ASC`,
        [sessionId],
      );
    // sender -1 is the AI client; anyone else is the learner.
    const learner = messages
      .filter((m) => Number(m.senderId) !== -1)
      .map((m) => m.content);
    const none: Outcome = {
      flag: IntegrityFlag.NOT_CHECKED,
      reason: 'The learner said too little to judge.',
      evidence: [],
      rulesLevel: null,
      screenVerdict: null,
      verifyVerdict: null,
      screenModel: null,
      verifyModel: null,
    };
    if (learner.length < MIN_LEARNER_TURNS) return none;

    const found = await this.ai.assessIntegrityRules(learner);
    // The live monitor also timed the replies, which the text alone cannot show.
    const rules =
      session.liveLevel &&
      LEVEL_RANK[session.liveLevel] > LEVEL_RANK[found.level]
        ? session.liveLevel
        : found.level;

    const inputs = {
      scenario: session.title ?? '(untitled)',
      transcript: messages
        .map(
          (m, i) =>
            `${i + 1}. ${Number(m.senderId) === -1 ? 'CLIENT' : 'LEARNER'}: ${m.content}`,
        )
        .join('\n')
        .slice(0, MAX_TRANSCRIPT_CHARS),
    };
    const meta = { scenarioId: session.scenarioId, sessionId };

    const screen = await this.read<ScreenVerdict>(
      ROLEPLAY_INTEGRITY_SCREEN,
      'roleplay-integrity-screen',
      LlmTask.ROLEPLAY_INTEGRITY_SCREEN,
      ['helped', 'unsure', 'own'],
      inputs,
      meta,
    );
    const verify = needsSecondRead(rules, screen.verdict)
      ? await this.read<VerifyVerdict>(
          ROLEPLAY_INTEGRITY_VERIFY,
          'roleplay-integrity-verify',
          LlmTask.ROLEPLAY_INTEGRITY_VERIFY,
          ['ai', 'person', 'unsure', 'own'],
          inputs,
          meta,
        )
      : null;

    const flag = decideFlag(rules, screen.verdict, verify?.verdict ?? null);
    const speaking = verify ?? screen;
    const cited =
      flag === IntegrityFlag.NO_SIGNS
        ? []
        : speaking.lines
            .filter((n) => messages[n - 1])
            .slice(0, 5)
            .map((n) => ({
              line: n,
              text: messages[n - 1].content.slice(0, 500),
            }));
    return {
      flag,
      reason:
        flag === IntegrityFlag.NO_SIGNS
          ? null
          : flag === IntegrityFlag.AI_CONFIRMED
            ? found.details.join(' ') ||
              'The live monitor flagged this session.'
            : speaking.verdict === 'own' && rules === 'watch'
              ? found.details.join(' ') || 'A timing or wording pattern.'
              : speaking.reason,
      evidence: cited,
      rulesLevel: rules,
      screenVerdict: screen.verdict,
      verifyVerdict: verify?.verdict ?? null,
      screenModel: screen.model,
      verifyModel: verify?.model ?? null,
    };
  }

  private async read<V extends string>(
    contract:
      | typeof ROLEPLAY_INTEGRITY_SCREEN
      | typeof ROLEPLAY_INTEGRITY_VERIFY,
    taskId: string,
    task: LlmTask,
    verdicts: readonly V[],
    inputs: { scenario: string; transcript: string },
    meta: { scenarioId: number; sessionId: string },
  ): Promise<ReadAnswer<V> & { model: string }> {
    const template = await this.prompts.getPromptByCode(contract.code);
    if (!template) throw new Error(`prompt ${contract.code} not found`);
    const response = await this.completion.complete({
      taskId,
      task,
      promptCode: contract.code,
      prompt: renderPrompt(contract, template, inputs),
      maxTokens: MAX_TOKENS,
      jsonMode: true,
      timeoutMs: TIMEOUT_MS,
      scenarioSessionId: meta.sessionId,
      usageMetadata: {
        scenarioId: meta.scenarioId,
        scenarioSessionId: meta.sessionId,
      },
    });
    return { ...parseRead(response.text, verdicts), model: response.model };
  }
}
