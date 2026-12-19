import { Injectable, OnModuleInit } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import {
  StrategyAnswerKind,
  StrategyRunKind,
  StrategyRunTrigger,
} from 'src/strategy-agent/enum/strategy-agent.enum';
import { StrategyAgentSettingsService } from 'src/strategy-agent/service/strategy-agent-settings.service';
import {
  StrategyFeedService,
  type StrategyAnswerInput,
} from 'src/strategy-agent/service/strategy-feed.service';
import { StrategyRunService } from 'src/strategy-agent/service/strategy-run.service';
import {
  DecisionCardRetry,
  DecisionCardsService,
} from './decision-cards.service';
import {
  cardProblem,
  type DecisionAnswer,
  type DecisionFormat,
  type NewDecisionCard,
} from './decision-cards.rules';

export const STRATEGY_CARD_SOURCE = 'strategy';

/** The Strategy question, as far as the bridge reads it. */
export interface StrategyQuestionFacts {
  id: string;
  text: string;
  why: string;
  topic: string;
  format: string;
  formatConfig?: {
    min?: number;
    max?: number;
    minLabel?: string;
    maxLabel?: string;
    maxPicks?: number;
  } | null;
  options: Array<{ id: string; label: string; consequence?: string }>;
  insight?: { takeaway: string } | null;
}

/**
 * A Strategy question as a decision card. The Strategy Agent never argues for an option, so the card
 * has no recommendation. Every format is carried as it is, "Not sure" and free text are allowed (as
 * the Strategy page allowed them), and the source is the Strategy page the answer changes.
 */
export function strategyCard(
  q: StrategyQuestionFacts,
  recipientUserId: number,
): NewDecisionCard {
  const insight = q.insight?.takeaway
    ? `\n\nWorth knowing: ${q.insight.takeaway}`
    : '';
  return {
    source: STRATEGY_CARD_SOURCE,
    externalRef: q.id,
    recipientUserId,
    title: q.text,
    context: `${q.why}${insight}`.trim().slice(0, 2000),
    format: q.format as DecisionFormat,
    formatConfig: q.formatConfig ?? null,
    options: q.options.map((o) => ({
      key: o.id,
      label: o.label,
      ...(o.consequence ? { consequence: o.consequence } : {}),
    })),
    sources: [
      {
        label: q.topic ? `Strategy: ${q.topic}` : 'The strategy document',
        url: '/product-hub/strategy',
      },
    ],
    allowFreeText: true,
    allowNotSure: true,
    priority: 'normal',
  };
}

/** A card's answer as the Strategy feed takes it. */
export function strategyInput(a: DecisionAnswer): StrategyAnswerInput {
  if (a.notSure)
    return {
      kind: StrategyAnswerKind.NOT_SURE,
      freeText: a.text ?? null,
      confidence: a.confidence ?? null,
    };
  const choice = {
    ...(a.optionKey ? { optionId: a.optionKey } : {}),
    ...(a.optionKeys?.length ? { optionIds: a.optionKeys } : {}),
    ...(a.order?.length ? { order: a.order } : {}),
    ...(a.value !== undefined ? { value: a.value } : {}),
    ...(a.allocation ? { allocation: a.allocation } : {}),
  };
  return {
    kind: StrategyAnswerKind.ANSWER,
    choice: Object.keys(choice).length ? choice : null,
    freeText: a.text ?? null,
    confidence: a.confidence ?? null,
  };
}

/**
 * Strategy's questions are answered in Decisions and nowhere else (owner, 2026-12-19). Whenever the
 * Strategy owner's queue is read, each live question is posted as a card and a card whose question
 * is no longer live (answered elsewhere, replaced) is withdrawn. Answering a card gives the answer to
 * the feed and requests the runs the old endpoint did. The feed acts once, so a decided Strategy
 * card cannot be reopened by hand; when the feed refuses an answer the card comes back by itself
 * (and is withdrawn by the next sync if its question is gone, where the new question's card shows).
 */
@Injectable()
export class StrategyDecisionBridge implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    StrategyDecisionBridge.name,
  );

  constructor(
    private readonly cards: DecisionCardsService,
    private readonly feed: StrategyFeedService,
    private readonly settings: StrategyAgentSettingsService,
    private readonly runs: StrategyRunService,
  ) {}

  onModuleInit(): void {
    this.cards.registerSync((userId) => this.sync(userId));
    this.cards.registerResume(
      STRATEGY_CARD_SOURCE,
      async (card) => {
        // The feed acts once: a refusal (the question was replaced a moment ago) means nothing was
        // taken, so the card comes back instead of the answer being lost.
        try {
          await this.feed.answer(
            card.externalRef,
            strategyInput(card.answer ?? {}),
            card.answeredBy ?? card.recipientUserId,
          );
        } catch (e) {
          throw new DecisionCardRetry(
            e instanceof Error ? e.message : String(e),
          );
        }
        await this.runsAfterAnswer(card.answer?.notSure ? false : true);
      },
      { reopenable: false },
    );
  }

  /** The runs the old answer endpoint requested: a fast pass, and a deep one every N answers. */
  private async runsAfterAnswer(counts: boolean): Promise<void> {
    await this.runs.request(StrategyRunKind.FAST, StrategyRunTrigger.ANSWER);
    if (!counts) return;
    const count = await this.settings.countAnswer();
    const settings = await this.settings.get();
    if (count >= settings.answersPerDeepPass)
      await this.runs.request(StrategyRunKind.DEEP, StrategyRunTrigger.ANSWER);
  }

  /** Mirrors the live questions for the Strategy owner; anyone else has none. */
  async sync(userId: number): Promise<void> {
    const settings = await this.settings.get();
    if (!settings.ownerUserId || settings.ownerUserId !== userId) return;
    const live = await this.feed.live();
    const liveIds = new Set(live.map((q) => q.id));
    for (const q of live) {
      const card = strategyCard(q, userId);
      const problem = cardProblem(card);
      if (problem) {
        this.logger.warn(
          `Strategy question ${q.id} is not a valid card: ${problem}`,
        );
        continue;
      }
      await this.cards.post(card);
    }
    for (const open of await this.cards.openBySource(
      userId,
      STRATEGY_CARD_SOURCE,
    )) {
      if (!liveIds.has(open.externalRef))
        await this.cards.withdraw(STRATEGY_CARD_SOURCE, open.externalRef);
    }
  }
}
