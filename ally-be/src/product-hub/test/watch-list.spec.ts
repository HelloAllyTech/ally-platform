import { HUB_AGENT_DEFAULTS } from '../generator/generator.constants';
import type { HubAgentSettings } from '../generator/generator.constants';
import {
  bigQuestion,
  changesOf,
  cleanUrl,
  cleanWatchItem,
  lookFrom,
  nameKey,
  saysDay,
  suggestionsOf,
  WATCH,
} from '../watch-list/watch.rules';
import { passagesOf } from '../watch-list/watch-search';
import { HubWatchListService } from '../watch-list/watch.service';

const NOW = new Date('2026-12-30T06:00:00Z');
const page = { url: 'https://acme.example/news', title: 'acme.example' };
const passage = (text: string) => ({ text, ...page });

describe('watch list rules (12-30)', () => {
  it('keeps a web address, and refuses what is not one', () => {
    expect(cleanUrl('acme.org')).toBe('https://acme.org/');
    expect(cleanUrl('https://me:secret@acme.org/a')).toBe('https://acme.org/a');
    for (const bad of ['javascript:alert(1)', 'acme', 'ftp://acme.org', ''])
      expect(cleanUrl(bad)).toBeNull();
    expect(() =>
      cleanWatchItem({ name: 'Acme', kind: 'partner', url: 'not a site' }),
    ).toThrow("doesn't look right");
    expect(() => cleanWatchItem({ name: ' ', kind: 'partner' })).toThrow(
      'name',
    );
  });

  it('knows the same organisation under a slightly different name', () => {
    expect(nameKey('Acme, Inc.')).toBe(nameKey('acme'));
    expect(nameKey('Acme Labs')).not.toBe(nameKey('Acme'));
  });

  it('looks 90 days back at first, then two weeks behind the last check', () => {
    expect(lookFrom(null, NOW)).toBe('2026-10-01');
    expect(lookFrom(new Date('2026-12-23T06:00:00Z'), NOW)).toBe('2026-12-09');
  });

  it.each([
    ['On 11 December 2026 it launched plans', '2026-12-11', true],
    ['On December 11th, it launched plans', '2026-12-11', true],
    ['2026-12-11: plans', '2026-12-11', true],
    ['In December 2026 it launched plans', '2026-12-01', true],
    ['In December 2026 it launched plans', '2026-12-11', false],
    ['On 11 December 2025 it launched plans', '2026-12-11', false],
    ['It launched plans', '2026-12-11', false],
    ['On 13 July 2026 it launched plans', '2026-08-13', false],
  ])('%s says %s: %s', (text, day, says) => {
    expect(saysDay(text, day)).toBe(says);
  });

  it('keeps only changes that are sourced, dated by their source, in time and new', () => {
    const passages = [
      passage('On 11 December 2026 Acme launched coaching plans.'),
      passage('Acme sells practice calls.'),
      passage('On 2 May 2026 Acme raised money.'),
      passage('On 20 December 2026 Acme cut its price by half.'),
    ];
    const change = (p: number, day: string, what: string, big = false) => ({
      passage: p,
      day,
      what,
      big,
    });
    const got = changesOf(
      {
        changes: [
          change(1, '2026-12-11', 'Acme launched coaching plans.'),
          change(1, '2026-12-11', 'Acme has launched coaching plans.'),
          change(2, '2026-12-12', 'Acme sells practice calls.'),
          change(3, '2026-05-02', 'Acme raised money.'),
          change(4, '2026-12-20', 'Acme cut its price by half.', true),
          change(9, '2026-12-20', 'Acme bought a competitor.'),
          change(4, '2026-02-31', 'Acme did something.'),
          null,
        ],
      },
      passages,
      { from: '2026-12-09', now: NOW, known: [] },
    );
    expect(got.map((c) => [c.day, c.big, c.text])).toEqual([
      ['2026-12-11', false, 'Acme launched coaching plans.'],
      ['2026-12-20', true, 'Acme cut its price by half.'],
    ]);
    expect(got[0].source).toEqual(page);
    expect(
      changesOf(
        { changes: [change(1, '2026-12-11', 'Acme launched coaching plans.')] },
        passages,
        {
          from: '2026-12-09',
          now: NOW,
          known: ['Acme launched its coaching plans.'],
        },
      ),
    ).toEqual([]);
    expect(
      changesOf('nonsense', passages, {
        from: '2026-12-09',
        now: NOW,
        known: [],
      }),
    ).toEqual([]);
  });

  it('adds only organisations a page names, and never one that is or was on the list', () => {
    const passages = [passage('Beacon and Acme train crisis line volunteers.')];
    const org = (name: string, kind = 'competitor') => ({
      passage: 1,
      name,
      kind,
      website: 'beacon.example',
      why: 'Trains volunteers.',
    });
    expect(
      suggestionsOf(
        {
          organisations: [
            org('Acme Inc'),
            org('Beacon'),
            org('Invented'),
            org('Beacon Ltd'),
            org('Beacon and Acme', 'place'),
          ],
        },
        passages,
        ['ACME'],
        10,
      ),
    ).toEqual([
      {
        name: 'Beacon',
        kind: 'competitor',
        url: 'https://beacon.example/',
        why: 'Trains volunteers.',
      },
    ]);
    expect(
      suggestionsOf({ organisations: [org('Beacon')] }, passages, [], 0),
    ).toEqual([]);
  });

  it("the agent's own question always fits", () => {
    expect(bigQuestion('x'.repeat(400)).length).toBe(WATCH.QUESTION_MAX);
  });

  it('takes from an answer only what a page backs', () => {
    expect(
      passagesOf({
        candidates: [
          {
            groundingMetadata: {
              groundingChunks: [
                { web: { uri: page.url, title: page.title } },
                { web: { uri: 'javascript:x' } },
              ],
              groundingSupports: [
                { segment: { text: 'Backed.' }, groundingChunkIndices: [1, 0] },
                {
                  segment: { text: 'Not backed.' },
                  groundingChunkIndices: [1],
                },
                { segment: { text: 'No page.' } },
              ],
            },
          },
        ],
      }),
    ).toEqual([{ text: 'Backed.', ...page }]);
    expect(passagesOf({})).toEqual([]);
  });

  it('reads a sourced stretch with the rest of its own bullet, never with the next one', () => {
    const answer = (text: string, said: string[]) => ({
      candidates: [
        {
          content: { parts: [{ text }] },
          groundingMetadata: {
            groundingChunks: [{ web: { uri: page.url, title: page.title } }],
            groundingSupports: said.map((t) => ({
              segment: { text: t },
              groundingChunkIndices: [0],
            })),
          },
        },
      ],
    });
    const texts = (text: string, said: string[]) =>
      passagesOf(answer(text, said)).map((p) => p.text);
    expect(
      texts(
        '* Acme launched plans.\n  Date: 11 December 2026\n* Acme opened a shop.\n  Date: 1 October 2026',
        ['Acme launched plans', 'Date: 11 December 2026', 'Acme opened a shop'],
      ),
    ).toEqual([
      'Acme launched plans. Date: 11 December 2026',
      'Acme opened a shop. Date: 1 October 2026',
    ]);
    // One long paragraph holds other changes' dates: only the stretch itself is read.
    expect(
      texts(`Acme launched plans. ${'And so on. '.repeat(80)}`, [
        'Acme launched plans.',
      ]),
    ).toEqual(['Acme launched plans.']);
  });
});

