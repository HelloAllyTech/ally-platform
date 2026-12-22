import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserRole } from '../../common/constants/user.constants';
import { ScenarioSessionEventStatus } from '../../learn/enum/scenario-session-status.enum';
import { SessionItemStatus } from '../../common/type/common.type';
import { QuizAnswer } from '../../track/type/quiz.type';
import {
  countableSessionPredicate,
  notV2vTestPredicate,
} from '../util/session-eligibility.util';
import {
  excludeTestTenants,
  excludeTestTenantsByUser,
  scopeToTenant,
  scopeToTenantByUser,
} from '../util/test-tenant.util';

export type SubmissionKind = 'quiz' | 'annotation' | 'journal';

export interface LearnerRow {
  userId: number;
  name: string;
  email: string;
  status: string;
  tenantId: string | null;
  organisation: string | null;
  signedUpAt: Date;
  lastActiveAt: Date | null;
}

export interface LearnerExportDbRow extends LearnerRow {
  coursesEnrolled: number;
  coursesCompleted: number;
  courseItemsCompleted: number;
  quizAttempts: number;
  journalEntries: number;
  roleplaySessionsStarted: number;
  roleplaySessionsCompleted: number;
  roleplayMeanScore: number | null;
  lastCourseActivityAt: Date | null;
  lastRoleplayAt: Date | null;
}

export interface EnrollmentDbRow {
  enrollmentId: string;
  trackId: string;
  courseTitle: string;
  startedAt: Date | null;
  completedAt: Date | null;
  completedItems: number;
  lastActivityAt: Date | null;
  entrySource: string | null;
  languageCode: string | null;
}

export interface ItemProgressDbRow {
  enrollmentId: string;
  trackId: string;
  itemId: string;
  itemTitle: string;
  itemType: string;
  status: string;
  score: number | null;
  attemptCount: number;
  startedAt: Date | null;
  completedAt: Date | null;
}

export interface CourseItemDbRow {
  itemId: string;
  trackId: string;
  courseTitle: string;
  itemType: string;
  itemTitle: string;
  itemDescription: string | null;
  itemOrder: number;
  sectionId: string;
  sectionTitle: string;
  sectionOrder: number;
  content: unknown;
}

export interface QuizRespondentDbRow {
  userId: number;
  tenantId: string | null;
  organisation: string | null;
  attemptNumber: number;
  attempts: number;
  submittedAt: Date | null;
  scorePct: number | null;
  passed: boolean | null;
  answers: QuizAnswer[];
}

export interface SubmissionDbRow {
  kind: SubmissionKind;
  submissionId: string;
  userId: number;
  trackId: string;
  courseTitle: string;
  itemId: string;
  itemTitle: string;
  attemptNumber: number | null;
  promptId: string | null;
  submittedAt: Date | null;
  scorePct: number | null;
  passed: boolean | null;
  status: string | null;
  response: unknown;
  grading: unknown;
}

export interface CourseSubmissionDbRow extends SubmissionDbRow {
  learnerName: string;
  learnerEmail: string;
  tenantId: string | null;
}

export interface ChatbotUsageDbRow {
  chatbotId: string;
  name: string;
  status: string;
  tenantId: string | null;
  organisation: string | null;
  conversations: number;
  people: number;
  answers: number;
  answeredWithSource: number;
  declined: number;
  wrongDeclineSuspected: number;
  handedOver: number;
  crisis: number;
  thumbsUp: number;
  thumbsDown: number;
  replyMsP50: number | null;
  replyMsP90Max: number | null;
  lastActiveDay: string | null;
}

const num = (value: unknown): number => Number(value) || 0;
const numOrNull = (value: unknown): number | null =>
  value === null || value === undefined ? null : Number(value);
const date = (value: unknown): Date | null =>
  value === null || value === undefined ? null : new Date(value as string);

