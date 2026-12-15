import { Inject, Injectable, Optional } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import type { ProductHubDecisionRole } from '../constants/product-hub.constants';
import type { PieceTx } from '../pieces/pieces.store';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import {
  leaderDecider,
  opportunityMove,
  opportunityReady,
  prdSectionLabel,
  type LeaderDecider,
} from './opportunities.rules';
import {
  OPPORTUNITY_STORE,
  type LeaderSettings,
  type OpportunityStorePort,
} from './opportunities.store';

/** How a write reaches the Opportunity rule. */
export interface AfterWriteOptions {
  /**
   * `generateOnly`: a check with no piece write behind it (nothing left to ask, or the tick) may
   * return an Opportunity, never move one back.
   */
  generateOnly?: boolean;
  /**
   * Chunk 10s: the person who accepted making the idea an Opportunity in its chat. A new
   * Opportunity (`generate`) is made only with it; without it, a ready idea waits In interview.
   * `return` and `move_back` never need it.
   */
  acceptedBy?: number;
  /**
   * 12-15 (HP11): a product owner accepted it and assigned who builds it. The new Opportunity
   * starts Accepted for building with that leader, so nobody is asked to choose one.
   */
  assign?: { leaderUserId: number };
}

/** What a write did to the idea's Opportunity (null: nothing). */
export interface OpportunityOutcome {
  move: 'generate' | 'return';
  code: string;
  opportunityId: string;
  /** No leader yet, and the idea's owner is the one who chooses it. */
  ownerChoosesLeader: boolean;
}

/** Chunk 10s: an owner's accept in the chat, as the generator decided it. */
export type AcceptOutcome =
  | { kind: 'accepted'; outcome: OpportunityOutcome }
  /** Already an Opportunity: its code (accept is idempotent). */
  | { kind: 'already'; code: string; ownerChoosesLeader: boolean }
  | { kind: 'not_owner' }
  | { kind: 'not_ready' }
  /** The idea's owner doesn't hold PRODUCT_HUB (rule 8). */
  | { kind: 'off' }
  | { kind: 'missing' };

/** What chunk 05's piece writes call, inside the idea's transaction, after every write. */
export interface OpportunityHook {
  afterWrite(
    tx: PieceTx,
    opts?: AfterWriteOptions,
  ): Promise<OpportunityOutcome | null | void>;
  /**
   * Chunk 10s: the idea is In interview, has no Opportunity row, and every needed piece is
   * locked: it waits for its owner to accept. Read-only. Absent on older hooks: never ready.
   */
  pending?(tx: PieceTx): Promise<boolean>;
  /** Chunk 10s: the owner accepts in the chat; runs inside the idea's transaction and lock. */
  accept?(tx: PieceTx, userId: number): Promise<AcceptOutcome>;
}

export const OPPORTUNITY_HOOK = Symbol('OPPORTUNITY_HOOK');

/**
 * The Settings agents that interview a piece today (the module binds `INTERVIEW_AGENTS`). A needed
 * piece whose agent isn't built yet can't lock, so it doesn't hold the Opportunity back.
 */
export const INTERVIEWED_AGENTS = Symbol('INTERVIEWED_AGENTS');

/**
 * Who chooses a leader, from Settings: `assign_leader` through `effectiveHolder()` (so "Product
 * owner picks leaders" wins), its backup, the product owner and the reminder delay.
 */
export function deciderFrom(
  settings: LeaderSettings | null,
  effective: ProductHubSettingsService['effectiveHolder'],
  ideaOwnerUserId: number,
  since: Date,
): LeaderDecider {
  const s = settings ?? {
    holderKind: 'role' as const,
    holderRole: 'idea_owner',
    holderUserId: null,
    backupKind: null,
    backupRole: null,
    backupUserId: null,
    productOwnerUserId: null,
    ownerAssignsLeaders: false,
    reminderWorkingDays: 2,
  };
  const holder = effective(
    'assign_leader',
    {
      holderKind: s.holderKind,
      holderRole: (s.holderRole as ProductHubDecisionRole | null) ?? null,
      holderUserId: s.holderUserId,
    },
    { ownerAssignsLeaders: s.ownerAssignsLeaders },
  );
  return leaderDecider({
    holder: {
      kind: holder.kind,
      role: holder.role ?? null,
      userId: holder.userId ?? null,
    },
    backup: s.backupKind
      ? {
          kind: s.backupKind,
          role: (s.backupRole as ProductHubDecisionRole | null) ?? null,
          userId: s.backupUserId,
        }
      : null,
    ideaOwnerUserId,
    productOwnerUserId: s.productOwnerUserId,
    since,
    backupAfterWorkingDays: s.reminderWorkingDays,
  });
}

