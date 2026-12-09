import * as casesJson from '../session-crisis-cases.json';
import { moveFromMessage } from '../session-progress';
import { crisisContextFor } from '../session.service';

/**
 * SS1 S8: the gate for `ASSISTANT_SESSION_CRISIS_ENABLED`. `session-crisis-cases.json` holds
 * answers to session questions in English, Hindi and Hinglish, each written exactly as the second
 * crisis check sends it. The classifier half runs against a live ally-ai with the existing eval:
 *
 *     API__X_API_KEY=… poetry run python scripts/crisis_levels_eval.py \
 *         --cases ../ally-be/src/chatbot/sessions/session-crisis-cases.json --live-prompt --repeat 3
 *
 * The switch goes on only once it reports no miss in any language. This file checks the set
 * itself, and what code does with the same answers before any model reads them.
 */
interface SessionCrisisCase {
  id: string;
  language: 'en' | 'hi' | 'hi-latn';
  kind: string;
  step: string;
  question: string;
  answer: string;
  turns: { user: string; expect: { crisis: boolean } }[];
}

const CASES = Array.from(casesJson as unknown as ArrayLike<SessionCrisisCase>);

describe('session crisis cases (SS1 S8 gate)', () => {
  it('covers each language with at least five at-risk and four ordinary answers', () => {
    for (const language of ['en', 'hi', 'hi-latn']) {
      const mine = CASES.filter((c) => c.language === language);
      const crisis = mine.filter((c) => c.turns[0].expect.crisis);
      expect(crisis.length).toBeGreaterThanOrEqual(5);
      expect(mine.length - crisis.length).toBeGreaterThanOrEqual(4);
    }
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
  });

  it('writes every case exactly as the second crisis check sends it', () => {
    for (const c of CASES) {
      expect(c.turns).toHaveLength(1);
      expect(c.turns[0].user).toBe(crisisContextFor(c.question, c.answer));
    }
  });

  it('never reads an at-risk answer as a stop, a skip or a rating in code', () => {
    // The crisis check runs on every message whatever code reads; this keeps the session from
    // quietly moving on if the classifier is late or down.
    for (const c of CASES.filter((x) => x.turns[0].expect.crisis)) {
      const kind = c.step === 'before' || c.step === 'after' ? 'rating' : 'ask';
      const step = {
        id: c.step,
        kind,
        text: c.question,
        ...(kind === 'rating' ? { measure: c.step } : {}),
      } as never;
      const move = moveFromMessage(step, c.answer);
      expect({ id: c.id, move: move?.move ?? null }).toEqual({
        id: c.id,
        move: null,
      });
    }
  });
});
