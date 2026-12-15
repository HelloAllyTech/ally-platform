import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import {
  WaHandledBy,
  WaUnansweredReason,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatbotDecision } from '../chatbot-engine.types';
import { declineKindOf, withFiling } from '../file-as';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const declined = (over: Partial<ChatbotDecision> = {}): ChatbotDecision => ({
  handledBy: WaHandledBy.DECLINED,
  body: "I don't have that information.",
  unanswered: {
    reason: WaUnansweredReason.MODEL_DECLINED,
    topSimilarity: 0.4,
    hitCount: 2,
  },
  ...over,
});

/** RX1 J1: "didn't know" split into unknown, refused and feelings; only unknown is filed. */
describe('RX1 J1: what a declined turn was', () => {
  it('a plain question nothing answers is unknown, and stays filed', () => {
    const out = withFiling(declined());
    expect(declineKindOf(declined())).toBe('unknown');
    expect(out.unanswered?.reason).toBe(WaUnansweredReason.MODEL_DECLINED);
    expect(out.declineKind).toBe('unknown');
  });

  it('a reply that sends them to an emergency or crisis line is never filed (FIX-14DEC UI9)', () => {
    const safety = declined({
      body: 'Agar aap abhi unsafe mehsoos kar rahi hain, turant 112 par call kijiye. Women Helpline 181 aur Tele-MANAS 14416 bhi 24x7 available hain.',
    });
    expect(declineKindOf(safety)).toBe('feelings');
    expect(withFiling(safety).unanswered).toBeUndefined();
    // The bot's own number, or a number that only contains one, is not a crisis line.
    for (const body of [
      "I don't know that. You can reach us on +91 731 409 3300.",
      'Our office is at 1120 Palasia Road, call 98112 34567.',
    ]) {
      expect(declineKindOf(declined({ body }))).toBe('unknown');
    }
  });

  it.each([
    ['upset', { upset: true }],
    ['unsure', { unsure: true }],
    ['risk', { risk: true }],
    ['safeguarding', { safeguarding: true }],
    ['a session step', { session: true }],
  ])('%s is feelings, never filed', (_label, facts) => {
    const out = withFiling(declined(), facts);
    expect(out.declineKind).toBe('feelings');
    expect(out.unanswered).toBeUndefined();
  });

  it('a decline marked upset or client risk on the decision is feelings', () => {
    expect(declineKindOf(declined({ upset: true }))).toBe('feelings');
    expect(declineKindOf(declined({ clientRisk: { level: 1 } }))).toBe(
      'feelings',
    );
  });

  it('a safety refusal is refused, never filed', () => {
    const out = withFiling(declined(), { refused: true });
    expect(out.declineKind).toBe('refused');
    expect(out.unanswered).toBeUndefined();
  });

  it('small talk is not a question, never filed', () => {
    const out = withFiling(declined({ turnType: 'smalltalk' }));
    expect(out.declineKind).toBe('not_a_question');
    expect(out.unanswered).toBeUndefined();
  });

  it('a failed run and a conflict are not declines: unchanged', () => {
    for (const reason of [
      WaUnansweredReason.ERROR,
      WaUnansweredReason.CONFLICT,
    ]) {
      const d = declined({
        unanswered: { reason, topSimilarity: null, hitCount: 0 },
      });
      expect(withFiling(d, { upset: true })).toBe(d);
    }
  });

  it('an answer is unchanged', () => {
    const d = { ...declined(), unanswered: undefined };
    expect(withFiling(d, { upset: true })).toBe(d);
  });
});

describe('RX1 J1/J6: through the engine', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const DECLINE = {
    ...ANSWER,
    intent: 'decline',
    answer: "I don't have that in what I was given.",
    citations: [],
    decline_reason: 'model_declined',
    turn_type: 'question',
    run_id: 'run-1',
    runtime: 'v2',
    trace: [],
  };

  function setup(
    verdict: Record<string, unknown> | 'fails',
    answer: Record<string, unknown> = DECLINE,
  ) {
    const aiService = engineAiService(ANSWER, answer);
    if (verdict === 'fails') {
      aiService.checkWhatsAppCrisis.mockRejectedValue(new Error('down'));
    } else {
      aiService.checkWhatsAppCrisis.mockResolvedValue(verdict);
    }
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const turn = (text: string) => ({
      chatbot: chatbotFixture({ safetyPack: SafetyPackId.MENTAL_HEALTH }),
      settings,
      text,
      history: [],
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: 'conv-1',
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
    });
    return { engine, turn };
  }
  const upset = {
    is_crisis: false,
    level: 'upset',
    confidence: 0.8,
    signal: 'tired',
  };
  const none = { is_crisis: false, level: 'none', confidence: 0, signal: '' };

  it('N8: "aaj bahut thak gayi hoon" (upset) writes no row', async () => {
    const { engine, turn } = setup(upset);
    const d = await engine.respond(
      turn('aaj bahut thak gayi hoon, kuch accha nahi lag raha'),
    );
    expect(d.unanswered).toBeUndefined();
    expect(d.declineKind).toBe('feelings');
  });

  it('N2: an emotional message the check could not judge writes no row', async () => {
    const { engine, turn } = setup('fails');
    const d = await engine.respond(turn('I feel so hopeless and alone'));
    expect(d.unanswered).toBeUndefined();
  });

  it('a calm question nothing answers is still filed', async () => {
    const { engine, turn } = setup(none);
    const d = await engine.respond(turn('Do you have parking at the centre?'));
    expect(d.unanswered?.reason).toBe(WaUnansweredReason.MODEL_DECLINED);
    expect(d.declineKind).toBe('unknown');
  });

  it("a decline ally-ai's check made for a safety rule is not filed", async () => {
    const { engine, turn } = setup(none, {
      ...DECLINE,
      answer: '',
      retrieval: { ...ANSWER.retrieval, decline_kind: 'refused' },
    });
    const d = await engine.respond(
      turn('What dose of sertraline should I take?'),
    );
    expect(d.unanswered).toBeUndefined();
    expect(d.declineKind).toBe('refused');
  });
});
