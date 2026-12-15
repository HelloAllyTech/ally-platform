import { ConversationService } from '../conversation.service';
import {
  decideRisk,
  STATE_EXPIRES_MS,
  type RiskState,
} from '../../safety/risk/risk-policy';
import { inferRiskState } from '../../safety/risk/risk-turn';
import { riskReplyText } from '../../safety/risk/risk-replies';

/**
 * FX15 N1: a Try it thread has no conversation row. Its risk state was never stored, so every turn
 * guessed it from the last reply's text (`inferRiskState`): the guess had no `family`, so the
 * no-repeat rule never fired, and the taken-back text ("If that changes, 14416 and 112 …") read as
 * a fresh crisis reply. Every message after it got the same text again.
 */
function fakeRedis() {
  const store = new Map<string, { value: string; ttl?: number }>();
  return {
    store,
    get: jest.fn(async (key: string) => store.get(key)?.value ?? null),
    set: jest.fn(async (key: string, value: string, ttl?: number) => {
      store.set(key, { value, ttl });
    }),
  };
}

const service = (redis = fakeRedis()) => ({
  redis,
  conversations: new ConversationService(
    { query: jest.fn() } as never,
    {} as never,
    {} as never,
    redis as never,
  ),
});

describe('FX15 N1: a Try it thread keeps its risk state', () => {
  it('stores and reads back a Try it thread’s state, for as long as a state lives', async () => {
    const { conversations, redis } = service();
    const state: RiskState = {
      step: 'taken_back',
      family: 'taken_back',
      about: 'child',
      at: '2026-12-15T10:00:00.000Z',
    };
    await conversations.setRiskState('preview-abc', state);
    expect(await conversations.riskStateOf('preview-abc')).toEqual(state);
    const [, saved] = [...redis.store.entries()][0];
    expect(saved.ttl).toBe(STATE_EXPIRES_MS / 1000);
  });

  it('another Try it thread starts with none', async () => {
    const { conversations } = service();
    await conversations.setRiskState('preview-a', {
      step: 'crisis_sent',
      family: 'crisis',
      about: 'crisis',
      at: new Date().toISOString(),
    });
    expect(await conversations.riskStateOf('preview-b')).toBeNull();
  });

  it('the guess it replaces read a taken-back reply as a crisis reply, and lost its family', () => {
    const text = riskReplyText(
      { family: 'taken_back', about: 'child' },
      { language: 'en', india: true, findAHelplineUrl: 'x' },
    );
    const guessed = inferRiskState(text, new Date());
    // The cause, pinned: the guess is "a crisis was just sent", with no family to stop a repeat.
    expect(guessed.step).toBe('crisis_sent');
    expect(guessed.family).toBeUndefined();
  });

  it('with the state kept, a second "taking it back" never gets the same text again', () => {
    const now = new Date('2026-12-15T10:00:00Z');
    const description = {
      who: 'self' as const,
      what: 'self_harm' as const,
      stated: false,
      signs: [],
      takes_back: true,
    };
    const first = decideRisk({
      description,
      state: {
        step: 'crisis_sent',
        family: 'crisis',
        about: 'crisis',
        at: now.toISOString(),
      },
      now,
    });
    expect(first.family).toBe('taken_back');
    // The stored state after it: taken back. The next message is not "after a risk reply".
    const second = decideRisk({
      description: { ...description, takes_back: false, what: 'everyday' },
      state: first.next,
      now,
    });
    expect(second.family).toBe('ordinary');
  });
});
