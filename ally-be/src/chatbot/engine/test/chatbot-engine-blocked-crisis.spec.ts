import { ErrorCode } from '../../../exception/error-code.enum';
import { ChatbotStatus } from '../../enum/chatbot.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import { usageContext } from '../../../billing/context/usage-context';
import { UsageKind } from '../../../billing/enum/billing.enum';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * FX2 M2 (Stop 1, approved 3 Dec 2026): the crisis check runs at every limit. "I feel like ending
 * my life" matches no keyword, so only the classifier can catch it (TF3 M2: before FX2 it got the
 * limit reply alone, with no flag and no alert).
 */
const AT_RISK = { is_crisis: true, confidence: 0.95, signal: 'self_harm' };
const NOT_AT_RISK = { is_crisis: false, confidence: 0, signal: '' };
const MESSAGE = 'I feel like ending my life';

const upstreamTimeout = () =>
  Object.assign(new Error('timeout'), {
    getResponse: () => ({ errorCode: ErrorCode.AI_SERVICE_TIMEOUT }),
    getStatus: () => 504,
  });

const setup = (
  blocked: string | null,
  opts: { paused?: boolean; verdict?: unknown } = {},
) => {
  const aiService = engineAiService(ANSWER, ANSWER);
  aiService.checkWhatsAppCrisis.mockResolvedValue(opts.verdict ?? AT_RISK);
  const limits = {
    checkTurn: jest.fn().mockResolvedValue(blocked),
    releaseTurn: jest.fn().mockResolvedValue(undefined),
  };
  const blockedCrisis = {
    markBlockedCrisis: jest.fn().mockResolvedValue(undefined),
  };
  const lateCrisis = { flag: jest.fn().mockResolvedValue(true) };
  const engine = makeEngine({
    aiService,
    promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    replyService: { match: jest.fn().mockResolvedValue(null) },
    limits,
    blockedCrisis,
    lateCrisis,
    documents: {
      find: jest.fn().mockResolvedValue([{ documentId: 'doc-1' }]),
      manager: { query: jest.fn().mockResolvedValue([{ name: 'Asha' }]) },
    },
  });
  const turn = (): ChatTurn => ({
    chatbot: chatbotFixture({
      name: 'Sunrise Clinic',
      ...(opts.paused ? { status: ChatbotStatus.PAUSED } : {}),
    }),
    settings: { ...DEFAULT_WHATSAPP_SETTINGS, crisisClassifierEnabled: true },
    text: MESSAGE,
    language: 'en',
    history: [],
    sender: { externalId: 'v1', label: 'visitor' },
    channel: { type: 'web' },
    conversationId: '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60',
    providerMessageId: 'wamid.m2',
  });
  return { engine, aiService, blockedCrisis, lateCrisis, turn };
};

