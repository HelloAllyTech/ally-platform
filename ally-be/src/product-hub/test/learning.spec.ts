import { ConflictException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { hubAgentSettings } from '../generator/generator.rules';
import {
  learningProposals,
  promotions,
  silentLanes,
  type DecidedItem,
} from '../generator/learning.rules';
import { HubAgentLearningService } from '../generator/learning.service';
import type {
  AgentProposalRow,
  LearningStorePort,
} from '../generator/learning.store';

/** Piece 10: what the Hub agent learns, and how a product owner confirms it. */

const item = (over: Partial<DecidedItem> = {}): DecidedItem => ({
  themeKey: 't',
  bucket: 'lane',
  laneId: 'b1',
  liked: true,
  signalCount: 3,
  sources: ['notes'],
  reason: null,
  ...over,
});
const many = (n: number, over: Partial<DecidedItem>) =>
  Array.from({ length: n }, (_, i) => item({ themeKey: `t${i}`, ...over }));

describe('Hub agent learning rules (piece 10)', () => {
  const s = hubAgentSettings({});

  it('proposes nothing without enough decisions in a group', () => {
    expect(
      learningProposals(many(5, { liked: false, signalCount: 2 }), s),
    ).toEqual([]);
  });

  it('raises the bar when what sits right at it is liked half as often as everything', () => {
    const items = [
      ...many(6, { liked: false, signalCount: 2, sources: ['web'] }),
      ...many(6, { liked: true, signalCount: 4, sources: ['web'] }),
    ];
    const out = learningProposals(items, s);
    expect(out.find((p) => p.kind === 'bar')).toMatchObject({
      subject: 'evidenceMinSignals',
      payload: {
        current: 2,
        proposed: 3,
        atBarLikedPct: 0,
        overallLikedPct: 50,
      },
    });
  });

  it('12-28: ideas from people say nothing about the bar, which they never need', () => {
    const items = [
      ...many(6, { liked: false, signalCount: 1, sources: ['notes'] }),
      ...many(6, { liked: true, signalCount: 4, sources: ['web'] }),
    ];
    const kinds = learningProposals(items, s).map((p) => p.kind);
    expect(kinds).not.toContain('bar');
  });

  it('weights a source up when what cites it is liked clearly more often, and down when less', () => {
    const items = [
      ...many(6, { liked: true, sources: ['notes'] }),
      ...many(6, { liked: false, sources: ['web'] }),
    ];
    const out = learningProposals(items, s).filter(
      (p) => p.kind === 'source_weight',
    );
    expect(out).toEqual([
      expect.objectContaining({
        subject: 'notes',
        payload: expect.objectContaining({ current: 1, proposed: 1.25 }),
      }),
      expect.objectContaining({
        subject: 'web',
        payload: expect.objectContaining({ current: 1, proposed: 0.75 }),
      }),
    ]);
  });

  it('proposes leaving out a theme turned down twice as off strategy and never liked, once', () => {
    const items = [
      item({ themeKey: 'leaderboards', liked: false, reason: 'off_strategy' }),
      item({ themeKey: 'leaderboards', liked: false, reason: 'off_strategy' }),
      item({ themeKey: 'mixed', liked: false, reason: 'off_strategy' }),
      item({ themeKey: 'mixed', liked: false, reason: 'off_strategy' }),
      item({ themeKey: 'mixed', liked: true }),
    ];
    expect(
      learningProposals(items, s).filter((p) => p.kind === 'theme_bucket'),
    ).toEqual([
      {
        kind: 'theme_bucket',
        subject: 'leaderboards',
        payload: { current: null, proposed: 'out', offStrategy: 2 },
      },
    ]);
    expect(
      learningProposals(items, {
        ...s,
        themeBuckets: { leaderboards: 'out' },
      }).filter((p) => p.kind === 'theme_bucket'),
    ).toEqual([]);
  });

  it('never proposes the weekly mix', () => {
    const out = learningProposals(
      many(40, { liked: false, bucket: 'wildcard' }),
      s,
    );
    expect(out.map((p) => p.subject)).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/bucket/)]),
    );
  });

  it('asks "Could this be a strategy?" for an emerging theme with 3 accepts from 2 kinds of source', () => {
    const acc = (
      themeKey: string,
      sources: string[],
      bucket: 'emerging' | 'lane' = 'emerging',
    ) => ({
      themeKey,
      title: `[TEST] ${themeKey}`,
      bucket,
      sources,
    });
    const out = promotions(
      [
        acc('offline', ['notes']),
        acc('offline', ['notes', 'issue_reports']),
        acc('offline', ['notes']),
        acc('two-only', ['notes', 'web']),
        acc('two-only', ['web']),
        acc('one-kind', ['notes']),
        acc('one-kind', ['notes']),
        acc('one-kind', ['notes']),
        acc('a-lane', ['notes', 'web'], 'lane'),
        acc('a-lane', ['notes'], 'lane'),
        acc('a-lane', ['web'], 'lane'),
      ],
      s,
    );
    expect(out).toEqual([
      expect.objectContaining({
        themeKey: 'offline',
        accepts: 3,
        sources: ['issue_reports', 'notes'],
      }),
    ]);
  });

  it('reports a quiet lane only once cards have run for the whole window', () => {
    const lanes = [
      { id: 'b1', statement: 'Win onboarding' },
      { id: 'b2', statement: 'Grow India' },
    ];
    const cutoff = new Date('2026-10-01');
    expect(
      silentLanes(lanes, new Set(['b1']), new Date('2026-11-01'), cutoff),
    ).toEqual([]);
    expect(
      silentLanes(lanes, new Set(['b1']), new Date('2026-09-01'), cutoff),
    ).toEqual([lanes[1]]);
    expect(silentLanes(lanes, new Set(), null, cutoff)).toEqual([]);
  });
});