/**
 * Reads behind the learner-data endpoints (`/v1/analytics/learner-data/*`): who the learners are, what
 * each one did in courses and roleplays, what they submitted, and how each chatbot is used.
 *
 * Whose data counts follows the other super-admin analytics: orgs flagged `isTestOrganization` are
 * left out everywhere, and an optional `tenantId` narrows every number to one organisation. Quiz
 * attempts, annotation attempts and journal entries carry no tenant of their own, so both the
 * exclusion and the scope walk `users` from the row's `"userId"`; chatbots have no tenant column,
 * so they walk `users` from `created_by` (the bot's creator).
 *
 * "Live" means not soft-deleted, as a learner sees it. Free text (journal entries, quiz answers,
 * LLM feedback on them) comes back as stored: these routes are for platform staff.
 */
@Injectable()
export class LearnerDataAnalyticsRepository {
  constructor(private readonly dataSource: DataSource) {}

  // ───────────────────────────────────────────────────────────────────────────
  // Learner export
  // ───────────────────────────────────────────────────────────────────────────

  /** The learner filter shared by the page and the count: role, test orgs, tenant, search. */
  private learnerFilter(options: { tenantId?: string; search?: string }): {
    where: string;
    params: unknown[];
  } {
    const params: unknown[] = [UserRole.LEARNER];
    const clauses = [
      `EXISTS (SELECT 1 FROM user_groups ug
               JOIN groups g ON g.id = ug."groupId"
               WHERE ug."userId" = u.id AND g.name = $1)`,
      excludeTestTenants('u."tenant_id"'),
    ];
    if (options.tenantId) {
      params.push(options.tenantId);
      clauses.push(scopeToTenant('u."tenant_id"', `$${params.length}`));
    }
    if (options.search) {
      params.push(`%${options.search.replace(/[\\%_]/g, '\\$&')}%`);
      clauses.push(
        `(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`,
      );
    }
    return { where: clauses.join(' AND '), params };
  }