const item = {
  id: 'i1',
  name: 'Acme',
  kind: 'competitor',
  url: null,
  why: '',
  byAgent: false,
  addedByName: null,
  checkedAt: null,
};
const settings = (over: Partial<HubAgentSettings> = {}) =>
  ({ ...HUB_AGENT_DEFAULTS, enabled: true, ...over }) as HubAgentSettings;

function world(over: { settings?: HubAgentSettings; spent?: number } = {}) {
  const s = over.settings ?? settings();
  const store = {
    items: jest.fn().mockResolvedValue([item]),
    findings: jest.fn().mockResolvedValue([]),
    names: jest.fn().mockResolvedValue(['Acme']),
    add: jest.fn().mockResolvedValue('new'),
    remove: jest.fn().mockResolvedValue(true),
    claimDue: jest.fn().mockResolvedValue([item]),
    known: jest.fn().mockResolvedValue([]),
    checked: jest.fn(),
    checkFailed: jest.fn(),
    claimSuggestion: jest.fn().mockResolvedValue(false),
    askDive: jest.fn().mockResolvedValue('d1'),
    ownDivesSince: jest.fn().mockResolvedValue(0),
    claimDive: jest.fn().mockResolvedValue(null),
    finishDive: jest.fn(),
  };
  const search = {
    ask: jest.fn().mockResolvedValue({
      text: 'On 20 December 2026 Acme cut its price by half.',
      passages: [passage('On 20 December 2026 Acme cut its price by half.')],
    }),
    readChanges: jest.fn().mockResolvedValue({
      changes: [
        {
          passage: 1,
          day: '2026-12-20',
          what: 'Acme cut its price by half.',
          big: true,
        },
      ],
    }),
    readOrganisations: jest.fn().mockResolvedValue({ organisations: [] }),
  };
  const access = {
    looksAfterSettings: jest.fn(async (id: number) => id === 1),
  };
  const service = new HubWatchListService(
    store as never,
    search,
    {
      settingsRaw: jest.fn().mockResolvedValue(s),
      spentSince: jest.fn().mockResolvedValue(over.spent ?? 0),
    },
    access as never,
  );
  return { service, store, search, s };
}

