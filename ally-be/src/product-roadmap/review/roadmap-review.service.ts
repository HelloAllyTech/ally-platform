import { normaliseOpportunityCode } from '../util/item-release.util';
import { displayIdeaCode } from '../util/item-release.util';
import { planAuthorId } from 'src/product-planning/util/plan-author.util';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  OnModuleDestroy,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { BuilderSessionService } from 'src/builder/service/builder-session.service';
import {
  BuilderSessionKind,
  BuilderSessionVisibility,
} from 'src/builder/enum/builder.enum';
import { DataSource, EntityManager } from 'typeorm';
import { AppConfigService } from 'src/config/config.service';
import {
  PlanEventKind,
  PlanStage,
  RoadmapNotificationKind,
} from 'src/product-planning/enum/product-planning.enum';
import { PlanEventService } from 'src/product-planning/service/plan-event.service';
import { PlanSettingsService } from 'src/product-planning/service/plan-settings.service';
import { RoadmapInboxService } from 'src/product-planning/service/roadmap-inbox.service';
import { RoadmapIdeaNoticeService } from 'src/product-planning/service/roadmap-idea-notice.service';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import { roleAtLeast } from 'src/product-planning/util/roadmap-role.util';
import { RoadmapNotificationService } from '../service/roadmap-notification.service';
import { PlanSession, PlanSessionStore } from '../plan/plan-session.store';
import { PlanStageService } from '../plan/plan-stage.service';
import { PlanCloseReadinessService } from '../plan/plan-close-readiness.service';
import { PlanTurnService } from '../plan/plan-turn.service';
import { PlanHandoffService } from '../plan/plan-handoff.service';
import {
  HeldDecisionNotice,
  RoadmapHeldNoticeService,
} from './roadmap-held-notice.service';
import { RoadmapItemLookupService } from '../item/roadmap-item-lookup.service';
import { RoadmapItemReadService } from '../item/roadmap-item-read.service';
import type {
  ItemDetail,
  ItemRow,
  PersonRef,
} from '../item/roadmap-item.types';
import {
  RoadmapDraftService,
  SimilarIdea,
} from '../draft/roadmap-draft.service';
import { REVIEW_REASON_MAX } from '../draft/roadmap-draft.dto';
import { firstLine } from '../draft/roadmap-draft.util';
import {
  readReviewUndo,
  REVIEW_NOTICE_DELAY_MS,
  REVIEW_UNDO_TTL_MS,
  ReviewUndoItem,
  reviewUndoKey,
  scoreLeadCandidates,
  ScoredLeadCandidate,
  signReviewUndo,
} from './roadmap-review.util';

export type ReviewDecision = 'accept' | 'decline' | 'reopen';

export interface ReviewRequest {
  code: string;
  decision: ReviewDecision;
  leadUserId?: number;
  reason?: string;
}

/** A review checked and ready to write: everything the transaction needs. */
interface PlannedReview {
  request: ReviewRequest;
  item: ItemDetail;
  id: string;
  code: string;
  sessionId: string | null;
  authorId: number;
  reason: string | null;
  undo: ReviewUndoItem;
  /** Decline (US-18): whether it stopped someone's work — a builder assigned, or a run. */
  stopped?: { builder: number | null; run: boolean };
}

const coded = (status: HttpStatus, code: string, message: string, extra = {}) =>
  new HttpException({ statusCode: status, code, message, ...extra }, status);

/**
 * The Owner's review and the lead (plans/roadmap-builder-merge D10, D11,
 * §2.1a, §4.6, §4.11, §5.7a/b): accept, decline with a reason only the author
 * sees, reopen, bulk review in one transaction with one undo token, pick or
 * change the lead (only once the Owner has planned the idea and closed the
 * plan, never from a review call), the lead handing an idea back, and the
 * deterministic suggested lead.
 *
 * Capabilities come from the read model's `can`, so the server refuses
 * exactly what the idea page hides. Every route reaching here has already
 * answered 404 while `roadmap_v2` is off.
 */
@Injectable()
export class RoadmapReviewService implements OnModuleDestroy {
  private readonly logger = LoggerService.getInstance(
    RoadmapReviewService.name,
  );

  /** In-process fallback: notices waiting out the undo window, by item id (no held-notice service). */
  private readonly noticeTimers = new Map<string, NodeJS.Timeout>();

  constructor(
    private readonly dataSource: DataSource,
    private readonly config: AppConfigService,
    private readonly settings: PlanSettingsService,
    private readonly roles: RoadmapRoleService,
    private readonly lookup: RoadmapItemLookupService,
    private readonly reader: RoadmapItemReadService,
    private readonly drafts: RoadmapDraftService,
    private readonly store: PlanSessionStore,
    private readonly stage: PlanStageService,
    private readonly events: PlanEventService,
    private readonly inbox: RoadmapInboxService,
    private readonly broadcast: RoadmapNotificationService,
    private readonly builderSessions: BuilderSessionService,
    private readonly ideaNotices: RoadmapIdeaNoticeService,
    /** Start planning's opening turn (audit rec 1). Optional so fixtures without it still build. */
    @Optional() private readonly planTurns?: PlanTurnService,
    /** Close plan's one definition of ready (audit rec 2). Optional, like the turns. */
    @Optional() private readonly closeReadiness?: PlanCloseReadinessService,
    /** Start planning's dated hand-off (audit rec. 5). Optional so older fixtures still build. */
    @Optional() private readonly planHandoff?: PlanHandoffService,
    /**
     * Review notices held durably through the undo window (S2-13). Optional so older fixtures
     * still build: without it the notice waits on an in-process timer, as it used to.
     */
    @Optional() private readonly heldNotices?: RoadmapHeldNoticeService,
  ) {}

  // ── Review ─────────────────────────────────────────────────────────────────

  async review(
    userId: number,
    request: ReviewRequest,
  ): Promise<{ item: ItemDetail; undoToken: string }> {
    const planned = await this.plan(userId, request);
    const undoToken = await this.write(userId, [planned]);
    return { item: await this.reader.detail(userId, planned.code), undoToken };
  }

  /** Bulk triage (§4.11): all or nothing, one undo token. */
  async reviewBatch(
    userId: number,
    requests: ReviewRequest[],
  ): Promise<{ items: ItemRow[]; undoToken: string }> {
    // IDEA-0388 and OPP-0388 are one idea (US-04): compare in stored form.
    const codes = requests.map(
      (r) => normaliseOpportunityCode(r.code) ?? r.code.trim().toUpperCase(),
    );
    if (new Set(codes).size !== codes.length) {
      throw new UnprocessableEntityException(
        'An idea appears twice in this batch.',
      );
    }
    const planned: PlannedReview[] = [];
    const failures: { code: string; message: string }[] = [];
    for (const request of requests) {
      try {
        planned.push(await this.plan(userId, request));
      } catch (error) {
        failures.push({
          code: request.code,
          message: (error as Error)?.message ?? 'Refused',
        });
      }
    }
    if (failures.length) {
      throw coded(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'batch_rejected',
        'Nothing was changed: some ideas in the batch could not be reviewed.',
        { failures },
      );
    }
    const undoToken = await this.write(userId, planned);
    return {
      items: await this.reader.rowsFor(
        userId,
        planned.map((p) => p.id),
      ),
      undoToken,
    };
  }

