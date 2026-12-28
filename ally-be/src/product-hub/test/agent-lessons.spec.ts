import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import {
  cleanLesson,
  type KeptLesson,
  lessonChanges,
  lessonsToRead,
  parseLessonCare,
  sameLesson,
  withLessons,
} from '../generator/agent-lessons.rules';
import { AgentLessonsService } from '../generator/agent-lessons.service';
import type { AgentLessonsStorePort } from '../generator/agent-lessons.store';
import type { LessonFrom } from '../generator/ask.constants';

/** 12-25: what the Hub agent learned about writing. */
const TOPICS = [
  'Name the exact screen where the problem happens',
  'Give one number that shows how often it happens',
  'Put the learner before the technology',
  'Say what stays out of the first version',
  'Quote the note that started the idea',
  'Keep the summary to two sentences',
  'Link success to something already measured',
  'Write the title as an outcome',
  'Explain why now rather than later',
  'List existing features the work touches',
  'Describe who loses something if it ships',
];
const list = (from: LessonFrom[]): KeptLesson[] =>
  from.map((f, i) => ({ id: `l${i}`, text: `${TOPICS[i]}.`, from: f }));
const texts = (ls: KeptLesson[]) => ls.map((l) => l.text);
const NEW = 'Compare the idea with what counsellors do today.';

describe('a lesson as it is kept', () => {
  it('is one trimmed sentence', () => {
    expect(cleanLesson('  Name the   screen. Then more. ')).toBe(
      'Name the screen.',
    );
    expect(cleanLesson('Name a source, e.g. Bug Hunter, each time.')).toBe(
      'Name a source, e.g. Bug Hunter, each time.',
    );
  });

  it.each([
    'Ask someone@example.com first.',
    'See https://example.com/page.',
    'Read example.org before writing.',
    'Call +91 98765 43210.',
    '   ',
    'a'.repeat(241),
  ])('is refused: %s', (text) => expect(cleanLesson(text)).toBeNull());

  it('is the same as one that says nearly the same, never as its opposite', () => {
    expect(sameLesson('Name the screen!', 'name the  Screen')).toBe(true);
    expect(
      sameLesson(
        'Name the exact screen where the problem happens.',
        'Always name the exact screen where a problem happens.',
      ),
    ).toBe(true);
    expect(
      sameLesson(
        'Name the exact screen where the problem happens.',
        "Don't name the exact screen where the problem happens.",
      ),
    ).toBe(false);
    expect(sameLesson(TOPICS[0], TOPICS[1])).toBe(false);
  });
});

describe('the list after a run', () => {
  it('adds a new one, and saves nothing like one already there or removed', () => {
    const active = list(['rejected']);
    const next = withLessons(
      active,
      ['Keep every summary to two sentences.'],
      [
        { text: NEW, from: 'check', draftId: 'd1' },
        {
          text: 'Name the exact screen where a problem happens',
          from: 'check',
        },
        { text: 'Keep the summary to two sentences.', from: 'rejected' },
      ],
    );
    expect(next).toEqual([
      active[0],
      { id: null, text: NEW, from: 'check', draftId: 'd1' },
    ]);
  });

  it('a person’s lesson takes over the same one from a check, and the ones it merges', () => {
    const next = withLessons(
      list(['check', 'check', 'edited']),
      [],
      [
        {
          text: `${TOPICS[0]}.`,
          from: 'answered',
          replaces: ['l1', 'not-there'],
        },
      ],
    );
    expect(next.map((l) => [l.id, l.from])).toEqual([
      ['l2', 'edited'],
      [null, 'answered'],
    ]);
    // Which ones it stands in for, so Settings can show it.
    expect(next[1].replaces).toEqual(['l1', 'l0']);
  });

  it('one a person put back gives way to nothing', () => {
    const pinned = { ...list(['check'])[0], pinned: true };
    const merge = { text: NEW, from: 'rejected' as const, replaces: ['l0'] };
    expect(withLessons([pinned], [], [merge])).toContain(pinned);
    const same = { text: `${TOPICS[0]}.`, from: 'rejected' as const };
    expect(withLessons([pinned], [], [same])).toEqual([pinned]);
    const full = list(Array<LessonFrom>(10).fill('rejected'));
    full[0].pinned = true;
    const next = withLessons(full, [], [{ text: NEW, from: 'declined' }]);
    expect(next.map((l) => l.id)).toEqual(
      [...full.slice(0, 1), ...full.slice(2)]
        .map((l) => l.id)
        .concat(null as never),
    );
  });

  it('a check’s lesson never stands in for a person’s', () => {
    const active = list(['rejected', 'check']);
    expect(
      withLessons(
        active,
        [],
        [{ text: NEW, from: 'check', replaces: ['l0', 'l1'] }],
      ),
    ).toEqual(active);
  });

  it('full: the oldest from a check gives way', () => {
    const active = list([
      'rejected',
      'check',
      'check',
      ...Array<LessonFrom>(7).fill('edited'),
    ]);
    const next = withLessons(active, [], [{ text: NEW, from: 'check' }]);
    expect(next).toHaveLength(10);
    expect(next.map((l) => l.id)).not.toContain('l1');
    expect(next.map((l) => l.id)).toContain('l2');
  });

  it('full of people’s: only another person’s gets in, for the oldest', () => {
    const active = list(Array<LessonFrom>(10).fill('rejected'));
    expect(withLessons(active, [], [{ text: NEW, from: 'check' }])).toEqual(
      active,
    );
    expect(
      texts(withLessons(active, [], [{ text: NEW, from: 'declined' }])),
    ).toEqual([...texts(active).slice(1), NEW]);
  });
});

