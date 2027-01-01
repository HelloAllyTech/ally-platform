import { randomUUID } from 'crypto';
import {
  ConflictException,
  Inject,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { AgentsBudgetService } from 'src/llm-agent/service/agents-budget.service';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import type { DecisionCardRow } from '../decision-cards/decision-cards.store';
import {
  hubAgentSettings,
  monthSpentUsd,
  runBudget,
} from '../generator/generator.rules';
import {
  GENERATOR_STORE,
  type GeneratorStorePort,
} from '../generator/generator.store';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import { HubMetricsService } from '../shelf/metrics.service';
import { LEFT_SHELF, SHELF } from '../shelf/shelf.constants';
import { SHELF_STORE, type ShelfStorePort } from '../shelf/shelf.store';
import {
  PRD_QUESTION_WRITER,
  type PrdQuestionWriterPort,
} from './prd-question-writer';
import {
  answerText,
  draftOfRef,
  type EarlierQuestion,
  earlierBlock,
  metricsBlock,
  type OwnerSaid,
  PRD_QUESTION_SOURCE,
  PRD_QUESTIONS,
  questionCard,
  readQuestions,
  rewriteComment,
  strategyQuestions,
  withRefs,
  workBlock,
} from './prd-questions.rules';
import {
  PRD_QUESTION_STORE,
  type PrdQuestionStorePort,
  type SaidCard,
  STILL_WRITTEN,
} from './prd-questions.store';

const DAY_MS = 86_400_000;

/**
 * 12-30 (owner): there are always questions to answer in Decisions, and each answer makes a PRD
 * better. Ten are kept in hand for each product owner, about the PRDs that wait, the ideas next in
 * line and the product as a whole; the question budget shows at least five.
 *
 * An answer about an idea goes with it when it is written up. One about a PRD that waits has it
 * written again, once no other question about it is open. One about neither is read by every
 * write-up from then on (`said`).
 */
@Injectable()
export class HubPrdQuestionsService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    HubPrdQuestionsService.name,
  );
  /** One top-up at a time for a person, and none for a while after one that brought nothing. */
  private readonly going = new Set<number>();
  private readonly triedAt = new Map<number, number>();

  constructor(
    @Inject(PRD_QUESTION_STORE) private readonly store: PrdQuestionStorePort,
    @Inject(PRD_QUESTION_WRITER)
    private readonly writer: PrdQuestionWriterPort,
    private readonly cards: DecisionCardsService,
    @Inject(OWNER_DECISION_STORE)
    private readonly decisions: OwnerDecisionStorePort,
    @Inject(GENERATOR_STORE) private readonly drafts: GeneratorStorePort,
    @Inject(SHELF_STORE) private readonly shelf: ShelfStorePort,
    private readonly metrics: HubMetricsService,
    private readonly toggles: FeatureToggleService,
    @Optional() private readonly agents?: AgentsBudgetService,
  ) {}

  onModuleInit(): void {
    this.cards.registerResume(
      PRD_QUESTION_SOURCE,
      (card) => this.answered(card),
      { reopenable: false },
    );
    // A question about a PRD decided a moment ago is gone when they look.
    this.cards.registerSync(() => this.withdrawStale());
  }

  /** On the Hub agent's tick: every product owner who holds the Hub has questions in hand. */
  async advance(now = new Date()): Promise<void> {
    await this.withdrawStale();
    for (const id of await this.decisions.ownerIds()) await this.topUp(id, now);
  }

  /** What was answered about no one PRD, newest first, for every write-up. */
  async said(): Promise<OwnerSaid[]> {
    return (await this.store.answered(null, PRD_QUESTIONS.SAID)).flatMap(
      (c) => {
        const answer = answerText(c.options, c.answer);
        return answer
          ? [
              {
                asked: c.title,
                answer,
                on: new Date(c.answeredAt ?? 0).toISOString().slice(0, 10),
              },
            ]
          : [];
      },
    );
  }

  private async withdrawStale(): Promise<void> {
    for (const ref of await this.store.stale())
      await this.cards.withdraw(PRD_QUESTION_SOURCE, ref);
  }

  private async topUp(userId: number, now: Date): Promise<void> {
    if (this.going.has(userId)) return;
    this.going.add(userId);
    try {
      await this.write(userId, now);
    } catch (e) {
      this.triedAt.set(userId, +now);
      this.logger.warn(
        `[PRODUCT_HUB_PRD_QUESTIONS] none written user=${userId}: ${(e as Error)?.message}`,
      );
    } finally {
      this.going.delete(userId);
    }
  }

  private async write(userId: number, now: Date): Promise<void> {
    if (+now - (this.triedAt.get(userId) ?? 0) < PRD_QUESTIONS.RETRY_MS) return;
    if (
      !(await this.toggles
        .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
        .catch(() => false))
    )
      return;
    const all = await this.cards.allBySource(userId, PRD_QUESTION_SOURCE);
    const open = all.filter((c) => c.status === 'open');
    const s = hubAgentSettings(await this.drafts.settingsRaw());
    if (!s.enabled) return;
    const fromPlan = await this.aboutStrategy(userId, all);
    if (open.length + fromPlan > PRD_QUESTIONS.LOW) return;
    const today = all.filter((c) => +now - +new Date(c.createdAt) < DAY_MS);
    const want = Math.min(
      PRD_QUESTIONS.IN_HAND - open.length - fromPlan,
      PRD_QUESTIONS.PER_DAY - today.length - fromPlan,
    );
    if (want <= 0) return;
    const metrics = await this.metrics.current();
    // Without a metric there is no PRD to make better: the shelf is off.
    if (!metrics.length) return;
    const spent = await monthSpentUsd(s, this.drafts, this.agents, now, true);
    if ('skip' in runBudget(s, spent)) return;

    const [work, before] = await Promise.all([
      this.store.askAbout(),
      this.store.earlier(),
    ]);
    const refs = withRefs(work);
    const earlier = before.map(asEarlier);
    const raw = await this.writer.write({
      howMany: want + PRD_QUESTIONS.SPARE,
      work: workBlock(refs),
      metrics: metricsBlock(metrics),
      earlier: earlierBlock(earlier),
    });
    const per = new Map<string, number>();
    for (const c of open) {
      const key = draftOfRef(c.externalRef) ?? 'general';
      per.set(key, (per.get(key) ?? 0) + 1);
    }
    const questions = readQuestions(raw ?? '', refs, earlier, per).slice(
      0,
      want,
    );
    if (!questions.length) this.triedAt.set(userId, +now);
    for (const q of questions)
      await this.cards.post(questionCard(q, userId, randomUUID()));
    this.logger.info(
      `[PRODUCT_HUB_PRD_QUESTIONS] user=${userId} open=${open.length} wanted=${want} posted=${questions.length}`,
    );
  }

  /** Asks what the last plan could not settle, once each, whatever else is open. How many. */
  private async aboutStrategy(
    userId: number,
    all: readonly DecisionCardRow[],
  ): Promise<number> {
    const plan = (await this.drafts.lastPlan?.().catch(() => null)) ?? null;
    if (!plan) return 0;
    const earlier = [
      ...all.map((c) => ({ text: c.title, answer: null })),
      ...(await this.store.earlier()).map(asEarlier),
    ];
    const questions = strategyQuestions(plan, earlier);
    for (const q of questions)
      await this.cards.post(questionCard(q, userId, randomUUID()));
    return questions.length;
  }

  private async answered(card: DecisionCardRow): Promise<void> {
    const userId = card.answeredBy ?? card.recipientUserId;
    // The next ones are written while they go on; the answer never waits for that.
    void this.topUp(card.recipientUserId, new Date());
    const answer = answerText(card.options, card.answer);
    const draftId = draftOfRef(card.externalRef);
    if (!answer || !draftId) return;
    const name = (await this.drafts.names([userId])).get(userId) ?? null;
    const at = new Date(card.answeredAt ?? Date.now()).toISOString();
    const state = await this.drafts.withQuestions(draftId, async (d) => ({
      questions:
        (STILL_WRITTEN as readonly string[]).includes(d.state) &&
        !d.questions.some((q) => q.id === card.id)
          ? [
              ...d.questions,
              {
                id: card.id,
                text: card.title,
                proposedAnswers: card.options.map((o) => o.label),
                recipients: [],
                holders: [],
                status: 'answered' as const,
                answer: { text: answer, chosen: null, userId, name, at },
                passes: [],
                askedAt: new Date(card.createdAt).toISOString(),
                kind: 'answer' as const,
              },
            ]
          : undefined,
      out: d.state,
    }));
    if (state === 'with_owner') await this.writeAgain(draftId, card, userId);
  }

  /** The PRD leaves the shelf and is written next, with what they answered. */
  private async writeAgain(
    draftId: string,
    card: DecisionCardRow,
    userId: number,
  ): Promise<void> {
    const open = await this.cards.openBySource(
      card.recipientUserId,
      PRD_QUESTION_SOURCE,
    );
    if (open.some((c) => draftOfRef(c.externalRef) === draftId)) return;
    const decisionId = await this.store.waitingDecision(draftId);
    if (!decisionId) return;
    const said = (
      await this.store.answered(draftId, PRD_QUESTIONS.PER_ITEM * 2)
    ).flatMap((c) => {
      const answer = answerText(c.options, c.answer);
      return answer ? [{ asked: c.title, answer }] : [];
    });
    const comment = rewriteComment(said, SHELF.COMMENT_MAX);
    await this.decisions.decideGenerated(
      decisionId,
      draftId,
      {
        status: 'withdrawn',
        decidedBy: userId,
        feedback: comment,
        reason: LEFT_SHELF.SENT_BACK,
      },
      async (m) => {
        // Decided or changed meanwhile: neither half happens.
        if (!(await this.shelf.sendBack(m, draftId, comment, userId)))
          throw new ConflictException(
            'That PRD is no longer waiting for a decision.',
          );
      },
    );
    this.logger.info(
      `[PRODUCT_HUB_PRD_QUESTIONS] written again draft=${draftId} by=${userId}`,
    );
  }
}

const asEarlier = (e: EarlierQuestion | SaidCard): EarlierQuestion =>
  'text' in e ? e : { text: e.title, answer: answerText(e.options, e.answer) };
