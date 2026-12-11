import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { computeCostUsd } from 'src/analytics/constants/llm-pricing.constants';
import { AppConfigService } from 'src/config/config.service';
import { LoggerService } from 'src/logger/logger.service';
import { RoleplayInterviewMessageRepository } from '../repository/roleplay-interview.repository';
import {
  buildRoleplayStagesReport,
  RoleplayReportScenario,
  roleplayModelsByAgent,
  RoleplayStagesReport,
} from '../util/roleplay-pilot-stages-report.util';
import { RoleplayInterviewSessionService } from './roleplay-interview-session.service';

/**
 * The Roleplay Agent's Stages tab (platform admins): loads what one roleplay chat keeps and the
 * roleplay it built, and hands them to buildRoleplayStagesReport. Read-only. A failed lookup of
 * the roleplay or of the model usage only leaves that part out.
 */
@Injectable()
export class RoleplayStagesReportService {
  private readonly logger = LoggerService.getInstance(
    RoleplayStagesReportService.name,
  );

  constructor(
    private readonly sessionService: RoleplayInterviewSessionService,
    private readonly messageRepository: RoleplayInterviewMessageRepository,
    private readonly config: AppConfigService,
    private readonly dataSource: DataSource,
  ) {}

  async report(
    sessionId: string,
    userId: number,
  ): Promise<RoleplayStagesReport> {
    const session = await this.sessionService.getSession(sessionId, userId);
    const [messages, scenario, usage] = await Promise.all([
      this.messageRepository.listBySession(sessionId),
      session.scenarioId
        ? this.scenario(session.scenarioId).catch((error) => {
            this.logger.warn(
              `Stages report: roleplay ${session.scenarioId} not read: ${(error as Error)?.message}`,
            );
            return null;
          })
        : Promise.resolve(null),
      this.usage(sessionId, session.createdAt).catch(() => undefined),
    ]);
    return buildRoleplayStagesReport({
      session: {
        status: session.status,
        brief: session.brief ?? {},
        plan: session.plan ?? null,
        planVersion: session.planVersion ?? 0,
        approvedAt: session.approvedAt ?? null,
        createdAt: session.createdAt,
      },
      messages: messages.map((m) => ({
        role: String(m.role),
        createdAt: m.createdAt,
        metadata: m.metadata ?? null,
        toolCalls: (m as any).toolCalls ?? null,
        toolResults: (m as any).toolResults ?? null,
      })),
      scenario,
      stagesSwitch: Boolean(this.config.courseCopilot?.roleplayStages),
      criticSwitch: this.config.courseCopilot?.roleplayCritic !== false,
      ...(usage ? { models: roleplayModelsByAgent(usage) } : {}),
    });
  }

  private async scenario(id: number): Promise<RoleplayReportScenario | null> {
    const rows: any[] = await this.dataSource.query(
      `SELECT s.id, s.title, s.status, s."competencyId", s."safetyBlocking",
              (s.prompt IS NOT NULL AND length(trim(s.prompt)) > 0) AS "hasPrompt",
              CASE WHEN jsonb_typeof(s.metadata->'languageVoices') = 'object'
                   THEN (SELECT count(*) FROM jsonb_object_keys(s.metadata->'languageVoices'))
                   WHEN jsonb_typeof(s.metadata->'languageVoices') = 'array'
                   THEN jsonb_array_length(s.metadata->'languageVoices')
                   ELSE 0 END AS "languageVoices",
              CASE WHEN (s.metadata->>'timerMode')::boolean IS TRUE
                   THEN s.metadata->>'maxTimeValue' END AS timer,
              (SELECT count(*) FROM scenario_behavior_instructions b
                WHERE b."scenarioId" = s.id AND b."deletedAt" IS NULL
                  AND b.category = 'SHOULD_DO') AS helpful,
              (SELECT count(*) FROM scenario_behavior_instructions b
                WHERE b."scenarioId" = s.id AND b."deletedAt" IS NULL
                  AND b.category = 'SHOULD_NOT_DO') AS unhelpful,
              (SELECT count(*) FROM scenario_events e
                WHERE e."scenarioId" = s.id AND e."deletedAt" IS NULL) AS events
         FROM scenarios s
        WHERE s.id = $1 AND s."deletedAt" IS NULL`,
      [id],
    );
    const row = rows?.[0];
    if (!row) return null;
    return {
      id: Number(row.id),
      title: row.title ?? null,
      status: String(row.status),
      competencyId: row.competencyId ?? null,
      hasPrompt: Boolean(row.hasPrompt),
      languageVoices: Number(row.languageVoices) || 0,
      helpful: Number(row.helpful) || 0,
      unhelpful: Number(row.unhelpful) || 0,
      events: Number(row.events) || 0,
      timer: row.timer ?? null,
      safetyBlocking: Array.isArray(row.safetyBlocking)
        ? row.safetyBlocking
        : null,
    };
  }

  /** The model calls this chat made (interviewer, plan critic, fit check), with their cost. */
  private async usage(sessionId: string, since: Date) {
    const rows: any[] = await this.dataSource.query(
      `SELECT task, provider, model,
              COALESCE(SUM("promptTokens"), 0) AS prompt,
              COALESCE(SUM("completionTokens"), 0) AS completion,
              COALESCE(SUM("cachedTokens"), 0) AS cached,
              COALESCE(SUM("cacheCreationTokens"), 0) AS "cacheCreation",
              COUNT(*) AS calls
         FROM llm_usage
        WHERE "occurredAt" >= $2
          AND metadata ->> 'roleplayInterviewSessionId' = $1
        GROUP BY task, provider, model
        ORDER BY task`,
      [sessionId, new Date(new Date(since).getTime() - 60_000)],
    );
    return rows.map((row) => ({
      task: String(row.task),
      provider: String(row.provider ?? ''),
      model: String(row.model),
      calls: Number(row.calls) || 0,
      costUsd: computeCostUsd(
        String(row.model),
        Number(row.prompt) || 0,
        Number(row.completion) || 0,
        {
          cacheReadTokens: Number(row.cached) || 0,
          cacheCreationTokens: Number(row.cacheCreation) || 0,
        },
      ).costUsd,
    }));
  }
}
