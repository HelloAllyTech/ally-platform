import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  INTERVIEW_LIMITS,
  type InterviewTrigger,
} from '../interview/interview.constants';
import { InterviewService } from '../interview/interview.service';
import { BetDecisionService } from '../interview/bet-decision.service';
import {
  INTERVIEW_STORE,
  type InterviewStorePort,
} from '../interview/interview.store';
import { ReviewWork } from './review-work';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { PieceStateService } from '../pieces/piece-state.service';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import { PASS_LIMITS, type MoveKind } from './needs-you.constants';
import {
  chainLength,
  chainPeople,
  countsFor,
  countsKind,
  creditLine,
  passDecision,
  sendBackTarget,
  whyYou,
  type CheckRule,
} from './needs-you.rules';
import {
  NEEDS_YOU_STORE,
  type HeldCard,
  type MoveRow,
  type NeedsYouStorePort,
} from './needs-you.store';
import { QUESTION_RANK } from '../question-budget/question-budget.rules';
import { QuestionBudgetService } from '../question-budget/question-budget.service';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import { HubGeneratorService } from '../generator/generator.service';
import { OwnerDecisionsService } from '../owner-decisions/owner-decisions.service';

const GONE =
  'This question is no longer with you. Refresh to see where it is now.';

const words = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

const SETTLED = ['answered', 'not_sure', 'skipped'];

/**
 * The Opportunity code in an update written before updates carried `opportunityId`. ally-be
 * writes it at the start for `choose_leader` and `leading` (`OPP-0142 "…" needs a leader…`,
 * `You lead OPP-0142 "…"`) and after the title for `opportunity` (`… is an Opportunity: OPP-0142.`),
 * so the code is the first one outside the quoted title. Other kinds name no Opportunity.
 */
export const codeFromText = (kind: string, text: string): string | null => {
  if (!['opportunity', 'choose_leader', 'leading'].includes(kind)) return null;
  const outside = text.replace(/"[^"]*"/g, '""');
  return /\bOPP-\d+\b/.exec(outside)?.[0] ?? null;
};

const CHOOSE_LEADER = ' Choose its leader.';

/**
 * "…is an Opportunity: OPP-0142. Choose its leader." was true when it was written; once a leader
 * is chosen the update says who leads it instead.
 */
export const withLeader = (
  u: {
    kind: string;
    text: string;
    leaderUserId?: number | null;
    leaderName?: string | null;
  },
  me: number,
): string => {
  if (u.kind !== 'opportunity' || !u.leaderUserId) return u.text;
  if (!u.text.endsWith(CHOOSE_LEADER)) return u.text;
  const who =
    Number(u.leaderUserId) === me ? 'you' : (u.leaderName ?? 'someone');
  return `${u.text.slice(0, -CHOOSE_LEADER.length)} Led by ${who}.`;
};

/** The pieces view as far as passing reads it (chunk 05's view, plus `expertiseTagId`). */
interface PieceView {
  pieces: {
    id: string;
    piece: { id: string; key: string; name: string };
    state: 'open' | 'locked';
    criteria: {
      key: string;
      label: string;
      required: boolean;
      answeredBy: CheckRule['answeredBy'];
      expertiseTagId: string | null;
      verdict: 'met' | 'partly_met' | 'missing';
      evidence: {
        quote: string | null;
        counts: boolean;
        withdrawn: unknown;
        grade: string;
      }[];
    }[];
  }[];
}

/**
 * Passing questions and Needs you (chunk 07). The idea's owner passes a card to someone who can
 * answer it; that person answers it, says Not sure, passes it on (a chain, CHAIN_MAX long) or sends
 * it back. One holder per card at a time, every move recorded, every rule in code (rule 3).
 *
 * While the Hub is Dark only people who hold PRODUCT_HUB can be passed a card, see Needs you or
 * get a Hub update (CONTEXT rule 9): nothing reaches anyone else.
 */
/** One Roadmap feed row (revamp R8 reads Stuck from it). */
type FeedItem = Awaited<
  ReturnType<OpportunitiesService['feed']>
>['items'][number];

