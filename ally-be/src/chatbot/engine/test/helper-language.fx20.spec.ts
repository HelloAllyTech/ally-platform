import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
} from './engine.fixtures';

/**
 * FX20 A5 guard (T20-2, C15): the translate helper sees the person's own language and the draft's
 * from one detector. A Hindi draft to a Marathi writer reads mr ≠ hi, so it gets translated;
 * before, both read "hi" and the helper skipped it.
 */
describe('FX20 A5: the helpers get the turn’s real language', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    Object.assign(process.env, {
      MESH_RECIPE_ENABLED: 'true',
      MESH_SHELF_ENABLED: 'true',
      MESH_HELPERS_ENABLED: 'true',
    });
  });
  afterEach(() => {
    process.env = { ...saved };
  });

  const run = async (text: string, draft: string, languages: string[]) => {
    const aiService = engineAiService(ANSWER, {
      ...ANSWER,
      answer: draft,
      turn_type: 'question',
      run_id: 'run-1',
      runtime: 'v2',
      trace: [],
    });
    aiService.checkWhatsAppCrisis.mockResolvedValue({
      is_crisis: false,
      level: 'none',
      confidence: 0,
      signal: '',
    });
    const helperRunner = {
      holdsDraft: jest.fn(() => true),
      afterDraft: jest.fn(async ({ reply }: { reply: string }) => ({
        reply,
        runs: [],
      })),
    };
    const engine = makeEngine({
      aiService,
      promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
      helperRunner,
    });
    const settings = {
      ...DEFAULT_WHATSAPP_SETTINGS,
      crisisClassifierEnabled: true,
      enabledLanguages: languages,
    };
    await engine.respond({
      chatbot: chatbotFixture({
        settings,
        recipe: { parts: {}, helpers: ['translate'] },
      } as never),
      settings,
      text,
      history: [],
      sender: { externalId: 'p1', label: 'Asha' },
      conversationId: 'conv-1',
      channel: {
        type: 'whatsapp' as const,
        capabilities: { maxReplyChars: 4096, streaming: false },
      },
    } as never);
    return helperRunner.afterDraft.mock.calls[0]?.[0] as unknown as
      | { language: string; replyLanguage: string }
      | undefined;
  };

  it('a Marathi question with a Hindi draft: mr vs hi, so it is translated', async () => {
    const input = await run(
      'पीएम-किसान योजनेसाठी अर्ज कसा करायचा आहे?',
      'आप पीएम-किसान के लिए ऑनलाइन आवेदन कर सकते हैं।',
      ['en', 'hi', 'mr'],
    );
    expect(input).toMatchObject({ language: 'mr', replyLanguage: 'hi' });
  });

  it('a Marathi question with a Marathi draft: same language', async () => {
    const input = await run(
      'पीएम-किसान योजनेसाठी अर्ज कसा करायचा आहे?',
      'तुम्ही पीएम-किसानसाठी ऑनलाइन अर्ज करू शकता आहे.',
      ['en', 'hi', 'mr'],
    );
    expect(input).toMatchObject({ language: 'mr', replyLanguage: 'mr' });
  });

  it('Hinglish stays Hinglish, not English', async () => {
    const input = await run(
      'PM-Kisan ke liye apply kaise karna hai bhai?',
      'Aap PM-Kisan ke liye online apply kar sakte hain.',
      ['en', 'hi'],
    );
    expect(input?.language).toBe('hi-latn');
  });
});
