import { Injectable, OnModuleInit } from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { PmCardKind, PmCardStatus } from 'src/pm-agent/enum/pm-agent.enum';
import { PmAgentAccessService } from 'src/pm-agent/service/pm-agent-access.service';
import { PmAgentCardService } from 'src/pm-agent/service/pm-agent-card.service';
import type { PmCardResponse } from 'src/pm-agent/dto/pm-agent.dto';
import { OwnerDecisionsService } from '../owner-decisions/owner-decisions.service';
import {
  DecisionCardRetry,
  DecisionCardsService,
} from './decision-cards.service';
import {
  cardProblem,
  DECISION_CARD_LIMITS,
  type DecisionAnswer,
  type NewDecisionCard,
} from './decision-cards.rules';

export const PM_CARD_SOURCE = 'pm_agent';
/** Where the PM Agent page lives (feedback and "give it more evidence" stay there). */
const PM_PAGE = '/pm-agent';

export const PM_FILE = 'file';
export const PM_REJECT = 'reject';
export const PM_FEEDBACK = 'feedback';

const clip = (s: string, n: number) =>
  s.length > n ? `${s.slice(0, n - 1)}…` : s;

/**
 * A PM Agent card as a decision card, or null when it cannot be one (a recommendation written
 * before cards were filed to the roadmap has nothing to file, so only the PM Agent page shows it).
 *
 * - A question keeps its options (the suggested one is the recommendation, with why it asked as the
 *   reason); a person's own words answer it too.
 * - A recommendation is File it to the roadmap, Reject (the words typed are the reason) or Ask for
 *   changes (the words typed are the feedback, so they are needed).
 */
export function pmCard(
  c: PmCardResponse,
  recipientUserId: number,
): NewDecisionCard | null {
  const p = c.payload ?? {};
  const L = DECISION_CARD_LIMITS;
  const sources = [{ label: 'PM Agent', url: PM_PAGE }];
  if (c.kind === PmCardKind.QUESTION) {
    const raw: Array<{
      label?: string;
      consequence?: string;
      suggested?: boolean;
    }> = Array.isArray(p.options) ? p.options : [];
    const suggested = raw.findIndex((o) => o.suggested);
    const why = String(p.askedBecause ?? '').trim();
    const used = String(p.usedFor ?? '').trim();
    return {
      source: PM_CARD_SOURCE,
      externalRef: c.id,
      recipientUserId,
      title: clip(c.title, L.title.max),
      context: [why, used ? `Used for: ${used}` : '']
        .filter(Boolean)
        .join('\n\n')
        .slice(0, L.context.max),
      options: raw.map((o, i) => ({
        key: String(i),
        label: clip(String(o.label ?? ''), L.label.max),
        ...(o.consequence
          ? { consequence: clip(String(o.consequence), L.consequence.max) }
          : {}),
        ...(i === suggested && why.length >= L.reason.min
          ? { recommended: true }
          : {}),
      })),
      ...(suggested >= 0 && why.length >= L.reason.min
        ? { recommendedReason: clip(why, L.reason.max) }
        : {}),
      sources,
      allowFreeText: true,
      priority: 'normal',
    };
  }
  if (c.kind === PmCardKind.RECOMMENDATION && p.opportunity) {
    const change: string[] = Array.isArray(p.change) ? p.change : [];
    return {
      source: PM_CARD_SOURCE,
      externalRef: c.id,
      recipientUserId,
      title: clip(c.title, L.title.max),
      context: [
        String(p.whyHeadline ?? ''),
        String(p.problem ?? ''),
        change.length ? `What changes:\n- ${change.join('\n- ')}` : '',
        p.riskWhy ? `Risk (${p.risk}): ${p.riskWhy}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, L.context.max),
      options: [
        {
          key: PM_FILE,
          label: 'File it to the roadmap',
          consequence: 'It goes to the roadmap as an idea to review.',
        },
        {
          key: PM_REJECT,
          label: 'Reject',
          consequence:
            'The PM Agent learns from your reason (add one in the box).',
        },
        {
          key: PM_FEEDBACK,
          label: 'Ask for changes',
          consequence:
            'Say what to change in the box; the PM Agent writes a revised card in its next run.',
        },
      ],
      sources,
      allowFreeText: true,
      priority: 'normal',
    };
  }
  return null;
}

/**
 * Decisions is the one place a person decides what the PM Agent asks (owner, 2026-12-19). For the
 * first product owner who holds the Hub (and may review PM Agent cards), every open PM Agent
 * question and recommendation is mirrored as a card, and a card whose PM card is no longer open is
 * withdrawn. Answering gives the answer to the PM Agent's own card service, so its undo window,
 * memory, filing and learning run exactly as before. "Give feedback" on a recommendation is the
 * Ask for changes option.
 */
@Injectable()
export class PmDecisionBridge implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(PmDecisionBridge.name);

  constructor(
    private readonly cards: DecisionCardsService,
    private readonly pm: PmAgentCardService,
    private readonly access: PmAgentAccessService,
    private readonly owners: OwnerDecisionsService,
  ) {}

  onModuleInit(): void {
    this.cards.registerSync((userId) => this.sync(userId));
    this.cards.registerResume(
      PM_CARD_SOURCE,
      async (card) => {
        const userId = card.answeredBy ?? card.recipientUserId;
        const a = card.answer ?? {};
        if (card.options[0]?.key === PM_FILE) {
          await this.recommendation(userId, card.externalRef, a);
        } else if (a.optionKey !== undefined) {
          await this.pm.answer(userId, card.externalRef, {
            optionIndex: Number(a.optionKey),
          });
        } else {
          await this.pm.answer(userId, card.externalRef, {
            customText: a.text,
          });
        }
      },
      { reopenable: false },
    );
  }

  private async recommendation(
    userId: number,
    id: string,
    a: DecisionAnswer,
  ): Promise<void> {
    if (a.optionKey === PM_FILE) {
      await this.pm.accept(userId, id, {});
    } else if (a.optionKey === PM_FEEDBACK) {
      const text = a.text?.trim();
      // Feedback is its words: without them nothing was taken, so the card comes back.
      if (!text)
        throw new DecisionCardRetry(
          'Say what to change in the box, then send it again.',
        );
      await this.pm.feedback(userId, id, { text });
    } else {
      await this.pm.reject(userId, id, { reason: a.text?.trim() || undefined });
    }
  }

  async sync(userId: number): Promise<void> {
    const recipient = (await this.owners.owners())[0];
    if (!recipient || recipient !== userId) return;
    try {
      await this.access.assertReview(userId);
    } catch {
      return;
    }
    const { cards: open } = await this.pm.list({
      status: [PmCardStatus.OPEN],
      limit: 50,
    });
    const liveIds = new Set(open.map((c) => c.id));
    for (const c of open) {
      const card = pmCard(c, userId);
      if (!card) continue;
      const problem = cardProblem(card);
      if (problem) {
        this.logger.warn(
          `PM Agent card ${c.id} is not a valid card: ${problem}`,
        );
        continue;
      }
      await this.cards.post(card);
    }
    for (const mine of await this.cards.openBySource(userId, PM_CARD_SOURCE)) {
      if (!liveIds.has(mine.externalRef))
        await this.cards.withdraw(PM_CARD_SOURCE, mine.externalRef);
    }
  }
}
