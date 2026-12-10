import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import {
  asksFeedback,
  canBeRated,
  FEEDBACK_HANDLED_BY,
  feedbackOf,
  feedbackProblem,
  sessionEndedIn,
} from '../feedback-asks';

const set = (afterAnAnswer: boolean, afterASession: boolean) => ({
  feedback: { afterAnAnswer, afterASession },
});

describe('Feedback from people: the setting (Good Bots phase 5)', () => {
  it('accepts both parts as true or false, and null to clear', () => {
    expect(feedbackProblem(null)).toBeNull();
    expect(feedbackProblem(undefined)).toBeNull();
    expect(
      feedbackProblem({ afterAnAnswer: true, afterASession: false }),
    ).toBeNull();
  });

  it('refuses another shape, a part it doesn’t have, a missing part and a non-boolean', () => {
    expect(feedbackProblem('yes')).toMatch(/needs \{ afterAnAnswer/);
    expect(feedbackProblem([true, false])).toMatch(/needs/);
    expect(
      feedbackProblem({
        afterAnAnswer: true,
        afterASession: true,
        afterAll: true,
      }),
    ).toMatch(/no part called afterAll/);
    expect(feedbackProblem({ afterAnAnswer: true })).toBe(
      'afterASession is true or false.',
    );
    expect(
      feedbackProblem({ afterAnAnswer: 'yes', afterASession: false }),
    ).toBe('afterAnAnswer is true or false.');
  });

  it('reads a stored value, and anything unreadable as not set', () => {
    expect(feedbackOf(set(true, false))).toEqual({
      afterAnAnswer: true,
      afterASession: false,
    });
    expect(feedbackOf(null)).toBeNull();
    expect(feedbackOf({})).toBeNull();
    expect(feedbackOf({ feedback: null })).toBeNull();
    expect(feedbackOf({ feedback: { afterAnAnswer: true } })).toBeNull();
  });

  it('knows a session’s end from its retrieval meta', () => {
    expect(sessionEndedIn({ session: { key: 'k', ended: true } })).toBe(true);
    expect(sessionEndedIn({ session: { key: 'k', step: 's2' } })).toBe(false);
    expect(sessionEndedIn({ session: { ended: 'yes' } })).toBe(false);
    expect(sessionEndedIn(null)).toBe(false);
  });
});

describe('Feedback from people: when a reply asks (Good Bots phase 5)', () => {
  const answer = { handledBy: WaHandledBy.RAG };
  const ended = { handledBy: WaHandledBy.RAG, sessionEnded: true };

  it('not set: the chat page asks under every answer it can rate, WhatsApp never', () => {
    for (const handledBy of FEEDBACK_HANDLED_BY) {
      expect(asksFeedback(null, 'web', { handledBy })).toBe(true);
      expect(asksFeedback({}, 'whatsapp', { handledBy })).toBe(false);
    }
    expect(asksFeedback(null, 'web', { handledBy: WaHandledBy.TEMPLATE })).toBe(
      false,
    );
    expect(asksFeedback(null, 'web', { handledBy: WaHandledBy.TAP })).toBe(
      false,
    );
    // As before: a session's end that was an answer still gets the page's thumbs.
    expect(asksFeedback(null, 'web', ended)).toBe(true);
    expect(asksFeedback(null, 'whatsapp', ended)).toBe(false);
  });

  it('set: every channel follows it exactly, after an answer', () => {
    for (const channel of ['web', 'whatsapp'] as const) {
      expect(asksFeedback(set(true, false), channel, answer)).toBe(true);
      expect(asksFeedback(set(false, true), channel, answer)).toBe(false);
      expect(
        asksFeedback(set(true, true), channel, {
          handledBy: WaHandledBy.TEMPLATE,
        }),
      ).toBe(false);
    }
  });

  it('set: a session’s end asks when after a session is on, whatever it was', () => {
    for (const channel of ['web', 'whatsapp'] as const) {
      expect(asksFeedback(set(false, true), channel, ended)).toBe(true);
      expect(asksFeedback(set(true, false), channel, ended)).toBe(false);
      expect(
        asksFeedback(set(false, true), channel, {
          handledBy: WaHandledBy.TEMPLATE,
          sessionEnded: true,
        }),
      ).toBe(true);
      for (const handledBy of [WaHandledBy.HANDOVER, WaHandledBy.ERROR]) {
        expect(
          asksFeedback(set(true, true), channel, {
            handledBy,
            sessionEnded: true,
          }),
        ).toBe(false);
      }
    }
  });

  it('never on a crisis reply, set or not', () => {
    const crisis = { handledBy: WaHandledBy.CRISIS };
    expect(asksFeedback(null, 'web', crisis)).toBe(false);
    expect(asksFeedback(set(true, true), 'web', crisis)).toBe(false);
    expect(
      asksFeedback(set(true, true), 'whatsapp', {
        ...crisis,
        sessionEnded: true,
      }),
    ).toBe(false);
  });

  it('may be rated: an answer, or a session’s end that was no crisis, hand-over or failure', () => {
    expect(canBeRated(answer)).toBe(true);
    expect(
      canBeRated({ handledBy: WaHandledBy.TEMPLATE, sessionEnded: true }),
    ).toBe(true);
    expect(canBeRated({ handledBy: WaHandledBy.TEMPLATE })).toBe(false);
    expect(
      canBeRated({ handledBy: WaHandledBy.CRISIS, sessionEnded: true }),
    ).toBe(false);
  });
});
