import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { type OnePage, parseOnePage } from '../shelf/one-page.rules';
import { changeBet } from '../shelf/page-changes.rules';
import { HubPageChangesService } from '../shelf/page-changes.service';
import { HubShelfService } from '../shelf/shelf.service';
import { inDays, METRIC, rawPage } from './shelf.fixtures';

const page = parseOnePage(rawPage(), [METRIC]) as OnePage;
const OTHER = {
  ...METRIC,
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Setup calls',
  unit: '',
  direction: 'down' as const,
  value: 12,
};
const METRICS = [METRIC, OTHER];
const why = 'We learned who really does it.';

describe('A changed bet (12-30)', () => {
  it.each([
    ['who', { who: 'returning operators' }],
    ['goal', { to: 50 }],
    ['goal', { by: inDays(120) }],
    ['size', { size: 'large' }],
    ['metric', { metricId: OTHER.id, to: 6 }],
  ])('goes back when the %s changes', (part, input) => {
    const out = changeBet(page, { ...input, why }, METRICS);
    expect(out).toMatchObject({ changed: expect.arrayContaining([part]), why });
    // The critic read the old bet.
    expect((out as { page: OnePage }).page.critic).toBeNull();
  });

  it('starts another metric from its own value, and never keeps the old target', () => {
    const out = changeBet(page, { metricId: OTHER.id, to: 6, why }, METRICS);
    expect(out).toMatchObject({
      changed: ['goal', 'metric'],
      page: { bet: { from: 12, to: 6 }, metric: { name: 'Setup calls' } },
    });
    expect(changeBet(page, { metricId: OTHER.id, why }, METRICS)).toMatch(
      /where the metric should get to/,
    );
  });

  it.each([
    ['nothing that needs a yes', { because: 'Another reason.', why }, /first/],
    ['the same words', { who: page.bet.who, why }, /first/],
    ['no reason', { to: 50 }, /why/],
    ['the wrong way', { to: 30, why }, /should go up/],
    ['no users', { who: ' ', why }, /who it is for/],
    ['an unknown metric', { metricId: 'x', why }, /no longer on the list/],
    ['a past day', { by: '2020-01-01', why }, /next year/],
  ])('refuses %s', (_n, input, said) => {
    expect(changeBet(page, input, METRICS)).toEqual(
      expect.stringMatching(said),
    );
  });
});

const [PO, LEADER, READER] = [1, 2, 3];
const world = (
  o: { facts?: object; page?: OnePage | null; decide?: boolean } = {},
) => {
  const store = {
    add: jest.fn(async () => 'c1'),
    takeBack: jest.fn(async () => true),
    decide: jest.fn(async () => o.decide ?? true),
    notify: jest.fn(async () => undefined),
    one: jest.fn(async () => ({
      id: 'c1',
      ideaId: 'i1',
      code: 'OPP-1',
      title: 'Short setup',
      askedBy: LEADER,
      before: page,
      page: { ...page, effort: { size: 'large', why: 'More.' } },
    })),
  };
  const betChanged = jest.fn(async () => undefined);
  const placeFree = jest.fn();
  const service = new HubPageChangesService(
    store as never,
    { ownerIds: async () => [PO] },
    {
      actor: async (userId: number) => ({
        facts: { id: 'o1', ideaId: 'i1', code: 'OPP-1', ...o.facts },
        mayAct: userId === LEADER,
      }),
      detail: async () => ({ code: 'OPP-1' }),
    } as never,
    {
      one: async () =>
        o.page === null ? null : { bet: { page: o.page ?? page } },
    } as never,
    { current: async () => METRICS } as never,
    { hasToggle: async () => true } as never,
    { betChanged } as never,
    { placeFree },
  );
  return { service, store, betChanged, placeFree };
};

describe('Asking for a change, and deciding it (12-30)', () => {
  it("waits for the product owner, and the PRD's words stay until the yes", async () => {
    const w = world();
    await w.service.ask(LEADER, 'OPP-1', { size: 'large', why });
    expect(w.store.add).toHaveBeenCalledWith(
      'o1',
      expect.objectContaining({ before: page, changed: ['size'] }),
      LEADER,
      'waiting',
    );
    expect(w.betChanged).not.toHaveBeenCalled();
  });

  it("a product owner's own change stands at once", async () => {
    const w = world();
    await w.service.ask(PO, 'OPP-1', { size: 'large', why });
    expect(w.store.add).toHaveBeenCalledWith(
      'o1',
      expect.anything(),
      PO,
      'accepted',
    );
    expect(w.betChanged).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['someone who only reads', READER, {}, ForbiddenException],
    ['a PRD with no bet', LEADER, { page: null }, BadRequestException],
    [
      'a released PRD',
      LEADER,
      { facts: { releasedAt: new Date() } },
      ConflictException,
    ],
    [
      'a closed PRD',
      LEADER,
      { facts: { notPursuingAt: new Date() } },
      ConflictException,
    ],
  ])('refuses %s', async (_n, user, o, error) => {
    const w = world(o);
    await expect(
      w.service.ask(user, 'OPP-1', { size: 'large', why }),
    ).rejects.toThrow(error);
    expect(w.store.add).not.toHaveBeenCalled();
  });

  it.each([
    [true, 'was approved.'],
    [false, 'was not approved, so the old bet stands. Too big.'],
  ])('tells whoever asked (yes: %s)', async (yes, said) => {
    const w = world();
    await w.service.decide(PO, 'c1', {
      yes,
      comment: yes ? undefined : ' Too big. ',
    });
    expect(w.store.notify).toHaveBeenCalledWith(
      expect.objectContaining({ askedBy: LEADER }),
      PO,
      `Your change to OPP-1 "Short setup" ${said}`,
    );
    expect(w.betChanged).toHaveBeenCalledTimes(yes ? 1 : 0);
    expect(w.placeFree).toHaveBeenCalledTimes(1);
  });

  it('only a product owner decides, and only once', async () => {
    await expect(
      world().service.decide(LEADER, 'c1', { yes: true }),
    ).rejects.toThrow(ForbiddenException);
    const w = world({ decide: false });
    await expect(w.service.decide(PO, 'c1', { yes: true })).rejects.toThrow(
      ConflictException,
    );
    expect(w.betChanged).not.toHaveBeenCalled();
  });

  it('goes to the front of the shelf, ahead of PRDs that waited longer', async () => {
    const at = (n: number) => new Date(Date.UTC(2026, 11, n));
    const change = (n: number) => ({
      id: `c${n}`,
      code: `OPP-${n}`,
      title: `Change ${n}`,
      askedByName: 'Asha',
      askedAt: at(n),
      why,
      changed: ['size'],
      before: page,
      page,
    });
    const person = (n: number) => ({
      id: `p${n}`,
      origin: 'manual',
      ideaId: `i${n}`,
      ideaState: 'in_interview',
      title: `Person ${n}`,
      submittedAt: at(n),
    });
    const service = new HubShelfService(
      { fellOut: async () => [], places: async () => 5 } as never,
      {} as never,
      {
        ownerIds: async () => [PO],
        waiting: async () => [person(1), person(3), person(5)],
      } as never,
      { current: async () => METRICS } as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      { waiting: async () => [change(2), change(4)] as never },
    );
    const s = await service.shelf(PO);
    expect(s.items.map((x) => x.title)).toEqual([
      'Change 2',
      'Change 4',
      'Person 1',
      'Person 3',
      'Person 5',
    ]);
    expect(s.next).toBe('full');
    expect(s.items[0]).toMatchObject({
      kind: 'change',
      before: { effort: 'small' },
    });
  });
});
