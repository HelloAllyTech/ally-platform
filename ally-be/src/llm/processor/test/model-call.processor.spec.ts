import { PrivacyLevel } from 'src/llm/router/router.types';
import { ModelCallProcessor } from '../model-call.processor';

describe('MESH1 model_call processor', () => {
  const build = () => {
    const modelCalls = { record: jest.fn(async () => undefined) };
    const settings = {
      bot: jest.fn(async () => ({
        chatbotId: '11111111-1111-4111-8111-111111111111',
        accountId: 9,
        privacy: PrivacyLevel.STRICT,
        modelChoice: { mode: 'standard' },
        language: 'mr',
        template: 'clinic',
      })),
    };
    return {
      processor: new ModelCallProcessor(modelCalls as any, settings as any),
      modelCalls,
    };
  };

  it('stores ally-ai’s row, filling the account, level, language and template from the bot', async () => {
    const { processor, modelCalls } = build();
    await processor.process({
      message_type: 'model_call',
      timestamp: 1_765_700_000,
      data: {
        model_call: {
          job: 'whatsapp-agent-step',
          route: 'direct',
          ok: true,
          chatbot_id: '11111111-1111-4111-8111-111111111111',
          model_served: 'gpt-5.4-mini',
          input_tokens: 10,
          output_tokens: 2,
          latency_ms: 900,
        },
      },
    });
    expect(modelCalls.record).toHaveBeenCalledWith(
      expect.objectContaining({
        job: 'whatsapp-agent-step',
        route: 'direct',
        accountId: 9,
        privacyLevel: PrivacyLevel.STRICT,
        botLanguage: 'mr',
        templateType: 'clinic',
        occurredAt: new Date(1_765_700_000_000),
      }),
    );
  });

  it('keeps what ally-ai sent over the bot’s current settings', async () => {
    const { processor, modelCalls } = build();
    await processor.process({
      message_type: 'model_call',
      data: {
        model_call: {
          job: 'whatsapp-agent-step',
          route: 'openrouter',
          ok: false,
          error_code: '503_no_provider',
          privacy_level: 'standard',
          bot_language: 'hi',
        },
      },
    });
    expect(modelCalls.record).toHaveBeenCalledWith(
      expect.objectContaining({
        privacyLevel: 'standard',
        botLanguage: 'hi',
        ok: false,
        errorCode: '503_no_provider',
      }),
    );
  });

  it('ignores a row with no job, route or result', async () => {
    const { processor, modelCalls } = build();
    await processor.process({
      message_type: 'model_call',
      data: { model_call: { job: 'x' } },
    });
    expect(modelCalls.record).not.toHaveBeenCalled();
  });
});
