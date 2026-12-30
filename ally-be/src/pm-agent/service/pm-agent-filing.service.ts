import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import {
  RoadmapOpportunityEffort,
  RoadmapOpportunityStage,
} from 'src/product-opportunities/enum/roadmap-opportunity.enum';
import { ROADMAP_READINESS_CRITERIA } from 'src/product-opportunities/constants/product-roadmap.constants';
import { PmAgentCard } from '../entity/pm-agent-card.entity';
import { PmAgentOutbox } from '../entity/pm-agent-outbox.entity';
import {
  PmCardKind,
  PmCardStatus,
  PmDecision,
  PmLaneStatDimension,
  PmOutboxStatus,
  PmOutboxStep,
} from '../enum/pm-agent.enum';
import {
  PM_OUTBOX_MAX_ATTEMPTS,
  PM_OUTBOX_RETRY_MS,
  PM_RECONCILED_STATUSES,
  PM_RECONCILE_PAGE,
} from '../constants/pm-agent.constants';
import { PmAgentCardRepository } from '../repository/pm-agent-card.repository';
import {
  PmAgentLaneStatRepository,
  PmAgentOutboxRepository,
  PmAgentOutcomeRepository,
} from '../repository/pm-agent.repositories';
import { PM_ROADMAP_READINESS_IDS } from '../gate/pm-critic';
import { validateCardPayload } from '../dto/pm-card-payload.dto';
import { PmRoadmapFiling } from '../pipeline/pm-pipeline.types';
import {
  PmAgentRoadmapPort,
  PmRoadmapOpportunityView,
} from './pm-agent-roadmap-port.service';
import { PmAgentEventsService } from './pm-agent-events.service';
import { PmAgentNoticeService } from './pm-agent-notice.service';
import { PmAgentRegradeService } from './pm-agent-regrade.service';
import { PmAgentImpactService } from '../impact/pm-agent-impact.service';

const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

/** Why a card cannot be filed as it stands: shown to a person in Tracking › Needs you. */
class FilingStop extends Error {
  constructor(
    reason: string,
    readonly patch: Partial<PmAgentCard> = {},
  ) {
    super(reason);
  }
}

/**
 * Card → roadmap (docs/pm-agent.md "Filing to the roadmap"): the outbox worker that files a
 * recommendation card as a Product Manager Agent opportunity, and the reconcile that follows the
 * opportunity's roadmap stage afterwards. The agent proposes; it never builds.
 *
 * Since 2026-12-02 every new recommendation is filed automatically: the persister writes it
 * `queued` with an outbox row due at once and `decidedBy` null. A card a person accepted (the
 * Accept route still exists for an `open` card) has one outbox row due when the 10-second undo
 * window closes:
 *   accepted_pending → queued (the claim; losing it means the card was undone)
 *   → checks: the drafted entry still meets the payload contract, it was graded against the
 *     roadmap checklist in force NOW, and its product goal still exists
 *   → the roadmap's own duplicate check (skipped after File anyway)
 *   → RoadmapOpportunityService.create with a readiness token → `filed`.
 *
 * Idempotent: an opportunity already filed for the card (found by its source tag and card id)
 * is adopted instead of filing again, so a crash between filing and recording never doubles.
 * A stop a person must resolve — a duplicate, a stale checklist, a removed goal, the roadmap
 * refusing the filing — moves the card to `needs_attention` with the reason; Retry (or File
 * anyway, for a duplicate) resumes it. A transient failure parks the row and retries.
 *
 * Reconcile (shared 5-min tick): a `filed` card follows its opportunity. Released → `released`
 * (counts as shipped; starts the +14/+30 d impact checks from the live time); declined, closed,
 * archived or removed → `roadmap_archived` (a soft negative for learning). Anything else leaves
 * the card `filed`. Every filed card is read, page by page.
 *
 * Learning: an accepted card's accept is credited when it is filed. An auto-filed card was never
 * accepted by anyone, so its decision is the Owner's review on the Roadmap instead, recorded once
 * by the reconcile (`reviewDecision`): accepted, or moved past review → ACCEPTED; declined →
 * REJECTED.
 */
@Injectable()
export class PmAgentFilingService {
  private readonly logger = LoggerService.getInstance(
    PmAgentFilingService.name,
  );