describe('how a lesson does', () => {
  const [A, B] = ['a', 'b'].map(
    (c) => `${c.repeat(8)}-0000-4000-8000-000000000000`,
  );
  const view = (id: string, over = {}) => ({
    id,
    text: NEW,
    from: 'rejected' as const,
    about: null,
    createdAt: '2026-12-01T00:00:00Z',
    lookedAt: '2026-12-02T00:00:00Z',
    pinned: false,
    ...over,
  });
  const decided = (day: number, ...lessonIds: string[]) => ({
    lessonIds,
    decidedAt: new Date(`2026-12-${String(day).padStart(2, '0')}T06:00:00Z`),
    feedback: `Day ${day}`,
    edited: [],
  });

  it('goes to the agent after 3 new decisions, with the older ones too', () => {
    const three = [decided(5, A), decided(4, A), decided(3, A, B)];
    const [a, b] = lessonsToRead([view(A), view(B)], [...three, decided(1, A)]);
    expect(a.outcomes?.map((o) => o.feedback)).toEqual([
      'Day 5',
      'Day 4',
      'Day 3',
      'Day 1',
    ]);
    expect(b).toEqual({ id: B, text: NEW, from: 'rejected' });
    const looked = view(A, { lookedAt: '2026-12-04T00:00:00Z' });
    expect(lessonsToRead([looked], three)[0].outcomes).toBeUndefined();
    const [kept] = lessonsToRead([view(A, { pinned: true })], three);
    expect(kept).toMatchObject({ pinned: true });
    expect(kept.outcomes).toBeUndefined();
    expect(lessonsToRead([view(A, { lookedAt: null })], [])[0].unchecked).toBe(
      true,
    );
  });

  it('a change that cannot be read is left out', () => {
    const ok = { ids: [A], kind: 'again', text: NEW, count: 2, of: 4 };
    expect(
      parseLessonCare([
        ok,
        { ids: [A], kind: 'same' },
        { ids: [B], kind: 'other' },
        { ids: [B], kind: 'same', text: 'See https://example.com.' },
        { ids: ['x'], kind: 'same' },
        null,
        { ids: [B], kind: 'clash', count: -1 },
      ]),
    ).toEqual([ok, { ids: [B], kind: 'clash', text: null, count: 0, of: 0 }]);
    expect(parseLessonCare('x')).toEqual([]);
  });

  it('two that became one are one change, undone while the new one stands', () => {
    const row = (id: string, over = {}) => ({
      id,
      text: id === A ? 'One.' : 'Two.',
      change: { kind: 'same' as const, count: 0, of: 0 },
      replacedById: 'n',
      at: new Date('2026-12-20T00:00:00Z'),
      now: NEW,
      nowStatus: 'active',
      ...over,
    });
    expect(lessonChanges([row(A), row(B)])).toEqual([
      {
        kind: 'same',
        count: 0,
        of: 0,
        id: A,
        was: ['One.', 'Two.'],
        now: NEW,
        at: '2026-12-20T00:00:00.000Z',
        canUndo: true,
      },
    ]);
    expect(lessonChanges([row(A, { nowStatus: 'removed' })])[0].canUndo).toBe(
      false,
    );
    const off = { replacedById: null, now: null, nowStatus: null };
    expect(lessonChanges([row(A, off)])[0].canUndo).toBe(true);
  });
});

