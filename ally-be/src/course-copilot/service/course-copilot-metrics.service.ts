import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { excludeTestTenantsByUser } from 'src/analytics/util/test-tenant.util';
import { TrackStatus } from 'src/track/type/track.type';
import {
  CourseCopilotEventType,
  CourseCopilotJobKind,
  CourseCopilotJobStatus,
  CourseCopilotMessageRole,
  CourseCopilotMode,
} from '../enum/course-copilot.enum';
import { CourseCopilotCostService } from './course-copilot-cost.service';

/** Below this many learners a completion rate is withheld (the analytics MIN_COHORT_SIZE). */
export const COURSE_COPILOT_METRICS_MIN_LEARNERS = 5;

export const COURSE_COPILOT_METRICS_WINDOWS = [7, 30, 90] as const;

/** Content keys code or the editor sets, not the trainer's words: never counted as an edit. */
const NON_CONTENT_KEYS = new Set(['settings', 'cover', 'imageUrl', 'image']);

export interface CourseCopilotLearnerCohort {
  courses: number;
  started: number;
  completed: number;
  /** null below the learner floor. */
  completionPct: number | null;
  medianDaysToComplete: number | null;
}

export interface CourseCopilotMetrics {
  windowDays: number;
  from: string;
  to: string;
  includeTestOrgs: boolean;
  /** Sessions that opened a new course in the window, and how far each got. */
  funnel: {
    started: number;
    briefComplete: number;
    approved: number;
    built: number;
    published: number;
    withLearners: number;
  };
  /** Of published sessions: published within 7 days of starting. The headline. */
  publishedWithin7Days: number;
  /** Published sessions whose publish time is known (older editor publishes have none). */
  publishTimeKnown: number;
  speed: {
    medianMinutesToBrief: number | null;
    medianMinutesToApproval: number | null;
    medianMinutesToBuilt: number | null;
    medianHoursToPublish: number | null;
  };
  effort: {
    medianTrainerMessages: number | null;
    medianInterviewQuestions: number | null;
    avgCostPerSessionUsd: number | null;
    costPerPublishedCourseUsd: number | null;
    totalCostUsd: number;
  };
  quality: {
    generatedItems: number;
    keptItems: number;
    editedItems: number;
    deletedItems: number;
    buildJobs: number;
    failedJobs: number;
    quizzes: number;
    disputedQuizzes: number;
    publishedSessions: number;
    publishedWithWarnings: number;
  };
  /** Learners who started a course in the window, Copilot-built vs built by hand. */
  learners: {
    copilot: CourseCopilotLearnerCohort;
    handBuilt: CourseCopilotLearnerCohort;
  };
  adoption: {
    coursesCreated: number;
    coursesViaCopilot: number;
    trainers: number;
    repeatTrainers: number;
  };
}

interface SessionRow {
  id: string;
  created_by: number;
  created_at: Date;
  track_id: string | null;
  track_status: string | null;
  has_blueprint: boolean;
  approved: boolean;
  brief_at: Date | null;
  /** The Copilot publish record's time, else the course's firstPublishedAt; null if unknown. */
  published_at: Date | null;
  questions: Record<string, number> | null;
  publish: {
    at?: string;
    published?: boolean;
    checks?: { result?: string }[];
  } | null;
  approved_at: Date | null;
  built_at: Date | null;
  trainer_messages: number;
  has_learners: boolean;
}

const median = (values: number[]): number | null => {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const round = (value: number | null, digits = 0): number | null => {
  if (value === null || !Number.isFinite(value)) return null;
  const f = 10 ** digits;
  return Math.round(value * f) / f;
};
const minutesBetween = (
  from: Date,
  to: Date | string | null,
): number | null => {
  if (!to) return null;
  const ms = new Date(to).getTime() - new Date(from).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms / 60_000 : null;
};

/**
 * Text the learner reads, comparable across the editor's re-serialising: tags stripped and
 * whitespace collapsed (the course editor rewraps article HTML on save, e.g. `<blockquote>text`
 * becomes `<blockquote><p>text</p>`, which is not an edit).
 */
export function comparableContent(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') {
    return value
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (Array.isArray(value))
    return value.map((v) => comparableContent(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as object).sort()) {
      if (depth === 0 && NON_CONTENT_KEYS.has(key)) continue;
      const v = (value as Record<string, unknown>)[key];
      if (v === null || v === undefined || v === '') continue;
      out[key] = comparableContent(v, depth + 1);
    }
    return out;
  }
  return value;
}