describe('the watch list at work (12-30)', () => {
  it('saves what changed, and looks closer at a big change once a week', async () => {
    const w = world();
    await w.service.advance(w.s, NOW);
    expect(w.store.checked).toHaveBeenCalledWith('i1', NOW, [
      expect.objectContaining({ day: '2026-12-20', big: true }),
    ]);
    expect(w.store.askDive).toHaveBeenCalledWith(
      'i1',
      expect.stringContaining('Acme cut its price by half.'),
      null,
    );
    const again = world();
    again.store.ownDivesSince.mockResolvedValue(1);
    await again.service.advance(again.s, NOW);
    expect(again.store.askDive).not.toHaveBeenCalled();
  });

  it('a check that failed is tried again, never saved as "nothing changed"', async () => {
    const w = world();
    w.search.ask.mockRejectedValue(
      new Error('the model answered without searching'),
    );
    await w.service.advance(w.s, NOW);
    expect(w.store.checked).not.toHaveBeenCalled();
    expect(w.store.checkFailed).toHaveBeenCalledWith('i1', NOW);
  });

  it.each([
    ['the agent is off', { settings: settings({ enabled: false }) }],
    [
      'the source is off',
      {
        settings: settings({
          sources: { ...HUB_AGENT_DEFAULTS.sources, watch_list: false },
        }),
      },
    ],
    ['most of the money is spent', { spent: 1000 }],
  ])('looks nothing up when %s', async (_, over) => {
    const w = world(over);
    await w.service.advance(w.s, NOW);
    expect(w.store.claimDue).not.toHaveBeenCalled();
    expect(w.search.ask).not.toHaveBeenCalled();
  });

  it('starts the list with the two places, also when a person added something first', async () => {
    const w = world();
    w.store.claimSuggestion.mockResolvedValue(true);
    w.store.claimDue.mockResolvedValue([]);
    await w.service.advance(w.s, NOW);
    expect(
      w.store.add.mock.calls.map(([i, by, agent]) => [i.name, by, agent]),
    ).toEqual([
      ['Y Combinator', null, true],
      ['Product Hunt', null, true],
    ]);
    expect(w.search.ask).toHaveBeenCalledTimes(1);
    // One a person took off stays off.
    const off = world();
    off.store.claimSuggestion.mockResolvedValue(true);
    off.store.names.mockResolvedValue(['Product Hunt', 'Y Combinator']);
    await off.service.advance(off.s, NOW);
    expect(off.store.add).not.toHaveBeenCalled();
  });

  it('a full list gets nothing more from the agent, without a search', async () => {
    const w = world();
    w.store.claimSuggestion.mockResolvedValue(true);
    w.store.claimDue.mockResolvedValue([]);
    w.store.items.mockResolvedValue(
      Array.from({ length: WATCH.AGENT_ADDS_UNTIL }, () => item),
    );
    await w.service.advance(w.s, NOW);
    expect(w.search.ask).not.toHaveBeenCalled();
  });

  it('a closer look without a page behind it is not kept as an answer', async () => {
    const w = world();
    w.store.claimDue.mockResolvedValue([]);
    w.store.claimDive.mockResolvedValue({
      id: 'd1',
      question: 'Price?',
      name: 'Acme',
      url: null,
    } as never);
    w.search.ask.mockResolvedValue({ text: 'About $10.', passages: [] });
    await w.service.advance(w.s, NOW);
    expect(w.store.finishDive).toHaveBeenCalledWith('d1', null);
  });

  it('everyone reads it; only who looks after Settings changes it', async () => {
    const w = world();
    await expect(w.service.list(2)).resolves.toMatchObject({
      canEdit: false,
      on: true,
      items: [{ name: 'Acme', changes: [], dives: [] }],
    });
    for (const act of [
      w.service.add(2, { name: 'Beacon', kind: 'partner' }),
      w.service.remove(2, 'i1'),
      w.service.look(2, 'i1'),
    ])
      await expect(act).rejects.toMatchObject({ status: 403 });
    expect(w.store.add).not.toHaveBeenCalled();
  });

  it('says why something could not be added or looked into', async () => {
    const w = world();
    w.store.add.mockResolvedValue(null as never);
    await expect(
      w.service.add(1, { name: 'Acme', kind: 'partner' }),
    ).rejects.toMatchObject({ status: 409 });
    w.store.askDive.mockResolvedValue(null as never);
    await expect(w.service.look(1, 'i1')).rejects.toMatchObject({
      status: 409,
    });
    await expect(w.service.look(1, 'gone')).rejects.toMatchObject({
      status: 404,
    });
    await expect(world({ spent: 1000 }).service.look(1, 'i1')).rejects.toThrow(
      'budget is spent',
    );
  });
});
