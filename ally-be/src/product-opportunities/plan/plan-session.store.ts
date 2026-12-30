import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { BuilderSession } from 'src/builder/entity/builder-session.entity';
import { BuilderSessionKind } from 'src/builder/enum/builder.enum';
import { BuilderSessionRepository } from 'src/builder/repository/builder-session.repository';
import type { PlanRecord } from 'src/product-planning/type/plan-record.type';

/** A plan session with its `plan` record loaded (the column is `select: false`). */
export type PlanSession = BuilderSession & { plan: PlanRecord };

/**
 * What an idea's linked Builder interview (`kind = 'build'`) reads as to the plan flow (US-21).
 * In memory only, never written: the idea it belongs to (`opportunityId`), and — once the idea
 * is past review — a started plan, because the read model already shows such an idea as being
 * planned. Anything the plan flow later writes (claims, the success measure, a closed stamp)
 * is stored on the row as for any plan, and wins over these defaults.
 */
export function adaptLinkedInterview(
  session: PlanSession,
  idea: { id: string; reviewState: string | null } | null,
): PlanSession {
  const record = session.plan ?? {};
  const pastReview = !!idea && idea.reviewState !== 'pending';
  return {
    ...session,
    plan: {
      ...(idea ? { opportunityId: idea.id } : {}),
      ...(pastReview ? { planningStarted: true } : {}),
      ...record,
    },
  };
}

/**
 * Reads and writes plan sessions: Builder session rows with `kind = 'plan'`.
 *
 * Every read here is by id and returns rows regardless of visibility; callers
 * decide who may see them through PlanAccessService. Lists are scoped in their
 * own WHERE (the author, or shared plans only) — see the visibility reader
 * list in builder-session-visibility.spec.ts.
 */
@Injectable()
export class PlanSessionStore {
  constructor(
    private readonly sessions: BuilderSessionRepository,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * A plan session by id: `kind = 'plan'`, or a Builder interview
   * (`kind = 'build'`) that an idea links to (`roadmap_opportunities.builderSessionId`).
   *
   * US-21: ideas planned before plan sessions existed (and any idea opened in Builder from the
   * old board) link to a Builder interview. Every idea-scoped plan read — Run reviews, the
   * checks, the success measure, the brief and build mode, the stage facts — finds it here, so
   * those ideas plan and finish like new ones. A build session no idea links to is still not a
   * plan. See {@link adaptLinkedInterview} for what such a row reads as.
   */
  async find(sessionId: string): Promise<PlanSession | null> {
    const row = await this.sessions
      .createQueryBuilder('s')
      .addSelect('s.plan')
      .where('s.id = :sessionId', { sessionId })
      .andWhere(
        `(s.kind = :plan OR (s.kind = :build AND EXISTS (
            SELECT 1 FROM "roadmap_opportunities" o
             WHERE o."builderSessionId" = s.id AND o."deletedAt" IS NULL)))`,
        { plan: BuilderSessionKind.PLAN, build: BuilderSessionKind.BUILD },
      )
      .getOne();
    if (!row) return null;
    const session = { ...row, plan: row.plan ?? {} } as PlanSession;
    if (row.kind !== BuilderSessionKind.BUILD) return session;
    const linked: { id: string; reviewState: string | null }[] =
      await this.dataSource.query(
        `SELECT id, "reviewState" FROM "roadmap_opportunities"
          WHERE "builderSessionId" = $1 AND "deletedAt" IS NULL
          ORDER BY "createdAt" ASC LIMIT 1`,
        [sessionId],
      );
    return adaptLinkedInterview(session, linked?.[0] ?? null);
  }

  /**
   * The session an idea links to (`roadmap_opportunities.builderSessionId`),
   * whichever kind it is. Same as {@link find} now that `find` reads an idea's
   * linked Builder interview too; kept for its callers.
   */
  async findLinked(sessionId: string): Promise<PlanSession | null> {
    return this.find(sessionId);
  }

  async get(sessionId: string): Promise<PlanSession> {
    const plan = await this.find(sessionId);
    if (!plan) throw new NotFoundException('Plan not found');
    return plan;
  }

  /**
   * Shallow-merge `patch` into the plan record in one statement. Atomic per
   * call, so two writers patching different keys never lose each other's
   * write (a read-modify-write of the whole record would).
   */
  async patchPlan(
    sessionId: string,
    patch: Partial<PlanRecord>,
  ): Promise<void> {
    await this.dataSource.query(
      `UPDATE "builder_sessions"
          SET "plan" = COALESCE("plan", '{}'::jsonb) || $2::jsonb,
              "updatedAt" = now()
        WHERE id = $1`,
      [sessionId, JSON.stringify(patch)],
    );
  }

  update(
    sessionId: string,
    columns: Partial<
      Pick<
        BuilderSession,
        | 'visibility'
        | 'leadUserId'
        | 'title'
        | 'archivedAt'
        | 'planStage'
        | 'planStageAt'
        | 'updatedBy'
      >
    >,
  ) {
    return this.sessions.update({ id: sessionId }, columns);
  }

  /** The repository, for the conditional updates the lead workflow needs. */
  get repository(): BuilderSessionRepository {
    return this.sessions;
  }
}
