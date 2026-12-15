import { INDIA_GENERAL_CRISIS_TEXT } from '../../../bot-draft/safety-pack/safety-packs';
import { AiUpstreamError } from '../../../ai/exception/ai-upstream.exception';
import { ErrorCode } from '../../../exception/error-code.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const AGENT_ANSWER = {
  ...ANSWER,
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
  turn_type: 'question',
};

/** ally-ai's answer when OpenRouter refused the builder's own key mid-run. */
const refused = () =>
  new AiUpstreamError(
    "The agent run stopped: the builder's own key was refused",
    ErrorCode.AI_REQUEST_REJECTED,
    402,
  );

/**
 * MESH2: the builder's own key refused mid-conversation. The person gets the out-of-credits notice
 * (T41) with the crisis lines, as at any cap, never the run-failed reply; a crisis message still
 * gets the crisis reply (its check runs on Ally's key).
 */
describe('ChatbotEngineService: own key refused mid-turn', () => {
  const setup = (crisis = false) => {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: crisis,
      confidence: crisis ? 0.95 : 0,
      signal: crisis ? 'self_harm' : '',
    });
    aiService.runAgent.mockRejectedValue(refused());
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const turn: ChatTurn = {
      chatbot: chatbotFixture({}),
      settings: {
        ...DEFAULT_WHATSAPP_SETTINGS,
        crisisClassifierEnabled: true,
        fallbackText: 'Sorry, something went wrong.',
      },
      text: 'what are your opening hours?',
      language: 'en',
      history: [],
      sender: { externalId: 'v1', label: 'visitor' },
      channel: { type: 'web' },
      conversationId: '6f9c1a52-1111-4a8e-9a0c-1b2c3d4e5f60',
      providerMessageId: 'msg-1',
      contactId: 'contact-1',
    } as ChatTurn;
    return { engine, turn };
  };

  it('gives the out-of-credits notice with the crisis lines, not the run-failed reply', async () => {
    const { engine, turn } = setup();
    const decision = await engine.respond(turn);
    expect(decision.handledBy).toBe(WaHandledBy.RATE_LIMITED);
    expect(decision.blocked).toBe('OUT_OF_CREDITS');
    expect(decision.body).toMatch(/^This bot isn't available right now\./);
    expect(decision.body.length).toBeGreaterThan(
      decision.bodyWithoutCrisisLines!.length,
    );
    expect(decision.body).not.toContain("Sorry, I couldn't answer that");
  });

  it('a crisis message still gets the crisis reply', async () => {
    const { engine, turn } = setup(true);
    const decision = await engine.respond(turn);
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.body).toBe(INDIA_GENERAL_CRISIS_TEXT);
  });
});