  /** Undo one review or one batch, inside its window, if nothing moved since. */
  async undo(userId: number, token: string): Promise<{ items: ItemRow[] }> {
    const read = readReviewUndo(token, this.undoKey());
    if (!read.ok) {
      throw read.reason === 'expired'
        ? coded(HttpStatus.GONE, 'undo_expired', 'Too late to undo that.')
        : new UnprocessableEntityException('That undo is not valid.');
    }
    const { payload } = read;
    if (payload.u !== userId) {
      throw new ForbiddenException('Only the Owner who reviewed can undo it.');
    }
    await this.assertOwner(userId);

    // An undone decision tells nobody anything: drop its held notices. Every decision notice
    // waits at least the undo window (REVIEW_NOTICE_DELAY_MS), so none has gone out yet.
    for (const item of payload.items) this.cancelDecisionNotice(item.id);

    await this.dataSource.transaction(async (manager) => {
      const conflicts: string[] = [];
      for (const item of payload.items) {
        const [opp] = await manager.query(
          `SELECT "reviewState" FROM "roadmap_opportunities"
            WHERE id = $1 AND "deletedAt" IS NULL FOR UPDATE`,
          [item.id],
        );
        const [session] = item.sessionId
          ? await manager.query(
              `SELECT "leadUserId", "plan"->>'planningStarted' AS "planningStarted"
                 FROM "builder_sessions" WHERE id = $1 FOR UPDATE`,
              [item.sessionId],
            )
          : [null];
        const lead =
          session?.leadUserId == null ? null : Number(session.leadUserId);
        // Only what the decision changed (US-15): the review state, and the builder when it
        // moved. Planning matters only to undoing an accept, and only if it started since:
        // a decline of an idea being planned undoes cleanly.
        const planningMoved =
          item.next.reviewState === 'accepted' &&
          (session?.planningStarted === 'true') !==
            (item.prev.planningStarted === true);
        if (
          !opp ||
          (opp.reviewState ?? null) !== item.next.reviewState ||
          (item.sessionId && lead !== item.next.leadUserId) ||
          planningMoved
        ) {
          conflicts.push(item.code);
        }
      }
      if (conflicts.length) {
        throw coded(
          HttpStatus.CONFLICT,
          'undo_conflict',
          'Something changed since, so it cannot be undone.',
          { codes: conflicts },
        );
      }
      for (const item of payload.items) {
        await manager.query(
          `UPDATE "roadmap_opportunities"
              SET "reviewState" = $2, "reviewedBy" = $3, "reviewedAt" = $4,
                  "declineReason" = $5, "updatedBy" = $6, "updatedAt" = now()
            WHERE id = $1`,
          [
            item.id,
            item.prev.reviewState,
            item.prev.reviewedBy,
            item.prev.reviewedAt,
            item.prev.declineReason,
            userId,
          ],
        );
        if (item.sessionId && item.prev.leadUserId !== item.next.leadUserId) {
          await manager.query(
            `UPDATE "builder_sessions" SET "leadUserId" = $2, "updatedBy" = $3 WHERE id = $1`,
            [item.sessionId, item.prev.leadUserId, userId],
          );
        }
      }
    });

    for (const item of payload.items) {
      // Against the idea too (US-19), so an idea with no session keeps its history.
      await this.events.record({
        sessionId: item.sessionId,
        opportunityId: item.id,
        kind: PlanEventKind.REVIEWED,
        actorUserId: userId,
        detail: { decision: 'undo', to: item.prev.reviewState },
      });
      if (item.sessionId) await this.stage.sync(item.sessionId, userId);
      this.broadcast.emit({
        kind: 'ITEM_CHANGED',
        actorId: userId,
        code: item.code,
        fields: ['reviewState', 'lead'],
      });
    }
    return {
      items: await this.reader.rowsFor(
        userId,
        payload.items.map((i) => i.id),
      ),
    };
  }

  // ── The lead ───────────────────────────────────────────────────────────────

  /** Pick or change the lead (Owner), or hand the idea back (the lead). */
  async lead(
    userId: number,
    code: string,
    input: {
      action: 'assign' | 'handBack';
      leadUserId?: number;
      note?: string;
    },
  ): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    const ref = await this.lookup.get(code);
    // Picking a lead on an idea filed outside the guided interview (quick add,
    // an older idea) has no plan session yet: make one rather than refuse.
    // Handing back needs a lead, so it never creates one.
    const session =
      input.action === 'assign' && item.can.pickLead
        ? await this.ensurePlanSession(userId, ref)
        : await this.planSession(ref.builderSessionId);

    if (input.action === 'assign') {
      if (!item.can.pickLead) {
        throw new ForbiddenException(
          (await this.roles.roleOf(userId)) === 'owner'
            ? item.shownStage === 'shipped' || !item.can.decline
              ? 'This idea is released or closed; it takes no builder.'
              : 'Close the plan before assigning a builder.'
            : 'Only an Owner assigns the builder.',
        );
      }
      const to = Number(input.leadUserId);
      await this.assertCanLead(to);
      const from =
        session.leadUserId == null ? null : Number(session.leadUserId);
      if (from !== to) {
        await this.store.update(session.id, {
          leadUserId: to,
          updatedBy: userId,
        });
        await this.store.patchPlan(session.id, { nudgedAt: null });
        // US-29: a new builder starts clean. The old one's build mode, brief and running
        // Builder agent run go, and they are told.
        if (from !== null) {
          await this.clearBuildState(userId, ref, session.id, from, to);
        }
        await this.afterLeadAssigned(
          userId,
          ref.id,
          ref.code,
          session.id,
          from,
          to,
        );
      }
      return this.reader.detail(userId, code);
    }

