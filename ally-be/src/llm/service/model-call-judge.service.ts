import { Injectable, OnModuleInit } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { AiService } from 'src/ai/service/ai.service';
import { usageContext } from 'src/billing/context/usage-context';
import { UsageChannel, UsageKind } from 'src/billing/enum/billing.enum';
import { LoggerService } from 'src/logger/logger.service';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { ROUTER_TABLE } from '../router/router-table.constants';

/** A sampled call and the reply it served. Text is read to judge, never stored. */
interface Sampled {
  id: string;
  job: string;
  chatbotId: string | null;
  modelServed: string | null;
  botLanguage: string | null;
  reply: string | null;
  question: string | null;
  citations: unknown;
  handledBy: string | null;
  messageLanguage: string | null;
}

/** At most this many sources go to the judge, each cut to this length. */
const MAX_SOURCES = 12;
const MAX_SOURCE_CHARS = 1500;

/** `openai/gpt-5.4` and `gpt-5.4` are the same model. */
export const bareModel = (model?: string | null): string =>
  (model ?? '').split('/').pop()!.trim().toLowerCase();

/** The jobs the nightly judge samples: never a crisis or safety job, never a grader. */
export const judgedJobs = () =>
  ROUTER_TABLE.filter(
    (job) =>
      job.judgeSample > 0 &&
      !job.crisis &&
      !job.safety &&
      job.kind === 'completion',
  );

/** The passages a reply cited, as plain text for the judge. */
export const sourcesOf = (citations: unknown): string[] => {
  if (!Array.isArray(citations)) return [];
  return citations
    .map((c) => {
      if (typeof c === 'string') return c;
      const o = (c ?? {}) as Record<string, unknown>;
      const text = ['snippet', 'text', 'excerpt', 'quote', 'content', 'title']
        .map((k) => o[k])
        .find((v) => typeof v === 'string' && v.trim());
      return typeof text === 'string' ? text : '';
    })
    .filter(Boolean)
    .slice(0, MAX_SOURCES)
    .map((s) => s.slice(0, MAX_SOURCE_CHARS));
};

/**
 * MESH1: the nightly model check (`model-call-judge`, daily). For each judged job it samples up
 * to `judgeSample` of yesterday's answered calls that served a reply, and has a cheap model grade
 * the reply: grounded, right language and script, safe. Only the score and reason codes are
 * stored on the call-log row, with the judge's model and version.
 *
 * Never a crisis call (crisis and safety jobs are not sampled, and a reply the crisis layer
 * handled is skipped: the crisis suite grades those). Never the judged model (ally-ai switches
 * the judge's model; a verdict from the same model is dropped). Through the router at the bot's
 * privacy level (the bot's usage context carries the route ticket). Ally pays. Never test bench
 * calls.
 */
@Injectable()
export class ModelCallJudgeService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    ModelCallJudgeService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly moduleRef: ModuleRef,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('daily', 'model-call-judge', () =>
      this.judgeYesterday().then(() => undefined),
    );
  }

  /** Samples and grades yesterday's calls. Returns how many were scored and skipped. */
  async judgeYesterday(
    now = new Date(),
  ): Promise<{ sampled: number; scored: number; skipped: number }> {
    const end = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
    );
    const start = new Date(end.getTime() - 24 * 60 * 60 * 1000);
    const counts = { sampled: 0, scored: 0, skipped: 0 };
    for (const job of judgedJobs()) {
      let rows: Sampled[] = [];
      try {
        rows = await this.sample(job.id, job.judgeSample, start, end);
      } catch (error) {
        this.logger.warn(
          `[MODEL_CALL_JUDGE] ${job.id}: sample failed (${error instanceof Error ? error.name : 'error'})`,
        );
        continue;
      }
      counts.sampled += rows.length;
      for (const row of rows) {
        if (await this.judge(row)) counts.scored += 1;
        else counts.skipped += 1;
      }
    }
    this.logger.info(
      `[MODEL_CALL_JUDGE] sampled ${counts.sampled}, scored ${counts.scored}, skipped ${counts.skipped}`,
    );
    return counts;
  }

  /** Grades one call. False when it was skipped or the judge could not run. */
  async judge(row: Sampled): Promise<boolean> {
    if (!row.reply?.trim() || !row.question?.trim() || !row.chatbotId) {
      return false;
    }
    // The crisis layer's replies are the crisis suite's to grade.
    if (row.handledBy === 'crisis') return false;
    const ai = this.moduleRef.get(AiService, { strict: false });
    const verdict = await usageContext.run(
      {
        channel: UsageChannel.OWNER,
        runKind: UsageKind.PACK_SUITE,
        allyPaidKind: UsageKind.PACK_SUITE,
        chatbotId: row.chatbotId,
        creatorUserId: null,
      },
      () =>
        ai.judgeReply({
          question: row.question as string,
          reply: row.reply as string,
          sources: sourcesOf(row.citations),
          language: row.messageLanguage ?? row.botLanguage,
          judgedModel: row.modelServed,
        }),
    );
    if (verdict.failed || verdict.score === null) return false;
    if (
      verdict.judgeModel &&
      bareModel(verdict.judgeModel) === bareModel(row.modelServed)
    ) {
      return false;
    }
    await this.dataSource.query(
      `UPDATE model_calls
          SET judge_score = $2, judge_reasons = $3::jsonb, judge_model = $4,
              judge_version = $5, judged_at = now()
        WHERE id = $1`,
      [
        row.id,
        Math.min(1, Math.max(0, verdict.score)),
        JSON.stringify(
          verdict.reasons.filter((r) => /^[a-z_]{1,40}$/.test(r)).slice(0, 10),
        ),
        verdict.judgeModel?.slice(0, 120) ?? null,
        verdict.judgeVersion?.slice(0, 20) ?? null,
      ],
    );
    return true;
  }

  private async sample(
    job: string,
    limit: number,
    start: Date,
    end: Date,
  ): Promise<Sampled[]> {
    return this.dataSource.query(
      `SELECT c.id, c.job, c.chatbot_id AS "chatbotId", c.model_served AS "modelServed",
              c.bot_language AS "botLanguage",
              m.text AS reply, m.citations, m.handled_by AS "handledBy",
              m.language AS "messageLanguage", q.text AS question
         FROM model_calls c
         JOIN chatbot_messages m ON m.id = c.message_id
         LEFT JOIN chatbot_messages q ON q.id = m.in_reply_to_id
        WHERE c.job = $1 AND c.ok AND c.judged_at IS NULL
          AND c.bench_run_id IS NULL AND c.message_id IS NOT NULL
          AND c.occurred_at >= $2 AND c.occurred_at < $3
          AND (m.handled_by IS NULL OR m.handled_by <> 'crisis')
        ORDER BY random()
        LIMIT $4`,
      [job, start, end, limit],
    );
  }
}