  constructor(
    private readonly cards: PmAgentCardRepository,
    private readonly outbox: PmAgentOutboxRepository,
    private readonly outcomes: PmAgentOutcomeRepository,
    private readonly laneStats: PmAgentLaneStatRepository,
    private readonly roadmap: PmAgentRoadmapPort,
    private readonly events: PmAgentEventsService,
    @Optional() private readonly impact?: PmAgentImpactService,
    @Optional() private readonly regrader?: PmAgentRegradeService,
    @Optional() private readonly notices?: PmAgentNoticeService,
  ) {}

  // ── outbox worker ─────────────────────────────────────────────────────────

  /** One drain pass: every due row, one attempt each. Returns rows processed. */
  async drain(limit = 10): Promise<number> {
    const ids = await this.outbox.listDue(limit);
    let processed = 0;
    for (const id of ids) {
      const row = await this.outbox.claim(id);
      if (!row) continue; // another worker, or no longer due
      processed += 1;
      try {
        await this.process(row);
      } catch (error) {
        await this.retryLater(row, error);
      }
    }
    return processed;
  }

  /** Attempt one claimed row, and settle it. */
  async process(row: PmAgentOutbox): Promise<void> {
    const card = await this.cards.findOne({ where: { id: row.cardId } });
    if (!card) {
      await this.outbox.settle(row.id, { status: PmOutboxStatus.CANCELLED });
      return;
    }

    // First touch after the undo window: accepted_pending → queued. Losing this means the
    // card was undone (or moved by someone else): the row is cancelled, not run.
    if (card.status === PmCardStatus.ACCEPTED_PENDING) {
      const moved = await this.cards.transition({
        cardId: card.id,
        from: [PmCardStatus.ACCEPTED_PENDING],
        to: PmCardStatus.QUEUED,
        patch: { undoUntil: null },
        event: { type: 'filing', actorUserId: null },
      });
      if (!moved) {
        await this.outbox.settle(row.id, { status: PmOutboxStatus.CANCELLED });
        return;
      }
      Object.assign(card, moved);
      this.events.cardUpdated(card.id);
    }
    if (card.status !== PmCardStatus.QUEUED) {
      await this.outbox.settle(row.id, { status: PmOutboxStatus.CANCELLED });
      return;
    }

    let filed: { id: string; code: string | null; adopted: boolean };
    try {
      filed = await this.fileCard(card, row.createdBy);
    } catch (error) {
      if (error instanceof FilingStop) {
        await this.stop(row, card, error.message, error.patch);
        return;
      }
      if (error instanceof BadRequestException) {
        // The roadmap's refusals are written for a person and are not transient.
        await this.stop(
          row,
          card,
          `The roadmap refused the filing: ${message(error)}`,
        );
        return;
      }
      if (row.attempts >= PM_OUTBOX_MAX_ATTEMPTS) {
        await this.stop(
          row,
          card,
          `Filing to the roadmap kept failing: ${message(error)}`,
        );
        return;
      }
      throw error; // transient: drain() parks it for a retry
    }

    const moved = await this.cards.transition({
      cardId: card.id,
      from: [PmCardStatus.QUEUED],
      to: PmCardStatus.FILED,
      patch: { roadmapOpportunityId: filed.id },
      event: {
        type: 'filed',
        actorUserId: null,
        detail: {
          opportunityId: filed.id,
          code: filed.code,
          ...(filed.adopted ? { adopted: true } : {}),
        },
      },
    });
    await this.outbox.settle(row.id, {
      status: PmOutboxStatus.DONE,
      step: PmOutboxStep.DONE,
      lastError: null,
    });
    if (moved) {
      // The accept counts as a win for the agent's learning only now that it is really filed
      // (US-46): a card that dead-ends or is withdrawn never inflated the accept rate. An
      // auto-filed card (no `decidedBy`) was accepted by nobody: its decision is the Owner's
      // review, which the reconcile records.
      if (PmAgentFilingService.wasAccepted(moved))
        await this.creditAccept(moved);
      this.events.cardUpdated(card.id);
    }
  }

  /**
   * A person accepted this card (Accept sets `decidedBy`); false for a card the persister filed
   * automatically, which no one decided on in the agent's feed.
   */
  static wasAccepted(card: Pick<PmAgentCard, 'decidedBy'>): boolean {
    return card.decidedBy !== null && card.decidedBy !== undefined;
  }