export function sameContent(generated: unknown, current: unknown): boolean {
  return (
    JSON.stringify(comparableContent(generated)) ===
    JSON.stringify(comparableContent(current))
  );
}

/**
 * Course Copilot's success metrics, for platform admins: how many new-course sessions reach a
 * published course and how fast, what it costs the trainer and us, how much of what it writes
 * the trainer keeps, how learners do in the courses it built, and how many trainers use it.
 *
 * Read-only aggregates over the session, job, event and track tables. Sessions and learners in
 * test organisations are left out unless asked for. Only counts leave this service.
 */
@Injectable()
export class CourseCopilotMetricsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly costService: CourseCopilotCostService,
  ) {}

  async summary(input: {
    days: number;
    includeTestOrgs?: boolean;
    now?: Date;
  }): Promise<CourseCopilotMetrics> {
    const days = COURSE_COPILOT_METRICS_WINDOWS.includes(input.days as any)
      ? input.days
      : 30;
    const includeTest = Boolean(input.includeTestOrgs);
    const to = input.now ?? new Date();
    const from = new Date(to.getTime() - days * 86_400_000);

    const sessions = await this.sessions(from, includeTest);
    const sessionIds = sessions.map((s) => s.id);
    const [items, jobs, costs, learners, adoption] = await Promise.all([
      this.generatedItems(sessionIds),
      this.jobCounts(sessionIds),
      this.costService.spentBySession(sessionIds, from),
      this.learnerCohorts(from, includeTest),
      this.adoption(from, includeTest, sessions),
    ]);

    const published = sessions.filter(
      (s) => s.track_status === TrackStatus.ACTIVE,
    );
    const publishedRecords = published.filter((s) => s.publish?.published);
    const publishMinutes = published
      .map((s) => minutesBetween(s.created_at, s.published_at))
      .filter((m): m is number => m !== null);

    const totalCost = [...costs.values()].reduce((a, b) => a + b, 0);
    const questionCounts = sessions
      .filter((s) => s.questions && Object.keys(s.questions).length)
      .map((s) =>
        Object.values(s.questions ?? {}).reduce(
          (a, b) => a + (Number(b) || 0),
          0,
        ),
      );

    return {
      windowDays: days,
      from: from.toISOString(),
      to: to.toISOString(),
      includeTestOrgs: includeTest,
      funnel: {
        started: sessions.length,
        briefComplete: sessions.filter(
          (s) => s.has_blueprint || s.brief_at || s.approved,
        ).length,
        approved: sessions.filter((s) => s.approved).length,
        built: sessions.filter((s) => s.built_at).length,
        published: published.length,
        withLearners: published.filter((s) => s.has_learners).length,
      },
      publishTimeKnown: publishMinutes.length,
      publishedWithin7Days: publishMinutes.filter((m) => m <= 7 * 24 * 60)
        .length,
      speed: {
        medianMinutesToBrief: round(
          median(
            sessions
              .map((s) => minutesBetween(s.created_at, s.brief_at))
              .filter((m): m is number => m !== null),
          ),
          1,
        ),
        medianMinutesToApproval: round(
          median(
            sessions
              .map((s) => minutesBetween(s.created_at, s.approved_at))
              .filter((m): m is number => m !== null),
          ),
          1,
        ),
        medianMinutesToBuilt: round(
          median(
            sessions
              .map((s) => minutesBetween(s.created_at, s.built_at))
              .filter((m): m is number => m !== null),
          ),
          1,
        ),
        medianHoursToPublish: round(
          publishMinutes.length ? median(publishMinutes)! / 60 : null,
          1,
        ),
      },
      effort: {
        medianTrainerMessages: median(
          sessions.filter((s) => s.approved).map((s) => s.trainer_messages),
        ),
        medianInterviewQuestions: median(questionCounts),
        avgCostPerSessionUsd: sessions.length
          ? round(totalCost / sessions.length, 2)
          : null,
        costPerPublishedCourseUsd: published.length
          ? round(totalCost / published.length, 2)
          : null,
        totalCostUsd: round(totalCost, 2) ?? 0,
      },
      quality: {
        ...items,
        ...jobs,
        publishedSessions: publishedRecords.length,
        publishedWithWarnings: publishedRecords.filter((s) =>
          (s.publish?.checks ?? []).some(
            (c) => c?.result && c.result !== 'pass',
          ),
        ).length,
      },
      learners,
      adoption,
    };
  }

  /** New-course sessions started in the window, with each milestone's time. */
  private async sessions(
    from: Date,
    includeTest: boolean,
  ): Promise<SessionRow[]> {
    const test = includeTest
      ? ''
      : `AND ${excludeTestTenantsByUser('s."createdBy"')}`;
    const learnerTest = includeTest
      ? ''
      : `AND ${excludeTestTenantsByUser('e."userId"')}`;
    const rows = await this.dataSource.query(
      `SELECT s.id, s."createdBy" AS created_by, s."createdAt" AS created_at,
              s."trackId" AS track_id, t.status AS track_status,
              (s.blueprint IS NOT NULL) AS has_blueprint,
              (s."approvedBlueprint" IS NOT NULL) AS approved,
              (SELECT min(m."createdAt") FROM course_copilot_messages m
                WHERE m."sessionId" = s.id
                  AND m."toolCalls" @> '[{"name":"propose_blueprint"}]'::jsonb) AS brief_at,
              s.metadata->'coursePilot'->'questions' AS questions,
              s.metadata->'coursePilot'->'publish' AS publish,
              COALESCE(
                CASE WHEN s.metadata->'coursePilot'->'publish'->>'published' = 'true'
                     THEN (s.metadata->'coursePilot'->'publish'->>'at')::timestamptz END,
                t."firstPublishedAt"
              ) AS published_at,
              COALESCE(
                (SELECT min(ev."createdAt") FROM course_copilot_events ev
                  WHERE ev."sessionId" = s.id AND ev.type = $2),
                (SELECT min(j."createdAt") FROM course_copilot_jobs j WHERE j."sessionId" = s.id)
              ) AS approved_at,
              (SELECT min(ev."createdAt") FROM course_copilot_events ev
                WHERE ev."sessionId" = s.id AND ev.type = $3) AS built_at,
              (SELECT count(*)::int FROM course_copilot_messages m
                WHERE m."sessionId" = s.id AND m.role = $4
                  AND (s."approvedBlueprint" IS NULL OR m."createdAt" <= COALESCE(
                    (SELECT min(ev."createdAt") FROM course_copilot_events ev
                      WHERE ev."sessionId" = s.id AND ev.type = $2), now()))) AS trainer_messages,
              EXISTS (SELECT 1 FROM track_enrollments e
                       WHERE e."trackId" = s."trackId" AND e."deletedAt" IS NULL
                         AND COALESCE(e."isReview", false) = false
                         AND e."startedAt" IS NOT NULL ${learnerTest}) AS has_learners
         FROM course_copilot_sessions s
         LEFT JOIN tracks t ON t.id = s."trackId" AND t."deletedAt" IS NULL
        WHERE s.mode = $5 AND s."createdAt" >= $1 ${test}
        ORDER BY s."createdAt"`,
      [
        from,
        CourseCopilotEventType.BUILD_STARTED,
        CourseCopilotEventType.BUILD_FINISHED,
        CourseCopilotMessageRole.USER,
        CourseCopilotMode.CREATE,
      ],
    );
    return rows.map((r: any) => ({
      ...r,
      trainer_messages: Number(r.trainer_messages) || 0,
    }));
  }

  /** Every item the build wrote inline, against what the course holds now. */
  private async generatedItems(sessionIds: string[]) {
    const out = {
      generatedItems: 0,
      keptItems: 0,
      editedItems: 0,
      deletedItems: 0,
    };
    if (!sessionIds.length) return out;
    const rows: {
      generated: unknown;
      current: unknown;
      item_id: string | null;
      deleted: boolean;
    }[] = await this.dataSource.query(
      `SELECT j.result->'content' AS generated, ti.content AS current, ti.id AS item_id,
                (ti."deletedAt" IS NOT NULL) AS deleted
           FROM course_copilot_jobs j
           JOIN course_copilot_sessions s ON s.id = j."sessionId"
           LEFT JOIN track_items ti
             ON ti.id::text = COALESCE(j.result->>'trackItemId',
                                       s."trackIdMap"->'items'->>j."blueprintItemId")
          WHERE j."sessionId" = ANY($1::uuid[]) AND j.status = $2
            AND j.result ? 'content'`,
      [sessionIds, CourseCopilotJobStatus.DONE],
    );
    for (const row of rows) {
      out.generatedItems += 1;
      if (!row.item_id || row.deleted) out.deletedItems += 1;
      else if (sameContent(row.generated, row.current)) out.keptItems += 1;
      else out.editedItems += 1;
    }
    return out;
  }

  private async jobCounts(sessionIds: string[]) {
    if (!sessionIds.length) {
      return { buildJobs: 0, failedJobs: 0, quizzes: 0, disputedQuizzes: 0 };
    }
    const [row] = await this.dataSource.query(
      `SELECT count(*) FILTER (WHERE status IN ($2, $3))::int AS build_jobs,
              count(*) FILTER (WHERE status = $3)::int AS failed_jobs,
              count(*) FILTER (WHERE kind = $4 AND status = $2)::int AS quizzes,
              count(*) FILTER (WHERE kind = $4 AND status = $2
                                 AND result->>'summary' ILIKE '%disputed%')::int AS disputed
         FROM course_copilot_jobs WHERE "sessionId" = ANY($1::uuid[])`,
      [
        sessionIds,
        CourseCopilotJobStatus.DONE,
        CourseCopilotJobStatus.FAILED,
        CourseCopilotJobKind.QUIZ,
      ],
    );
    return {
      buildJobs: Number(row?.build_jobs) || 0,
      failedJobs: Number(row?.failed_jobs) || 0,
      quizzes: Number(row?.quizzes) || 0,
      disputedQuizzes: Number(row?.disputed) || 0,
    };
  }

  /** Learners who started a live course in the window: Copilot-built courses vs the rest. */
  private async learnerCohorts(from: Date, includeTest: boolean) {
    const test = includeTest
      ? ''
      : `AND ${excludeTestTenantsByUser('e."userId"')}`;
    const rows: any[] = await this.dataSource.query(
      `WITH copilot AS (
         SELECT DISTINCT "trackId" AS id FROM course_copilot_sessions
          WHERE mode = $2 AND "trackId" IS NOT NULL
       )
       SELECT (c.id IS NOT NULL) AS copilot,
              count(DISTINCT e."trackId")::int AS courses,
              count(*)::int AS started,
              count(*) FILTER (WHERE e."completedAt" IS NOT NULL)::int AS completed,
              percentile_cont(0.5) WITHIN GROUP (
                ORDER BY EXTRACT(EPOCH FROM (e."completedAt" - e."startedAt")) / 86400
              ) FILTER (WHERE e."completedAt" IS NOT NULL) AS median_days
         FROM track_enrollments e
         JOIN tracks t ON t.id = e."trackId" AND t."deletedAt" IS NULL AND t.status = $3
         LEFT JOIN copilot c ON c.id = e."trackId"
        WHERE e."deletedAt" IS NULL AND COALESCE(e."isReview", false) = false
          AND e."startedAt" >= $1 ${test}
        GROUP BY 1`,
      [from, CourseCopilotMode.CREATE, TrackStatus.ACTIVE],
    );
    const cohort = (copilot: boolean): CourseCopilotLearnerCohort => {
      const r = rows.find((x) => Boolean(x.copilot) === copilot);
      const started = Number(r?.started) || 0;
      const completed = Number(r?.completed) || 0;
      const enough = started >= COURSE_COPILOT_METRICS_MIN_LEARNERS;
      return {
        courses: Number(r?.courses) || 0,
        started,
        completed,
        completionPct: enough ? Math.round((completed / started) * 100) : null,
        medianDaysToComplete: enough
          ? round(r?.median_days === null ? null : Number(r?.median_days), 1)
          : null,
      };
    };
    return { copilot: cohort(true), handBuilt: cohort(false) };
  }

  /** Courses created in the window and how many came from Copilot; trainers and repeat trainers. */
  private async adoption(
    from: Date,
    includeTest: boolean,
    sessions: SessionRow[],
  ) {
    const test = includeTest
      ? ''
      : `AND ${excludeTestTenantsByUser('t."createdBy"')}`;
    const [row] = await this.dataSource.query(
      `SELECT count(*)::int AS created,
              count(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM course_copilot_sessions s
                 WHERE s."trackId" = t.id AND s.mode = $2))::int AS via_copilot
         FROM tracks t
        WHERE t."deletedAt" IS NULL AND t."createdAt" >= $1 ${test}`,
      [from, CourseCopilotMode.CREATE],
    );
    const builtByTrainer = new Map<number, number>();
    for (const s of sessions) {
      const n = builtByTrainer.get(s.created_by) ?? 0;
      builtByTrainer.set(s.created_by, n + (s.approved ? 1 : 0));
    }
    return {
      coursesCreated: Number(row?.created) || 0,
      coursesViaCopilot: Number(row?.via_copilot) || 0,
      trainers: builtByTrainer.size,
      repeatTrainers: [...builtByTrainer.values()].filter((n) => n >= 2).length,
    };
  }
}
