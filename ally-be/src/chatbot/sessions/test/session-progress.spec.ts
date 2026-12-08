import {
  advanceSession,
  asksToRestart,
  composeSessionBody,
  isEnded,
  moveFromMessage,
  resolveMove,
  startSession,
  stopForCrisis,
  upcomingTexts,
} from '../session-progress';
import { sampleScript } from './session-fixtures';

const now = new Date('2026-12-08T10:00:00Z');

describe('session progress (SS1 S4: graph decides, code delivers)', () => {
  const script = sampleScript();

  it('opens with each say step and the first step that waits', () => {
    const start = startSession(script, now);
    expect(start.deliver.map((s) => s.id)).toEqual(['welcome', 'before']);
    expect(start.waiting?.id).toBe('before');
    expect(start.state).toEqual({
      key: 'sample',
      stepId: 'before',
      startedAt: now.toISOString(),
    });
    expect(start.events).toEqual([
      { metric: 'started' },
      { metric: 'reached', bucket: 'before' },
    ]);
  });

  it('delivers every step in order, never skipping one', () => {
    let state = startSession(script, now).state;
    const seen: string[] = [];
    for (const answer of [{ rating: 2 }, {}, {}, { rating: 4 }]) {
      const next = advanceSession(script, state, 'answered', answer, now);
      seen.push(...next.deliver.map((s) => s.id));
      state = next.state;
    }
    expect(seen).toEqual(['idea', 'hard', 'plan', 'after', 'safety']);
    expect(isEnded(state)).toBe(true);
    expect(state.finishedAt).toBe(now.toISOString());
    expect(state.ratings).toEqual({ before: 2, after: 4 });
  });

  it('counts a finished session with its rating change', () => {
    let state = startSession(script, now).state;
    state = advanceSession(script, state, 'answered', { rating: 2 }, now).state;
    state = advanceSession(script, state, 'answered', {}, now).state;
    state = advanceSession(script, state, 'answered', {}, now).state;
    const last = advanceSession(script, state, 'answered', { rating: 5 }, now);
    expect(last.events).toEqual(
      expect.arrayContaining([
        { metric: 'rating_after', bucket: '5' },
        { metric: 'finished' },
        { metric: 'rating_change', bucket: '3' },
      ]),
    );
    expect(last.waiting).toBeNull();
  });

  it('keeps the step open on stay', () => {
    const state = startSession(script, now).state;
    const stay = advanceSession(script, state, 'stay', {}, now);
    expect(stay.deliver).toEqual([]);
    expect(stay.state).toEqual(state);
    expect(stay.waiting?.id).toBe('before');
  });

  it('jumps to the takeaway and the safety step on stop', () => {
    const state = startSession(script, now).state;
    const stop = advanceSession(script, state, 'stop', {}, now);
    expect(stop.deliver.map((s) => s.text)).toEqual([
      'Small steps can change how we feel.',
      'If you need more help, call Tele-MANAS on 14416.',
    ]);
    expect(stop.state.stoppedAt).toBe(now.toISOString());
    expect(stop.state.finishedAt).toBeUndefined();
    expect(stop.events).toEqual([{ metric: 'stopped' }]);
  });

  it('does nothing once the session has ended', () => {
    const state = advanceSession(
      script,
      startSession(script, now).state,
      'stop',
      {},
      now,
    ).state;
    expect(advanceSession(script, state, 'answered', {}, now).deliver).toEqual(
      [],
    );
  });

  it('ends kindly with the safety step when the script lost the waiting step', () => {
    const gone = advanceSession(
      script,
      { key: 'sample', stepId: 'removed', startedAt: now.toISOString() },
      'answered',
      {},
      now,
    );
    expect(gone.deliver.map((s) => s.id)).toEqual(['safety']);
    expect(isEnded(gone.state)).toBe(true);
  });

  it('stops for good after a crisis', () => {
    const state = startSession(script, now).state;
    const stopped = stopForCrisis(state, now);
    expect(stopped.state.stopReason).toBe('crisis');
    expect(stopped.events).toEqual([
      { metric: 'stopped' },
      { metric: 'asked_help' },
    ]);
    expect(stopForCrisis(stopped.state, now).events).toEqual([]);
  });

  describe('reading the move', () => {
    const rating = script.steps[1];
    const ask = script.steps[3];

    it('reads stop, skip, a rating number and a tap in code', () => {
      expect(moveFromMessage(ask, 'stop')).toEqual({ move: 'stop' });
      expect(moveFromMessage(ask, 'बंद करो')).toEqual({ move: 'stop' });
      expect(moveFromMessage(ask, 'skip')).toEqual({ move: 'skip' });
      expect(moveFromMessage(rating, '4')).toEqual({
        move: 'answered',
        rating: 4,
      });
      expect(moveFromMessage(rating, '3/5')).toEqual({
        move: 'answered',
        rating: 3,
      });
      expect(moveFromMessage(ask, 'family')).toEqual({ move: 'answered' });
      expect(moveFromMessage(ask, 'I am not sure what to say')).toBeNull();
      expect(moveFromMessage(rating, '7')).toBeNull();
    });

    it("prefers code's reading, then the model's, then a safe default", () => {
      expect(resolveMove(ask, { move: 'stop' }, { move: 'answered' })).toEqual({
        move: 'stop',
      });
      expect(resolveMove(ask, null, { move: 'stay' })).toEqual({
        move: 'stay',
      });
      expect(resolveMove(ask, null, null)).toEqual({ move: 'answered' });
      expect(resolveMove(rating, null, null)).toEqual({ move: 'stay' });
      expect(
        resolveMove(rating, null, { move: 'answered', rating: 2 }),
      ).toEqual({
        move: 'answered',
        rating: 2,
      });
      // `answered` is the run's default: a rating with no number stays open.
      expect(
        resolveMove(rating, null, { move: 'answered', rating: null }),
      ).toEqual({
        move: 'stay',
      });
      expect(resolveMove(rating, null, { move: 'skip' })).toEqual({
        move: 'skip',
      });
    });

    it('knows "Start again"', () => {
      expect(asksToRestart('Start again')).toBe(true);
      expect(asksToRestart('फिर से शुरू करें')).toBe(true);
      expect(asksToRestart('start again please tell me more')).toBe(false);
    });
  });

  it('composes the reply: acknowledgement first, then each step as written', () => {
    expect(composeSessionBody('Thanks.', ['Step one.', 'Step two.'])).toBe(
      'Thanks.\n\nStep one.\n\nStep two.',
    );
    expect(composeSessionBody('', ['Only a step.'])).toBe('Only a step.');
  });

  it('knows what comes next, for rendering in another language', () => {
    expect(upcomingTexts(script, null)).toEqual([
      'Welcome. This takes about 8 minutes.',
      'How hopeful do you feel right now, from 1 to 5?',
    ]);
    const state = startSession(script, now).state;
    expect(upcomingTexts(script, state)).toEqual([
      'Small steps can change how we feel.',
      'What has felt hard lately?',
    ]);
  });
});