  /** Record the accept in the outcome table and the lane stats, once the card is filed. */
  private async creditAccept(card: PmAgentCard): Promise<void> {
    try {
      const decidedAt = card.decidedAt ? new Date(card.decidedAt) : new Date();
      const opened = card.openedAt ?? card.createdAt;
      await this.outcomes.recordDecisionWith(this.outcomes.manager, {
        cardId: card.id,
        decision: PmDecision.ACCEPTED,
        decidedBy: card.decidedBy ?? null,
        decidedAt,
        decisionLatencyMs: opened
          ? Math.max(0, decidedAt.getTime() - new Date(opened).getTime())
          : null,
        undone: false,
        impactMetricName:
          typeof card.payload?.impactMetric?.name === 'string'
            ? card.payload.impactMetric.name.slice(0, 120)
            : null,
      });
      await this.laneStats.bump(
        PmLaneStatDimension.CATEGORY,
        card.category,
        'accepted',
      );
    } catch (error) {
      this.logger.warn(
        `[PM_AGENT] Could not credit the accept of card ${card.id}: ${message(error)}`,
      );
    }
  }

  /** The checks, the duplicate check and the filing itself. Throws FilingStop for a person. */
  private async fileCard(
    card: PmAgentCard,
    acceptedBy: number,
  ): Promise<{ id: string; code: string | null; adopted: boolean }> {
    const existing = await this.roadmap.findFiledForCard(card.id);
    if (existing) {
      const view = (await this.roadmap.getOpportunities([existing])).get(
        existing,
      );
      return { id: existing, code: view?.code ?? null, adopted: true };
    }

    let filing = (card.roadmapFiling ?? {}) as PmRoadmapFiling;
    const opportunity = card.payload?.opportunity;
    if (
      card.kind !== PmCardKind.RECOMMENDATION ||
      !opportunity ||
      validateCardPayload(card.kind, card.payload).length > 0
    ) {
      throw new FilingStop(
        'This card has no roadmap entry the roadmap would accept. Give the agent feedback on a newer card instead.',
      );
    }
    const graded = [...(filing.readiness?.criteria ?? [])].sort().join(',');
    const current = [...PM_ROADMAP_READINESS_IDS].sort().join(',');
    if (graded !== current || filing.readiness?.failed?.length) {
      filing = await this.regrade(card, filing);
    }
    if (!(await this.roadmap.productGoalExists(opportunity.productGoal))) {
      throw new FilingStop(
        `The product goal "${opportunity.productGoal}" is no longer on the roadmap.`,
      );
    }

    if (!filing.fileAnyway) {
      const duplicates = await this.roadmap.findDuplicates(
        opportunity.description,
        opportunity.productGoal,
      );
      if (duplicates.length) {
        const first = duplicates[0];
        throw new FilingStop(
          `This looks like ${first.code ?? 'an opportunity'} already on the roadmap${
            first.reason ? `: ${first.reason}` : '.'
          }`,
          { roadmapFiling: { ...filing, duplicates } },
        );
      }
    }

    const created = await this.roadmap.file({
      userId: acceptedBy,
      cardId: card.id,
      title: card.title,
      description: opportunity.description,
      productGoal: opportunity.productGoal,
      effort: opportunity.effort as RoadmapOpportunityEffort,
    });
    return { ...created, adopted: false };
  }

  /**
   * The card was graded against another checklist (or failed one): grade it again against
   * today's, instead of dead-ending (US-46). Met: the new grading is stored and filing goes on.
   * Not met: the card stops with the items named, for a person to withdraw or give feedback.
   * Model unavailable: a transient error, so the outbox parks the row and retries.
   */
  private async regrade(
    card: PmAgentCard,
    filing: PmRoadmapFiling,
  ): Promise<PmRoadmapFiling> {
    if (!this.regrader) {
      throw new FilingStop(
        "The roadmap's filing checklist changed after this card was checked, so it can't be filed as it is. Withdraw it and the agent will propose it again if it still holds.",
      );
    }
    const result = await this.regrader.regrade(card);
    if (result.status === 'unavailable') {
      throw new Error(
        `Checking the card against today's checklist failed: ${result.error}`,
      );
    }
    const next: PmRoadmapFiling = {
      ...filing,
      readiness: {
        criteria: result.criteria,
        failed: result.failed,
        gradedAt: result.gradedAt,
      },
      regradedAt: result.gradedAt,
    };
    if (result.failed.length) {
      const labels = result.failed.map(
        (id) =>
          ROADMAP_READINESS_CRITERIA.find((criterion) => criterion.id === id)
            ?.label ?? id,
      );
      throw new FilingStop(
        `The roadmap's filing checklist now asks for more than this card says: it doesn't meet "${labels.join('", "')}". Withdraw it and the agent can propose it again.`,
        { roadmapFiling: next as never },
      );
    }
    await this.cards.update({ id: card.id }, { roadmapFiling: next as never });
    return next;
  }

