import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ScenarioSessionEventStatus } from 'src/learn/enum/scenario-session-status.enum';
import { ActorEvaluationStatus } from 'src/learn/service/scenario-session-evaluation.service';
import { countableSessionPredicate } from 'src/analytics/util/session-eligibility.util';
import { TrackItemType } from '../type/track.type';

/** One evaluated ROLEPLAY attempt in a single learner's single course. */
export interface RoleplayFeedbackRow {
  trackItemId: string;
  trackItemTitle: string | null;
  scenarioSessionId: string;
  /**
   * The learner's roleplay score for THIS attempt — `scenario_sessions.score`,
   * the platform's one learner-facing roleplay number: the -100..100 meter the
   * learner watched during the session, the value `meetsMinimumScore` gates
   * item completion on, the `score` column in super-admin Roleplay Logs, and
   * the per-item `score` on Track Overview.
   *
   * Deliberately NOT `scenario_session_details.compositeScore`, which this
   * dashboard used to report. That is the actor-evaluation composite —
   * round(mean(applicable metrics)) from the LLM judge over the globally
   * configured agent test cases, on its own 0..100 scale — and it feeds
   * super-admin Roleplay Logs' evaluation panel and the analytics quality
   * surfaces. Reading it here made the same finished roleplay carry two
   * different "scores" for the same learner across two views of the same
   * course, and the one the course progress dashboard showed was not the one
   * that decided whether the item completed.
   */
  sessionScore: number | null;
  occurredAt: string | null;
  skillCoverage: { category: string; percentage: number }[] | null;
  evaluationMarkdown: string | null;
  /**
   * A Roleplay Lab call: scored by the Lab, never by the judges, so it brings
   * a score but no skillCoverage or evaluationMarkdown.
   */
  isLabRoleplay?: boolean;
  /**
   * A Lab call's skill levels, with the names the Lab's report gave them.
   * Null where the course item hides results from the learner.
   */
  labSkills?: LabSkillLevel[] | null;
}

export interface LabSkillLevel {
  skill: string;
  name: string | null;
  level: number;
  levelName: string | null;
}

/**
 * Reads the roleplay side of one learner's progress through one course:
 * every completed, evaluated ROLEPLAY attempt, oldest first, with whatever
 * skillCoverage payload its evaluation left behind.
 *
 * Raw SQL over tables by name, following SkillGrowthAnalyticsRepository's
 * convention — this is a cross-table read composition (track_item_progress /
 * scenario_sessions / scenario_session_details), not a track_* table's own
 * CRUD, so it does not belong on an entity Repository<T>.
 */
@Injectable()
export class TrackProgressDashboardRepository {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Scoped by `trackEnrollmentId` alone — that already uniquely identifies
   * (learner, track), so no separate userId/tenantId predicate is needed.
   * Deliberately does NOT apply excludeTestTenants/scopeToTenant: those guard
   * cross-tenant super-admin analytics, not a learner reading their own data.
   *
   * Returns EVERY completed+evaluated attempt, not just an item's current
   * one — a learner who retried a roleplay item has demonstrated something on
   * every attempt, and "consolidated feedback ... until current completion"
   * means everything done so far in the course, not just current per-item
   * state (which Track Overview already shows via TrackItemProgress.score).
   */
  async getRoleplayFeedback(
    trackEnrollmentId: string,
  ): Promise<RoleplayFeedbackRow[]> {
    const rows = await this.dataSource.query(
      `
      SELECT
        tip."trackItemId"                       AS "trackItemId",
        ti.title                                  AS "trackItemTitle",
        s.id                                       AS "scenarioSessionId",
        s."score"                                 AS "sessionScore",
        d.summary->'feedback'->'skillCoverage'    AS "skillCoverage",
        d."evaluationMarkdown"                    AS "evaluationMarkdown",
        COALESCE(s."startedAt", s."createdAt")     AS "occurredAt"
      FROM track_item_progress tip
      JOIN track_items ti ON ti.id = tip."trackItemId"
      JOIN scenario_sessions s ON s."trackItemProgressId" = tip.id
      JOIN scenario_session_details d ON d."scenarioSessionId" = s.id
      WHERE tip."trackEnrollmentId" = $1
        AND ti.type = $2
        AND s."eventStatus" = $3
        AND d."evaluationStatus" = $4
        -- Still an "was this attempt judged at all?" predicate, not the score
        -- source: the skillCoverage/markdown feedback this dashboard
        -- consolidates only exists for a judged session. The score it reports
        -- comes from the session row above.
        AND d."compositeScore" IS NOT NULL
        AND ${countableSessionPredicate('s')}
      ORDER BY "occurredAt" ASC
      `,
      [
        trackEnrollmentId,
        TrackItemType.ROLEPLAY,
        ScenarioSessionEventStatus.COMPLETED,
        ActorEvaluationStatus.COMPLETED,
      ],
    );

    const typed = rows as Record<string, unknown>[];
    return typed.map((r) => ({
      trackItemId: String(r.trackItemId),
      trackItemTitle: (r.trackItemTitle as string | null) ?? null,
      scenarioSessionId: String(r.scenarioSessionId),
      sessionScore: this.num(r.sessionScore),
      occurredAt: this.iso(r.occurredAt),
      skillCoverage: this.parseSkillCoverage(r.skillCoverage),
      evaluationMarkdown: (r.evaluationMarkdown as string | null) ?? null,
    }));
  }

