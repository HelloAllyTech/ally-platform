import {
  ConflictException,
  ForbiddenException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { PieceStateService } from '../pieces/piece-state.service';
import { PASS_LIMITS } from '../needs-you/needs-you.constants';
import {
  NEEDS_YOU_STORE,
  type NeedsYouStorePort,
} from '../needs-you/needs-you.store';
import {
  BET_DECISION_CHECK,
  BET_DECISION_LIMITS,
  BET_DECISION_SOURCE_REF,
  BET_NAMED_CHECK,
} from './interview.constants';
import {
  betNamedIn,
  heldByConflict,
  outsideBetsCandidates,
  strategyLabel,
  type BetPieceFacts,
  type StrategyStatement,
} from './interview.rules';
import { STRATEGY_LINK, type StrategyLinkPort } from './strategy-link.service';
import { InterviewService, type PieceView } from './interview.service';
import {
  BET_DECISION_STORE,
  type BetDecisionRow,
  type BetDecisionStorePort,
  type HeldBetDecision,
} from './bet-decision.store';
import { INTERVIEW_STORE, type InterviewStorePort } from './interview.store';

const GONE =
  'This decision is no longer with you. Refresh to see where it is now.';

const words = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

type ViewPiece = PieceView['pieces'][number] & {
  piece: { agent?: string };
  criteria: (PieceView['pieces'][number]['criteria'][number] & {
    evidence?: {
      id?: string;
      kind?: string;
      quote: string | null;
      grade: string;
      counts: boolean;
      withdrawn: unknown;
      createdAt?: Date | string;
    }[];
  })[];
};

/**
 * "Outside the strategy bets" is the product owner's call (rule 3: the rule is code; a person
 * decides). When Strategy fit's `answer_and_source` check has the idea owner's met answer but no
 * source, because they said the idea is worth doing outside the bets, code holds the check and
 * gives the Hub product owner a card in Needs you. Accept records a code-check source, so the check
 * meets its rule and the piece locks through the normal lock path; Decline withdraws the owner's
 * answer and the interview asks them to name a bet.
 *
 * Nothing reaches anyone without PRODUCT_HUB (rule 9): with no product owner, or one without the
 * toggle, nothing is raised and the interview behaves as before.
 */
@Injectable()
export class BetDecisionService {
  private readonly logger = LoggerService.getInstance(BetDecisionService.name);

  constructor(
    @Inject(BET_DECISION_STORE) private readonly store: BetDecisionStorePort,
    @Inject(INTERVIEW_STORE)
    private readonly interviewStore: InterviewStorePort,
    private readonly pieces: PieceStateService,
    private readonly toggles: FeatureToggleService,
    @Inject(NEEDS_YOU_STORE) private readonly needsYou: NeedsYouStorePort,
    // forwardRef: interview.service imports the gateway tools, which import this service.
    @Inject(forwardRef(() => InterviewService))
    private readonly interviews: InterviewService,
    /** The strategy's bets, so an answer that names one isn't sent as "outside the bets". */
    @Optional()
    @Inject(STRATEGY_LINK)
    private readonly strategy?: StrategyLinkPort,
  ) {}

  forIdea(ideaId: string): Promise<BetDecisionRow[]> {
    return this.store.forIdea(ideaId);
  }

  /**
   * Right after a grade is recorded on a Strategy fit piece (the gateway's `hub_submit_grades`),
   * so the same run's questions step already sees the check as held. Returns how many were raised.
   */
  async raiseAfterGrades(
    ideaId: string,
    ideaPieceId: string,
    runId: string | null,
  ): Promise<number> {
    const idea = await this.interviewStore.idea(ideaId);
    // An Opportunity's interview runs only for a section someone added.
    if (
      !idea ||
      (idea.state !== 'in_interview' && idea.state !== 'opportunity')
    )
      return 0;
    const view = (await this.pieces.view(
      idea.ownerUserId,
      ideaId,
    )) as unknown as { pieces: ViewPiece[] };
    const piece = view.pieces.find((p) => p.id === ideaPieceId);
    if (!piece) return 0;
    const [decisions, conflicts, questions] = await Promise.all([
      this.store.forIdea(ideaId),
      this.interviewStore.conflicts(ideaId),
      this.interviewStore.questions(ideaId),
    ]);
    const facts: BetPieceFacts = {
      id: piece.id,
      agent: piece.piece.agent ?? '',
      state: piece.state,
      criteria: piece.criteria.map((c) => ({
        key: c.key,
        required: c.required,
        evidenceRule: c.evidenceRule,
        verdict: c.verdict,
        evidence: c.evidence,
      })),
    };
    const candidates = outsideBetsCandidates({
      piece: facts,
      decisions,
      conflictHeld: heldByConflict(conflicts, piece.id),
      questions,
    });
    if (!candidates.length) return 0;
    const outside = await this.withoutNamedBets(ideaId, piece.id, candidates);
    if (!outside.length) return 0;
    const decider = await this.pieces.productOwnerUserId(ideaId);
    if (decider == null || !(await this.hasHub(decider))) return 0;
    let raised = 0;
    for (const c of outside) {
      const id = await this.store.insert({
        ideaId,
        ideaPieceId: piece.id,
        runId,
        criterionKey: c.criterionKey,
        deciderUserId: decider,
        reason: c.reason.slice(0, BET_DECISION_LIMITS.REASON_MAX),
        answerEvidenceIds: c.answerEvidenceIds,
      });
      if (!id) continue;
      raised += 1;
      // As a passed card does: the decider hears of it, unless it is their own idea (it shows on
      // its page and in their Needs you anyway).
      if (decider !== idea.ownerUserId) {
        await this.needsYou.notify({
          userId: decider,
          kind: 'passed_to_you',
          ideaId,
          questionId: null,
          actorUserId: null,
          text: `"${idea.title}" needs your decision: is it worth doing outside the strategy bets?`.slice(
            0,
            PASS_LIMITS.TEXT_MAX,
          ),
        });
      }
      this.logger.info(
        `[PRODUCT_HUB_BET_DECISION] raised id=${id} idea=${ideaId} piece=${piece.id} check=${c.criterionKey}`,
      );
    }
    return raised;
  }

  /** Decisions waiting on me, folded to what deciding needs. */
  async heldBy(userId: number) {
    const rows = await this.store.heldBy(userId);
    const out = [];
    for (const d of rows) out.push(await this.item(d));
    return out;
  }

  async countHeldBy(userId: number): Promise<number> {
    return (await this.store.heldBy(userId)).length;
  }

  /** The product owner accepts or declines. Every rule here is code (rule 3). */
  async decide(
    userId: number,
    decisionId: string,
    accept: boolean,
    note?: unknown,
  ) {
    if (!(await this.hasHub(userId)))
      throw new ForbiddenException('The Product Hub is not on for you.');
    const d = await this.store.get(decisionId);
    if (!d || d.deciderUserId !== userId) throw new NotFoundException(GONE);
    if (d.status !== 'open') {
      throw new ConflictException(
        'This was already decided. Refresh to see the latest.',
      );
    }
    const piece = await this.pieceOf(d);
    const criterion = piece?.criteria.find((c) => c.key === d.criterionKey);
    if (
      (d.ideaState !== 'in_interview' && d.ideaState !== 'opportunity') ||
      !piece ||
      piece.state !== 'open' ||
      !criterion ||
      criterion.verdict === 'met'
    ) {
      await this.store.settle(d.id, {
        status: 'withdrawn',
        decidedByUserId: null,
        note: null,
      });
      throw new ConflictException(
        'No longer needed: this check was settled another way.',
      );
    }
    const text = words(note, BET_DECISION_LIMITS.NOTE_MAX) || null;
    const claimed = await this.store.settle(d.id, {
      status: accept ? 'accepted' : 'declined',
      decidedByUserId: userId,
      note: text,
    });
    if (!claimed) {
      throw new ConflictException(
        'This was already decided. Refresh to see the latest.',
      );
    }
    const name =
      (await this.needsYou.names([userId])).get(userId) ?? 'the product owner';
    if (accept) {
      // A source in code's name: with the owner's answer it meets `answer_and_source`, and the
      // piece locks through the lock rule if every other required check is met.
      await this.pieces.recordOutsideBetsAccepted(d.ideaId, d.ideaPieceId, {
        check: BET_DECISION_CHECK,
        criterionKey: d.criterionKey,
        quote: `Outside the bets: ${d.reason} (accepted by ${name})`,
        sourceRef: `${BET_DECISION_SOURCE_REF}:${d.id}`,
        sourceLabel: `${name}'s decision: worth doing outside the strategy bets`,
      });
    } else {
      await this.pieces.withdrawFromCheck(
        d.ideaId,
        d.ideaPieceId,
        d.answerEvidenceIds,
        userId,
        `Declined by ${name}: ${text ?? 'it should name a strategy bet.'}`,
      );
    }
    if (userId !== d.ownerUserId) {
      await this.notifyOwner(
        d,
        userId,
        accept
          ? `${name} accepted "${d.ideaTitle}" as worth doing outside the strategy bets.`
          : `${name} declined "${d.ideaTitle}" as outside the strategy bets${text ? `: "${text}"` : '.'} Name the bet it serves.`,
      );
    }
    this.logger.info(
      `[PRODUCT_HUB_BET_DECISION] ${accept ? 'accepted' : 'declined'} id=${d.id} idea=${d.ideaId} by=${userId}`,
    );
    // As an answer does: a quick pass on the piece grades and asks what's next (for the owner).
    void this.interviews.continueFor(
      d.ownerUserId,
      d.ideaId,
      'answer',
      d.ideaPieceId,
    );
    return { ok: true, status: accept ? 'accepted' : 'declined' };
  }

  // ── Inside ───────────────────────────────────────────────────────────────────

  /**
   * Candidates whose answer names a bet in the strategy are not "outside the bets": code records
   * that bet's statement as the check's source (with the owner's answer it meets
   * `answer_and_source`), and only the rest go to the product owner.
   */
  private async withoutNamedBets<
    T extends { criterionKey: string; reason: string; answers?: string[] },
  >(ideaId: string, ideaPieceId: string, candidates: T[]): Promise<T[]> {
    if (!this.strategy) return candidates;
    const statements: StrategyStatement[] =
      (await this.strategy.statements().catch(() => null))?.statements ?? [];
    if (!statements.length) return candidates;
    const rest: T[] = [];
    for (const c of candidates) {
      const bet = betNamedIn(c.answers ?? [c.reason], statements);
      if (!bet) {
        rest.push(c);
        continue;
      }
      await this.pieces.recordOutsideBetsAccepted(ideaId, ideaPieceId, {
        check: BET_NAMED_CHECK,
        criterionKey: c.criterionKey,
        quote: bet.statement,
        sourceRef: `strategy_element:${bet.id}`,
        sourceLabel: strategyLabel(bet),
      });
      this.logger.info(
        `[PRODUCT_HUB_BET_DECISION] answer names bet idea=${ideaId} piece=${ideaPieceId} check=${c.criterionKey} element=${bet.id}`,
      );
    }
    return rest;
  }

  private async pieceOf(d: HeldBetDecision): Promise<ViewPiece | undefined> {
    const view = (await this.pieces.view(
      d.ownerUserId,
      d.ideaId,
    )) as unknown as { pieces: ViewPiece[] };
    return view.pieces.find((p) => p.id === d.ideaPieceId);
  }

  private async item(d: HeldBetDecision) {
    const piece = await this.pieceOf(d).catch(() => undefined);
    const check = piece?.criteria.find((c) => c.key === d.criterionKey);
    return {
      id: d.id,
      ideaId: d.ideaId,
      ideaTitle: d.ideaTitle,
      owner: { userId: d.ownerUserId, name: d.ownerName ?? null },
      piece: piece?.piece.name ?? null,
      check: { key: d.criterionKey, label: check?.label ?? d.criterionKey },
      reason: d.reason,
      createdAt: d.createdAt,
    };
  }

  private async notifyOwner(d: HeldBetDecision, actor: number, text: string) {
    if (!(await this.hasHub(d.ownerUserId))) return;
    await this.needsYou.notify({
      userId: d.ownerUserId,
      kind: 'answered',
      ideaId: d.ideaId,
      questionId: null,
      actorUserId: actor,
      text: text.slice(0, PASS_LIMITS.TEXT_MAX),
    });
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }
}
