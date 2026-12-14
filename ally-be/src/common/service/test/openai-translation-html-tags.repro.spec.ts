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

    completionMock = jest.fn().mockResolvedValue(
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

describe('OpenAITranslationsService long article that keeps losing a tag', () => {
  it('translates the article piece by piece when the whole one keeps failing', async () => {
    jest
      .spyOn(promptTemplateUtil, 'loadPromptTemplate')
      .mockResolvedValue('Translate to {{languageName}}: {{inputJson}}');

    const paragraphs = Array.from(
      { length: 4 },
      (_, i) => `<p>Line <strong>${i}</strong></p>`,
    );
    const html = paragraphs.join('\n');
    const toTamil = (text: string) => text.replace(/Line/g, 'வரி');

    completionMock = jest.fn().mockImplementation((messages: any[]) => {
      const input = JSON.parse(
        messages[0].content.replace(/^Translate to [^:]+: /, ''),
      ) as { key: string; text: string }[];
      const answer: Record<string, string> = {};
      for (const field of input) {
        answer[field.key] =
          field.text === html
            ? // The whole article always comes back with one <strong> missing.
              toTamil(field.text).replace('<strong>0</strong>', '0')
            : toTamil(field.text);
      }
      return Promise.resolve(JSON.stringify(answer));
    });

    const service = createService({});

    await expect(
      service.translateKeyedStrings(
        [{ key: 'item::content.html', kind: 'HTML', text: html }],
        'ta-IN',
      ),
    ).resolves.toEqual({ 'item::content.html': toTamil(html) });
    // Two whole-article attempts, then one batch of four pieces.
    expect(completionMock).toHaveBeenCalledTimes(3);
  });

  it('still fails when a short field cannot be split any further', async () => {
    jest
      .spyOn(promptTemplateUtil, 'loadPromptTemplate')
      .mockResolvedValue('Translate to {{languageName}}: {{inputJson}}');
    completionMock = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ f1: '<p>வணக்கம்</p>' }));

    const service = createService({});

    await expect(
      service.translateKeyedStrings(
        [{ key: 'x::content.html', kind: 'HTML', text: '<p><b>Hello</b></p>' }],
        'ta-IN',
      ),
    ).rejects.toThrow('HTML tag sequence changed (4 tags in, 2 out)');
  });
});

describe('OpenAITranslationsService replies that are not clean JSON', () => {
  const fields = Array.from({ length: 6 }, (_, i) => ({
    key: `q::rubric.criteria[${i}].name`,
    text: `Criterion ${i}`,
  }));
  const fieldsIn = (messages: any[]) =>
    JSON.parse(messages[0].content.replace(/^Translate to [^:]+: /, '')) as {
      key: string;
      text: string;
    }[];
  const answerFor = (input: { key: string; text: string }[]) =>
    Object.fromEntries(
      input.map((f) => [f.key, f.text.replace('Criterion', 'அளவுகோல்')]),
    );

  beforeEach(() => {
    jest
      .spyOn(promptTemplateUtil, 'loadPromptTemplate')
      .mockResolvedValue('Translate to {{languageName}}: {{inputJson}}');
  });

  it('reads the object when text follows it', async () => {
    completionMock = jest
      .fn()
      .mockImplementation((messages: any[]) =>
        Promise.resolve(
          `${JSON.stringify(answerFor(fieldsIn(messages)))}\n}\nAll 6 translated.`,
        ),
      );
    const result = await createService({}).translateKeyedStrings(
      fields,
      'ta-IN',
    );
    expect(result['q::rubric.criteria[3].name']).toBe('அளவுகோல் 3');
    expect(completionMock).toHaveBeenCalledTimes(1);
  });

  it('tries a batch whose replies cannot be read again in small groups', async () => {
    completionMock = jest.fn().mockImplementation((messages: any[]) => {
      const input = fieldsIn(messages);
      // The whole batch always comes back broken; groups of five or fewer read fine.
      return Promise.resolve(
        input.length > 5
          ? '{"f1": "அளவுகோல் 0", "f2": '
          : JSON.stringify(answerFor(input)),
      );
    });
    const result = await createService({}).translateKeyedStrings(
      fields,
      'ta-IN',
    );
    expect(Object.keys(result)).toHaveLength(6);
    expect(result['q::rubric.criteria[5].name']).toBe('அளவுகோல் 5');
    // Two whole-batch attempts, then a group of five and a group of one.
    expect(completionMock).toHaveBeenCalledTimes(4);
  });
});
