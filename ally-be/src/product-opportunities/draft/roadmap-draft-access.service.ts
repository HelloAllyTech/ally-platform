import { Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  BuilderSessionKind,
  BuilderSessionVisibility,
} from 'src/builder/enum/builder.enum';
import { PlanSession, PlanSessionStore } from '../plan/plan-session.store';
import { normaliseOpportunityCode } from '../util/item-release.util';

/**
 * Finding a saved draft and changing its author. Dictation and hand-overs still need this now that
 * the draft pages are closed, so it stands apart from `RoadmapDraftService`.
 */
@Injectable()
export class RoadmapDraftAccessService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly store: PlanSessionStore,
  ) {}

  /** The caller's own unsubmitted draft by code, or 404. Exported for dictation. */
  async ownDraft(userId: number, code: string): Promise<PlanSession> {
    const key = normaliseOpportunityCode(code ?? '') ?? '';
    if (!key) throw new NotFoundException('Draft not found');
    const row = (await this.store.repository
      .createQueryBuilder('s')
      .addSelect('s.plan')
      .where('s.kind = :kind', { kind: BuilderSessionKind.PLAN })
      .andWhere(`s.plan->>'code' = :code`, { code: key })
      .getOne()) as PlanSession | null;
    if (
      !row ||
      row.createdBy !== userId ||
      row.visibility !== BuilderSessionVisibility.PRIVATE
    ) {
      throw new NotFoundException('Draft not found');
    }
    return { ...row, plan: row.plan ?? {} } as PlanSession;
  }

  /** Any draft by code, whoever wrote it (drafts are shared), or 404. */
  async readableDraft(code: string): Promise<PlanSession> {
    const key = normaliseOpportunityCode(code ?? '') ?? '';
    if (!key) throw new NotFoundException('Draft not found');
    const row = (await this.store.repository
      .createQueryBuilder('s')
      .addSelect('s.plan')
      .where('s.kind = :kind', { kind: BuilderSessionKind.PLAN })
      .andWhere(`s.plan->>'code' = :code`, { code: key })
      .getOne()) as PlanSession | null;
    if (!row || row.visibility !== BuilderSessionVisibility.PRIVATE) {
      throw new NotFoundException('Draft not found');
    }
    return { ...row, plan: row.plan ?? {} } as PlanSession;
  }

  /**
   * Make `toUserId` the draft's author: an accepted hand-over or claim (`RoadmapTransferService`).
   * One person works on a draft at a time, its author; the previous one keeps reading it.
   * Compare-and-set on the author, so a draft whose author changed meanwhile is left alone (false).
   * Each change of hands is kept in `authorClaims`. The caller checks it is still a draft.
   */
  async transferAuthor(
    sessionId: string,
    fromUserId: number,
    toUserId: number,
  ): Promise<boolean> {
    const at = new Date().toISOString();
    const result = await this.dataSource.query(
      `UPDATE "builder_sessions"
          SET "createdBy" = $2, "updatedBy" = $2, "updatedAt" = now()
        WHERE id = $1 AND "createdBy" = $3
        RETURNING id`,
      [sessionId, toUserId, fromUserId],
    );
    const rows = Array.isArray(result?.[0]) ? result[0] : result;
    if (!rows?.length) return false;
    const draft = await this.store.get(sessionId);
    await this.store.patchPlan(sessionId, {
      authorClaims: [
        ...(draft.plan?.authorClaims ?? []),
        { fromUserId, toUserId, at },
      ],
      lastActiveAt: at,
    });
    return true;
  }
}
