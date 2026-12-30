import { ConflictException, Injectable } from '@nestjs/common';
import { DecisionCardsService } from 'src/product-hub/decision-cards/decision-cards.service';
import type { DecisionCardRow } from 'src/product-hub/decision-cards/decision-cards.store';
import type { CreateProposalDto } from '../dto/code-cleanup.dto';

export const CLEANUP_SOURCE = 'code_cleanup';
/** More than a few at once and the list stops being read. */
export const MAX_OPEN_PROPOSALS = 5;

const OPTIONS = {
  unused: [
    {
      key: 'remove',
      label: 'Remove it',
      consequence: 'A pull request is opened for you to approve. Data is kept.',
    },
    {
      key: 'keep',
      label: 'Keep it',
      consequence: 'It is not suggested again.',
    },
    {
      key: 'later',
      label: 'Ask me later',
      consequence: 'It may come back in about three months.',
    },
  ],
  unlaunched: [
    {
      key: 'remove',
      label: 'Drop it',
      consequence: 'A pull request is opened for you to approve. Data is kept.',
    },
    {
      key: 'keep',
      label: 'Keep it, we will launch it',
      consequence: 'It is not suggested again.',
    },
    {
      key: 'later',
      label: 'Ask me later',
      consequence: 'It may come back in about three months.',
    },
  ],
};

/**
 * Cleanup questions, asked and answered as decision cards in Product Hub → Decisions. The cards are
 * the routine's only memory of what was decided, so nothing is stored here.
 */
@Injectable()
export class CleanupProposalsService {
  constructor(private readonly cards: DecisionCardsService) {}

  async list(userId: number) {
    return (await this.cards.allBySource(userId, CLEANUP_SOURCE)).map(view);
  }

  async create(userId: number, dto: CreateProposalDto) {
    const existing = await this.cards.allBySource(userId, CLEANUP_SOURCE);
    const same = existing.find((c) => c.externalRef === dto.slug);
    if (same) return { created: false, proposal: view(same) };
    if (
      existing.filter((c) => c.status === 'open').length >= MAX_OPEN_PROPOSALS
    )
      throw new ConflictException(
        `${MAX_OPEN_PROPOSALS} cleanup questions already wait for an answer. Ask again once some are decided.`,
      );
    const { posted, created } = await this.cards.post({
      source: CLEANUP_SOURCE,
      externalRef: dto.slug,
      recipientUserId: userId,
      title: dto.title,
      context: dto.context,
      options: OPTIONS[dto.kind].map((o) => ({
        ...o,
        recommended: o.key === dto.recommend,
      })),
      recommendedReason: dto.reason,
      sources: dto.links,
      allowFreeText: true,
      priority: 'low',
    });
    // The route needs the Hub, so an unposted card means it was switched off in between.
    if (!posted) throw new ConflictException('The Product Hub is not on.');
    return { created: created ?? false };
  }

  withdraw(slug: string): Promise<boolean> {
    return this.cards.withdraw(CLEANUP_SOURCE, slug);
  }
}

const view = (c: DecisionCardRow) => ({
  slug: c.externalRef,
  title: c.title,
  status: c.status,
  decision: c.answer?.optionKey ?? null,
  note: c.answer?.text ?? null,
  askedAt: c.createdAt,
  decidedAt: c.answeredAt,
});
