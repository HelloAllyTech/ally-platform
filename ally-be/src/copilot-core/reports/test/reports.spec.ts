import { CopilotReports, wordsOf } from '../copilot-reports.service';
import { sameShown } from '../../gateway/screen-tools/screen-cards';
import type { ScopedBot } from '../../across/cross-bot-scope';
import { type NeedsYouReads, needsYouLines, needsYouOf } from '../needs-you';
import {
  conditionText,
  nextDue,
  reportWhenOf,
  waitText,
  whatBare,
  whenText,
} from '../report-schedule';
import { checkWatch, type WatchReads } from '../watch-check';
import { hashKey } from '../copilot-schedule.service';
import {
  reportWordsOf,
  needsYouTable,
} from '../../relay/copilot-relay.service';

const bot = (id: string, name: string, status = 'live'): ScopedBot => ({
  id,
  name,
  home: id === 'b1',
  usage: true,
  status,
});

describe('AF3-R report schedules', () => {
  it('defaults a weekly report to Monday 09:00 and a morning brief to 08:00 daily', () => {
    expect(reportWhenOf({}, 'weekly_report')).toEqual({
      frequency: 'weekly',
      time: '09:00',
      weekday: 1,
      monthDay: null,
    });
    expect(reportWhenOf({}, 'morning_brief')).toEqual({
      frequency: 'daily',
      time: '08:00',
      weekday: null,
      monthDay: null,
    });
    expect(
      reportWhenOf({ frequency: 'hourly' }, 'weekly_report'),
    ).toHaveProperty('refused');
    expect(reportWhenOf({ time: '25:00' }, 'weekly_report')).toHaveProperty(
      'refused',
    );
    expect(
      reportWhenOf({ frequency: 'monthly', month_day: 31 }, 'weekly_report'),
    ).toHaveProperty('refused');
    // Sunday is 0, a value too.
    expect(reportWhenOf({ weekday: 0 }, 'weekly_report')).toMatchObject({
      weekday: 0,
    });
  });

  it('is next due on the coming Monday at 09:00 India time', () => {
    const when = reportWhenOf({}, 'weekly_report') as never;
    // Wednesday 24 Dec 2026, 10:00 IST.
    const next = nextDue(when, new Date('2026-12-24T04:30:00Z'));
    expect(next.toISOString()).toBe('2026-12-28T03:30:00.000Z');
  });

  it('says when, wait and the condition in each language', () => {
    const when = reportWhenOf({}, 'weekly_report') as never;
    expect(whenText(when, 'en')).toBe('Monday at 9 am');
    expect(whenText(when, 'hi')).toBe('सोमवार 9:00 बजे');
    expect(waitText(45, 'en')).toBe('45 minutes');
    expect(waitText(130, 'hinglish')).toBe('2 ghante');
    expect(waitText(2000, 'mr')).toBe('कालपासून');
    expect(
      conditionText({ kind: 'event_full', eventName: 'Kothrud Camp' }, 'en'),
    ).toBe('Kothrud Camp is full');
  });

  it('keys each schedule its own lock', () => {
    expect(hashKey('a')).not.toBe(hashKey('b'));
    expect(
      Number.isInteger(hashKey('6bccb57e-b1da-4758-91c4-dd3df2b8ee33')),
    ).toBe(true);
  });
});

describe('AF3-R needs you', () => {
  const reads = (over: Partial<NeedsYouReads> = {}): NeedsYouReads => ({
    safetyUnseen: async (id) => (id === 'b2' ? 2 : 0),
    waiting: async (id) =>
      id === 'b1' ? { n: 3, minutes: 50 } : { n: 0, minutes: 0 },
    callbacks: async () => 0,
    fullEvents: async (id) =>
      id === 'b2' ? [{ event: 'Kothrud Camp', taken: 40, seats: 40 }] : [],
    leftToDo: async () => 4,
    failedChecks: async () => [],
    unansweredThisWeek: async () => 0,
    ...over,
  });

  it('puts safety first, then people waiting, then the rest, each with Open', async () => {
    const items = await needsYouOf(
      reads(),
      [bot('b1', 'Helpline'), bot('b2', 'Camps')],
      72,
    );
    const lines = needsYouLines(items, 'en').map((l) => l.text);
    expect(lines).toEqual([
      'Needs you (3)',
      'Camps: 2 safety moments not looked at yet',
      'Helpline: 3 waiting for a person, the longest for 50 minutes',
      'Camps: Kothrud Camp is full (40 of 40)',
      'Crisis alerts still reach your team as before. This list only reminds you.',
    ]);
    expect(items.every((i) => i.open.startsWith('/assistants/'))).toBe(true);
  });

  it('asks Readiness only for a draft bot, and leaves out a read that failed', async () => {
    const errors: string[] = [];
    const items = await needsYouOf(
      reads({
        safetyUnseen: async () => {
          throw new Error('down');
        },
      }),
      [bot('b1', 'Helpline'), bot('b3', 'New one', 'draft')],
      72,
      new Date(),
      (what) => errors.push(what),
    );
    expect(items.map((i) => i.text_id).sort()).toEqual(['NY-3', 'NY-6']);
    expect(errors).toEqual(['safety', 'safety']);
  });

  it('says nothing needs you, and shows at most 8 then "and n more"', async () => {
    expect(needsYouLines([], 'hi').map((l) => l.text)).toEqual([
      'अभी किसी चीज़ पर आपका ध्यान नहीं चाहिए।',
    ]);
    const many = Array.from({ length: 10 }, (_, i) => bot(`x${i}`, `Bot ${i}`));
    const items = await needsYouOf(
      reads({
        safetyUnseen: async () => 0,
        waiting: async () => ({ n: 1, minutes: 5 }),
        fullEvents: async () => [],
      }),
      many,
      72,
    );
    const lines = needsYouLines(items, 'en').map((l) => l.text);
    expect(lines).toHaveLength(10);
    expect(lines[9]).toBe('and 2 more');
  });

  it('shows each item once in its table with its Open, the wait in the language', () => {
    const table = needsYouTable(
      [
        { text_id: 'NY-1', values: { n: 1 } },
        {
          text_id: 'NY-3',
          values: {
            bot: 'Helpline',
            n: 3,
            minutes: 90,
            open: '/assistants/b1?section=conversations&view=needs_person',
          },
        },
        {
          text_id: 'NY-4',
          values: { bot: 'X', n: 1, open: 'javascript:alert(1)' },
        },
      ] as never,
      'hinglish',
    );
    expect(table?.rows).toEqual([
      [
        'Helpline',
        'Helpline: 3 log kisi insaan ka intezaar kar rahe hain, sabse lamba 2 ghante se',
      ],
    ]);
    expect(table?.opens).toEqual([
      {
        bot: 'Helpline',
        open: '/assistants/b1?section=conversations&view=needs_person',
      },
    ]);
    expect(
      reportWordsOf(
        'SC-7',
        {
          reports: [
            {
              what: 'weekly_report',
              when: {
                frequency: 'weekly',
                time: '09:00',
                weekday: 1,
                monthDay: null,
              },
            },
          ],
        },
        'en',
      ),
    ).toEqual({
      list: 'the weekly report (Monday at 9 am)',
    });
  });
});

