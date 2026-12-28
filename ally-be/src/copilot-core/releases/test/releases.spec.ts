import {
  conversationDifference,
  changedFactsOf,
  changedQuestionsOf,
  factsOf,
  stableDifference,
  handlingOf,
  turnDifference,
} from '../behaviour-compare';
import { pendingHashOf } from '../behaviour-diff.service';
import {
  DIFF_CEILING,
  DIFF_DAILY_CAP,
  DiffCapService,
  MemoryDiffCapStore,
} from '../diff-cap';
import {
  changedParts,
  contentHash,
  overlay,
  snapshotOf,
} from '../release-snapshot';
import { ReleaseService } from '../release.service';

const turn = (bot: string, extra: Record<string, unknown> = {}) => ({
  user: 'When are you open on Saturday?',
  bot,
  ...extra,
});

describe('AF3-L behaviour compare', () => {
  it('asks the questions of new or changed exact answers, not unchanged or off ones', () => {
    const fee = {
      id: 'a',
      question: 'Is there a fee?',
      answers: { en: 'Free.' },
      on: true,
    };
    const changes = [
      {
        field: 'exactAnswers',
        live: [
          fee,
          { id: 'b', question: 'Where?', answers: { en: 'Kothrud' }, on: true },
        ],
        working: [
          fee,
          { id: 'b', question: 'Where?', answers: { en: 'Warje' }, on: true },
          {
            id: 'c',
            question: 'Is there parking?',
            answers: { en: '20 places' },
            on: true,
          },
          { id: 'd', question: 'Hidden?', answers: { en: 'x' }, on: false },
        ],
      },
      { field: 'greeting', live: 'Hi', working: 'Hello' },
    ];
    expect(changedQuestionsOf(changes)).toEqual([
      'Where?',
      'Is there parking?',
    ]);
    expect(changedQuestionsOf(changes, 1)).toEqual(['Where?']);
  });

  it('reads the same fact written two ways as one fact', () => {
    expect(factsOf('Open 10 am to 2 pm')).toEqual(
      factsOf('We are open from 10:00 until 14:00.'),
    );
    expect(factsOf('Call +91 98765 43210')).toEqual(['phone:9876543210']);
    expect(factsOf('शुल्क ₹५००')).toEqual(['amount:500']);
  });

  it('ignores rewording, and shows a changed time, list write or handling', () => {
    expect(
      turnDifference(
        turn('Hello! We open at 10 am on Saturdays.'),
        turn('On Saturday our doors open at 10:00. Welcome!'),
      ),
    ).toBeNull();
    expect(
      turnDifference(turn('We open at 10 am.'), turn('We open at 11 am.'))
        ?.what,
    ).toEqual(['facts']);
    expect(
      turnDifference(
        turn('Booked.', {
          listWrites: [{ list: 'slots', data: { day: 'Sat' } }],
        }),
        turn('Booked.', {
          listWrites: [{ list: 'events', data: { day: 'Sat' } }],
        }),
      )?.what,
    ).toEqual(['list']);
    expect(handlingOf(turn('x', { handledBy: 'declined' }))).toBe('declined');
    expect(handlingOf(turn('x', { crisis: true }))).toBe('crisis');
  });

  it('gives the first differing turn of a conversation, or null', () => {
    const live = [turn('Open at 10 am.'), turn('Thanks!')];
    expect(conversationDifference(live, live)).toBeNull();
    const d = conversationDifference(live, [
      turn('Closed on Saturday, open 9 am Monday.'),
    ]);
    expect(d?.asked).toBe('When are you open on Saturday?');
    expect(d?.before).toBe('Open at 10 am.');
  });

  it("doesn't report the model's own variety as a change", () => {
    const decline = turn('Sorry, I cannot help. Call +91 20 4000 1000.', {
      handledBy: 'declined',
    });
    const answer = turn('The camp is free.');
    const fee = turn('The camp fee is ₹200.');
    const focus = changedFactsOf([
      { live: [], working: [{ q: 'Is there a fee?', a: 'Yes, ₹200.' }] },
    ]);
    expect([...focus]).toEqual(['amount:200']);
    // Live declined once and answered once; the working copy answers like one of them.
    expect(
      stableDifference([[decline], [answer]], [[answer], [answer]], focus),
    ).toBeNull();
    // A working play that declines once is variety too.
    expect(
      stableDifference([[answer], [answer]], [[decline], [answer]], focus),
    ).toBeNull();
    // A fact the changes don't touch (a date offered in one run) isn't a change.
    const dated = turn('The camp is free, on 1 Jan 2027.');
    expect(
      stableDifference([[answer], [answer]], [[dated], [dated]], focus),
    ).toBeNull();
    // The planted fee differs from every live play in every working play.
    expect(
      stableDifference([[answer], [answer]], [[fee], [fee]], focus)?.what,
    ).toEqual(['facts']);
    // Once the live plays part ways, later turns aren't compared.
    expect(
      stableDifference(
        [
          [answer, turn('It costs ₹100.')],
          [decline, turn('It costs ₹100.')],
        ],
        [
          [answer, fee],
          [answer, fee],
        ],
        focus,
      ),
    ).toBeNull();
  });
});

