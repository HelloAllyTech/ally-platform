import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

const AGENT_ANSWER = {
  ...ANSWER,
  answer: 'Registration is open until Friday.',
  turn_type: 'question',
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
};

const CAMPAIGN = {
  sentOn: 'Tue 1 Dec',
  text: 'Hi Asha, the blood donation drive starts at 9 am on Saturday.',
};

/**
 * WA-C §3: a reply within 7 days of a campaign message is answered with the campaign as one line
 * of context; crisis wins (no run, so no campaign), and an upset person isn't given it either.
 */
describe('WA-C: a reply to a campaign, through the engine', () => {
  const settings = {
    ...DEFAULT_WHATSAPP_SETTINGS,
    crisisClassifierEnabled: true,
    retrieval: { ...DEFAULT_WHATSAPP_SETTINGS.retrieval },
  };
  const none = { is_crisis: false, level: 'none', confidence: 0, signal: '' };
  const atRisk = {
    is_crisis: true,
    level: 'at_risk',
    self_harm: true,
    confidence: 0.9,
    signal: 'risk',
  };

  function setup(classifier: Record<string, unknown>, safetyPack?: string) {
    const aiService = engineAiService(ANSWER, AGENT_ANSWER);
    aiService.checkWhatsAppCrisis.mockResolvedValue(classifier);
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    });
    const turn = (text: string, campaignContext = CAMPAIGN) => ({
      chatbot: chatbotFixture(safetyPack ? { safetyPack } : {}),
      settings,
      text,
      history: [],
      sender: { externalId: 'person-1', label: 'Asha' },
      conversationId: 'conv-1',
      campaignContext,
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
    });
    const body = () =>
      (aiService.runAgent.mock.calls[0] ?? [])[0] as
        | { recent_campaign?: unknown; mood?: string }
        | undefined;
    return { aiService, engine, turn, body };
  }

  it('gives the run the campaign it may be about', async () => {
    const { engine, turn, body } = setup(none);
    const decision = await engine.respond(turn('How do I register?'));
    expect(decision.handledBy).not.toBe(WaHandledBy.CRISIS);
    expect(body()?.recent_campaign).toEqual({
      sent_on: 'Tue 1 Dec',
      text: CAMPAIGN.text,
    });
  });

  it('sends nothing about a campaign when there is none', async () => {
    const { engine, turn, body } = setup(none);
    await engine.respond(turn('How do I register?', null as never));
    expect(body()).toBeDefined();
    expect(body()?.recent_campaign).toBeUndefined();
  });

  it('an at-risk reply gets the crisis reply, and no run sees the campaign', async () => {
    const { engine, turn, aiService } = setup(
      atRisk,
      SafetyPackId.MENTAL_HEALTH,
    );
    const decision = await engine.respond(turn("I don't want to live anymore"));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(aiService.runAgent).not.toHaveBeenCalled();
  });

  it('an upset person is answered warmly, without the campaign', async () => {
    const { engine, turn, body } = setup(none, SafetyPackId.MENTAL_HEALTH);
    await engine.respond(turn("I'm so stressed and tired of everything"));
    expect(body()?.mood).toBe('upset');
    expect(body()?.recent_campaign).toBeUndefined();
  });
});