const OWNER = 1;
const OTHER = 2;
const STRAT = 3;

function world(
  opts: { raw?: Record<string, unknown>; strategyHub?: boolean } = {},
) {
  const rows: AgentProposalRow[] = [];
  const store: LearningStorePort & {
    rows: AgentProposalRow[];
    items: DecidedItem[];
    acc: any[];
  } = {
    rows,
    items: [],
    acc: [],
    decided: jest.fn(async () => store.items),
    decisionsSince: jest.fn(async () => store.items.length),
    accepted: jest.fn(async () => store.acc),
    acceptedLaneIds: jest.fn(async () => new Set<string>()),
    firstCandidatesAt: jest.fn(async () => new Date('2026-01-01')),
    lastOf: jest.fn(
      async (kind, subject) =>
        [...rows]
          .reverse()
          .find(
            (r) =>
              r.kind === kind &&
              (subject === undefined || r.subject === subject),
          ) ?? null,
    ),
    open: jest.fn(async (now: Date) =>
      rows.filter(
        (r) =>
          ['bar', 'source_weight', 'theme_bucket', 'strategy'].includes(
            r.kind,
          ) &&
          (r.status === 'proposed' ||
            (r.status === 'not_yet' && r.askAgainAt! <= now)),
      ),
    ),
    proposal: jest.fn(
      async (id: string) => rows.find((r) => r.id === id) ?? null,
    ),
    insert: jest.fn(async (r) => {
      const id = randomUUID();
      rows.push({
        id,
        status: 'proposed',
        askAgainAt: null,
        strategyCardId: null,
        decidedBy: null,
        decidedAt: null,
        createdAt: new Date(),
        ...r,
      } as AgentProposalRow);
      return id;
    }),
    decide: jest.fn(async (id, from, to, userId, extra = {}) => {
      const r = rows.find((x) => x.id === id);
      if (!r || !from.includes(r.status)) return null;
      Object.assign(r, { status: to, decidedBy: userId, ...extra });
      return r;
    }),
  };
  const raw = { enabled: true, ...(opts.raw ?? {}) };
  const generator = {
    settings: jest.fn(async () => hubAgentSettings(raw)),
    ownersWithHub: jest.fn(async () => [OWNER]),
    hasHub: jest.fn(
      async (id: number) =>
        id === OWNER || (id === STRAT && opts.strategyHub !== false),
    ),
  };
  const settingsService = { updateHubAgent: jest.fn(async () => ({})) };
  const strategy = {
    statements: jest.fn(async () => ({
      version: 1,
      statements: [
        {
          id: 'b1',
          section: 'Bets',
          sectionKey: 'bets',
          status: 'decided',
          statement: 'Win onboarding',
        },
      ],
    })),
    owner: jest.fn(async () => ({ userId: STRAT, name: 'S' })),
    fileNote: jest.fn(async () => 'card-1'),
  };
  const service = new HubAgentLearningService(
    store,
    generator as never,
    settingsService as never,
    strategy as never,
  );
  return { store, service, generator, settingsService, strategy };
}