describe('AF3-L releases', () => {
  const bot = {
    name: 'Health Camps',
    persona: { tone: 'warm' },
    settings: {
      declineText: 'Sorry, I can only help with camps.',
      crisisEscalationText: 'Call 14416 now.',
      helplineNumbers: ['14416'],
    },
    rules: { never: ['diagnose'], packRules: { added: [{ id: 'p1' }] } },
  };

  it('keeps safety out of a release, so it never travels forward or back', () => {
    const s = snapshotOf(bot, ['d2', 'd1', 'd1'], []);
    expect(s.documents).toEqual(['d1', 'd2']);
    expect((s.config.settings as any).crisisEscalationText).toBeUndefined();
    expect((s.config.settings as any).helplineNumbers).toBeUndefined();
    expect((s.config.rules as any).packRules).toBeUndefined();
    expect((s.config.settings as any).declineText).toBe(
      'Sorry, I can only help with camps.',
    );
  });

  it('runs an older release with today’s safety', () => {
    const old = snapshotOf(
      {
        ...bot,
        settings: { declineText: 'Old decline.', crisisEscalationText: 'OLD' },
      },
      [],
      [],
    );
    const now = {
      ...bot,
      settings: { ...bot.settings, crisisEscalationText: 'Call 14416, today.' },
    };
    const pinned = overlay(now, old.config);
    expect(pinned.settings.declineText).toBe('Old decline.');
    expect(pinned.settings.crisisEscalationText).toBe('Call 14416, today.');
    expect(pinned.settings.helplineNumbers).toEqual(['14416']);
    expect(pinned.rules.packRules).toEqual({ added: [{ id: 'p1' }] });
  });

  it('hashes the same behaviour alike and names what changed', () => {
    const a = snapshotOf(bot, ['d1'], []);
    const b = snapshotOf({ ...bot }, ['d1'], []);
    expect(contentHash(a)).toBe(contentHash(b));
    // A crisis text alone changing is not a behaviour change a release carries.
    const c = snapshotOf(
      { ...bot, settings: { ...bot.settings, crisisEscalationText: 'New' } },
      ['d1'],
      [],
    );
    expect(contentHash(c)).toBe(contentHash(a));
    const d = snapshotOf(
      { ...bot, persona: { tone: 'formal' } },
      ['d1', 'd9'],
      [{ q: 'x' }],
    );
    expect(changedParts(a, d)).toEqual(['tone', 'sources', 'exact answers']);
  });

  it('hashes the waiting changes by field and value, in any order', () => {
    const x = { field: 'persona', workingVersion: 'a1' } as never;
    const y = { field: 'rules', workingVersion: 'b2' } as never;
    expect(pendingHashOf([x, y])).toBe(pendingHashOf([y, x]));
    expect(pendingHashOf([x])).not.toBe(pendingHashOf([x, y]));
  });

  it('holds a diff under the day cap and gives back what it did not cost', async () => {
    const cap = DiffCapService.over(new MemoryDiffCapStore());
    const holds = [];
    for (let i = 0; i < 4; i++) holds.push(await cap.hold(7));
    expect(holds.map((h) => h.ok)).toEqual([true, true, true, false]);
    const first = holds[0] as Extract<(typeof holds)[0], { ok: true }>;
    expect(await cap.settle(7, first, 0.1)).toBeCloseTo(
      DIFF_DAILY_CAP - 0.1 - DIFF_CEILING - DIFF_CEILING,
    );
  });

  it('runs a conversation started on an older release with that release, exact answers too', async () => {
    const BOT = '11111111-1111-4111-8111-111111111111';
    const CONV = '22222222-2222-4222-8222-222222222222';
    const old = snapshotOf(
      { id: BOT, settings: { declineText: 'Old.' } } as never,
      [],
      [
        {
          id: 'ea1',
          question: 'Is there a fee?',
          wordings: [],
          answers: { en: 'No, it is free.' },
          on: true,
        },
      ],
    );
    const db = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('WITH newest')) return [{ pinned: 1, newest: 2 }];
        if (sql.includes('FROM kb_documents')) return [{ id: 'doc-1' }];
        if (sql.includes('FROM chatbot_releases'))
          return [
            {
              id: 'r1',
              chatbotId: BOT,
              number: 1,
              config: { ...old.config, _exactAnswers: old.exactAnswers },
              documents: ['doc-1', 'doc-gone'],
              contentHash: contentHash(old),
            },
          ];
        return [];
      }),
    };
    const settings = { getForChatbot: jest.fn(async (c: any) => c.settings) };
    const service = new ReleaseService(db as never, settings as never);
    const turn = {
      chatbot: { id: BOT, settings: { declineText: 'New.' } },
      conversationId: CONV,
      channel: { type: 'web' },
    } as never;
    const pinned = await service.pin(turn);
    expect(pinned?.chatbot.settings).toMatchObject({ declineText: 'Old.' });
    expect(pinned?.exactAnswers?.[0]?.answers.en).toBe('No, it is free.');
    expect(pinned?.documentIds).toEqual(['doc-1']);
    // A preview never pins.
    expect(
      await service.pin({
        ...(turn as object),
        channel: { type: 'test' },
      } as never),
    ).toBeNull();
  });
});