@Injectable()
export class NeedsYouService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(NeedsYouService.name);

  constructor(
    @Inject(NEEDS_YOU_STORE) private readonly store: NeedsYouStorePort,
    @Inject(INTERVIEW_STORE)
    private readonly interviewStore: InterviewStorePort,
    private readonly interviews: InterviewService,
    private readonly pieces: PieceStateService,
    private readonly toggles: FeatureToggleService,
    private readonly settings: ProductHubSettingsService,
    /** "Outside the strategy bets" decisions the product owner holds (absent in older specs). */
    @Optional() private readonly bets?: BetDecisionService,
    /** The Roadmap feed: the leader choices that wait on me (absent in older specs). */
    @Optional() private readonly opportunities?: OpportunitiesService,
    /** Revamp R7: edits to review and replies waiting (absent in older specs). */
    @Optional() private readonly review?: ReviewWork,
    /** 12-15 (HP11): the product owners' decisions and work assigned (absent in older specs). */
    @Optional() private readonly ownerDecisions?: OwnerDecisionsService,
    /** Chunk 13g: questions on drafts the Hub agent wrote (absent in older specs). */
    @Optional() private readonly generator?: HubGeneratorService,
    /** Decision cards agents post, shown one at a time in Decisions (absent in older specs). */
    @Optional() private readonly decisionCards?: DecisionCardsService,
    /** 12-29: the day's questions for whoever decides (absent in older specs: no limit). */
    @Optional() private readonly budget?: QuestionBudgetService,
  ) {}

  onModuleInit(): void {
    this.budget?.registerSource('needs-you', async (userId) => [
      ...(await this.store.held(userId)).map((c) => ({
        kind: 'passed' as const,
        id: c.id,
        rank: QUESTION_RANK.person,
        since: c.heldSince,
      })),
      ...((await this.bets?.heldBy(userId)) ?? []).map((d) => ({
        kind: 'bet' as const,
        id: d.id,
        rank: QUESTION_RANK.person,
        since: d.createdAt,
      })),
    ]);
  }

  /** Passed to me, within the day's questions. */
  private async heldNow(userId: number): Promise<HeldCard[]> {
    const cards = await this.store.held(userId);
    return this.budget
      ? this.budget.only(userId, 'passed', cards, (c) => c.id)
      : cards;
  }

  private async betsNow(userId: number) {
    const bets = this.bets ? await this.bets.heldBy(userId) : [];
    return this.budget
      ? this.budget.only(userId, 'bet', bets, (b) => b.id)
      : bets;
  }

  // ── Reads ────────────────────────────────────────────────────────────────────

  /** What waits on me (oldest first), each folded to what its question needs, and my updates. */
  async list(userId: number) {
    await this.assertHub(userId);
    const feed = await this.feed(userId);
    const leaders = this.leaderDecisions(feed);
    const cards = await this.heldNow(userId);
    const day = this.budget ? await this.budget.today(userId) : null;
    const moves = await this.store.moves(cards.map((c) => c.id));
    const items = [];
    for (const card of cards) {
      items.push(
        await this.item(
          userId,
          card,
          moves.filter((m) => m.questionId === card.id),
        ),
      );
    }
    const updates = await this.store.updates(userId, PASS_LIMITS.UPDATES_MAX);
    const owner = this.ownerDecisions
      ? await this.ownerDecisions.decisionsFor(userId)
      : { owner: [], assigned: [] };
    return {
      items,
      /**
       * 12-29: the day's questions, from every agent and person together, for someone who decides
       * (null for everyone else): how many were asked, and how many wait for another day.
       */
      questionDay: day && {
        limit: day.limit,
        asked: day.asked,
        waiting: day.waiting,
      },
      /** Ideas whose owner says they're worth doing outside the strategy bets: I decide. */
      betDecisions: await this.betsNow(userId),
      /**
       * Opportunities whose leader waits on me, by the rule the Roadmap list's red dot uses
       * (`youChoose`), not by which update was written: the idea owner who chooses gets an
       * `opportunity` update, never a `choose_leader` one, and an update can scroll away.
       */
      leaderDecisions: leaders,
      /** Revamp R7: PRD sections where the Hub's newer text waits on someone's edit. */
      edits: await this.edits(userId),
      /** Revamp R7: draft margin threads whose latest word is someone else's. */
      replies: this.review ? await this.review.replies(userId) : [],
      /** Revamp R8: my ideas with nothing left to ask, waiting for me to make them Opportunities. */
      ready: await this.ready(userId),
      /** Revamp R8: Opportunities I lead (or own, leaderless) sitting in To build too long. */
      stuck: this.stuck(userId, feed),
      /** 12-15 (HP11): ideas waiting on me as a product owner. */
      ownerDecisions: owner.owner,
      /** 12-15 (HP11): Opportunities a product owner assigned to me, not opened yet. */
      assigned: owner.assigned,
      /** Chunk 13g: questions on drafts the Hub agent wrote, waiting on me. */
      draftQuestions: this.generator
        ? await this.generator.questionsFor(userId)
        : [],
      /** Piece 9: the Hub agent's candidate cards, for the product owners. */
      candidates: this.generator
        ? await this.generator.candidatesFor(userId)
        : [],
      secondsPerCard: PASS_LIMITS.SECONDS_PER_CARD,
      updates: updates.map((u) => ({
        id: u.id,
        kind: u.kind,
        ideaId: u.ideaId,
        questionId: u.questionId,
        actorName: u.actorName,
        // The Opportunity it names. Rows from before the column read the code off the text.
        opportunityId: u.opportunityId ?? null,
        opportunityCode: u.opportunityCode ?? codeFromText(u.kind, u.text),
        text: withLeader(u, userId),
        unread: !u.readAt,
        createdAt: u.createdAt,
      })),
      unread: updates.filter((u) => !u.readAt).length,
    };
  }

  async count(userId: number) {
    await this.assertHub(userId);
    const day = this.budget ? await this.budget.today(userId) : null;
    // Counted from the lists when a day's limit applies, so the badge and the page agree.
    const decisions = day
      ? (await this.betsNow(userId)).length
      : this.bets
        ? await this.bets.countHeldBy(userId)
        : 0;
    const feed = await this.feed(userId);
    const leaders = this.leaderDecisions(feed).length;
    const edits = (await this.edits(userId)).length;
    const replies = this.review
      ? (await this.review.replies(userId)).length
      : 0;
    const ready = (await this.ready(userId)).length;
    const stuck = this.stuck(userId, feed).length;
    const questions =
      (day
        ? (await this.heldNow(userId)).length
        : await this.store.heldCount(userId)) +
      decisions +
      leaders;
    const owned = this.ownerDecisions
      ? await this.ownerDecisions.countFor(userId)
      : { owner: 0, assigned: 0 };
    const draftQuestions = this.generator
      ? (await this.generator.questionsFor(userId)).length
      : 0;
    const candidates = this.generator
      ? await this.generator.candidateCount(userId)
      : 0;
    const cards = this.decisionCards
      ? (await this.decisionCards.count(userId)).count
      : 0;
    return {
      count:
        cards +
        questions +
        edits +
        replies +
        ready +
        stuck +
        owned.owner +
        owned.assigned +
        draftQuestions +
        candidates,
      // Revamp R7/R8: the panel's rows (only where this ally-be reads them).
      ...(this.review ? { questions, edits, replies, ready, stuck } : {}),
      // 12-15 (HP11): the product owners' decisions and assigned work.
      ...(this.ownerDecisions
        ? { ownerDecisions: owned.owner, assigned: owned.assigned }
        : {}),
      ...(this.generator ? { draftQuestions, candidates } : {}),
      ...(this.decisionCards ? { cards } : {}),
    };
  }

  private async edits(userId: number) {
    return this.review ? this.review.edits(userId) : [];
  }

  /** Each Opportunity whose leader I choose now: the feed's `youChoose`, oldest first. */
  /** The Roadmap feed, read once per call (leader choices and Stuck both come from it). */
  private async feed(userId: number): Promise<FeedItem[]> {
    return this.opportunities
      ? (await this.opportunities.feed(userId)).items
      : [];
  }

  /**
   * Revamp R8, "Ready for next step": my ideas In interview whose needed pieces are all agreed,
   * waiting for me to make them Opportunities (the draft's own "Make it an Opportunity" rule).
   */
  private async ready(userId: number) {
    if (!this.review) return [];
    const ideas = await this.review.interviewing(userId);
    const out = [];
    for (const i of ideas) {
      const pending = await this.pieces
        .opportunityPending(i.ideaId)
        .catch(() => false);
      // 12-15 (HP11): a settled idea goes to the product owners by itself; only one they sent
      // back, reopened and settled again waits on me, to send again.
      if (
        pending &&
        this.ownerDecisions &&
        !(await this.ownerDecisions.readyToSendAgain(i.ideaId))
      )
        continue;
      if (pending)
        out.push({ ideaId: i.ideaId, title: i.title, since: i.updatedAt });
    }
    return out;
  }

  /**
   * Revamp R8, "Stuck": a Hub-born Opportunity still To build after `STUCK_DAYS`, asked of its
   * leader, or of its owner while it has none. Imported ones keep the old Roadmap's history.
   */
  private stuck(userId: number, feed: FeedItem[], now = new Date()) {
    if (!this.review) return [];
    const limit = PASS_LIMITS.STUCK_DAYS * 86_400_000;
    return feed
      .filter(
        (o) =>
          !o.imported &&
          o.stage === 'to_build' &&
          o.stageSince &&
          now.getTime() - new Date(o.stageSince).getTime() >= limit &&
          (o.leader ? o.leader.userId === userId : o.owner.userId === userId),
      )
      .map((o) => ({
        code: o.code,
        ideaId: o.ideaId,
        title: o.title,
        since: o.stageSince as Date | string,
        days: Math.floor(
          (now.getTime() - new Date(o.stageSince as Date | string).getTime()) /
            86_400_000,
        ),
      }))
      .sort((a, b) => b.days - a.days);
  }

  private leaderDecisions(items: FeedItem[]) {
    return items
      .filter((o) => o.youChoose)
      .map((o) => ({
        code: o.code,
        ideaId: o.ideaId,
        title: o.title,
        // The words the `choose_leader` update uses, so both read the same.
        text: `${o.code} "${o.title}" needs a leader. You choose it.`,
        since: o.becameAt,
      }))
      .sort(
        (a, b) => new Date(a.since).getTime() - new Date(b.since).getTime(),
      );
  }

  /**
   * Who this card can go to: everyone the Hub's pickers offer, those Settings lists for the piece first
   * (suggested), and whether their answer would count (Settings' "answered by").
   */
  async people(userId: number, questionId: string) {
    await this.assertHub(userId);
    const card = await this.cardOr404(questionId);
    this.assertCanMove(userId, card);
    const eligible = await this.eligible();
    const names = await this.store.names([...eligible]);
    const { checks, piece, answererIds } = await this.checksOf(card);
    const out = [];
    for (const id of eligible) {
      if (id === userId || id === card.holderUserId) continue;
      const listed = answererIds.includes(id);
      const counts = countsKind(
        countsFor(checks, id, card.ownerUserId, answererIds),
      );
      out.push({
        userId: id,
        name: names.get(id) ?? null,
        /** What Settings lists them for, when it is this piece. */
        tags: listed && piece ? [piece.piece.name] : [],
        suggested: listed,
        counts,
      });
    }
    // Whoever Settings lists for the piece first, in the order they are asked.
    const place = (id: number) => {
      const i = answererIds.indexOf(id);
      return i < 0 ? answererIds.length : i;
    };
    out.sort(
      (a, b) =>
        place(a.userId) - place(b.userId) ||
        (a.name ?? '').localeCompare(b.name ?? '') ||
        a.userId - b.userId,
    );
    return { people: out };
  }

  // ── Writes ───────────────────────────────────────────────────────────────────

  async pass(
    userId: number,
    questionId: string,
    toUserId: unknown,
    note: unknown,
  ) {
    await this.assertHub(userId);
    const to = Number(toUserId);
    if (!Number.isInteger(to) || to <= 0)
      throw new BadRequestException('Pick who to pass it to.');
    const card = await this.cardOr404(questionId);
    this.assertOpenIdea(card);
    const moves = await this.store.moves([card.id]);
    const text = words(note, PASS_LIMITS.NOTE_MAX) || null;
    const eligible = await this.eligible();

    // A check asked enough: its last card, already settled, goes out again as a new card.
    if (SETTLED.includes(card.status)) {
      await this.assertReaskable(userId, card);
      const decision = passDecision({
        card: { status: 'asked', holderUserId: null },
        actorId: userId,
        ownerId: card.ownerUserId,
        toUserId: to,
        eligible,
        moves: [],
      });
      if (!decision.ok) throw new BadRequestException(decision.message);
      const id = await this.store.insertPassedCopy(card.id, to);
      if (!id) throw new ConflictException(GONE);
      await this.moved({ ...card, id }, 'pass', userId, to, text);
      return this.list(userId);
    }

    const decision = passDecision({
      card,
      actorId: userId,
      ownerId: card.ownerUserId,
      toUserId: to,
      eligible,
      moves,
    });
    if (!decision.ok) throw new BadRequestException(decision.message);
    const wasAsked = card.status === 'asked';
    const ok = await this.store.passCard(
      card.id,
      {
        status: wasAsked ? 'asked' : 'passed',
        holderUserId: wasAsked ? null : card.holderUserId,
      },
      to,
    );
    if (!ok) throw new ConflictException(GONE);
    await this.moved(card, decision.kind, userId, to, text);
    // The owner's waiting card left them: their interview asks its next card.
    if (wasAsked)
      void this.interviews.continueFor(card.ownerUserId, card.ideaId, 'pass');
    return this.list(userId);
  }

  async sendBack(userId: number, questionId: string, reason: unknown) {
    await this.assertHub(userId);
    const card = await this.cardOr404(questionId);
    if (card.status !== 'passed' || card.holderUserId !== userId)
      throw new ConflictException(GONE);
    const moves = await this.store.moves([card.id]);
    const target = sendBackTarget(moves, userId);
    if (target == null) {
      throw new BadRequestException(
        "There's no one to send it back to. Answer it, say Not sure, or pass it to someone.",
      );
    }
    const why = words(reason, PASS_LIMITS.REASON_MAX) || null;
    const ok = await this.store.passCard(
      card.id,
      { status: 'passed', holderUserId: userId },
      target,
    );
    if (!ok) throw new ConflictException(GONE);
    await this.moved(card, 'send_back', userId, target, why);
    return this.list(userId);
  }

  async answer(userId: number, questionId: string, words_: unknown) {
    const answer = words(words_, INTERVIEW_LIMITS.ANSWER_MAX);
    if (!answer) throw new BadRequestException('Write your answer first.');
    return this.settle(userId, questionId, 'answered', answer, 'answer');
  }

  async notSure(userId: number, questionId: string, note: unknown) {
    return this.settle(
      userId,
      questionId,
      'not_sure',
      words(note, INTERVIEW_LIMITS.ANSWER_MAX) || null,
      'not_sure',
    );
  }

  async skip(userId: number, questionId: string) {
    return this.settle(userId, questionId, 'skipped', null, 'skip');
  }

  /**
   * The product owner decides an "outside the strategy bets" answer: accept (it counts as the
   * check's source) or decline (the owner is asked to name a bet). Returns Needs you as it stands.
   */
  async decideBet(
    userId: number,
    decisionId: string,
    accept: boolean,
    note?: unknown,
  ) {
    await this.assertHub(userId);
    if (!this.bets) throw new NotFoundException(GONE);
    await this.bets.decide(userId, decisionId, accept, note);
    return this.list(userId);
  }

  async readUpdates(userId: number) {
    await this.assertHub(userId);
    await this.store.markRead(userId);
    return { ok: true };
  }

  // ── Inside ───────────────────────────────────────────────────────────────────

  private async settle(
    userId: number,
    questionId: string,
    status: 'answered' | 'not_sure' | 'skipped',
    answer: string | null,
    trigger: InterviewTrigger,
  ) {
    await this.assertHub(userId);
    const card = await this.cardOr404(questionId);
    const ok = await this.store.settleHeld(card.id, userId, status, answer);
    if (!ok) throw new ConflictException(GONE);
    await this.store.insertMove({
      questionId: card.id,
      ideaId: card.ideaId,
      kind: status as MoveKind,
      fromUserId: userId,
      toUserId: null,
      note: status === 'not_sure' ? answer : null,
    });
    if (userId !== card.ownerUserId) {
      const name = (await this.store.names([userId])).get(userId) ?? 'Someone';
      const text =
        status === 'answered'
          ? await this.credit(card, userId, name)
          : status === 'not_sure'
            ? `${name} wasn't sure about "${card.text}"${answer ? `: "${answer}"` : '.'}`
            : `${name} skipped "${card.text}".`;
      await this.notify(card.ownerUserId, 'answered', card, userId, text);
    }
    // As an owner's answer does: a quick pass grades it and asks the next card (for the owner).
    // Chunk 09: the pass grades the piece the card was for first.
    void this.interviews.continueFor(
      card.ownerUserId,
      card.ideaId,
      trigger,
      card.ideaPieceId,
    );
    return this.list(userId);
  }

  /** Records a move and tells the people it reaches (only Hub holders; rule 9). */
  private async moved(
    card: HeldCard,
    kind: MoveKind,
    from: number,
    to: number,
    note: string | null,
  ) {
    await this.store.insertMove({
      questionId: card.id,
      ideaId: card.ideaId,
      kind,
      fromUserId: from,
      toUserId: to,
      note,
    });
    const names = await this.store.names([from, to]);
    const fromName = names.get(from) ?? 'Someone';
    const toName = names.get(to) ?? 'someone';
    if (kind === 'send_back') {
      await this.notify(
        to,
        'sent_back',
        card,
        from,
        `${fromName} sent back "${card.text}"${note ? `: "${note}"` : '.'}`,
      );
    } else {
      // The owner's own idea lives in its conversation, not in their Needs you.
      if (to !== card.ownerUserId) {
        await this.notify(
          to,
          'passed_to_you',
          card,
          from,
          `${fromName} passed you a question on "${card.ideaTitle}".`,
        );
      }
      if (kind === 'pass_on' && card.ownerUserId !== from) {
        await this.notify(
          card.ownerUserId,
          'passed_to_you',
          card,
          from,
          `${fromName} passed your question on to ${toName}.`,
        );
      }
    }
    this.logger.info(
      `[PRODUCT_HUB_PASS] ${kind} question=${card.id} idea=${card.ideaId} from=${from} to=${to}`,
    );
  }

  private async notify(
    userId: number,
    kind: Parameters<NeedsYouStorePort['notify']>[0]['kind'],
    card: HeldCard,
    actor: number | null,
    text: string,
  ) {
    if (!(await this.hasHub(userId))) return;
    await this.store.notify({
      userId,
      kind,
      ideaId: card.ideaId,
      questionId: card.id,
      actorUserId: actor,
      text: text.slice(0, PASS_LIMITS.TEXT_MAX),
    });
  }

  /** One waiting card, folded to what its question needs (rule 2: Hub content only). */
  private async item(userId: number, card: HeldCard, moves: MoveRow[]) {
    const lastIn = [...moves]
      .reverse()
      .find(
        (m) =>
          m.toUserId === userId &&
          (m.kind === 'pass' || m.kind === 'pass_on' || m.kind === 'send_back'),
      );
    const sentBack = lastIn?.kind === 'send_back';
    const chain = chainPeople(moves, card.ownerUserId);
    const back = sendBackTarget(moves, userId);
    const names = await this.store.names([
      ...chain,
      ...(lastIn?.fromUserId ? [lastIn.fromUserId] : []),
      ...(back ? [back] : []),
      userId,
    ]);
    const { view, piece, checks, answererIds } = await this.checksOf(card);
    const counts = countsFor(checks, userId, card.ownerUserId, answererIds);
    const passerName = lastIn?.fromUserId
      ? (names.get(lastIn.fromUserId) ?? null)
      : null;
    const me = names.get(userId) ?? 'You';
    const ownerName = card.ownerName ?? 'The idea owner';
    const keys = new Set(card.criterionKeys);
    const related = (await this.interviewStore.questions(card.ideaId))
      .filter(
        (q) =>
          q.id !== card.id &&
          q.status === 'answered' &&
          !!q.answer &&
          q.criterionKeys.some((k) => keys.has(k)),
      )
      .slice(-3)
      .map((q) => ({
        text: q.text,
        answer: q.answer,
        by: q.answeredByName ?? null,
      }));
    return {
      id: card.id,
      ideaId: card.ideaId,
      ideaTitle: card.ideaTitle,
      owner: { userId: card.ownerUserId, name: card.ownerName },
      question: {
        text: card.text,
        why: card.why,
        researchNote: card.researchNote,
        format: card.format,
        options: card.options,
      },
      checks: checks.map((c) => ({ key: c.key, label: c.label })),
      from: {
        userId: lastIn?.fromUserId ?? null,
        name: passerName,
        note: lastIn?.note ?? null,
      },
      sentBack,
      chain: chain.map((id) => names.get(id) ?? null),
      passes: chainLength(moves),
      canPassOn: chainLength(moves) < PASS_LIMITS.CHAIN_MAX,
      sendBackTo: back ? { userId: back, name: names.get(back) ?? null } : null,
      whyYou: whyYou({
        answersFor: answererIds.includes(userId)
          ? (piece?.piece.name ?? null)
          : null,
        named: lastIn?.kind === 'pass' && lastIn.fromUserId == null,
        movedOn: !!lastIn && lastIn.fromUserId == null,
        passerName,
        note: lastIn?.note ?? null,
        sentBack,
        reason: sentBack ? (lastIn?.note ?? null) : null,
      }),
      counts: countsKind(counts),
      credit: creditLine({
        name: me,
        ownerName,
        checkLabels: checks.map((c) => c.label),
        counts: countsKind(counts),
      }),
      heldSince: card.heldSince,
      /** The piece, folded: its checks with what's met, this card's checks marked. */
      piece: piece
        ? {
            name: piece.piece.name,
            state: piece.state,
            met: piece.criteria.filter((c) => c.verdict === 'met').length,
            total: piece.criteria.length,
            checks: piece.criteria.map((c) => ({
              key: c.key,
              label: c.label,
              verdict: c.verdict,
              yours: keys.has(c.key),
              quote:
                c.verdict === 'met'
                  ? (c.evidence.find(
                      (e) => !e.withdrawn && e.counts && e.grade === 'met',
                    )?.quote ?? null)
                  : null,
            })),
          }
        : null,
      otherPieces: view.pieces
        .filter((p) => p.id !== card.ideaPieceId)
        .map((p) => ({ name: p.piece.name, state: p.state })),
      related,
    };
  }

  private async checksOf(card: HeldCard) {
    const view = (await this.pieces.view(
      card.ownerUserId,
      card.ideaId,
    )) as unknown as PieceView;
    const piece = view.pieces.find((p) => p.id === card.ideaPieceId) ?? null;
    const checks: CheckRule[] = (piece?.criteria ?? [])
      .filter((c) => card.criterionKeys.includes(c.key))
      .map((c) => ({
        key: c.key,
        label: c.label,
        answeredBy: c.answeredBy,
      }));
    const answererIds = await this.store.answererIds(card);
    return { view, piece, checks, answererIds };
  }

  /** A settled card goes out again only for a check still open, asked enough, and not out already. */
  private async assertReaskable(userId: number, card: HeldCard) {
    if (card.ownerUserId !== userId) throw new ConflictException(GONE);
    const { piece } = await this.checksOf(card);
    const open = (piece?.criteria ?? [])
      .filter((c) => c.required && c.verdict !== 'met')
      .map((c) => c.key);
    const questions = await this.interviewStore.questions(card.ideaId);
    const out = new Set(
      questions
        .filter((q) => q.status === 'passed')
        .flatMap((q) => q.criterionKeys),
    );
    const live = card.criterionKeys.filter(
      (k) => open.includes(k) && !out.has(k),
    );
    if (!live.length || piece?.state === 'locked') {
      throw new BadRequestException(
        'That question is settled or already with someone. Nothing to pass.',
      );
    }
  }

  private assertCanMove(userId: number, card: HeldCard) {
    const owner = card.ownerUserId === userId;
    const holder = card.status === 'passed' && card.holderUserId === userId;
    if (
      !holder &&
      !(owner && (card.status === 'asked' || SETTLED.includes(card.status)))
    )
      throw new NotFoundException(GONE);
  }

  /** An Opportunity's cards come only from a section someone added, so they may be passed too. */
  private assertOpenIdea(card: HeldCard) {
    if (card.ideaState !== 'in_interview' && card.ideaState !== 'opportunity')
      throw new BadRequestException(
        "This idea isn't being interviewed now, so its questions can't be passed.",
      );
  }

  private async cardOr404(questionId: string): Promise<HeldCard> {
    const card = await this.store.card(questionId);
    if (!card) throw new NotFoundException(GONE);
    return card;
  }

  /** Who a card can reach: platform admins who hold PRODUCT_HUB (Dark: the owner's chosen few). */
  private async eligible(): Promise<Set<number>> {
    return new Set((await this.settings.peopleOptions()).map((p) => p.userId));
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  /** Every route already needs the toggle; the service checks again (rule 8). */
  private async assertHub(userId: number) {
    if (!(await this.hasHub(userId)))
      throw new ForbiddenException('The Product Hub is not on for you.');
  }

  private async credit(card: HeldCard, userId: number, name: string) {
    const { checks, answererIds } = await this.checksOf(card);
    const counts = countsKind(
      countsFor(checks, userId, card.ownerUserId, answererIds),
    );
    return creditLine({
      name,
      ownerName: 'you',
      checkLabels: checks.map((c) => c.label),
      counts,
    });
  }
}