/**
 * Generating an Opportunity, in code (chunk 08, rule 3). After every write to an idea's pieces,
 * in the same transaction and under the idea's lock:
 * - when every needed piece is locked and the idea's owner has accepted in its chat (chunk 10s,
 *   `acceptedBy`), an idea In interview becomes an Opportunity with the next `OPP-` code, its
 *   cards still out are withdrawn and their holders told, and whoever chooses its leader is told
 *   (the owner who just accepted isn't sent an update about it). Until they accept, it waits;
 * - an idea that was an Opportunity before (a reopen moved it back) returns by itself, with its
 *   old code, when every needed piece locks again;
 * - when a reopened piece leaves one open, the Opportunity is being revisited and the idea goes
 *   back In interview.
 * Nothing happens for an idea whose owner doesn't hold PRODUCT_HUB, and nobody without it is told
 * anything (CONTEXT rules 8 and 9). No model call.
 */
@Injectable()
export class OpportunityGenerator implements OpportunityHook {
  private readonly logger = LoggerService.getInstance(
    OpportunityGenerator.name,
  );

  constructor(
    @Inject(OPPORTUNITY_STORE) private readonly store: OpportunityStorePort,
    private readonly settings: ProductHubSettingsService,
    private readonly toggles: FeatureToggleService,
    /** Unbound (older specs): every needed piece counts, as chunk 08 shipped. */
    @Optional()
    @Inject(INTERVIEWED_AGENTS)
    private readonly interviewed?: readonly string[],
  ) {}

  async pending(tx: PieceTx): Promise<boolean> {
    const idea = await tx.idea();
    if (!idea || idea.state !== 'in_interview') return false;
    if (await tx.opportunity().find()) return false;
    return opportunityReady(await tx.pieces(), this.interviewed);
  }

  async accept(tx: PieceTx, userId: number): Promise<AcceptOutcome> {
    const idea = await tx.idea();
    if (!idea) return { kind: 'missing' };
    if (idea.ownerUserId !== userId) return { kind: 'not_owner' };
    if (!(await this.hasHub(idea.ownerUserId))) return { kind: 'off' };
    const otx = tx.opportunity();
    if (idea.state === 'opportunity') {
      const existing = await otx.find();
      if (existing) {
        const decider = deciderFrom(
          await this.store.leaderSettings(),
          this.settings.effectiveHolder.bind(this.settings),
          idea.ownerUserId,
          existing.becameAt ? new Date(existing.becameAt) : new Date(),
        );
        return {
          kind: 'already',
          code: existing.code,
          ownerChoosesLeader:
            !existing.leaderUserId && decider.userId === idea.ownerUserId,
        };
      }
    }
    if (idea.state !== 'in_interview') return { kind: 'not_ready' };
    const outcome = await this.afterWrite(tx, { acceptedBy: userId });
    return outcome ? { kind: 'accepted', outcome } : { kind: 'not_ready' };
  }

