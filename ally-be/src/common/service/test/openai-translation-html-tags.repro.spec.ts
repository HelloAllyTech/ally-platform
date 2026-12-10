import { OpenAITranslationsService } from '../openai-translation.service';
import { AppConfigService } from 'src/config/config.service';
import { PromptSharedService } from 'src/prompt/service/prompt-shared.service';
import * as promptTemplateUtil from 'src/common/util/prompt-template.util';

// Every completion goes through the provider factory; tests swap the
// provider's getCompletion via `completionMock`.
let completionMock: jest.Mock = jest.fn();
const getProvider = jest.fn(() => ({
  getCompletion: (...args: unknown[]) => completionMock(...args),
}));

// Minimal AppConfigService stub
const baseConfig: Partial<AppConfigService> = {
  openai: {
    apiKey: 'test-key',
    translationModel: 'gpt-4o-mini',
  } as any,
  gemini: { apiKey: 'gemini-key' } as any,
  translation: {
    provider: 'gemini',
    model: 'gemini-2.5-flash',
    maxTokens: 16384,
    thinkingBudget: 0,
  },
} as any;

function createService(
  promptShared: Partial<PromptSharedService>,
  cfg?: Partial<AppConfigService>,
) {
  const promptSharedWithDefaults: Partial<PromptSharedService> = {
    getPromptByCode: jest.fn().mockResolvedValue(null),
    ...promptShared,
  };

  return new OpenAITranslationsService(
    (cfg ?? baseConfig) as AppConfigService,
    promptSharedWithDefaults as PromptSharedService,
    { record: jest.fn() } as any,
    { getProvider } as any,
  );
}

describe('OpenAITranslationsService keyed HTML translation', () => {
  it('accepts article HTML translations even when the model adds harmless wrapper tags', async () => {
    jest
      .spyOn(promptTemplateUtil, 'loadPromptTemplate')
      .mockResolvedValue('Translate to {{languageName}}: {{inputJson}}');

    completionMock = jest
      .fn()
      .mockResolvedValue(
        JSON.stringify({
          f1: '<p><span>வணக்கம்</span></p>',
        }),
      );

    const service = createService({});

    await expect(
      service.translateKeyedStrings(
        [
          {
            key: 'content.html',
            kind: 'HTML',
            text: '<p>Hello</p>',
          },
        ],
        'ta-IN',
      ),
    ).resolves.toEqual({
      'content.html': '<p><span>வணக்கம்</span></p>',
    });
  });
});
