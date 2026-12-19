import { BadRequestException, NotFoundException } from '@nestjs/common';
import { MemoryCards } from './decision-cards.fake';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import { ProductHubAgentDecisionCardsController } from '../controller/product-hub-agent-decision-cards.controller';

const ME = 7;
const body = (over: Record<string, unknown> = {}) =>
  ({
    externalRef: 'run-1',
    recipientUserId: ME,
    title: 'Ship the new onboarding?',
    options: [
      { key: 'yes', label: 'Ship it' },
      { key: 'no', label: 'Hold it' },
    ],
    sources: [{ label: 'The run', url: '/product-hub' }],
    ...over,
  }) as never;

const make = (hub: number[] = [ME]) => {
  const svc = new DecisionCardsService(new MemoryCards(), {
    hasToggle: async (id: number) => hub.includes(id),
  } as never);
  return { svc, ctl: new ProductHubAgentDecisionCardsController(svc) };
};

describe('agent decision cards endpoint', () => {
  it('posts as agents_v2 by default, is safe to repeat, and shows the answer once decided', async () => {
    const { svc, ctl } = make();
    const first = await ctl.post(body());
    expect(first).toMatchObject({ posted: true, created: true });
    expect(await ctl.post(body())).toMatchObject({ created: false });
    expect(await ctl.read('agents_v2', 'run-1')).toMatchObject({
      status: 'open',
      answer: null,
    });
    await svc.answer(ME, first.id!, { optionKey: 'yes' });
    const read = await ctl.read('agents_v2', 'run-1');
    expect(read.status).toBe('answered');
    expect(read.answer).toMatchObject({ optionKey: 'yes' });
  });

  it('stores nothing for someone without the Hub', async () => {
    const { ctl } = make([]);
    expect(await ctl.post(body())).toEqual({ posted: false });
  });

  it('refuses the strategy source and a broken card', async () => {
    const { ctl } = make();
    await expect(ctl.post(body({ source: 'strategy' }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(ctl.post(body({ sources: [] }))).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('withdraws, and an unknown card is not found', async () => {
    const { ctl } = make();
    await ctl.post(body());
    expect(await ctl.withdraw('agents_v2', 'run-1')).toEqual({
      withdrawn: true,
    });
    await expect(ctl.read('agents_v2', 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
