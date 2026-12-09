import {
  bookableListCount,
  measureChoices,
  measureFitProblem,
  measureLine,
  measureOptions,
  measureValueProblem,
  measureView,
  measureWeek,
  MIN_FOR_RATE,
  RATED_HELPFUL_LATER,
  storedMeasure,
} from '../success-measure';
import { SuccessMeasureService } from '../success-measure.service';

/**
 * Good Bots phase 2: the success measure. What each bot is offered and suggested, what the
 * registry refuses, the thin-data rule, and the numbers the Scorecard and the copilot read.
 */
describe('success measure', () => {
  describe('what a bot is offered, and the suggestion', () => {
    it('offers answered alone to a bot that only answers', () => {
      expect(
        measureOptions({
          purpose: 'answer',
          bookableLists: 0,
          sessionsCounted: true,
        }),
      ).toEqual({
        offered: ['answered'],
        suggested: 'answered',
        why: 'It answers questions.',
      });
    });

    it('offers and suggests booked when it can add entries to a list', () => {
      const options = measureOptions({
        purpose: 'enquiries',
        bookableLists: 1,
        sessionsCounted: true,
      });
      expect(options.offered).toEqual(['answered', 'booked']);
      expect(options.suggested).toBe('booked');
    });

    it('offers and suggests session finished only for a session bot whose sessions are counted', () => {
      expect(
        measureOptions({
          purpose: 'session',
          bookableLists: 1,
          sessionsCounted: true,
        }),
      ).toMatchObject({
        offered: ['answered', 'booked', 'session_finished'],
        suggested: 'session_finished',
      });
      expect(
        measureOptions({
          purpose: 'session',
          bookableLists: 0,
          sessionsCounted: false,
        }),
      ).toMatchObject({ offered: ['answered'], suggested: 'answered' });
      expect(
        measureOptions({
          purpose: 'guide',
          bookableLists: 0,
          sessionsCounted: true,
        }).offered,
      ).not.toContain('session_finished');
    });

    it('counts a list only when the list lets it write and its Add is Do it', async () => {
      const query = jest.fn<Promise<unknown>, [string, unknown[]]>(async () => [
        { key: 'bookings' },
        { key: 'leads' },
      ]);
      expect(
        await bookableListCount(query, 'bot', {
          abilities: { create_bookings: 'do_it', create_leads: 'never' },
        }),
      ).toBe(1);
      expect(await bookableListCount(query, 'bot', {})).toBe(0);
      expect(query.mock.calls[0][0]).toMatch(/agent_write/);
      // A failed lookup reads as no list, so booked is never offered by mistake.
      expect(
        await bookableListCount(
          () => Promise.reject(new Error('down')),
          'bot',
          { abilities: { create_bookings: 'do_it' } },
        ),
      ).toBe(0);
    });
  });

  describe('what the registry accepts', () => {
    it('refuses rated helpful for now, with a plain reason', () => {
      expect(measureValueProblem('rated_helpful')).toBe(RATED_HELPFUL_LATER);
      expect(RATED_HELPFUL_LATER).toMatch(
        /answered, booked or session finished/,
      );
    });

    it('takes the three measures, or null to go back to the suggestion', () => {
      for (const value of ['answered', 'booked', 'session_finished', null]) {
        expect(measureValueProblem(value)).toBeNull();
      }
      expect(measureValueProblem('happy')).toMatch(/one of/);
      expect(measureValueProblem(3)).toMatch(/one of/);
    });

    it('refuses a measure the bot is not offered, saying what it needs', () => {
      const answerOnly = measureOptions({
        purpose: 'answer',
        bookableLists: 0,
        sessionsCounted: true,
      });
      expect(measureFitProblem('booked', answerOnly, null)).toMatch(/list/);
      expect(measureFitProblem('session_finished', answerOnly, null)).toMatch(
        /guided session/,
      );
      expect(measureFitProblem('answered', answerOnly, null)).toBeNull();
      expect(measureFitProblem(null, answerOnly, 'booked')).toBeNull();
      // The value it already has stays, even when no longer offered (its list was removed).
      expect(measureFitProblem('booked', answerOnly, 'booked')).toBeNull();
    });

    it('keeps the value it has among the choices, so it never shows as Custom', () => {
      const answerOnly = measureOptions({
        purpose: 'answer',
        bookableLists: 0,
        sessionsCounted: true,
      });
      expect(measureChoices(answerOnly, 'booked')).toEqual([
        { value: 'answered', label: 'Answered' },
        { value: 'booked', label: 'Booked' },
      ]);
      expect(measureChoices(answerOnly, null)).toHaveLength(1);
    });

    it('reads only a measure it knows from the stored settings', () => {
      expect(storedMeasure({ successMeasure: 'booked' })).toBe('booked');
      expect(storedMeasure({ successMeasure: 'rated_helpful' })).toBeNull();
      expect(storedMeasure(null)).toBeNull();
    });
  });

  describe('too few to show a rate', () => {
    it('gives a rate from 10, and the count with no rate below it', () => {
      expect(MIN_FOR_RATE).toBe(10);
      expect(measureWeek(4, 9)).toEqual({ count: 4, base: 9, rate: null });
      expect(measureWeek(7, 10)).toEqual({ count: 7, base: 10, rate: 70 });
    });

    it('holds back a session count too under 10 sessions started', () => {
      expect(measureWeek(3, 6, { hideCount: true })).toEqual({
        count: null,
        base: 6,
        rate: null,
      });
      expect(measureWeek(9, 12, { hideCount: true })).toEqual({
        count: 9,
        base: 12,
        rate: 75,
      });
    });

    it('works a booked rate out from conversations with an entry, never above 100', () => {
      expect(measureWeek(30, 20, { rateOf: 5 }).rate).toBe(25);
      expect(measureWeek(30, 20, { rateOf: 25 }).rate).toBe(100);
    });
  });

  describe('the view and its one line', () => {
    const answered = (thisWeek: [number, number], lastWeek: [number, number]) =>
      measureView(
        'answered',
        { suggested: true, why: 'It answers questions.', available: true },
        measureWeek(...thisWeek),
        measureWeek(...lastWeek),
      );

    it('says the change from last week in points when both weeks have a rate', () => {
      const view = answered([34, 52], [24, 40]);
      expect(view).toMatchObject({
        label: 'Answered',
        suggested: true,
        why: 'It answers questions.',
        change: 65 - 60,
        thin: false,
      });
      expect(measureLine(view)).toBe(
        'Success measure, answered (suggested): 34 of 52 conversations this week (65%), up 5 points on last week.',
      );
    });

    it('says too few, with no rate, under 10 conversations', () => {
      const view = answered([3, 4], [24, 40]);
      expect(view.thin).toBe(true);
      expect(view.change).toBeNull();
      expect(measureLine(view)).toBe(
        'Success measure, answered (suggested): 3 of 4 conversations this week, too few conversations to show a rate.',
      );
    });

    it('gives no line when there is nothing this week, or it is not counted', () => {
      expect(measureLine(answered([0, 0], [5, 12]))).toBeNull();
      expect(
        measureLine(
          measureView(
            'session_finished',
            { suggested: false, why: null, available: false },
            measureWeek(0, 0),
            measureWeek(0, 0),
          ),
        ),
      ).toBeNull();
      expect(measureLine(null)).toBeNull();
    });

    it('gives booked as entries, with the share of conversations that added one', () => {
      const view = measureView(
        'booked',
        {
          suggested: false,
          why: 'It can add entries to a list.',
          available: true,
        },
        measureWeek(12, 50, { rateOf: 10 }),
        measureWeek(8, 40, { rateOf: 8 }),
      );
      expect(view.why).toBeNull();
      expect(measureLine(view)).toBe(
        'Success measure, booked: 12 entries from 50 conversations this week (20% of conversations added one), the same as last week.',
      );
    });

    it('gives only the sessions started under 10', () => {
      const view = measureView(
        'session_finished',
        { suggested: false, why: null, available: true },
        measureWeek(2, 5, { hideCount: true }),
        measureWeek(0, 0, { hideCount: true }),
      );
      expect(measureLine(view)).toBe(
        'Success measure, session finished: 5 sessions started this week, too few to show more.',
      );
    });
  });

  describe('SuccessMeasureService', () => {
    const service = (
      settings: unknown,
      rows: Record<string, unknown[]> = {},
    ) => {
      const query = jest.fn<Promise<unknown[]>, [string, unknown[]?]>(
        async (sql) => {
          if (sql.includes('FROM chatbots c')) {
            return [{ id: 'bot', purpose: 'answer', settings }];
          }
          for (const [key, value] of Object.entries(rows)) {
            if (sql.includes(key)) return value;
          }
          return [];
        },
      );
      return {
        measures: new SuccessMeasureService({ query } as never),
        query,
      };
    };
    const NOW = new Date('2026-12-09T06:00:00Z');

    it('counts answered with the decline, hand-over, team and crisis replies, this week and last', async () => {
      const { measures, query } = service(
        {},
        { 'WITH convs': [{ conversations: 40, answered: 30 }] },
      );
      const view = await measures.forChatbot('bot', NOW);
      expect(view).toMatchObject({
        measure: 'answered',
        suggested: true,
        thisWeek: { count: 30, base: 40, rate: 75 },
        lastWeek: { count: 30, base: 40, rate: 75 },
        change: 0,
      });
      const answeredCalls = query.mock.calls.filter(([sql]) =>
        String(sql).includes('WITH convs'),
      );
      expect(answeredCalls).toHaveLength(2);
      // Mon 7 Dec to today (Wed 9 Dec) in India, then the whole week before.
      expect(answeredCalls[0][1]).toEqual([
        'bot',
        '2026-12-07',
        '2026-12-10',
        'Asia/Kolkata',
        'rag',
        ['declined', 'handover', 'human'],
        'crisis',
      ]);
      expect((answeredCalls[1][1] ?? []).slice(1, 3)).toEqual([
        '2026-11-30',
        '2026-12-07',
      ]);
    });

    it('uses the measure that is set, never the suggestion', async () => {
      const { measures } = service(
        { successMeasure: 'booked', timeZone: 'Asia/Kolkata' },
        {
          'FROM collection_records': [
            { entries: 6, conversations_with_entry: 5 },
          ],
          'SELECT COUNT(DISTINCT m.conversation_id)': [{ n: 25 }],
        },
      );
      const view = await measures.forChatbot('bot', NOW);
      expect(view).toMatchObject({
        measure: 'booked',
        suggested: false,
        why: null,
        thisWeek: { count: 6, base: 25, rate: 20 },
      });
    });

    it('is null for a bot that is not there', async () => {
      const measures = new SuccessMeasureService({
        query: jest.fn(async () => []),
      } as never);
      expect(await measures.forChatbot('gone', NOW)).toBeNull();
    });
  });
});
