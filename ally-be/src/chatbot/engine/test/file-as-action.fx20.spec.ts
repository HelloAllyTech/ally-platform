import { WaUnansweredReason } from '../../../whatsapp/enum/whatsapp.enum';
import type { ChatbotDecision } from '../chatbot-engine.types';
import { declineKindOf, withFiling } from '../file-as';

/**
 * FX20 D6 (T20-13): "Questions it didn't know" lists only what the knowledge didn't cover. A
 * declined booking, registration or cancel (the run used a list tool) and a bare go-ahead are
 * `action`, and never filed; a real question the documents don't answer still is.
 */
const declined = (activity?: { kind: string }[]): ChatbotDecision =>
  ({
    body: "I can't do that here.",
    unanswered: {
      reason: WaUnansweredReason.MODEL_DECLINED,
      topSimilarity: 0.2,
      hitCount: 1,
    },
    ...(activity
      ? {
          agent: {
            runId: 'r',
            conversationId: 'c',
            runtime: 'v2',
            trace: [],
            activity,
          },
        }
      : {}),
  }) as unknown as ChatbotDecision;

describe("a declined action is not a question it didn't know (FX20 D6)", () => {
  it.each([
    ['Register me for the soil-testing camp', [{ kind: 'find' }]],
    [
      'Cancel my claim-help appointment',
      [{ kind: 'find' }, { kind: 'cancel' }],
    ],
  ])('%s: action, not filed', (question, activity) => {
    const d = declined(activity);
    expect(declineKindOf(d, { question })).toBe('action');
    expect(withFiling(d, { question }).unanswered).toBeUndefined();
  });

  it.each(['Yes, go ahead.', 'ok', 'haan kar do', 'हाँ ठीक है'])(
    '%s: a go-ahead, not filed',
    (question) => {
      expect(withFiling(declined(), { question }).unanswered).toBeUndefined();
    },
  );

  it('a question the knowledge does not answer is still filed', () => {
    const d = declined([{ kind: 'search' }]);
    const question = 'PM-KISAN की किस्त कब आएगी?';
    expect(declineKindOf(d, { question })).toBe('unknown');
    expect(withFiling(d, { question }).unanswered).toBeDefined();
  });
});