  private async stop(
    row: PmAgentOutbox,
    card: PmAgentCard,
    reason: string,
    patch: Partial<PmAgentCard> = {},
  ): Promise<void> {
    const moved = await this.cards.transition({
      cardId: card.id,
      from: [card.status],
      to: PmCardStatus.NEEDS_ATTENTION,
      patch: {
        ...patch,
        needsYouReason: reason.slice(0, 1000),
        needsYouDismissedAt: null,
      },
      event: {
        type: 'needs_attention',
        actorUserId: null,
        detail: { step: row.step },
      },
    });
    await this.outbox.settle(row.id, {
      status: PmOutboxStatus.FAILED,
      lastError: reason.slice(0, 1000),
    });
    if (moved) {
      this.events.cardUpdated(card.id);
      await this.notices?.cardStuck(card.title).catch(() => undefined);
    }
  }

  private async retryLater(row: PmAgentOutbox, error: unknown): Promise<void> {
    this.logger.error(
      `[PM_AGENT] Filing card ${row.cardId} failed (attempt ${row.attempts}): ${message(error)}`,
    );
    await this.outbox.settle(row.id, {
      status: PmOutboxStatus.WAITING,
      dueAt: new Date(Date.now() + PM_OUTBOX_RETRY_MS),
      lastError: message(error).slice(0, 1000),
    });
  }

  // ── reconcile: follow the roadmap ─────────────────────────────────────────

  /**
   * Move each `filed` card to what its opportunity's roadmap stage implies. Pages through every
   * filed card (US-53): the old read took the 200 most recently updated and never reached the
   * rest.
   */
  async reconcile(): Promise<number> {
    let changed = 0;
    let after: string | null = null;
    for (;;) {
      const page = await this.cards.pageByStatuses(
        PM_RECONCILED_STATUSES,
        after,
        PM_RECONCILE_PAGE,
      );
      if (!page.length) break;
      after = page[page.length - 1].id;
      const cards = page.filter((card) => card.roadmapOpportunityId);
      if (cards.length) {
        const views = await this.roadmap.getOpportunities(
          cards.map((card) => card.roadmapOpportunityId!),
        );
        for (const card of cards) {
          try {
            const view = views.get(card.roadmapOpportunityId!) ?? null;
            if (await this.reconcileCard(card, view)) changed += 1;
          } catch (error) {
            this.logger.warn(
              `[PM_AGENT] Reconcile of card ${card.id} failed: ${message(error)}`,
            );
          }
        }
      }
      if (page.length < PM_RECONCILE_PAGE) break;
    }
    return changed;
  }

  /**
   * Pure mapping: the opportunity's roadmap state → the card status it implies (null = none).
   * Read from the stage the Roadmap shows (US-20): a declined or closed idea reads as not
   * pursued, so the card's feed and the lessons see the decline.
   */
  static deriveStatus(
    view: Pick<
      PmRoadmapOpportunityView,
      'stage' | 'deleted' | 'shownStage'
    > | null,
  ): PmCardStatus | null {
    if (!view || view.deleted) return PmCardStatus.ROADMAP_ARCHIVED;
    if (view.shownStage === 'declined' || view.shownStage === 'closed') {
      return PmCardStatus.ROADMAP_ARCHIVED;
    }
    switch (view.stage) {
      case RoadmapOpportunityStage.RELEASED:
        return PmCardStatus.RELEASED;
      case RoadmapOpportunityStage.ARCHIVED:
        return PmCardStatus.ROADMAP_ARCHIVED;
      default:
        return null; // still moving on the roadmap
    }
  }

  /**
   * The decision an Owner's review on the Roadmap implies for an auto-filed card, or null while
   * it is still undecided. Accepted, or moved past review without one (planning, building,
   * shipped) → ACCEPTED; declined → REJECTED. Closed, archived or removed while still awaiting
   * review is no decision: nobody reviewed it, so it teaches nothing either way.
   */
  static reviewDecision(
    view: Pick<
      PmRoadmapOpportunityView,
      'reviewState' | 'shownStage' | 'deleted'
    > | null,
  ): PmDecision.ACCEPTED | PmDecision.REJECTED | null {
    if (!view || view.deleted) return null;
    if (view.reviewState === 'declined') return PmDecision.REJECTED;
    if (view.reviewState === 'accepted') return PmDecision.ACCEPTED;
    if (['planning', 'building', 'shipped'].includes(view.shownStage)) {
      return PmDecision.ACCEPTED;
    }
    return null;
  }

