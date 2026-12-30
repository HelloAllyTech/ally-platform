import type { RankAnswer, RankAsk } from '../ranking/ranking-ai.client';
import {
  byStrength,
  evidenceOf,
  putOff,
  rankScore,
  type Placed,
  type Rank,
} from '../ranking/ranking.rules';
import { HubRankingService } from '../ranking/ranking.service';
import type { PastDecision, ToRank } from '../ranking/ranking.store';

/** 12-28 (owner): the strongest first, learned from what product owners decided. */
const day = (n: number) => new Date(Date.UTC(2026, 11, n));
const at = (over: Partial<Placed> = {}): Placed => ({
  rank: { score: 50 },
  notNowAt: null,
  supportedAt: null,
  submittedAt: day(1),
  ...over,
});

describe('ranking rules (12-28)', () => {
  const same = { fit: 0.5, impact: 0.5 };

  it('counts more people for more, and one person is a fair start', () => {
    expect(evidenceOf(1, 0)).toBeCloseTo(0.4);
    expect(evidenceOf(3, 0)).toBeGreaterThan(evidenceOf(1, 1));
    expect(evidenceOf(40, 9)).toBeLessThanOrEqual(1);
  });

  it('what owners decided before moves the order, more once they decided more', () => {
    const gap = (decisions: number) =>
      rankScore({ ...same, owner: 0.9 }, 1, 0, decisions) -
      rankScore({ ...same, owner: 0.1 }, 1, 0, decisions);
    expect(gap(0)).toBe(0);
    expect(gap(3)).toBeGreaterThan(0);
    expect(gap(20)).toBeGreaterThan(gap(3));
    // Nothing decided yet: nobody is guessed at.
    expect(rankScore({ ...same, owner: null }, 1, 0, 5)).toBe(
      rankScore({ ...same, owner: 0.9 }, 1, 0, 0),
    );
  });

  it('sorts strongest first, then the ones not judged yet, then what was put off', () => {
    const weak = at({ rank: { score: 10 } });
    const strong = at({ rank: { score: 90 } });
    const fresh = at({ rank: null });
    const off = at({ rank: { score: 99 }, notNowAt: day(5) });
    expect([off, fresh, weak, strong].sort(byStrength)).toEqual([
      strong,
      weak,
      fresh,
      off,
    ]);
  });

  it('brings what was put off back when something new backs it', () => {
    expect(putOff(at({ notNowAt: day(5), supportedAt: day(4) }))).toBe(true);
    expect(putOff(at({ notNowAt: day(5), supportedAt: day(6) }))).toBe(false);
  });
});

describe('ranking service (12-28)', () => {
  const row = (title: string, over: Partial<ToRank> = {}): ToRank => ({
    draftId: title,
    decisionId: null,
    title,
    summary: 's',
    rank: null,
    people: 1,
    sources: 0,
    ...over,
  });
  const past: PastDecision[] = [
    { id: '1', title: 'Old', summary: '', accepted: false, reason: 'No.' },
  ];

  function world(
    rows: ToRank[],
    opts: { enabled?: boolean; bets?: object } = {},
  ) {
    const asks: RankAsk[] = [];
    const saved = new Map<string, Rank>();
    const answer = (i: { id: string; title: string }): RankAnswer => ({
      id: i.id,
      checked: !i.title.includes('unclear to it'),
      laneId: 'l1',
      fit: 1,
      impact: 0.5,
      owner: 0.5,
      like: 0,
    });
    const decisions = [...past];
    const service = new HubRankingService(
      {
        waiting: async () => rows,
        past: async () => decisions,
        save: async (r, rank) => {
          r.rank = rank;
          saved.set(r.title, rank);
        },
      },
      {
        rank: async (ask) => {
          asks.push(ask);
          return ask.items.map(answer);
        },
      },
      {
        settingsRaw: async () => ({ enabled: opts.enabled ?? true }),
      } as never,
      {
        statements: async () => ({
          statements: [
            {
              id: 'l1',
              section: 'bets',
              status: 'decided',
              statement: 'Trusted feedback',
            },
          ],
        }),
      } as never,
      opts.bets as never,
    );
    return { service, asks, saved, decisions };
  }

  it('judges what waits once, and again only when a decision or its support changes', async () => {
    const rows = [row('a'), row('b')];
    const w = world(rows);
    expect(await w.service.refresh()).toBe(2);
    expect(w.saved.get('a')).toMatchObject({
      lane: 'Trusted feedback',
      like: { title: 'Old', accepted: false },
      people: 1,
    });
    expect(await w.service.refresh()).toBe(0);
    rows[0].people = 2;
    expect(await w.service.refresh()).toBe(1);
    w.decisions.unshift({ ...past[0], id: '2', accepted: true });
    expect(await w.service.refresh()).toBe(2);
    expect(w.asks).toHaveLength(3);
  });

  it('judges again when what was accepted turns out not to pay off', async () => {
    const results: object[] = [];
    const w = world([row('a')], { bets: { past: async () => results } });
    w.decisions.unshift({ ...past[0], id: '3', opportunityId: 'o3' });
    expect(await w.service.refresh()).toBe(1);
    expect(w.asks[0].decisions[0]).not.toHaveProperty('result');
    results.push({
      opportunityId: 'o3',
      result: 'no',
      happened: 'It did not move.',
    });
    expect(await w.service.refresh()).toBe(1);
    expect(w.asks[1].decisions[0].result).toBe(
      'It did not pay off. It did not move.',
    );
  });

  it('keeps the place of one the model could not judge, and asks again next time', async () => {
    const w = world([row('unclear to it'), row('b')]);
    expect(await w.service.refresh()).toBe(1);
    expect(w.saved.has('unclear to it')).toBe(false);
    expect(await w.service.refresh()).toBe(0);
    expect(w.asks[1].items).toHaveLength(1);
  });

  it('does nothing while the Hub agent is off, and never throws', async () => {
    const w = world([row('a')], { enabled: false });
    expect(await w.service.refresh()).toBe(0);
    expect(w.asks).toHaveLength(0);
    const down = world([row('a')]);
    (down.service as any).ai.rank = async () => {
      throw new Error('down');
    };
    expect(await down.service.refresh()).toBe(0);
  });
});
