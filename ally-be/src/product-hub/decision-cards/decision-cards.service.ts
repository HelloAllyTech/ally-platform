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
import { QUESTION_RANK } from '../question-budget/question-budget.rules';
import { QuestionBudgetService } from '../question-budget/question-budget.service';
import {
  DECISION_CARD_STORE,
  type DecisionCardRow,
  type DecisionCardStorePort,
} from './decision-cards.store';
import {
  answerProblem,
  cardProblem,
  queueOrder,
  visibleQueue,
  type DecisionAnswer,
  type NewDecisionCard,
} from './decision-cards.rules';

const NOT_FOUND = "We couldn't find that decision.";
const OFF = 'The Product Hub is not on for you.';

/**
 * Called once a card is answered (and again if it is reopened and answered again), so the agent
 * that posted it carries on. A handler must be safe to run twice. A failure is recorded on the
 * card (`resumeError`) and never undoes the person's answer.
 */
export type DecisionCardResume = (
  card: DecisionCardRow,
  ctx: { reopened: boolean },
) => Promise<void>;

/**
 * A resume handler throws this when the agent could not take the answer and nothing was acted on
 * (not "it took it and a later step failed"). The card goes back to open, with the reason on it
 * (`resumeError`), so the person is asked again instead of losing the answer.
 */
export class DecisionCardRetry extends Error {}

/** What a card looks like to the page. `position` and `total` drive "Card 1 of N". */
export interface DecisionCardNext {
  card: DecisionCardRow | null;
  position: number;
  total: number;
}

/**
 * Decisions, the one inbox for what agents need from a person (docs/product-hub/decisions-inbox-plan.md).
 * - `post` is how any agent asks: the card must carry a recommendation with its reason, a
 *   consequence on every option and a source link (rules), and posting the same `externalRef`
 *   twice is safe. Nobody without PRODUCT_HUB is ever given a card (rule 9).
 * - The first answer wins. Skip moves a card to the back of the queue. Cards never expire.
 * - Answering runs the source's registered resume handler; reopening runs it again on the next answer.
 */