describe('Hub agent learning service (piece 10)', () => {
  it('does nothing with candidate cards off', async () => {
    const w = world({ raw: { candidateCards: false } });
    expect(await w.service.pass()).toMatchObject({ skipped: true });
  });

  it('tunes once 30 decisions came in, at most monthly, and records the pass', async () => {
    const w = world();
    w.store.items = [
      ...many(15, { liked: true, sources: ['notes'] }),
      ...many(15, { liked: false, sources: ['web'] }),
    ];
    const first = await w.service.pass(new Date('2026-12-18'));
    expect(first.proposed).toBe(2);
    expect(w.store.rows.filter((r) => r.kind === 'learning')).toHaveLength(1);
    const again = await w.service.pass(new Date('2026-12-19'));
    expect(again.proposed).toBe(0);
  });

  it('a quiet lane goes to the Strategy owner once a window, only when they hold the Hub', async () => {
    const w = world();
    expect((await w.service.pass(new Date('2026-12-18'))).silent).toBe(1);
    expect(w.strategy.fileNote).toHaveBeenCalledWith(
      expect.objectContaining({
        affects: ['b1'],
        text: expect.stringContaining('Win onboarding'),
      }),
    );
    expect((await w.service.pass(new Date('2026-12-19'))).silent).toBe(0);
    const off = world({ strategyHub: false });
    expect((await off.service.pass(new Date('2026-12-18'))).silent).toBe(0);
    expect(off.strategy.fileNote).not.toHaveBeenCalled();
  });

  it('apply goes through Settings (audited), once; only product owners decide', async () => {
    const w = world();
    const id = await w.store.insert({
      kind: 'source_weight',
      subject: 'notes',
      payload: { current: 1, proposed: 1.25 },
    });
    expect(await w.service.proposalsFor(OTHER)).toEqual([]);
    await expect(w.service.decide(OTHER, id, 'apply')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(await w.service.decide(OWNER, id, 'apply')).toEqual({
      id,
      status: 'applied',
    });
    expect(w.settingsService.updateHubAgent).toHaveBeenCalledWith(
      { sourceWeights: { notes: 1.25 } },
      OWNER,
    );
    await expect(w.service.decide(OWNER, id, 'dismiss')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('Make it a bet counts the theme as a lane and files a card for the Strategy owner; Not yet asks again later', async () => {
    const w = world({ raw: { themeBuckets: { other: 'out' } } });
    w.store.acc = [
      {
        themeKey: 'offline',
        title: 'A',
        bucket: 'emerging',
        sources: ['notes'],
      },
      { themeKey: 'offline', title: 'B', bucket: 'emerging', sources: ['web'] },
      {
        themeKey: 'offline',
        title: 'C',
        bucket: 'emerging',
        sources: ['notes'],
      },
    ];
    expect((await w.service.pass(new Date('2026-12-18'))).strategy).toBe(1);
    expect((await w.service.pass(new Date('2026-12-18'))).strategy).toBe(0);
    const [p] = await w.service.proposalsFor(OWNER);
    expect(p).toMatchObject({
      kind: 'strategy',
      subject: 'offline',
      choices: ['make_bet', 'not_strategy', 'not_yet'],
    });
    const later = await w.service.decide(OWNER, p.id, 'not_yet');
    expect(later.status).toBe('not_yet');
    expect(await w.service.proposalsFor(OWNER)).toEqual([]);
    w.store.rows[w.store.rows.findIndex((r) => r.id === p.id)].askAgainAt =
      new Date(Date.now() - 1000);
    expect(await w.service.proposalsFor(OWNER)).toHaveLength(1);
    const bet = await w.service.decide(OWNER, p.id, 'make_bet');
    expect(bet).toMatchObject({ status: 'made_bet', filed: true });
    expect(w.settingsService.updateHubAgent).toHaveBeenCalledWith(
      { themeBuckets: { other: 'out', offline: 'lane' } },
      OWNER,
    );
    expect(w.strategy.fileNote).toHaveBeenCalledWith(
      expect.objectContaining({
        refId: p.id,
        text: expect.stringContaining('Should it be a bet?'),
      }),
    );
  });
});
