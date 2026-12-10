import { AssistantCopilotCatchUpService } from '../service/assistant-copilot-catch-up.service';
import {
  measureView,
  measureWeek,
} from 'src/bot-draft/scorecard/success-measure';

jest.mock('src/logger/logger.service', () => ({
  LoggerService: {
    getInstance: () => ({ log: jest.fn(), warn: jest.fn(), error: jest.fn() }),
  },
}));

/**
 * Good Bots phase 2: "Catch me up" and "Since you last looked" end with the success measure's
 * number when there is one, worked out on each read, never stored with the summary.
 */
describe('catch-up cards: the success measure', () => {
  const view = measureView(
    'answered',
    { suggested: false, why: null, available: true },
    measureWeek(34, 52),
    measureWeek(24, 40),
  );
  const LINE =
    'Success measure, answered: 34 of 52 conversations this week (65%), up 5 points on last week.';

  const setup = (measure: unknown) => {
    const session = {
      id: 's1',
      catchUpText: JSON.stringify([{ text: 'Stored line', source: null }]),
      catchUpBasis: '',
      catchUpAt: new Date('2026-12-08T00:00:00Z'),
    };
    const sessions = {
      ensure: jest.fn(async () => session),
      update: jest.fn(),
    };
    const changes = {
      history: jest.fn(async () => []),
      since: jest.fn(async () => []),
      namesOf: jest.fn(async () => new Map()),
    };
    const thread = {
      notes: jest.fn(async () => []),
      lastVisit: jest.fn(async () => new Date('2026-12-08T00:00:00Z')),
    };
    const goLive = { checklist: jest.fn(async () => ({ missing: [] })) };
    const access = { assertMember: jest.fn(async () => ({ chatbot: {} })) };
    const service = new AssistantCopilotCatchUpService(
      sessions as never,
      changes as never,
      thread as never,
      goLive as never,
      access as never,
      {} as never,
      {} as never,
      {} as never,
      measure as never,
    );
    return { service, sessions, session };
  };

  it('ends the catch-up with the number, and never stores it', async () => {
    const { service, sessions } = setup({
      forChatbot: jest.fn(async () => view),
    });
    const card = await service.catchUp('bot', 5, {
      runId: 'r',
      creatorUserId: null,
    });
    expect(card.lines.map((l) => l.text)).toEqual([
      'Nothing has been decided or changed yet.',
      LINE,
    ]);
    const stored = (sessions.update.mock.calls[0] as unknown[])[1] as {
      catchUpText: string;
    };
    expect(stored.catchUpText).not.toContain('Success measure');
  });

  it('gives the number since the last visit, even when nothing changed', async () => {
    const { service } = setup({ forChatbot: jest.fn(async () => view) });
    const card = await service.sinceLastVisit('bot', 5);
    expect(card?.lines).toEqual([{ text: LINE, source: null }]);
  });

  it('leaves it out when there is no number, or the count fails', async () => {
    const none = setup({ forChatbot: jest.fn(async () => null) });
    expect((await none.service.sinceLastVisit('bot', 5))?.lines).toEqual([]);
    const failing = setup({
      forChatbot: jest.fn(async () => {
        throw new Error('db down');
      }),
    });
    expect((await failing.service.sinceLastVisit('bot', 5))?.lines).toEqual([]);
    const absent = setup(undefined);
    expect((await absent.service.sinceLastVisit('bot', 5))?.lines).toEqual([]);
  });
});