@Injectable()
export class DecisionCardsService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    DecisionCardsService.name,
  );
  private readonly resumes = new Map<string, DecisionCardResume>();
  /** Sources whose agent acts once and cannot take an answer back: their cards can't be reopened. */
  private readonly oneWay = new Set<string>();
  private readonly syncs: Array<(userId: number) => Promise<void>> = [];

  constructor(
    @Inject(DECISION_CARD_STORE) private readonly store: DecisionCardStorePort,
    private readonly toggles: FeatureToggleService,
    /** 12-29: the day's questions (absent in older specs: no limit). */
    @Optional() private readonly budget?: QuestionBudgetService,
  ) {}

  onModuleInit(): void {
    this.budget?.registerSource('decision-cards', async (userId) =>
      (await this.queue(userId)).map((c) => ({
        kind: 'card' as const,
        id: c.id,
        rank:
          c.priority === 'blocking'
            ? QUESTION_RANK.blocking
            : c.priority === 'low'
              ? QUESTION_RANK.low
              : QUESTION_RANK.normal,
        since: c.createdAt,
        ...(c.source === 'hub_prd_question' ? { prd: 'spare' as const } : {}),
      })),
    );
  }

  /** Every open card of theirs, in order, whatever the day's limit. */
  private async queue(userId: number): Promise<DecisionCardRow[]> {
    if (!(await this.hasHub(userId))) return [];
    await this.sync(userId);
    return queueOrder(await this.store.open(userId));
  }

  /** The ones to show now: the queue, within the day's questions for someone who decides. */
  private async shown(userId: number): Promise<DecisionCardRow[]> {
    const cards = await this.queue(userId);
    // The day's questions already bound what shows, so the cap a source has is for everyone else.
    return this.budget && (await this.budget.today(userId))
      ? this.budget.only(userId, 'card', cards, (c) => c.id)
      : visibleQueue(cards);
  }

  /**
   * A source registers how its agent carries on after an answer. `reopenable: false` is for an agent
   * that acts once and cannot take it back; its decided cards cannot be reopened.
   */
  registerResume(
    source: string,
    handler: DecisionCardResume,
    opts: { reopenable?: boolean } = {},
  ): void {
    this.resumes.set(source, handler);
    if (opts.reopenable === false) this.oneWay.add(source);
  }

  /**
   * A source that keeps its own questions registers how they become cards: called for a person
   * before their queue is read, so Decisions is current. A failure is logged and never blocks a read.
   */
  registerSync(sync: (userId: number) => Promise<void>): void {
    this.syncs.push(sync);
  }

  /** My open cards from one source (a sync uses it to withdraw what is no longer asked). */
  async openBySource(
    userId: number,
    source: string,
  ): Promise<DecisionCardRow[]> {
    return (await this.store.open(userId)).filter((c) => c.source === source);
  }

  /** My cards from one source, decided ones too, for an agent whose memory is its cards. */
  allBySource(userId: number, source: string): Promise<DecisionCardRow[]> {
    return this.store.bySource(userId, source);
  }

  private async sync(userId: number): Promise<void> {
    for (const run of this.syncs) {
      try {
        await run(userId);
      } catch (e) {
        this.logger.error(
          `Decision card sync failed: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
    }
  }

  /** Posts a card. `posted: false` when the recipient has no Hub (nothing is stored). */
  async post(
    card: NewDecisionCard,
  ): Promise<{ posted: boolean; id?: string; created?: boolean }> {
    const problem = cardProblem(card);
    if (problem) throw new BadRequestException(problem);
    if (!(await this.hasHub(card.recipientUserId))) return { posted: false };
    const { row, created } = await this.store.insert(card);
    return { posted: true, id: row.id, created };
  }

  /** What an agent reads to learn the answer to a card it posted (`status`, `answer`). */
  async forAgent(
    source: string,
    externalRef: string,
  ): Promise<DecisionCardRow> {
    const card = await this.store.byRef(source, externalRef);
    if (!card) throw new NotFoundException(NOT_FOUND);
    return card;
  }

  /** An agent takes back a card that no longer matters. */
  withdraw(source: string, externalRef: string): Promise<boolean> {
    return this.store.withdraw(source, externalRef);
  }

  /**
   * The card to decide now, with where it stands in the queue. `exclude` holds cards decided a
   * moment ago whose answer is still waiting out its Undo, so the next one shows meanwhile.
   */
  async next(
    userId: number,
    exclude: string[] = [],
  ): Promise<DecisionCardNext> {
    await this.assertHub(userId);
    const skip = new Set(exclude);
    const queue = (await this.shown(userId)).filter((c) => !skip.has(c.id));
    return {
      card: queue[0] ?? null,
      position: queue.length ? 1 : 0,
      total: queue.length,
    };
  }

  /** The cards waiting on a person, in the order they will see them (for the daily email). */
  async waiting(userId: number): Promise<DecisionCardRow[]> {
    return this.shown(userId);
  }

  /** How many cards wait on me (the caps apply). */
  async count(userId: number): Promise<{ count: number }> {
    return { count: (await this.shown(userId)).length };
  }

  /** A card by id, so a link can open it (mine only). */
  async one(userId: number, id: string): Promise<DecisionCardRow> {
    await this.assertHub(userId);
    const card = await this.store.one(id);
    if (!card || card.recipientUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    return card;
  }

  /** What I decided lately, newest first, for the "Decided" history. */
  async history(
    userId: number,
  ): Promise<Array<DecisionCardRow & { canReopen: boolean }>> {
    await this.assertHub(userId);
    return (await this.store.answered(userId, 50)).map((c) => ({
      ...c,
      canReopen: !this.oneWay.has(c.source),
    }));
  }

  async answer(
    userId: number,
    id: string,
    a: DecisionAnswer,
  ): Promise<DecisionCardRow> {
    const card = await this.one(userId, id);
    const problem = answerProblem(card, a);
    if (problem) throw new BadRequestException(problem);
    if (!(await this.store.answer(id, userId, a)))
      throw new ConflictException('This decision was already made.');
    return this.resume(id, false);
  }

  async skip(userId: number, id: string): Promise<{ ok: true }> {
    await this.one(userId, id);
    if (!(await this.store.skip(id, userId)))
      throw new ConflictException('This decision is not waiting any more.');
    return { ok: true };
  }

  async reopen(userId: number, id: string): Promise<DecisionCardRow> {
    const card = await this.one(userId, id);
    if (this.oneWay.has(card.source))
      throw new ConflictException(
        'The agent has already acted on this decision, so it cannot be reopened.',
      );
    if (!(await this.store.reopen(id, userId)))
      throw new ConflictException('Only a decided card can be reopened.');
    await this.budget?.keep(userId, 'card', id);
    return this.one(userId, id);
  }

  private async resume(
    id: string,
    reopened: boolean,
  ): Promise<DecisionCardRow> {
    const card = (await this.store.one(id))!;
    const handler = this.resumes.get(card.source);
    if (handler) {
      try {
        await handler(card, { reopened: reopened || card.history.length > 0 });
        await this.store.markResumed(id, null);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        this.logger.error(`Decision card ${id} resume failed: ${message}`);
        if (e instanceof DecisionCardRetry) {
          await this.store.reopen(id, card.recipientUserId);
          await this.budget?.keep(card.recipientUserId, 'card', id);
        }
        await this.store.markResumed(id, message.slice(0, 500));
      }
    }
    return (await this.store.one(id))!;
  }

  private hasHub(userId: number): Promise<boolean> {
    return this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
  }

  private async assertHub(userId: number) {
    if (!(await this.hasHub(userId))) throw new ForbiddenException(OFF);
  }
}