describe('AF3-R watches (code decides)', () => {
  const reads = (n: number, booked = 0, count = 5): WatchReads => ({
    waitingOver: async () => n,
    safetyUntakenFor: async () => n,
    eventSeats: async () => ({ booked, max: 40 }),
    listCount: async () => count,
  });

  it('fires when the condition turns true, not again while it holds', async () => {
    const c = { kind: 'waiting' as const, bot: 'b1', n: 2, minutes: 60 };
    const first = await checkWatch(c, reads(3), 72, null);
    expect(first.fired).toBe(true);
    const again = await checkWatch(c, reads(4), 72, first.state);
    expect(again.fired).toBe(false);
    const quiet = await checkWatch(c, reads(1), 72, again.state);
    expect(quiet.fired).toBe(false);
    expect((await checkWatch(c, reads(3), 72, quiet.state)).fired).toBe(true);
  });

  it('fires for a full event, and a list only on a new entry after its first count', async () => {
    const event = {
      kind: 'event_full' as const,
      bot: 'b1',
      event: 'e1',
      eventName: 'Camp',
    };
    expect((await checkWatch(event, reads(0, 39), 72, null)).fired).toBe(false);
    expect(
      (await checkWatch(event, reads(0, 40), 72, { on: false })).fired,
    ).toBe(true);
    const list = {
      kind: 'list_entry' as const,
      bot: 'b1',
      list: 'callback_requests',
    };
    const counted = await checkWatch(list, reads(0, 0, 5), 72, null);
    expect(counted.fired).toBe(false);
    expect(
      (await checkWatch(list, reads(0, 0, 5), 72, counted.state)).fired,
    ).toBe(false);
    expect(
      (await checkWatch(list, reads(0, 0, 6), 72, counted.state)).fired,
    ).toBe(true);
  });
});

describe('AF3-R card read-back', () => {
  it('matches a card read back from jsonb, whose keys come back reordered', () => {
    const shown = {
      watch: 'Registrations gets a new entry',
      every: 'hour',
      once: false,
    };
    const fromJsonb = {
      once: false,
      every: 'hour',
      watch: 'Registrations gets a new entry',
    };
    expect(sameShown(shown, fromJsonb)).toBe(true);
    expect(sameShown(shown, { ...fromJsonb, every: '15 minutes' })).toBe(false);
  });

  it('names a report without its article in "Your …" and words a zero-count wait plainly', () => {
    expect(whatBare('weekly_report', 'en')).toBe('weekly report');
    expect(
      conditionText({ kind: 'waiting', bot: 'b', minutes: 20, n: 0 }, 'en'),
    ).toBe('anyone waits for a person for over 20 minutes');
  });
});

describe('AF3 (browser run) finding an event to watch', () => {
  const titles = [
    'Warje BP & Sugar Camp',
    'Kothrud Eye Camp',
    'Hadapsar BP & Sugar Camp',
    'Warje Eye Camp',
  ];
  const reports = new CopilotReports(
    {} as any,
    {} as any,
    {} as any,
    {
      query: async () => ({
        records: titles.map((title, i) => ({ id: `e${i}`, title })),
      }),
    } as any,
  );

  it('finds an event by its own words, in any of the languages', async () => {
    for (const name of [
      'Warje BP and Sugar camp',
      'Warje BP आणि Sugar कॅम्प',
      'warje bp & sugar',
    ]) {
      expect(await reports.findEvent('b1', name, 1)).toEqual({
        id: 'e0',
        title: 'Warje BP & Sugar Camp',
      });
    }
  });

  it('never guesses between two events, or from generic words alone', async () => {
    expect(await reports.findEvent('b1', 'BP Sugar camp', 1)).toBeNull();
    expect(await reports.findEvent('b1', 'the camp', 1)).toBeNull();
    // Two Warje camps: "the Warje camp" is either, so it isn't guessed.
    expect(await reports.findEvent('b1', 'the Warje camp', 1)).toBeNull();
  });

  it('keeps only the words that name this event', () => {
    expect(wordsOf('The Warje camp!')).toEqual(['warje']);
  });
});