  /**
   * An auto-filed card's learning signal: the Owner's review of its idea, recorded once (the
   * insert is skipped when the card already has a decision row) with the reviewer as decider.
   * The outcome flags the card already carries are written with it, since `flag` only updates
   * an existing row. Lane stats are bumped only by the call that wrote the row.
   */
  private async recordReviewDecision(
    card: PmAgentCard,
    view: PmRoadmapOpportunityView | null,
    status: PmCardStatus,
  ): Promise<boolean> {
    const decision = PmAgentFilingService.reviewDecision(view);
    if (!decision || !view) return false;
    const decidedAt = view.reviewedAt ? new Date(view.reviewedAt) : new Date();
    const opened = card.openedAt ?? card.createdAt;
    const written = await this.outcomes
      .recordDecisionIfAbsent({
        cardId: card.id,
        decision,
        decidedBy: view.reviewedBy ?? null,
        decidedAt,
        decisionLatencyMs: opened
          ? Math.max(0, decidedAt.getTime() - new Date(opened).getTime())
          : null,
        undone: false,
        released: status === PmCardStatus.RELEASED,
        roadmapArchived: status === PmCardStatus.ROADMAP_ARCHIVED,
        impactMetricName:
          typeof card.payload?.impactMetric?.name === 'string'
            ? card.payload.impactMetric.name.slice(0, 120)
            : null,
      })
      .catch((error: unknown) => {
        // Best effort: a failed learning write must not hold the card's status back.
        this.logger.warn(
          `[PM_AGENT] Could not record the review of card ${card.id}: ${message(error)}`,
        );
        return false;
      });
    if (written) {
      await this.laneStats
        .bump(
          PmLaneStatDimension.CATEGORY,
          card.category,
          decision === PmDecision.ACCEPTED ? 'accepted' : 'rejected',
        )
        .catch(() => undefined);
    }
    return written;
  }

  private async reconcileCard(
    card: PmAgentCard,
    view: PmRoadmapOpportunityView | null,
  ): Promise<boolean> {
    const derived = PmAgentFilingService.deriveStatus(view);
    // A card archived by a decline whose idea is moving again (an Owner reopened it, or undid
    // the decline, US-15) goes back to filed: the decline it recorded no longer stands.
    const restored =
      !derived && card.status === PmCardStatus.ROADMAP_ARCHIVED && !!view;
    const next = restored ? PmCardStatus.FILED : derived;
    const changes = !!next && next !== card.status;
    // Before the move, so the decision row exists when the flags below are written.
    const decided = PmAgentFilingService.wasAccepted(card)
      ? false
      : await this.recordReviewDecision(
          card,
          view,
          changes && next ? next : card.status,
        );
    if (!changes || !next) return decided;
    const moved = await this.cards.transition({
      cardId: card.id,
      from: [card.status],
      to: next,
      event: {
        type: 'roadmap_changed',
        actorUserId: null,
        detail: {
          stage: view?.stage ?? null,
          shownStage: view?.shownStage ?? null,
          ideaStage: view?.ideaStage ?? null,
          deleted: view ? view.deleted : true,
        },
      },
    });
    if (!moved) return decided; // someone else moved it this tick
    this.events.cardUpdated(card.id);

    if (next === PmCardStatus.RELEASED) {
      await this.outcomes.flag(card.id, { released: true });
      await this.laneStats
        .bump(PmLaneStatDimension.CATEGORY, card.category, 'shipped')
        .catch(() => undefined);
      // Impact checks: baseline now, reads at +14 / +30 d. Anchored to when the change went
      // live (the deploy time of its item releases), not to the Released click (US-53), so a
      // late click does not put post-launch data in the baseline. Idempotent, never throws.
      await this.impact?.onReleased(
        card,
        view?.liveAt ?? view?.releasedAt ?? new Date(),
      );
    } else if (next === PmCardStatus.ROADMAP_ARCHIVED) {
      await this.outcomes.flag(card.id, { roadmapArchived: true });
    } else if (restored) {
      // The one flag that moves back: a reversed decline is not a soft negative for learning.
      await this.outcomes.flag(card.id, { roadmapArchived: false });
    }
    return true;
  }
}