  async afterWrite(
    tx: PieceTx,
    opts: AfterWriteOptions = {},
  ): Promise<OpportunityOutcome | null> {
    const idea = await tx.idea();
    if (!idea) return null;
    if (idea.state !== 'in_interview' && idea.state !== 'opportunity')
      return null;
    const pieces = await tx.pieces();
    const otx = tx.opportunity();
    await this.withdrawSettled(otx, idea.id, pieces);
    if (opts.generateOnly && idea.state !== 'in_interview') return null;
    const existing = await otx.find();
    const move = opportunityMove({
      ideaState: idea.state,
      ready: opportunityReady(pieces, this.interviewed),
      hasOpportunity: !!existing,
    });
    if (!move) return null;
    // Chunk 10s: a new Opportunity only on its owner's accept. A ready idea waits, quietly.
    if (move === 'generate' && opts.acceptedBy == null) return null;
    if (!(await this.hasHub(idea.ownerUserId))) return null;
    const now = new Date();

    if (move === 'move_back') {
      if (!existing) {
        // An idea marked Opportunity without a row (should not happen): put it back quietly.
        await otx.setIdeaState('in_interview');
        return null;
      }
      await otx.update(existing.id, {
        status: 'revisiting',
        revisitedAt: now,
      });
      await otx.event(existing.id, 'moved_back', null, {
        open: pieces
          .filter((p) => p.needed !== false && p.state !== 'locked')
          .map((p) => p.pieceKey),
      });
      await otx.setIdeaState('in_interview');
      this.logger.info(
        `[PRODUCT_HUB_OPPORTUNITY] moved_back idea=${idea.id} code=${existing.code}`,
      );
      return null;
    }

    let code: string;
    let opportunityId: string;
    if (move === 'return' && existing) {
      code = existing.code;
      opportunityId = existing.id;
      await otx.update(existing.id, { status: 'active', lockedAt: now });
      await otx.event(existing.id, 'returned', null, {});
    } else {
      code = await otx.nextCode();
      const row = await otx.insert(code, now);
      opportunityId = row.id;
      await otx.event(row.id, 'generated', opts.acceptedBy ?? null, {
        pieces: pieces.filter((p) => p.needed).map((p) => p.pieceKey),
        accepted: true,
        ...(opts.assign ? { ownerDecision: true } : {}),
      });
      if (opts.assign) {
        await otx.update(row.id, {
          leaderUserId: opts.assign.leaderUserId,
          leaderChosenBy: opts.acceptedBy ?? null,
          leaderChosenAt: now,
          stageOverride: 'accepted',
          stageOverrideBy: opts.acceptedBy ?? null,
          stageOverrideAt: now,
        });
      }
    }
    await otx.setIdeaState('opportunity');
    const title = await otx.ideaTitle();

    for (const card of await otx.withdrawOutCards()) {
      if (!(await this.hasHub(card.holderUserId))) continue;
      await otx.notify({
        userId: card.holderUserId,
        kind: 'withdrawn',
        ideaId: idea.id,
        questionId: card.questionId,
        actorUserId: null,
        text: `No longer needed: "${title}" became an Opportunity (${code}). Thanks for your help.`,
      });
    }

    const decider = deciderFrom(
      await this.store.leaderSettings(),
      this.settings.effectiveHolder.bind(this.settings),
      idea.ownerUserId,
      existing?.becameAt ? new Date(existing.becameAt) : now,
    );
    const ownerChooses = decider.userId === idea.ownerUserId;
    const needsLeader = !existing?.leaderUserId && !opts.assign;
    // Chunk 10s: the owner who just accepted it in the chat sees it there; no update for that.
    if (opts.acceptedBy !== idea.ownerUserId) {
      await otx.notify({
        userId: idea.ownerUserId,
        kind: 'opportunity',
        ideaId: idea.id,
        questionId: null,
        actorUserId: null,
        opportunityId,
        text:
          move === 'return'
            ? `Your idea "${title}" is an Opportunity again (${code}).`
            : opts.assign
              ? `Your idea "${title}" was accepted: ${code}.`
              : `Your idea "${title}" is an Opportunity: ${code}.${
                  needsLeader && ownerChooses ? ' Choose its leader.' : ''
                }`,
      });
    }
    if (
      needsLeader &&
      decider.userId &&
      !ownerChooses &&
      (await this.hasHub(decider.userId))
    ) {
      await otx.notify({
        userId: decider.userId,
        kind: 'choose_leader',
        ideaId: idea.id,
        questionId: null,
        actorUserId: null,
        opportunityId,
        text: `${code} "${title}" needs a leader. You choose it.`,
      });
    }
    this.logger.info(
      `[PRODUCT_HUB_OPPORTUNITY] ${move} idea=${idea.id} code=${code} opportunity=${opportunityId}${
        opts.acceptedBy != null ? ` acceptedBy=${opts.acceptedBy}` : ''
      }`,
    );
    return {
      move,
      code,
      opportunityId,
      ownerChoosesLeader: needsLeader && ownerChooses,
    };
  }

  /**
   * Audit #6: a card still out on a piece that has locked asks for work nobody needs. It is
   * withdrawn in the same transaction, and whoever held it is told (only Hub holders; rule 9).
   */
  private async withdrawSettled(
    otx: ReturnType<PieceTx['opportunity']>,
    ideaId: string,
    pieces: { id: string; pieceName: string; pieceAgent: string }[],
  ): Promise<void> {
    const cards = await otx.withdrawLockedPieceCards();
    if (!cards.length) return;
    const title = await otx.ideaTitle();
    for (const card of cards) {
      if (!(await this.hasHub(card.holderUserId))) continue;
      const p = pieces.find((x) => x.id === card.ideaPieceId);
      const piece = p
        ? prdSectionLabel(p.pieceAgent, p.pieceName)
        : 'Its piece';
      await otx.notify({
        userId: card.holderUserId,
        kind: 'withdrawn',
        ideaId,
        questionId: card.questionId,
        actorUserId: null,
        text: `No longer needed: ${piece} on "${title}" is complete. Thanks for your help.`,
      });
    }
    this.logger.info(
      `[PRODUCT_HUB_OPPORTUNITY] withdrew_settled idea=${ideaId} cards=${cards.length}`,
    );
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }
}
