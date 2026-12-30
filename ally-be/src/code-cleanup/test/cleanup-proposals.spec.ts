import type { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { DecisionCardsService } from 'src/product-hub/decision-cards/decision-cards.service';
import { MemoryCards } from 'src/product-hub/test/decision-cards.fake';
import type { CreateProposalDto } from '../dto/code-cleanup.dto';
import {
  CleanupProposalsService,
  MAX_OPEN_PROPOSALS,
} from '../service/cleanup-proposals.service';

const ME = 1;
const proposal = (slug: string): CreateProposalDto => ({
  slug,
  kind: 'unused',
  title: 'Can the old export go?',
  context: 'Nobody has used it.',
  recommend: 'remove',
  reason: 'No calls in 90 days.',
  links: [{ label: 'Code', url: 'https://example.org/code' }],
});

describe('cleanup proposals', () => {
  let cards: DecisionCardsService;
  let service: CleanupProposalsService;
  let hub: boolean;

  beforeEach(() => {
    hub = true;
    cards = new DecisionCardsService(new MemoryCards(), {
      hasToggle: async () => hub,
    } as unknown as FeatureToggleService);
    service = new CleanupProposalsService(cards);
  });

  it('asks in Decisions and reads the answer and its reason back', async () => {
    await expect(service.create(ME, proposal('old-export'))).resolves.toEqual({
      created: true,
    });
    const { card } = await cards.next(ME);
    expect(card).toMatchObject({
      source: 'code_cleanup',
      recommendedKey: 'remove',
    });
    await cards.answer(ME, card!.id, {
      optionKey: 'keep',
      text: 'Q3 needs it',
    });
    expect(await service.list(ME)).toEqual([
      expect.objectContaining({
        slug: 'old-export',
        status: 'answered',
        decision: 'keep',
        note: 'Q3 needs it',
      }),
    ]);
  });

  it('never asks the same thing twice, even after an answer', async () => {
    await service.create(ME, proposal('old-export'));
    const { card } = await cards.next(ME);
    await cards.answer(ME, card!.id, { optionKey: 'keep' });
    await expect(
      service.create(ME, proposal('old-export')),
    ).resolves.toMatchObject({
      created: false,
      proposal: { decision: 'keep' },
    });
  });

  it('holds back when enough questions already wait', async () => {
    for (let i = 0; i < MAX_OPEN_PROPOSALS; i++)
      await service.create(ME, proposal(`p${i}`));
    await expect(service.create(ME, proposal('extra'))).rejects.toThrow(
      'already wait',
    );
    await service.withdraw('p0');
    await expect(service.create(ME, proposal('extra'))).resolves.toMatchObject({
      created: true,
    });
  });

  it('says so when the Hub is off, instead of losing the question', async () => {
    hub = false;
    await expect(service.create(ME, proposal('x'))).rejects.toThrow('not on');
  });
});