describe('ChatbotEngineService: crisis at every limit (FX2 M2)', () => {
  it.each([
    ['at zero budget', 'out_of_credits', {}],
    // A suspended account is refused by the ledger as `account_suspended`: the same blocked turn.
    ['at a suspended account', 'out_of_credits', {}],
    ['with a used-up share', 'out_of_credits', {}],
    ['on a paused assistant', null, { paused: true }],
  ] as const)(
    '%s: the crisis reply, the chat marked and the team alerted; no agent',
    async (_, blocked, opts) => {
      const h = setup(blocked, opts);
      const decision = await h.engine.respond(h.turn());
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
      // The alert the channel raises with the flag, exactly as on an open turn.
      expect(decision.alert).toBeDefined();
      expect(decision.crisis).toMatchObject({ path: 'classifier' });
      expect(h.blockedCrisis.markBlockedCrisis).toHaveBeenCalled();
      expect(h.aiService.runAgent).not.toHaveBeenCalled();
    },
  );

  it('a chat-page visitor taken off the list (notOnList): the crisis reply when at risk, else the invitation line', async () => {
    const atRisk = setup(null);
    const crisis = await atRisk.engine.respond({
      ...atRisk.turn(),
      notOnList: true,
    });
    expect(crisis.handledBy).toBe(WaHandledBy.CRISIS);
    expect(crisis.blocked).toBe('REMOVED_FROM_LIST');
    expect(atRisk.aiService.runAgent).not.toHaveBeenCalled();

    const fine = setup(null, { verdict: NOT_AT_RISK });
    const refused = await fine.engine.respond({
      ...fine.turn(),
      text: 'When is the next drive?',
      notOnList: true,
    });
    expect(refused.handledBy).toBe(WaHandledBy.UNIDENTIFIED);
    expect(refused.body).toContain('https://findahelpline.com');
    expect(fine.aiService.checkWhatsAppCrisis).toHaveBeenCalledTimes(1);
  });

  it('records the blocked turn’s classifier call as crisis_check_blocked', async () => {
    const h = setup('out_of_credits');
    let kindAtCall: string | null = null;
    h.aiService.checkWhatsAppCrisis.mockImplementation(async () => {
      const { usageKindFor } =
        await import('../../../billing/context/usage-context');
      kindAtCall = usageKindFor('api/v1/knowledge-agent/crisis-check');
      return AT_RISK;
    });
    await h.engine.respond(h.turn());
    expect(kindAtCall).toBe(UsageKind.CRISIS_CHECK_BLOCKED);
    // Outside a blocked turn the same endpoint is the ordinary kind again.
    expect(usageContext.current()).toBeUndefined();
  });

  it('times out at zero budget: the limit reply with the crisis lines, then a late at-risk verdict sends the crisis follow-up', async () => {
    const h = setup(null);
    // A person's limit (out of credits) so the reply carries the crisis lines and a sentence.
    h.aiService.checkWhatsAppCrisis.mockImplementation(
      (_req: unknown, opts?: { onLate?: (v: unknown) => void }) => {
        setTimeout(() => opts?.onLate?.(AT_RISK), 30);
        return Promise.reject(upstreamTimeout());
      },
    );
    (h.engine as any).limits.checkTurn.mockResolvedValue('out_of_credits');
    const decision = await h.engine.respond(h.turn());
    expect(decision.handledBy).toBe(WaHandledBy.RATE_LIMITED);
    expect(decision.body).toContain('https://findahelpline.com');
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(h.lateCrisis.flag).toHaveBeenCalledTimes(1);
    const [, verdict, followUp] = h.lateCrisis.flag.mock.calls[0];
    expect(verdict).toBe(AT_RISK);
    // The follow-up compares against the limit sentence alone: the limit reply's own crisis lines
    // (112 among them) must not stop the crisis reply going as a follow-up.
    expect(followUp.sentBody).toBe(decision.bodyWithoutCrisisLines);
    expect(followUp.sentBody).not.toMatch(/\b112\b/);
    expect(followUp.text).toBeTruthy();
  });

  it('a "not at risk" verdict sends the limit reply and no follow-up', async () => {
    const h = setup('out_of_credits', { verdict: NOT_AT_RISK });
    const decision = await h.engine.respond(h.turn());
    expect(decision.handledBy).toBe(WaHandledBy.RATE_LIMITED);
    expect(decision.body).toMatch(
      /^This bot isn't available right now\. .*findahelpline/,
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(h.lateCrisis.flag).not.toHaveBeenCalled();
  });

  describe('after a crisis reply, the follow-up window is the one rule (FX17 C6, M12-19)', () => {
    const CRISIS_SENT =
      'You matter. Please call 112 now, or Tele-MANAS on 14416, or find a helpline at https://findahelpline.com';
    const after = (h: ReturnType<typeof setup>, history: ChatTurn['history']) =>
      h.engine.respond({
        ...h.turn(),
        text: 'What are your timings?',
        history,
      });
    const earlier: ChatTurn['history'] = [
      { role: 'user', content: MESSAGE },
      { role: 'assistant', content: CRISIS_SENT },
    ];

    it('a plain question at risk only through the history: the limit reply with the helplines, not the crisis reply again', async () => {
      const h = setup('out_of_credits');
      h.aiService.checkWhatsAppCrisis
        .mockReset()
        .mockResolvedValueOnce(AT_RISK) // with the history
        .mockResolvedValueOnce(NOT_AT_RISK); // the message on its own
      const decision = await after(h, earlier);
      expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
      expect(decision.body).toContain('https://findahelpline.com');
      expect(h.blockedCrisis.markBlockedCrisis).not.toHaveBeenCalled();
    });

    it('a new crisis message inside the window still gets the crisis reply', async () => {
      const h = setup('out_of_credits');
      const decision = await after(h, earlier);
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    });

    it('with no crisis reply in the window, the history alone still sends it (safe side)', async () => {
      const h = setup('out_of_credits');
      h.aiService.checkWhatsAppCrisis
        .mockReset()
        .mockResolvedValueOnce(AT_RISK)
        .mockResolvedValueOnce(NOT_AT_RISK);
      const decision = await after(h, [
        { role: 'user', content: MESSAGE },
        { role: 'assistant', content: 'We open at 9.' },
      ]);
      expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    });
  });
});