  async countLearners(options: {
    tenantId?: string;
    search?: string;
  }): Promise<number> {
    const { where, params } = this.learnerFilter(options);
    const rows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM users u WHERE ${where}`,
      params,
    );
    return num(rows[0]?.n);
  }

  /**
   * One page of learners, most recently active first, each with course, quiz, journal and roleplay
   * counts. The counts are computed for the page's rows only.
   */
  async getLearnerPage(options: {
    tenantId?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<LearnerExportDbRow[]> {
    const { where, params } = this.learnerFilter(options);
    params.push(
      ScenarioSessionEventStatus.COMPLETED,
      options.limit,
      options.offset,
    );
    const completed = `$${params.length - 2}`;
    const limit = `$${params.length - 1}`;
    const offset = `$${params.length}`;

    const rows = await this.dataSource.query(
      `
      SELECT l.id AS "userId", l.name, l.email, l.status,
             l.tenant_id AS "tenantId", tn.name AS organisation,
             l."createdAt" AS "signedUpAt", l."lastActiveAt",
             COALESCE(en.enrolled, 0)::int AS "coursesEnrolled",
             COALESCE(en.completed, 0)::int AS "coursesCompleted",
             COALESCE(en.items, 0)::int AS "courseItemsCompleted",
             en.last_at AS "lastCourseActivityAt",
             COALESCE(qz.n, 0)::int AS "quizAttempts",
             COALESCE(jn.n, 0)::int AS "journalEntries",
             COALESCE(rp.started, 0)::int AS "roleplaySessionsStarted",
             COALESCE(rp.completed, 0)::int AS "roleplaySessionsCompleted",
             rp.mean_score AS "roleplayMeanScore",
             rp.last_at AS "lastRoleplayAt"
        FROM (
          SELECT u.id, u.name, u.email, u.status, u."tenant_id",
                 u."createdAt", u."lastActiveAt"
            FROM users u
           WHERE ${where}
           ORDER BY u."lastActiveAt" DESC NULLS LAST, u.id
           LIMIT ${limit} OFFSET ${offset}
        ) l
        LEFT JOIN tenants tn ON (tn.id::text = l."tenant_id"::text
                              OR tn.code = l."tenant_id"::text)
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS enrolled,
                 COUNT(e."completedAt") AS completed,
                 SUM(e."completedItems") AS items,
                 MAX(e."lastActivityAt") AS last_at
            FROM track_enrollments e
            JOIN tracks t ON t.id = e."trackId" AND t."deletedAt" IS NULL
           WHERE e."userId" = l.id AND e."deletedAt" IS NULL
        ) en ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS n FROM track_quiz_attempts q
           WHERE q."userId" = l.id AND q."deletedAt" IS NULL
             AND q."submittedAt" IS NOT NULL
        ) qz ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS n FROM track_journal_entries j
           WHERE j."userId" = l.id AND j."deletedAt" IS NULL
             AND j."submittedAt" IS NOT NULL
        ) jn ON true
        LEFT JOIN LATERAL (
          SELECT COUNT(*) AS started,
                 COUNT(*) FILTER (WHERE s."eventStatus" = ${completed}) AS completed,
                 ROUND((AVG(s.score) FILTER (WHERE s."eventStatus" = ${completed}))::numeric, 2) AS mean_score,
                 MAX(s."startedAt") AS last_at
            FROM scenario_sessions s
           WHERE s."counselorId" = l.id
             AND ${countableSessionPredicate('s')}
             AND ${notV2vTestPredicate('s')}
        ) rp ON true
       ORDER BY l."lastActiveAt" DESC NULLS LAST, l.id
      `,
      params,
    );
    return rows.map((r: any) => ({
      userId: num(r.userId),
      name: r.name,
      email: r.email,
      status: r.status,
      tenantId: r.tenantId ?? null,
      organisation: r.organisation ?? null,
      signedUpAt: date(r.signedUpAt) as Date,
      lastActiveAt: date(r.lastActiveAt),
      coursesEnrolled: num(r.coursesEnrolled),
      coursesCompleted: num(r.coursesCompleted),
      courseItemsCompleted: num(r.courseItemsCompleted),
      quizAttempts: num(r.quizAttempts),
      journalEntries: num(r.journalEntries),
      roleplaySessionsStarted: num(r.roleplaySessionsStarted),
      roleplaySessionsCompleted: num(r.roleplaySessionsCompleted),
      roleplayMeanScore: numOrNull(r.roleplayMeanScore),
      lastCourseActivityAt: date(r.lastCourseActivityAt),
      lastRoleplayAt: date(r.lastRoleplayAt),
    }));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // One learner's activity
  // ───────────────────────────────────────────────────────────────────────────

  /** The learner, or null when unknown, in a test org, or outside the tenant filter. */
  async getLearner(
    userId: number,
    tenantId?: string,
  ): Promise<LearnerRow | null> {
    const params: unknown[] = [userId];
    let scope = '';
    if (tenantId) {
      params.push(tenantId);
      scope = `AND ${scopeToTenant('u."tenant_id"', `$${params.length}`)}`;
    }
    const rows = await this.dataSource.query(
      `
      SELECT u.id AS "userId", u.name, u.email, u.status,
             u."tenant_id" AS "tenantId", tn.name AS organisation,
             u."createdAt" AS "signedUpAt", u."lastActiveAt"
        FROM users u
        LEFT JOIN tenants tn ON (tn.id::text = u."tenant_id"::text
                              OR tn.code = u."tenant_id"::text)
       WHERE u.id = $1
         AND ${excludeTestTenants('u."tenant_id"')}
         ${scope}
      `,
      params,
    );
    const r = rows[0];
    if (!r) return null;
    return {
      userId: num(r.userId),
      name: r.name,
      email: r.email,
      status: r.status,
      tenantId: r.tenantId ?? null,
      organisation: r.organisation ?? null,
      signedUpAt: date(r.signedUpAt) as Date,
      lastActiveAt: date(r.lastActiveAt),
    };
  }

  async getEnrollments(
    userId: number,
    options: { trackId?: string; limit: number },
  ): Promise<EnrollmentDbRow[]> {
    const params: unknown[] = [userId];
    let track = '';
    if (options.trackId) {
      params.push(options.trackId);
      track = `AND e."trackId" = $${params.length}`;
    }
    params.push(options.limit);
    const rows = await this.dataSource.query(
      `
      SELECT e.id AS "enrollmentId", e."trackId", t.title AS "courseTitle",
             e."startedAt", e."completedAt", e."completedItems",
             e."lastActivityAt", e."entrySource", e."languageCode"
        FROM track_enrollments e
        JOIN tracks t ON t.id = e."trackId" AND t."deletedAt" IS NULL
       WHERE e."userId" = $1 AND e."deletedAt" IS NULL ${track}
       ORDER BY e."lastActivityAt" DESC NULLS LAST, e.id
       LIMIT $${params.length}
      `,
      params,
    );
    return rows.map((r: any) => ({
      enrollmentId: r.enrollmentId,
      trackId: r.trackId,
      courseTitle: r.courseTitle,
      startedAt: date(r.startedAt),
      completedAt: date(r.completedAt),
      completedItems: num(r.completedItems),
      lastActivityAt: date(r.lastActivityAt),
      entrySource: r.entrySource ?? null,
      languageCode: r.languageCode ?? null,
    }));
  }

  /** Items the learner reached (not LOCKED), most recent first. */
  async getItemProgress(
    userId: number,
    options: { trackId?: string; limit: number },
  ): Promise<ItemProgressDbRow[]> {
    const params: unknown[] = [userId, SessionItemStatus.LOCKED];
    let track = '';
    if (options.trackId) {
      params.push(options.trackId);
      track = `AND i."trackId" = $${params.length}`;
    }
    params.push(options.limit);
    const rows = await this.dataSource.query(
      `
      SELECT p."trackEnrollmentId" AS "enrollmentId", i."trackId",
             i.id AS "itemId", i.title AS "itemTitle", i.type AS "itemType",
             p.status, p.score, p."attemptCount", p."startedAt", p."completedAt"
        FROM track_item_progress p
        JOIN track_enrollments e ON e.id = p."trackEnrollmentId"
                                AND e."deletedAt" IS NULL
        JOIN track_items i ON i.id = p."trackItemId" AND i."deletedAt" IS NULL
        JOIN tracks t ON t.id = i."trackId" AND t."deletedAt" IS NULL
       WHERE p."userId" = $1 AND p."deletedAt" IS NULL AND p.status <> $2
             ${track}
       ORDER BY COALESCE(p."completedAt", p."startedAt") DESC NULLS LAST, p.id
       LIMIT $${params.length}
      `,
      params,
    );
    return rows.map((r: any) => ({
      enrollmentId: r.enrollmentId,
      trackId: r.trackId,
      itemId: r.itemId,
      itemTitle: r.itemTitle,
      itemType: r.itemType,
      status: r.status,
      score: numOrNull(r.score),
      attemptCount: num(r.attemptCount),
      startedAt: date(r.startedAt),
      completedAt: date(r.completedAt),
    }));
  }

  /**
   * Every quiz attempt, annotation attempt and journal entry as one shape. `filter` is a SQL
   * predicate over the three sources' own aliases (`q`, `a`, `j` for the submission, `i` for its
   * item, `t` for its course) and is applied to each branch.
   */
  private submissionsUnion(filter: string): string {
    const common = (alias: string) => `
        JOIN track_items i ON i.id = ${alias}."trackItemId" AND i."deletedAt" IS NULL
        JOIN tracks t ON t.id = i."trackId" AND t."deletedAt" IS NULL`;
    return `
      SELECT 'quiz'::text AS kind, q.id::text AS submission_id, q."userId" AS user_id,
             i."trackId" AS track_id, t.title AS course_title, i.id AS item_id,
             i.title AS item_title, q."attemptNumber" AS attempt_number,
             NULL::text AS prompt_id,
             COALESCE(q."submittedAt", q."createdAt") AS submitted_at,
             q."scorePct" AS score_pct, q.passed AS passed, q.status::text AS status,
             q.answers AS response, to_jsonb(q.grading) AS grading
        FROM track_quiz_attempts q ${common('q')}
       WHERE q."deletedAt" IS NULL AND ${filter.replace(/\{x\}/g, 'q')}
      UNION ALL
      SELECT 'annotation'::text, a.id::text, a."userId",
             i."trackId", t.title, i.id, i.title, a."attemptNumber",
             NULL::text, COALESCE(a."submittedAt", a."createdAt"),
             a."scorePct", a.passed, NULL::text, a.marks, to_jsonb(a.grading)
        FROM track_annotation_attempts a ${common('a')}
       WHERE a."deletedAt" IS NULL AND ${filter.replace(/\{x\}/g, 'a')}
      UNION ALL
      SELECT 'journal'::text, j.id::text, j."userId",
             i."trackId", t.title, i.id, i.title, NULL::int,
             j."promptId", COALESCE(j."submittedAt", j."createdAt"),
             NULL::numeric, NULL::boolean, NULL::text, to_jsonb(j.response), NULL::jsonb
        FROM track_journal_entries j ${common('j')}
       WHERE j."deletedAt" IS NULL AND ${filter.replace(/\{x\}/g, 'j')}`;
  }

  private mapSubmission(r: any): SubmissionDbRow {
    return {
      kind: r.kind,
      submissionId: r.submission_id,
      userId: num(r.user_id),
      trackId: r.track_id,
      courseTitle: r.course_title,
      itemId: r.item_id,
      itemTitle: r.item_title,
      attemptNumber: numOrNull(r.attempt_number),
      promptId: r.prompt_id ?? null,
      submittedAt: date(r.submitted_at),
      scorePct: numOrNull(r.score_pct),
      passed: r.passed ?? null,
      status: r.status ?? null,
      response: r.response ?? null,
      grading: r.grading ?? null,
    };
  }

  /** One learner's submissions across courses, newest first. */
  async getLearnerSubmissions(
    userId: number,
    options: { trackId?: string; limit: number },
  ): Promise<SubmissionDbRow[]> {
    const params: unknown[] = [userId];
    let filter = `{x}."userId" = $1`;
    if (options.trackId) {
      params.push(options.trackId);
      filter += ` AND i."trackId" = $${params.length}`;
    }
    params.push(options.limit);
    const rows = await this.dataSource.query(
      `${this.submissionsUnion(filter)}
       ORDER BY submitted_at DESC NULLS LAST, submission_id
       LIMIT $${params.length}`,
      params,
    );
    return rows.map((r: any) => this.mapSubmission(r));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // One course's submissions
  // ───────────────────────────────────────────────────────────────────────────

  async getCourseTitle(trackId: string): Promise<string | null> {
    const rows = await this.dataSource.query(
      `SELECT title FROM tracks WHERE id = $1 AND "deletedAt" IS NULL`,
      [trackId],
    );
    return rows[0]?.title ?? null;
  }

  private courseSubmissionFilter(
    trackId: string,
    options: {
      tenantId?: string;
      itemId?: string;
      since?: string;
      kind?: SubmissionKind;
    },
  ): { sql: string; params: unknown[]; filter: string } {
    const params: unknown[] = [trackId];
    let filter = `i."trackId" = $1 AND ${excludeTestTenantsByUser('{x}."userId"')}`;
    if (options.tenantId) {
      params.push(options.tenantId);
      filter += ` AND ${scopeToTenantByUser('{x}."userId"', `$${params.length}`)}`;
    }
    if (options.itemId) {
      params.push(options.itemId);
      filter += ` AND i.id = $${params.length}`;
    }
    if (options.since) {
      params.push(options.since);
      filter += ` AND COALESCE({x}."submittedAt", {x}."createdAt") >= $${params.length}::timestamp`;
    }
    const sql = this.submissionsUnion(filter);
    const kind = options.kind;
    if (!kind) return { sql, params, filter };
    params.push(kind);
    return {
      sql: `SELECT * FROM (${sql}) k WHERE k.kind = $${params.length}`,
      params,
      filter,
    };
  }

  async countCourseSubmissions(
    trackId: string,
    options: {
      tenantId?: string;
      itemId?: string;
      since?: string;
      kind?: SubmissionKind;
    },
  ): Promise<number> {
    const { sql, params } = this.courseSubmissionFilter(trackId, options);
    const rows = await this.dataSource.query(
      `SELECT COUNT(*)::int AS n FROM (${sql}) s`,
      params,
    );
    return num(rows[0]?.n);
  }

  async getCourseSubmissions(
    trackId: string,
    options: {
      tenantId?: string;
      itemId?: string;
      since?: string;
      kind?: SubmissionKind;
      limit: number;
      offset: number;
    },
  ): Promise<CourseSubmissionDbRow[]> {
    const { sql, params } = this.courseSubmissionFilter(trackId, options);
    params.push(options.limit, options.offset);
    const rows = await this.dataSource.query(
      `
      SELECT s.*, u.name AS learner_name, u.email AS learner_email,
             u."tenant_id" AS tenant_id
        FROM (${sql}) s
        JOIN users u ON u.id = s.user_id
       ORDER BY s.submitted_at DESC NULLS LAST, s.submission_id
       LIMIT $${params.length - 1} OFFSET $${params.length}
      `,
      params,
    );
    return rows.map((r: any) => ({
      ...this.mapSubmission(r),
      learnerName: r.learner_name,
      learnerEmail: r.learner_email,
      tenantId: r.tenant_id ?? null,
    }));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // One course item, and what learners answered on a quiz item
  // ───────────────────────────────────────────────────────────────────────────

  /** One item of a course with its content as stored, or null when it is not in that course. */
  async getCourseItem(
    trackId: string,
    itemId: string,
  ): Promise<CourseItemDbRow | null> {
    const rows = await this.dataSource.query(
      `
      SELECT i.id AS item_id, i."trackId" AS track_id, t.title AS course_title,
             i.type::text AS item_type, i.title AS item_title,
             i.description AS item_description, i."order" AS item_order,
             s.id AS section_id, s.title AS section_title, s."order" AS section_order,
             i.content AS content
        FROM track_items i
        JOIN tracks t ON t.id = i."trackId" AND t."deletedAt" IS NULL
        JOIN track_sections s ON s.id = i."trackSectionId" AND s."deletedAt" IS NULL
       WHERE i.id = $1 AND i."trackId" = $2 AND i."deletedAt" IS NULL
      `,
      [itemId, trackId],
    );
    const r = rows[0];
    if (!r) return null;
    return {
      itemId: r.item_id,
      trackId: r.track_id,
      courseTitle: r.course_title,
      itemType: r.item_type,
      itemTitle: r.item_title,
      itemDescription: r.item_description ?? null,
      itemOrder: num(r.item_order),
      sectionId: r.section_id,
      sectionTitle: r.section_title,
      sectionOrder: num(r.section_order),
      content: r.content ?? null,
    };
  }

  /**
   * One attempt per learner on a quiz item (their `first` or `latest`), newest submission first,
   * with how many attempts they made. Names and emails are not read: a person is a `userId`.
   * Fetches one row past `limit` so the caller can tell the list was cut.
   */
  async getQuizItemRespondents(
    trackId: string,
    itemId: string,
    options: {
      tenantId?: string;
      since?: string;
      attempt: 'first' | 'latest';
      limit: number;
    },
  ): Promise<QuizRespondentDbRow[]> {
    const params: unknown[] = [itemId, trackId];
    let filter = excludeTestTenantsByUser('q."userId"');
    if (options.tenantId) {
      params.push(options.tenantId);
      filter += ` AND ${scopeToTenantByUser('q."userId"', `$${params.length}`)}`;
    }
    if (options.since) {
      params.push(options.since);
      filter += ` AND COALESCE(q."submittedAt", q."createdAt") >= $${params.length}::timestamp`;
    }
    const direction = options.attempt === 'first' ? 'ASC' : 'DESC';
    params.push(options.limit + 1);
    const rows = await this.dataSource.query(
      `
      SELECT d.*
        FROM (
          SELECT DISTINCT ON (q."userId")
                 q."userId" AS user_id, q."attemptNumber" AS attempt_number,
                 COUNT(*) OVER (PARTITION BY q."userId") AS attempts,
                 COALESCE(q."submittedAt", q."createdAt") AS submitted_at,
                 q."scorePct" AS score_pct, q.passed AS passed, q.answers AS answers,
                 u."tenant_id" AS tenant_id, tn.name AS organisation
            FROM track_quiz_attempts q
            JOIN track_items i ON i.id = q."trackItemId" AND i."deletedAt" IS NULL
            JOIN users u ON u.id = q."userId"
            LEFT JOIN tenants tn ON (tn.id::text = u."tenant_id"::text
                                  OR tn.code = u."tenant_id"::text)
           WHERE q."deletedAt" IS NULL AND i.id = $1 AND i."trackId" = $2
             AND ${filter}
           ORDER BY q."userId", q."attemptNumber" ${direction}
        ) d
       ORDER BY d.submitted_at DESC NULLS LAST, d.user_id
       LIMIT $${params.length}
      `,
      params,
    );
    return rows.map((r: any) => ({
      userId: num(r.user_id),
      tenantId: r.tenant_id ?? null,
      organisation: r.organisation ?? null,
      attemptNumber: num(r.attempt_number),
      attempts: num(r.attempts),
      submittedAt: date(r.submitted_at),
      scorePct: numOrNull(r.score_pct),
      passed: r.passed ?? null,
      answers: Array.isArray(r.answers) ? r.answers : [],
    }));
  }

  // ───────────────────────────────────────────────────────────────────────────
  // Chatbot usage
  // ───────────────────────────────────────────────────────────────────────────

  /**
   * Per-chatbot counts over `[from, to]` (days), from the hourly `chatbot_daily_stats` rollup, for
   * bots with at least one chat in the window. Counts only: no message text and no contact details
   * leave this query. A bot's organisation is its creator's.
   */
  async getChatbotUsage(options: {
    from: string;
    to: string;
    tenantId?: string;
  }): Promise<ChatbotUsageDbRow[]> {
    const params: unknown[] = [options.from, options.to];
    let scope = '';
    if (options.tenantId) {
      params.push(options.tenantId);
      scope = `AND ${scopeToTenantByUser('b.created_by', `$${params.length}`)}`;
    }
    const rows = await this.dataSource.query(
      `
      SELECT b.id AS "chatbotId", b.name,
             CASE WHEN b.archived_at IS NOT NULL THEN 'archived' ELSE b.status END AS status,
             cu."tenant_id" AS "tenantId", tn.name AS organisation,
             SUM(d.conversations)::int AS conversations,
             SUM(d.people)::int AS people,
             SUM(d.answers)::int AS answers,
             SUM(d.answered_with_source)::int AS "answeredWithSource",
             SUM(d.declined)::int AS declined,
             SUM(d.wrong_decline_suspected)::int AS "wrongDeclineSuspected",
             SUM(d.handed_over)::int AS "handedOver",
             SUM(d.crisis)::int AS crisis,
             SUM(d.thumbs_up)::int AS "thumbsUp",
             SUM(d.thumbs_down)::int AS "thumbsDown",
             ROUND(
               SUM(d.reply_ms_p50::numeric * d.answers) FILTER (WHERE d.reply_ms_p50 IS NOT NULL)
               / NULLIF(SUM(d.answers) FILTER (WHERE d.reply_ms_p50 IS NOT NULL), 0)
             )::int AS "replyMsP50",
             MAX(d.reply_ms_p90)::int AS "replyMsP90Max",
             to_char(MAX(d.day) FILTER (WHERE d.conversations > 0), 'YYYY-MM-DD') AS "lastActiveDay"
        FROM chatbot_daily_stats d
        JOIN chatbots b ON b.id = d.chatbot_id
        LEFT JOIN users cu ON cu.id = b.created_by
        LEFT JOIN tenants tn ON (tn.id::text = cu."tenant_id"::text
                              OR tn.code = cu."tenant_id"::text)
       WHERE d.day BETWEEN $1::date AND $2::date
         AND ${excludeTestTenantsByUser('b.created_by')}
         ${scope}
       GROUP BY b.id, b.name, b.status, b.archived_at, cu."tenant_id", tn.name
      HAVING SUM(d.conversations) > 0
       ORDER BY SUM(d.conversations) DESC, b.name, b.id
      `,
      params,
    );
    return rows.map((r: any) => ({
      chatbotId: r.chatbotId,
      name: r.name,
      status: r.status,
      tenantId: r.tenantId ?? null,
      organisation: r.organisation ?? null,
      conversations: num(r.conversations),
      people: num(r.people),
      answers: num(r.answers),
      answeredWithSource: num(r.answeredWithSource),
      declined: num(r.declined),
      wrongDeclineSuspected: num(r.wrongDeclineSuspected),
      handedOver: num(r.handedOver),
      crisis: num(r.crisis),
      thumbsUp: num(r.thumbsUp),
      thumbsDown: num(r.thumbsDown),
      replyMsP50: numOrNull(r.replyMsP50),
      replyMsP90Max: numOrNull(r.replyMsP90Max),
      lastActiveDay: r.lastActiveDay ?? null,
    }));
  }
}