  /**
   * The learner's finished Roleplay Lab calls in this course. The judges never
   * see a Lab call (it writes no messages), so getRoleplayFeedback cannot find
   * one; without this the course's own roleplay would be missing from its
   * progress page. The score is left out where the item's assessment hides
   * results from the learner, as the Lab results screen does.
   */
  async getLabRoleplayFeedback(
    trackEnrollmentId: string,
  ): Promise<RoleplayFeedbackRow[]> {
    // A course assessment whose trainer withheld results shows the learner no
    // score and no levels.
    const hidden = `COALESCE((ti."completionCriteria"->>'assessmentMode')::boolean, false)
           AND ti."completionCriteria"->>'showResultsToLearner' = 'false'`;
    const rows = await this.dataSource.query(
      `
      SELECT
        tip."trackItemId"                       AS "trackItemId",
        ti.title                                  AS "trackItemTitle",
        s.id                                       AS "scenarioSessionId",
        CASE WHEN ${hidden} THEN NULL ELSE s."score" END
                                                   AS "sessionScore",
        COALESCE(s."startedAt", s."createdAt")     AS "occurredAt",
        CASE WHEN ${hidden} THEN NULL
             ELSE s."metadata"->'labResult'->'levels'
        END                                        AS "labLevels",
        CASE WHEN ${hidden} THEN NULL ELSE r.report->'focus' END
                                                   AS "labFocus"
      FROM track_item_progress tip
      JOIN track_items ti ON ti.id = tip."trackItemId"
      JOIN scenario_sessions s ON s."trackItemProgressId" = tip.id
      -- The run the session was scored from, for the skills' names.
      LEFT JOIN roleplay_lab_runs r
        ON r.id::text = s."metadata"->'labResult'->>'runId'
       AND r.tenant_id::text = s.tenant_id
      WHERE tip."trackEnrollmentId" = $1
        AND ti.type = $2
        AND s."eventStatus" = $3
        AND s."metadata" ? 'labResult'
        AND ${countableSessionPredicate('s')}
      ORDER BY "occurredAt" ASC
      `,
      [
        trackEnrollmentId,
        TrackItemType.ROLEPLAY,
        ScenarioSessionEventStatus.COMPLETED,
      ],
    );

    return (rows as Record<string, unknown>[]).map((r) => ({
      trackItemId: String(r.trackItemId),
      trackItemTitle: (r.trackItemTitle as string | null) ?? null,
      scenarioSessionId: String(r.scenarioSessionId),
      sessionScore: this.num(r.sessionScore),
      occurredAt: this.iso(r.occurredAt),
      skillCoverage: null,
      evaluationMarkdown: null,
      isLabRoleplay: true,
      labSkills: this.parseLabSkills(r.labLevels, r.labFocus),
    }));
  }

  /**
   * The session's stored levels are the ones its score came from; the run's
   * report only lends the names. Anything that is not a skill code with a
   * whole level 1–4 is dropped rather than guessed at.
   */
  private parseLabSkills(
    levels: unknown,
    focus: unknown,
  ): LabSkillLevel[] | null {
    if (!Array.isArray(levels)) return null;
    const names = new Map<
      string,
      { name: string | null; levelName: string | null }
    >();
    for (const f of Array.isArray(focus) ? focus : []) {
      if (typeof f !== 'object' || f === null) continue;
      const e = f as Record<string, unknown>;
      if (typeof e.skill !== 'string') continue;
      names.set(e.skill, {
        name: typeof e.name === 'string' && e.name.trim() ? e.name : null,
        levelName: typeof e.levelName === 'string' ? e.levelName : null,
      });
    }
    const skills = levels
      .map((l): LabSkillLevel | null => {
        if (typeof l !== 'object' || l === null) return null;
        const e = l as Record<string, unknown>;
        const level = e.level;
        if (
          typeof e.skill !== 'string' ||
          !e.skill ||
          typeof level !== 'number' ||
          !Number.isInteger(level) ||
          level < 1 ||
          level > 4
        )
          return null;
        const named = names.get(e.skill);
        return {
          skill: e.skill,
          name: named?.name ?? null,
          level,
          levelName: named?.levelName ?? null,
        };
      })
      .filter((e): e is LabSkillLevel => e !== null);
    return skills.length ? skills : null;
  }

  /**
   * skillCoverage survives as data, not as trust: entries are whatever
   * ally-ai wrote (two label generations exist across the platform's
   * history), so anything that is not a {category, percentage} pair is
   * dropped rather than guessed at. (Skill growth used to carry a copy of
   * this parser; it now reads the helping-skills cuts instead.)
   */
  private parseSkillCoverage(
    value: unknown,
  ): { category: string; percentage: number }[] | null {
    if (!Array.isArray(value)) return null;
    const entries = value
      .map((e) => {
        if (typeof e !== 'object' || e === null) return null;
        const category = (e as Record<string, unknown>).category;
        const percentage = this.num((e as Record<string, unknown>).percentage);
        if (typeof category !== 'string' || percentage === null) return null;
        return { category, percentage };
      })
      .filter((e): e is { category: string; percentage: number } => e !== null);
    return entries.length ? entries : null;
  }

  /** pg timestamps arrive as Date or string depending on driver mood. */
  private iso(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    if (value instanceof Date) return value.toISOString();
    const parsed = new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  }

  /** pg hands numerics back as strings; NULL must survive as null, not 0. */
  private num(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    const parsed = Number(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
}