    // Hand back (D11): the builder's own call. US-29: an Owner can also remove the builder,
    // any time before Released (`can.unassignLead`).
    const previous =
      session.leadUserId == null ? null : Number(session.leadUserId);
    const byOwner = previous !== userId;
    if (byOwner && !item.can.unassignLead) {
      throw new ForbiddenException(
        previous === null
          ? 'Nobody is assigned to build this idea.'
          : 'Only the assigned builder or an Owner can take the builder off this idea.',
      );
    }
    if (item.shownStage === 'shipped' || item.shownStage === 'closed') {
      throw new ConflictException(
        'This idea is finished; there is nothing to hand back.',
      );
    }
    const note = (input.note ?? '').trim().slice(0, 500) || null;
    await this.store.update(session.id, {
      leadUserId: null,
      updatedBy: userId,
    });
    if (previous !== null) {
      await this.clearBuildState(userId, ref, session.id, previous, null);
    }
    if (byOwner) {
      await this.events.record({
        sessionId: session.id,
        kind: PlanEventKind.LEAD_ASSIGNED,
        actorUserId: userId,
        detail: { from: previous, to: null },
      });
      await this.stage.sync(session.id, userId);
      this.broadcast.emit({
        kind: 'ITEM_CHANGED',
        actorId: userId,
        code: ref.code,
        fields: ['lead'],
      });
      return this.reader.detail(userId, code);
    }
    await this.store.patchPlan(session.id, {
      handBackNote: note,
      nudgedAt: null,
    });
    await this.events.record({
      sessionId: session.id,
      kind: PlanEventKind.LEAD_HANDED_BACK,
      actorUserId: userId,
      detail: note ? { note } : null,
    });
    await this.stage.sync(session.id, userId);
    await this.inbox.deliver({
      kind: RoadmapNotificationKind.HANDED_BACK,
      itemId: ref.id,
      sessionId: session.id,
      actorUserId: userId,
      payload: { code: ref.code, byUserId: userId, ...(note ? { note } : {}) },
    });
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['lead'],
    });
    return this.reader.detail(userId, code);
  }

  /**
   * Start planning: an Owner — or the idea's author, with the Idea role —
   * expands the idea into a plan, in its one session (lifecycle 2026-11-18).
   * Whoever starts holds the interview: it has one holder at a time (`claimPlan`).
   * Nobody is assigned to build it by doing so: the plan is closed by an Owner,
   * who then assigns a builder. An Owner starting to plan an idea still waiting
   * for review accepts it; an author doing so does not, because review stays the
   * Owner's call. Idempotent.
   */
  async startPlanning(userId: number, code: string): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    const ref = await this.lookup.get(code);
    const refusal = () =>
      item.planHolder && item.planHolder.id !== userId
        ? new ConflictException(
            `${item.planHolder.name} is already planning this idea.`,
          )
        : new ForbiddenException(
            item.shownStage === 'submitted' || item.shownStage === 'accepted'
              ? "Only an Owner, or the idea's author, expands an idea into a plan."
              : 'This idea is past planning.',
          );
    if (!ref.builderSessionId && !item.can.startPlanning) throw refusal();
    const session = await this.ensurePlanSession(userId, ref);
    if (session.plan?.planningStarted === true) {
      // US-13: an author started planning while the idea still awaited review. The Owner's Start
      // planning accepts it, so it can be finished and take a builder.
      if (item.can.startPlanning && item.shownStage === 'submitted') {
        return this.acceptStartedPlan(userId, ref, session.id);
      }
      // Never a silent no-op: the caller would report success when nothing changed.
      throw coded(
        HttpStatus.CONFLICT,
        'planning_already_started',
        `Planning has already started on ${displayIdeaCode(ref.code)}.`,
      );
    }
    if (!item.can.startPlanning) throw refusal();

    const asOwner = (await this.roles.roleOf(userId)) === 'owner';
    // The holder is written first, atomically: two people pressing Start at once get one winner.
    if (
      !(await this.claimPlan(session.id, userId, asOwner ? 'owner' : 'author'))
    ) {
      throw refusal();
    }

    if (item.shownStage === 'submitted' && asOwner) {
      // Expanding it into a plan is the Owner taking it on: it is accepted.
      const accepted = await this.dataSource.query(
        `UPDATE "roadmap_opportunities"
            SET "reviewState" = 'accepted', "reviewedBy" = $2, "reviewedAt" = now(),
                "updatedBy" = $2, "updatedAt" = now()
          WHERE id = $1 AND "reviewState" = 'pending'
          RETURNING id`,
        [ref.id, userId],
      );
      const rows = Array.isArray(accepted?.[0]) ? accepted[0] : accepted;
      if (rows?.length) {
        this.cancelDecisionNotice(ref.id);
        await this.events.record({
          sessionId: session.id,
          opportunityId: ref.id,
          kind: PlanEventKind.REVIEWED,
          actorUserId: userId,
          detail: { decision: 'accept', via: 'start_planning' },
        });
      }
    }
    await this.store.patchPlan(session.id, {
      planningStarted: true,
      planningStartedAt: new Date().toISOString(),
      planningStartedBy: userId,
    });
    await this.attachStartHandoff(userId, ref.code, session.id);
    await this.events.record({
      sessionId: session.id,
      kind: PlanEventKind.PLANNING_STARTED,
      actorUserId: userId,
      detail: { as: asOwner ? 'owner' : 'author' },
    });
    await this.stage.sync(session.id, userId);
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['stage'],
    });
    // The author starting their own idea's interview is not an acceptance: nothing to announce.
    if (asOwner) {
      await this.ideaNotices
        .planningStarted({
          actorUserId: userId,
          itemId: ref.id,
          code: ref.code,
          sessionId: session.id,
          acceptedNow: item.shownStage === 'submitted',
        })
        .catch((e) =>
          this.logger.warn(`Start planning notice failed: ${String(e)}`),
        );
    }
    // Last: the situation brief is waiting by the time the Owner looks. Fire
    // and forget, so a busy lock or a model failure never fails Start planning.
    this.planTurns?.queueOpeningTurn(session.id, userId, ref.code, item.title);
    return this.reader.detail(userId, code);
  }

  /**
   * US-13: an Owner takes on an idea whose planning already started while it awaited review.
   * It is accepted; whoever holds the interview keeps it, and a free one becomes the Owner's.
   * Nothing about the plan itself changes.
   */
  private async acceptStartedPlan(
    userId: number,
    ref: { id: string; code: string },
    sessionId: string,
  ): Promise<ItemDetail> {
    const accepted = await this.dataSource.query(
      `UPDATE "roadmap_opportunities"
          SET "reviewState" = 'accepted', "reviewedBy" = $2, "reviewedAt" = now(),
              "updatedBy" = $2, "updatedAt" = now()
        WHERE id = $1 AND "reviewState" = 'pending'
        RETURNING id`,
      [ref.id, userId],
    );
    const rows = Array.isArray(accepted?.[0]) ? accepted[0] : accepted;
    if (!rows?.length) {
      throw new ConflictException(
        `${displayIdeaCode(ref.code)} was reviewed by someone else a moment ago.`,
      );
    }
    this.cancelDecisionNotice(ref.id);
    // A free interview (the author handed it back) becomes the Owner's; a held one stays held.
    // No opening turn: the author's start already had one.
    await this.claimPlan(sessionId, userId, 'owner');
    await this.events.record({
      sessionId,
      opportunityId: ref.id,
      kind: PlanEventKind.REVIEWED,
      actorUserId: userId,
      detail: { decision: 'accept', via: 'start_planning' },
    });
    await this.stage.sync(sessionId, userId);
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['reviewState', 'stage'],
    });
    await this.ideaNotices
      .planningStarted({
        actorUserId: userId,
        itemId: ref.id,
        code: ref.code,
        sessionId,
        acceptedNow: true,
      })
      .catch((e) =>
        this.logger.warn(`Start planning notice failed: ${String(e)}`),
      );
    return this.reader.detail(userId, ref.code);
  }

  /**
   * Take the plan interview back up where it stopped: an Owner (any free interview on the
   * board) or the idea's author (until they hand it to the Owners). Refused while someone
   * else holds it. The transcript and PRD are untouched, so the holder carries on from them.
   */
  async takePlanning(userId: number, code: string): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    if (!item.can.takePlanning) {
      if (item.planHolder && item.planHolder.id !== userId) {
        throw new ConflictException(
          `${item.planHolder.name} is already planning this idea.`,
        );
      }
      throw new ForbiddenException(
        'This idea has no plan interview you can take up.',
      );
    }
    const ref = await this.lookup.get(code);
    const session = await this.planSession(ref.builderSessionId);
    const as =
      (await this.roles.roleOf(userId)) === 'owner' ? 'owner' : 'author';
    if (!(await this.claimPlan(session.id, userId, as))) {
      throw new ConflictException('Someone just took this interview.');
    }
    await this.events.record({
      sessionId: session.id,
      kind: PlanEventKind.PLAN_CLAIMED,
      actorUserId: userId,
      detail: { as, resumed: true },
    });
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['stage'],
    });
    return this.reader.detail(userId, code);
  }

  /**
   * US-27: an Owner takes over a plan interview someone else holds (a holder who went quiet).
   * The claim moves to the Owner in one statement; the transcript and PRD are untouched. Recorded
   * as plan_claimed with `takeover: true` and who held it.
   */
  async takeOverPlanning(userId: number, code: string): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    if (!item.can.takeOverPlanning) {
      throw new ForbiddenException(
        'Only an Owner can take over a plan someone else is running.',
      );
    }
    const ref = await this.lookup.get(code);
    const session = await this.planSession(ref.builderSessionId);
    const from = item.planHolder?.id ?? null;
    const claim = JSON.stringify({
      userId,
      as: 'owner',
      at: new Date().toISOString(),
    });
    await this.dataSource.query(
      `UPDATE "builder_sessions"
          SET "plan" = COALESCE("plan", '{}'::jsonb)
                || jsonb_build_object('planClaim', $2::jsonb),
              "updatedBy" = $3
        WHERE id = $1 AND "deletedAt" IS NULL`,
      [session.id, claim, userId],
    );
    await this.events.record({
      sessionId: session.id,
      opportunityId: ref.id,
      kind: PlanEventKind.PLAN_CLAIMED,
      actorUserId: userId,
      detail: { as: 'owner', takeover: true, from },
    });
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['stage'],
    });
    return this.reader.detail(userId, code);
  }

  /**
   * Hand the plan interview back, part-way through. It stays as it is (transcript, PRD,
   * answers) and is free for an Owner to take. An author doing this hands it to the Owners
   * and cannot take it again; an Owner doing it just frees it.
   */
  async releasePlanning(userId: number, code: string): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    if (!item.can.releasePlanning) {
      throw new ForbiddenException(
        'Only whoever is running the plan interview can hand it back.',
      );
    }
    const ref = await this.lookup.get(code);
    const session = await this.planSession(ref.builderSessionId);
    const asOwner = (await this.roles.roleOf(userId)) === 'owner';
    await this.store.patchPlan(session.id, {
      planClaim: null,
      ...(asOwner ? {} : { authorPassed: { at: new Date().toISOString() } }),
    });
    await this.events.record({
      sessionId: session.id,
      kind: PlanEventKind.PLAN_RELEASED,
      actorUserId: userId,
      detail: { as: asOwner ? 'owner' : 'author', started: true },
    });
    if (!asOwner)
      await this.tellOwnersHandedOver(userId, ref, session.id, true);
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['stage'],
    });
    return this.reader.detail(userId, code);
  }

  /**
   * The author, before starting: "I'd rather the Owners run the interview". It removes the
   * author's own right to start it and tells the Owners.
   */
  async askOwnerToPlan(userId: number, code: string): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    if (!item.can.askOwnerToPlan) {
      throw new ForbiddenException(
        "Only the idea's author can ask the Owners to plan it, before planning starts.",
      );
    }
    const ref = await this.lookup.get(code);
    const session = await this.ensurePlanSession(userId, ref);
    await this.store.patchPlan(session.id, {
      authorPassed: { at: new Date().toISOString() },
    });
    await this.events.record({
      sessionId: session.id,
      kind: PlanEventKind.PLAN_RELEASED,
      actorUserId: userId,
      detail: { as: 'author', started: false },
    });
    await this.tellOwnersHandedOver(userId, ref, session.id, false);
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['stage'],
    });
    return this.reader.detail(userId, code);
  }

  /**
   * Make `userId` the holder of the plan interview, only if nobody is: a plan that was never
   * claimed, or whose claim was released. Plans from before claims count their starter as the
   * holder. One statement, so two simultaneous takers get one winner.
   */
  private async claimPlan(
    sessionId: string,
    userId: number,
    as: 'owner' | 'author',
  ): Promise<boolean> {
    const claim = JSON.stringify({ userId, as, at: new Date().toISOString() });
    const result: unknown = await this.dataSource.query(
      `UPDATE "builder_sessions"
          SET "plan" = COALESCE("plan", '{}'::jsonb)
                || jsonb_build_object('planClaim', $2::jsonb),
              "updatedBy" = $3
        WHERE id = $1 AND "deletedAt" IS NULL
          AND (
            (COALESCE("plan", '{}'::jsonb) ? 'planClaim'
               AND jsonb_typeof("plan"->'planClaim') = 'null')
            OR (NOT (COALESCE("plan", '{}'::jsonb) ? 'planClaim')
               AND COALESCE("plan"->>'planningStartedBy', '') = '')
          )
        RETURNING id`,
      [sessionId, claim, userId],
    );
    const rows = Array.isArray((result as unknown[])?.[0])
      ? (result as unknown[][])[0]
      : (result as unknown[]);
    return !!rows?.length;
  }

  private async tellOwnersHandedOver(
    userId: number,
    ref: { id: string; code: string },
    sessionId: string,
    started: boolean,
  ): Promise<void> {
    // `deliver` never throws.
    await this.inbox.deliver({
      kind: RoadmapNotificationKind.PLAN_HANDED_OVER,
      itemId: ref.id,
      sessionId,
      actorUserId: userId,
      payload: { code: ref.code, byUserId: userId, started },
    });
  }

  /**
   * Close the plan (an Owner): planning is done, and the idea can now take a
   * builder. Reopen undoes it while nobody is assigned to build it yet.
   * Neither touches the PRD or design; they only open and shut the gate to
   * assigning a builder. Closing while the plan still has open blockers needs
   * `reason` (PlanCloseReadinessService.checkClose, audit rec 2).
   */
  async setPlanClosed(
    userId: number,
    code: string,
    closed: boolean,
    reason?: string,
  ): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    const allowed = closed ? item.can.closePlan : item.can.reopenPlan;
    if (!allowed) {
      if ((await this.roles.roleOf(userId)) !== 'owner') {
        throw new ForbiddenException('Only an Owner closes or reopens a plan.');
      }
      throw new ConflictException(
        closed
          ? 'Only a plan that is being planned can be marked ready.'
          : 'Only a ready plan nobody has started building can be reopened.',
      );
    }
    const ref = await this.lookup.get(code);
    const session = await this.planSession(ref.builderSessionId);
    const notReady =
      closed && this.closeReadiness
        ? await this.closeReadiness.checkClose(session, reason)
        : null;
    await this.store.patchPlan(session.id, {
      planClosed: closed
        ? {
            byUserId: userId,
            at: new Date().toISOString(),
            ...(notReady ? { notReady } : {}),
          }
        : null,
    });
    await this.events.record({
      sessionId: session.id,
      kind: closed ? PlanEventKind.PLAN_CLOSED : PlanEventKind.PLAN_REOPENED,
      actorUserId: userId,
      // The count only: the reason lives on the plan and in the build brief.
      ...(notReady
        ? { detail: { notReady: true, openBlockers: notReady.blockers.length } }
        : {}),
    });
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: userId,
      code: ref.code,
      fields: ['stage'],
    });
    if (closed)
      await this.ideaNotices
        .planClosed({
          actorUserId: userId,
          itemId: ref.id,
          code: ref.code,
          sessionId: session.id,
        })
        .catch((e) =>
          this.logger.warn(`Close plan notice failed: ${String(e)}`),
        );
    return this.reader.detail(userId, code);
  }

  /**
   * Open the conversation on an idea filed before ideas had one (an older or
   * quick-added idea), so anyone who can comment on it can. Makes the idea's
   * session if it has none; changes nothing else (no lead, no planning, no
   * stage). Idempotent.
   */
  async openConversation(userId: number, code: string): Promise<ItemDetail> {
    const item = await this.reader.detail(userId, code);
    if (!item.can.comment) {
      throw new ForbiddenException(
        "This idea can't take comments: it is a draft, declined or closed.",
      );
    }
    const ref = await this.lookup.get(code);
    if (!ref.builderSessionId) {
      await this.ensurePlanSession(userId, ref, 'conversation');
    }
    return this.reader.detail(userId, code);
  }

  /** The lead picker, best first, with why (§4.11). Owner only. */
  async leadSuggestions(
    userId: number,
    code: string,
  ): Promise<{
    suggestedUserId: number | null;
    candidates: (Omit<ScoredLeadCandidate, 'userId'> & { user: PersonRef })[];
  }> {
    await this.assertOwner(userId);
    const ref = await this.lookup.get(code);
    const ids = await this.roles.leadCandidates();
    if (!ids.length) return { suggestedUserId: null, candidates: [] };

    const { inProgressLimit } = await this.settings.getRoadmapV2();
    const leading: { leadUserId: number; n: number }[] =
      await this.dataSource.query(
        `SELECT "leadUserId", count(*)::int AS n FROM "builder_sessions"
          WHERE kind = 'plan' AND "leadUserId" = ANY($1) AND "archivedAt" IS NULL
            AND "deletedAt" IS NULL
            AND COALESCE("planStage", '') NOT IN ('launching', 'measuring', 'learned', 'closed')
          GROUP BY "leadUserId"`,
        [ids],
      );
    const history: { leadUserId: number; app: string; n: number }[] =
      await this.dataSource.query(
        `SELECT s."leadUserId", COALESCE(r.apps, r.service) AS app,
                count(DISTINCT o.id)::int AS n
           FROM "builder_sessions" s
           JOIN "roadmap_opportunities" o ON o."builderSessionId" = s.id AND o."deletedAt" IS NULL
           JOIN "item_releases" r ON r."opportunityId" = o.id
          WHERE s."leadUserId" = ANY($1) AND o.id <> $2
          GROUP BY s."leadUserId", COALESCE(r.apps, r.service)`,
        [ids, ref.id],
      );
    const ideaApps: { app: string }[] = await this.dataSource.query(
      `SELECT DISTINCT COALESCE(apps, service) AS app FROM "item_releases" WHERE "opportunityId" = $1`,
      [ref.id],
    );
    const scored = scoreLeadCandidates(
      ids.map((id) => ({
        userId: id,
        leading: Number(
          leading.find((l) => Number(l.leadUserId) === id)?.n ?? 0,
        ),
        ideasByApp: Object.fromEntries(
          history
            .filter((h) => Number(h.leadUserId) === id)
            .map((h) => [h.app, Number(h.n)]),
        ),
      })),
      inProgressLimit,
      ideaApps.map((a) => a.app),
    );
    const people = await this.people(ids);
    return {
      suggestedUserId: scored[0]?.userId ?? null,
      candidates: scored.map(({ userId: id, ...rest }) => ({
        user: people.get(id) ?? { id, name: `User ${id}`, role: 'builder' },
        ...rest,
      })),
    };
  }

  /** Triage's Similar line and the decline box's suggested reason (§4.6, §4.11). */
  async similar(
    userId: number,
    code: string,
  ): Promise<{ matches: SimilarIdea[] }> {
    // Reading the idea is the access check: 404/403 exactly as the page.
    await this.reader.detail(userId, code);
    const ref = await this.lookup.get(code);
    const [row] = await this.dataSource.query(
      `SELECT description, "productGoal" FROM "roadmap_opportunities" WHERE id = $1`,
      [ref.id],
    );
    return this.drafts.similarTo(
      userId,
      row?.description ?? '',
      row?.productGoal ?? undefined,
      ref.id,
    );
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  /** Check one review against the idea's state and the caller's rights. Writes nothing. */
  private async plan(
    userId: number,
    request: ReviewRequest,
  ): Promise<PlannedReview> {
    const item = await this.reader.detail(userId, request.code);
    const ref = await this.lookup.get(request.code);
    const owner = (await this.roles.roleOf(userId)) === 'owner';
    if (!owner) throw new ForbiddenException('Only an Owner reviews ideas.');

    if (request.decision === 'reopen') {
      if (!item.can.reopen) {
        throw new ConflictException(
          `There is nothing to reopen: ${displayIdeaCode(ref.code)} is still being pursued.`,
        );
      }
    } else if (request.decision === 'decline') {
      if (!item.can.decline) {
        throw new ConflictException(
          `${displayIdeaCode(ref.code)} can't be declined: it is Released or already Not pursuing.`,
        );
      }
    } else if (!item.can.review) {
      throw new ConflictException(
        `${displayIdeaCode(ref.code)} is not waiting for review.`,
      );
    }

    let reason: string | null = null;
    if (request.decision === 'decline') {
      reason = (request.reason ?? '').replace(/\s+/g, ' ').trim();
      if (!reason) {
        throw new UnprocessableEntityException(
          'Say in one line what would make it stronger.',
        );
      }
      if (reason.length > REVIEW_REASON_MAX) {
        throw new UnprocessableEntityException(
          `Keep the reason under ${REVIEW_REASON_MAX} characters.`,
        );
      }
    }

    const [opp] = await this.dataSource.query(
      `SELECT "reviewState", "reviewedBy", "reviewedAt", "declineReason", "createdBy"
         FROM "roadmap_opportunities" WHERE id = $1`,
      [ref.id],
    );
    // The idea's linked session: a plan session, or an older idea's Builder interview.
    const session = ref.builderSessionId
      ? await this.store.findLinked(ref.builderSessionId)
      : null;
    const prevLead =
      session?.leadUserId == null ? null : Number(session.leadUserId);

    // US-15: a decline records what it replaced (in its event) and takes the builder off; a
    // reopen puts back the review state and builder the decline replaced. A decline from before
    // that was recorded reopens to awaiting review, as it always did.
    const restore =
      request.decision === 'reopen'
        ? await this.declinedFrom(ref.id, session?.id ?? null)
        : null;
    let nextLead = prevLead;
    if (request.decision === 'decline') nextLead = null;
    if (
      request.decision === 'reopen' &&
      session &&
      restore?.leadUserId != null &&
      roleAtLeast(await this.roles.roleOf(restore.leadUserId), 'builder')
    ) {
      nextLead = restore.leadUserId;
    }
    if (request.leadUserId != null) {
      // A builder is assigned only once the Owner has planned the idea and
      // closed the plan (lifecycle 2026-11-18), never straight from review.
      throw new UnprocessableEntityException(
        'Expand the idea into a plan and close the plan before assigning a builder.',
      );
    }

    const nextState =
      request.decision === 'accept'
        ? 'accepted'
        : request.decision === 'decline'
          ? 'declined'
          : restore && restore.reviewState !== 'declined'
            ? restore.reviewState
            : 'pending';
    return {
      request,
      item,
      id: ref.id,
      code: ref.code,
      sessionId: session?.id ?? null,
      authorId: Number(opp?.createdBy ?? ref.createdBy),
      reason,
      undo: {
        id: ref.id,
        code: ref.code,
        sessionId: session?.id ?? null,
        prev: {
          reviewState: opp?.reviewState ?? null,
          reviewedBy: opp?.reviewedBy == null ? null : Number(opp.reviewedBy),
          reviewedAt: opp?.reviewedAt
            ? new Date(opp.reviewedAt).toISOString()
            : null,
          declineReason: opp?.declineReason ?? null,
          leadUserId: prevLead,
          planningStarted: session?.plan?.planningStarted === true,
        },
        next: { reviewState: nextState, leadUserId: nextLead },
      },
    };
  }

  /** One transaction for every planned review, then the side effects. */
  private async write(
    userId: number,
    planned: PlannedReview[],
  ): Promise<string> {
    await this.dataSource.transaction(async (manager) => {
      for (const p of planned) await this.writeOne(manager, userId, p);
    });

    for (const p of planned) {
      if (p.request.decision === 'decline') {
        p.stopped = await this.stopWork(userId, p);
      }
      // Against the idea (US-19), and its session when it has one.
      await this.events.record({
        sessionId: p.sessionId,
        opportunityId: p.id,
        kind: PlanEventKind.REVIEWED,
        actorUserId: userId,
        // Never the reason: events are read by everyone who reads the idea. A decline keeps
        // what it replaced, which a reopen puts back (US-15).
        detail:
          p.request.decision === 'decline'
            ? {
                decision: 'decline',
                restore: {
                  reviewState: p.undo.prev.reviewState,
                  leadUserId: p.undo.prev.leadUserId,
                },
                ...(p.stopped?.run ? { runStopped: true } : {}),
              }
            : p.request.decision === 'reopen'
              ? { decision: 'reopen', to: p.undo.next.reviewState }
              : { decision: p.request.decision },
      });
      // A reopen (S2-13) tells the people the decline told, as an accepted-kind notice marked
      // `reopened` with the state it went back to (no kind of its own: the kinds are a CHECK).
      const kind =
        p.request.decision === 'decline'
          ? RoadmapNotificationKind.DECLINED
          : RoadmapNotificationKind.ACCEPTED;
      // Held until the undo window has passed (see scheduleDecisionNotice).
      await this.scheduleDecisionNotice(userId, p, kind);
      if (
        p.sessionId &&
        p.undo.next.leadUserId != null &&
        p.undo.next.leadUserId !== p.undo.prev.leadUserId
      ) {
        await this.afterLeadAssigned(
          userId,
          p.id,
          p.code,
          p.sessionId,
          p.undo.prev.leadUserId,
          p.undo.next.leadUserId as number,
        );
      } else if (p.sessionId) {
        await this.stage.sync(p.sessionId, userId);
      }
      this.broadcast.emit({
        kind: 'ITEM_CHANGED',
        actorId: userId,
        code: p.code,
        fields: ['reviewState'],
      });
    }

    return signReviewUndo(
      {
        v: 1,
        u: userId,
        exp: Date.now() + REVIEW_UNDO_TTL_MS,
        items: planned.map((p) => p.undo),
      },
      this.undoKey(),
    );
  }

  private async writeOne(
    manager: EntityManager,
    userId: number,
    p: PlannedReview,
  ): Promise<void> {
    const decision = p.request.decision;
    // Compare-and-set on the state the check read, so two Owners reviewing
    // the same idea at once cannot both win.
    const result = await manager.query(
      `UPDATE "roadmap_opportunities"
          SET "reviewState" = $2,
              "reviewedBy" = $3,
              "reviewedAt" = now(),
              "declineReason" = $4,
              "updatedBy" = $3,
              "updatedAt" = now()
        WHERE id = $1 AND "reviewState" IS NOT DISTINCT FROM $5
        RETURNING id`,
      [
        p.id,
        p.undo.next.reviewState,
        userId,
        decision === 'decline' ? p.reason : null,
        p.undo.prev.reviewState,
      ],
    );
    const rows = Array.isArray(result?.[0]) ? result[0] : result;
    if (!rows?.length) {
      throw new ConflictException(
        `${displayIdeaCode(p.code)} was reviewed by someone else a moment ago.`,
      );
    }
    if (p.sessionId && p.undo.next.leadUserId !== p.undo.prev.leadUserId) {
      await manager.query(
        `UPDATE "builder_sessions" SET "leadUserId" = $2, "updatedBy" = $3 WHERE id = $1`,
        [p.sessionId, p.undo.next.leadUserId, userId],
      );
    }
  }

  /**
   * The accepted, declined or reopened notice (author, voters and watchers) is sent only once
   * the undo window has passed, and only if the decision still stands then (S2-13). Held as a
   * row and swept every minute (RoadmapHeldNoticeService), so a restart inside the window loses
   * nothing. A newer decision on the same idea replaces the held one. Without the service (an
   * older fixture) it waits on an in-process timer.
   */
  private async scheduleDecisionNotice(
    actorUserId: number,
    p: PlannedReview,
    kind: RoadmapNotificationKind,
  ): Promise<void> {
    const notice: HeldDecisionNotice = {
      itemId: p.id,
      code: p.code,
      sessionId: p.sessionId,
      kind,
      actorUserId,
      expectState: p.undo.next.reviewState,
      reason: p.reason,
      stopped: p.stopped ?? null,
      ...(p.request.decision === 'reopen' ? { reopened: true } : {}),
    };
    this.cancelDecisionNotice(p.id);
    if (this.heldNotices && (await this.heldNotices.hold(notice))) return;
    const timer = setTimeout(() => {
      this.noticeTimers.delete(p.id);
      void this.sendDecisionNotice(notice);
    }, REVIEW_NOTICE_DELAY_MS);
    timer.unref?.();
    this.noticeTimers.set(p.id, timer);
  }

  private cancelDecisionNotice(itemId: string): void {
    const held = this.noticeTimers.get(itemId);
    if (held) clearTimeout(held);
    this.noticeTimers.delete(itemId);
    void this.heldNotices?.cancel([itemId]);
  }

  /** The in-process fallback: the same delivery the durable sweep makes. */
  private async sendDecisionNotice(notice: HeldDecisionNotice): Promise<void> {
    if (this.heldNotices) return this.heldNotices.deliver(notice);
    try {
      const [row] = await this.dataSource.query(
        `SELECT "reviewState" FROM "roadmap_opportunities"
          WHERE id = $1 AND "deletedAt" IS NULL`,
        [notice.itemId],
      );
      // Undone (here or on another instance) or changed since: say nothing.
      if (row?.reviewState !== notice.expectState) return;
      const builder = notice.stopped?.builder ?? null;
      const workStopped =
        !!notice.stopped && (builder !== null || notice.stopped.run);
      await this.inbox.deliver({
        kind: notice.kind,
        itemId: notice.itemId,
        sessionId: notice.sessionId,
        actorUserId: notice.actorUserId,
        // `reason` is an author-only key, which the inbox strips for everyone else, except on a
        // decline: its watchers receive the reason too (owner decision 2026-11-28).
        payload: {
          code: notice.code,
          ...(notice.reason ? { reason: notice.reason } : {}),
          ...(workStopped ? { workStopped: true } : {}),
          ...(notice.reopened
            ? { reopened: true, to: notice.expectState }
            : {}),
        },
        ...(notice.kind === RoadmapNotificationKind.DECLINED
          ? { sharedKeys: ['reason'] }
          : {}),
        // The builder gets their own notice, below.
        ...(builder !== null ? { excludeRecipientIds: [builder] } : {}),
      });
      if (builder !== null) {
        // US-18: the builder whose work stopped hears it, with the Owner's reason.
        await this.inbox.deliver({
          kind: notice.kind,
          itemId: notice.itemId,
          sessionId: notice.sessionId,
          actorUserId: notice.actorUserId,
          payload: {
            code: notice.code,
            workStopped: true,
            ...(notice.stopped?.run ? { runStopped: true } : {}),
            ...(notice.reason ? { stopReason: notice.reason } : {}),
          },
          directRecipientIds: [builder],
          onlyDirect: true,
        });
      }
    } catch (error) {
      this.logger.error(
        `Could not send the ${notice.kind} notice for ${notice.code}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  onModuleDestroy(): void {
    for (const timer of this.noticeTimers.values()) clearTimeout(timer);
    this.noticeTimers.clear();
  }

  private async afterLeadAssigned(
    actorUserId: number,
    itemId: string,
    code: string,
    sessionId: string,
    from: number | null,
    to: number,
  ): Promise<void> {
    await this.events.record({
      sessionId,
      kind: PlanEventKind.LEAD_ASSIGNED,
      actorUserId,
      detail: { from, to },
    });
    await this.stage.sync(sessionId, actorUserId);
    const payload = { code, leadUserId: to };
    await this.inbox.deliver({
      kind: RoadmapNotificationKind.ASSIGNED_TO_YOU,
      itemId,
      sessionId,
      actorUserId,
      payload,
      directRecipientIds: [to],
    });
    await this.inbox.deliver({
      kind: RoadmapNotificationKind.LEAD_ASSIGNED,
      itemId,
      sessionId,
      actorUserId,
      payload,
    });
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId: actorUserId,
      code,
      fields: ['lead'],
    });
  }

  /**
   * US-29: the builder leaving an idea (replaced, removed, or handing it back) takes their build
   * state with them: the build mode and the brief-sent stamp are cleared and their Builder agent
   * run is stopped. Someone else changing it tells them (a direct notice). Never fails the change.
   */
  private async clearBuildState(
    actorUserId: number,
    ref: { id: string; code: string },
    sessionId: string,
    from: number,
    to: number | null,
  ): Promise<void> {
    await this.store.patchPlan(sessionId, {
      buildMode: null,
      externalBuild: null,
    });
    let runStopped = false;
    try {
      runStopped = await this.builderSessions.stopActiveRun(
        sessionId,
        actorUserId,
      );
    } catch (error) {
      this.logger.warn(
        `[ROADMAP] ${ref.code}: builder changed, but the Builder run did not stop: ${
          (error as Error)?.message ?? String(error)
        }`,
      );
    }
    if (from === actorUserId) return;
    await this.inbox.deliver({
      kind: RoadmapNotificationKind.LEAD_ASSIGNED,
      itemId: ref.id,
      sessionId,
      actorUserId,
      payload: {
        code: ref.code,
        leadUserId: to,
        removedUserId: from,
        byUserId: actorUserId,
        ...(runStopped ? { runStopped: true } : {}),
      },
      directRecipientIds: [from],
      onlyDirect: true,
    });
  }

  /**
   * The idea's plan session, created if it has none. Only ideas filed through
   * the guided interview are born with one; quick-added and older ideas are
   * not, yet the lead lives on the session. The new session is shared, filed
   * and owned by the idea's author. The column is claimed only while it is
   * still null, so two Owners racing keep one session and the loser's empty
   * one is archived.
   */
  private async ensurePlanSession(
    userId: number,
    ref: {
      id: string;
      code: string;
      createdBy: number;
      builderSessionId: string | null;
    },
    by: 'lead_assignment' | 'conversation' = 'lead_assignment',
  ): Promise<PlanSession> {
    if (ref.builderSessionId) return this.planSession(ref.builderSessionId);

    const [opp] = await this.dataSource.query(
      `SELECT description, source FROM "roadmap_opportunities" WHERE id = $1`,
      [ref.id],
    );
    const created = await this.builderSessions.createSession(
      Number(ref.createdBy),
      { title: firstLine(opp?.description || ref.code) },
    );
    const now = new Date();
    await this.store.repository.update(
      { id: created.id },
      {
        kind: BuilderSessionKind.PLAN,
        visibility: BuilderSessionVisibility.SHARED,
        planStage: PlanStage.FILED,
        planStageAt: now,
      },
    );
    await this.store.patchPlan(created.id, {
      code: ref.code,
      opportunityId: ref.id,
      filedAt: now.toISOString(),
      planningStarted: false,
      lastActiveAt: now.toISOString(),
      // The session's creator is whoever opens the plan; the idea's author is who wrote it, and an
      // agent-filed idea (PM Agent, Debrief) has none: the accepting admin gets no author powers.
      authorUserId: planAuthorId({
        createdBy: Number(ref.createdBy),
        source: opp?.source ?? null,
      }),
    });

    const claimed: unknown = await this.dataSource.query(
      `UPDATE "roadmap_opportunities"
          SET "builderSessionId" = $2, "updatedBy" = $3
        WHERE id = $1 AND "builderSessionId" IS NULL
        RETURNING id`,
      [ref.id, created.id, userId],
    );
    const won = Array.isArray(claimed)
      ? Array.isArray(claimed[0])
        ? claimed[0].length > 0
        : claimed.length > 0
      : false;
    if (!won) {
      await this.store.update(created.id, {
        archivedAt: now,
        updatedBy: userId,
      });
      const current = await this.lookup.get(ref.id);
      this.logger.warn(
        `[ROADMAP] Concurrent plan session for ${ref.code}; keeping ${current.builderSessionId}, archiving ${created.id}`,
      );
      return this.planSession(current.builderSessionId);
    }
    await this.events.record({
      sessionId: created.id,
      kind: PlanEventKind.FILED,
      actorUserId: userId,
      detail: { by },
    });
    return this.planSession(created.id);
  }

  /**
   * US-18: a decline stops the work on the idea. Its Builder agent run (if one is in flight) is
   * cancelled, through the same path as cancelling a session's run; the session itself stays so
   * a reopen finds it. Never fails the decline: a run that would not stop is logged. Returns
   * who was building it and whether a run was stopped, for the notices.
   */
  private async stopWork(
    userId: number,
    p: PlannedReview,
  ): Promise<{ builder: number | null; run: boolean }> {
    let run = false;
    if (p.sessionId) {
      try {
        run = await this.builderSessions.stopActiveRun(p.sessionId, userId);
      } catch (error) {
        this.logger.warn(
          `[ROADMAP] ${p.code} declined, but its Builder run did not stop: ${
            (error as Error)?.message ?? String(error)
          }`,
        );
      }
    }
    return { builder: p.undo.prev.leadUserId, run };
  }

  /**
   * What the idea's latest decline replaced (US-15), from its `reviewed` event; null for a
   * decline recorded before declines kept it.
   */
  private async declinedFrom(
    itemId: string,
    sessionId: string | null,
  ): Promise<{
    reviewState: 'pending' | 'accepted' | 'declined' | null;
    leadUserId: number | null;
  } | null> {
    const rows: { detail: unknown }[] = await this.dataSource.query(
      `SELECT detail FROM "plan_events"
        WHERE kind = $3 AND ("opportunityId" = $1 OR "sessionId" = $2)
          AND detail->>'decision' = 'decline'
        ORDER BY "at" DESC, id DESC LIMIT 1`,
      [itemId, sessionId, PlanEventKind.REVIEWED],
    );
    const raw = rows?.[0]?.detail;
    const detail = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
      restore?: { reviewState?: unknown; leadUserId?: unknown };
    } | null;
    const restore = detail?.restore;
    if (!restore) return null;
    const state = restore.reviewState;
    const lead = Number(restore.leadUserId);
    return {
      reviewState:
        state === 'pending' || state === 'accepted' || state === 'declined'
          ? state
          : null,
      leadUserId:
        restore.leadUserId != null && Number.isInteger(lead) && lead > 0
          ? lead
          : null,
    };
  }

  /** Never fails Start planning: a hand-off that could not be written is logged and skipped. */
  private async attachStartHandoff(
    userId: number,
    code: string,
    sessionId: string,
  ): Promise<void> {
    try {
      await this.planHandoff?.attachAtStart(userId, code, sessionId);
    } catch (error) {
      this.logger.warn(
        `[ROADMAP] Start planning hand-off for ${code} not written: ${(error as Error)?.message}`,
      );
    }
  }

  /** The idea's linked session: a plan session, or an older idea's Builder interview. */
  private async planSession(sessionId: string | null) {
    const session = sessionId ? await this.store.findLinked(sessionId) : null;
    if (!session) {
      throw new ConflictException(
        'This idea has no plan yet, so it has no lead to set.',
      );
    }
    return session;
  }

  private async assertCanLead(leadUserId: number): Promise<void> {
    if (
      !Number.isInteger(leadUserId) ||
      !roleAtLeast(await this.roles.roleOf(leadUserId), 'builder')
    ) {
      throw new UnprocessableEntityException(
        'Only a Builder or an Owner can lead an idea.',
      );
    }
  }

  private async assertOwner(userId: number): Promise<void> {
    if ((await this.roles.roleOf(userId)) !== 'owner') {
      throw new ForbiddenException('This is for Owners.');
    }
  }

  private undoKey(): Buffer {
    const secret = this.config.jwt.accessToken.secret;
    if (!secret) {
      throw new Error(
        'JWT_ACCESS_SECRET is not configured; undo cannot be signed.',
      );
    }
    return reviewUndoKey(secret);
  }

  private async people(ids: number[]): Promise<Map<number, PersonRef>> {
    const rows: { id: number; name: string | null }[] =
      await this.dataSource.query(
        `SELECT id, name FROM "users" WHERE id = ANY($1)`,
        [ids],
      );
    const roles = await Promise.all(ids.map((id) => this.roles.roleOf(id)));
    const out = new Map<number, PersonRef>();
    ids.forEach((id, i) => {
      const row = rows.find((r) => Number(r.id) === id);
      out.set(id, {
        id,
        name: row?.name || `User ${id}`,
        role: roles[i],
      });
    });
    return out;
  }
}