describe('Settings › Agent', () => {
  const KEEPER = 1;
  const make = (over: Partial<AgentLessonsStorePort> = {}) => {
    const store = {
      active: jest.fn(async () => []),
      removedTexts: jest.fn(async () => []),
      update: jest.fn(async () => 0),
      remove: jest.fn(async () => true),
      care: jest.fn(async () => 0),
      changed: jest.fn(async () => []),
      restore: jest.fn(async () => 'done' as const),
      overrules: jest.fn(async () => []),
      results: jest.fn(async () => []),
      ...over,
    };
    const access = {
      assertSettings: jest.fn(async (id: number) => {
        if (id !== KEEPER) throw new ForbiddenException();
      }),
    };
    return { store, service: new AgentLessonsService(store, access as never) };
  };

  it('is only for whoever looks after Settings', async () => {
    const { store, service } = make();
    await expect(service.list(2)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.remove(2, 'x')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.overrules(2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.results(2)).rejects.toBeInstanceOf(ForbiddenException);
    expect(store.remove).not.toHaveBeenCalled();
    expect(await service.remove(KEEPER, 'x')).toEqual({
      lessons: [],
      changes: [],
    });
    await expect(service.restore(2, 'x')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(store.restore).not.toHaveBeenCalled();
    expect(await service.restore(KEEPER, 'x')).toMatchObject({ changes: [] });
  });

  it.each([
    ['missing', NotFoundException, /already undone/],
    ['moved', ConflictException, /changed again/],
    ['full', ConflictException, /Remove one first/],
  ] as const)(
    'says why a change cannot be undone: %s',
    async (why, type, said) => {
      const { service } = make({ restore: async () => why });
      const failed = service.restore(KEEPER, 'x');
      await expect(failed).rejects.toBeInstanceOf(type);
      await expect(failed).rejects.toThrow(said);
    },
  );

  it('says when there is no such lesson', async () => {
    const { service } = make({ remove: async () => false });
    await expect(service.remove(KEEPER, 'x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  const sent = (
    result: 'accepted' | 'edited' | 'rejected' | 'waiting',
    decided: string | null,
    lessonIds: string[] = [],
  ) => ({
    result,
    lessonIds,
    sentAt: new Date('2026-12-26T04:00:00Z'),
    decidedAt: decided ? new Date(decided) : null,
  });

  it('says how the proposals written with a lesson did', async () => {
    const { service } = make({
      active: async () => [{ id: 'l1' }, { id: 'l2' }] as never,
      results: async () => [
        sent('accepted', '2026-12-27T04:00:00Z', ['l1']),
        sent('edited', '2026-12-27T04:00:00Z', ['l1']),
        sent('waiting', null, ['l1']),
        sent('rejected', '2026-12-27T04:00:00Z'),
      ],
    });
    expect((await service.list(KEEPER)).lessons.map((l) => l.results)).toEqual([
      { accepted: 1, edited: 1, rejected: 0, waiting: 1 },
      { accepted: 0, edited: 0, rejected: 0, waiting: 0 },
    ]);
  });

  it('counts by the month in India, empty ones too, and says when lessons began', async () => {
    const all = [
      // 1 December in India.
      sent('accepted', '2026-11-30T20:00:00Z'),
      sent('rejected', '2027-02-03T04:00:00Z', ['l1']),
      sent('waiting', null),
    ];
    const { service } = make({ results: async () => all });
    const now = new Date('2027-02-10T04:00:00Z');
    const none = { accepted: 0, edited: 0, rejected: 0 };
    expect(await service.results(KEEPER, now)).toEqual({
      months: [
        { month: '2026-12', ...none, accepted: 1 },
        { month: '2027-01', ...none },
        { month: '2027-02', ...none, rejected: 1 },
      ],
      lessonsSince: '2026-12-26T04:00:00.000Z',
    });
    const later = new Date('2028-01-10T04:00:00Z');
    const { months } = await service.results(KEEPER, later);
    expect([months.length, months[0].month]).toEqual([12, '2027-02']);
    const empty = make({ results: async () => [sent('waiting', null)] });
    expect(await empty.service.results(KEEPER, now)).toEqual({
      months: [],
      lessonsSince: null,
    });
  });

  it('gives the counts in one order, and only for checks it knows', async () => {
    const row = (check: string) =>
      ({ check, accepted: 4, rejected: 1 }) as never;
    const { store, service } = make({
      overrules: jest.fn(async () => [
        row('sources'),
        row('other'),
        row('overlap'),
      ]),
    });
    expect(
      (await service.overrules(KEEPER)).overrules.map((o) => o.check),
    ).toEqual(['overlap', 'sources']);
    expect(store.overrules).toHaveBeenCalledWith(3);
  });
});
