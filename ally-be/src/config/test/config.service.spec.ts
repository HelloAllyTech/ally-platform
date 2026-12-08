import { ConfigService } from '@nestjs/config';
import { AppConfigService } from '../config.service';

describe('AppConfigService', () => {
  const make = (env: Record<string, string>) => {
    const configService = {
      get: <T>(key: string, def?: T) => (key in env ? (env[key] as any) : def),
    } as unknown as ConfigService;
    return new AppConfigService(configService);
  };

  // Env values reach ConfigService as STRINGS (this key is not in the Joi
  // schema, so nothing coerces it). Guards against the `get<boolean>() ===
  // true` trap that read the env string 'true' as false in prod.
  describe('learnMetadataFetchEnabled', () => {
    it("is true for the env string 'true'", () => {
      expect(
        make({ LEARN_METADATA_FETCH_ENABLED: 'true' })
          .learnMetadataFetchEnabled,
      ).toBe(true);
    });

    it("is false for 'false' and when unset", () => {
      expect(
        make({ LEARN_METADATA_FETCH_ENABLED: 'false' })
          .learnMetadataFetchEnabled,
      ).toBe(false);
      expect(make({}).learnMetadataFetchEnabled).toBe(false);
    });
  });

  describe('courseCopilot.stages', () => {
    it("is on when unset, and off only for 'false'", () => {
      expect(make({}).courseCopilot.stages).toBe(true);
      expect(make({ COURSE_PILOT_STAGES: 'false' }).courseCopilot.stages).toBe(
        false,
      );
    });
  });

  describe('characterInterview.stages', () => {
    it("is on when unset, and off only for 'false'", () => {
      expect(make({}).characterInterview.stages).toBe(true);
      expect(
        make({ CHARACTER_PILOT_STAGES: 'false' }).characterInterview.stages,
      ).toBe(false);
    });
  });

  describe('courseCopilot.roleplayStages', () => {
    it("is on when unset, and off only for 'false'", () => {
      expect(make({}).courseCopilot.roleplayStages).toBe(true);
      expect(
        make({ ROLEPLAY_PILOT_STAGES: 'false' }).courseCopilot.roleplayStages,
      ).toBe(false);
    });
  });

  describe('courseCopilot.roleplayCritic', () => {
    it("is on when unset, and off only for 'false'", () => {
      expect(make({}).courseCopilot.roleplayCritic).toBe(true);
      expect(
        make({ ROLEPLAY_PILOT_CRITIC: 'false' }).courseCopilot.roleplayCritic,
      ).toBe(false);
    });
  });

  describe('courseCopilot.answerCheck', () => {
    it('is on when unset, and for any value but false', () => {
      expect(make({}).courseCopilot.answerCheck).toBe(true);
      expect(
        make({ COURSE_PILOT_ANSWER_CHECK: 'true' }).courseCopilot.answerCheck,
      ).toBe(true);
    });

    it("is off only for 'false'", () => {
      expect(
        make({ COURSE_PILOT_ANSWER_CHECK: 'FALSE' }).courseCopilot.answerCheck,
      ).toBe(false);
    });
  });

  describe('translation', () => {
    it('defaults to Gemini 2.5 Flash with thinking off', () => {
      expect(make({}).translation).toEqual({
        provider: 'gemini',
        model: 'gemini-2.5-flash',
        maxTokens: 16384,
        thinkingBudget: 0,
      });
    });

    it('reads env overrides, which arrive as strings', () => {
      const t = make({
        TRANSLATION_THINKING_BUDGET: '-1',
        TRANSLATION_MAX_TOKENS: '8192',
      }).translation;
      expect(t.thinkingBudget).toBe(-1);
      expect(t.maxTokens).toBe(8192);
    });

    it('falls back to OPENAI_TRANSLATION_MODEL when the provider is openai', () => {
      expect(make({ TRANSLATION_PROVIDER: 'openai' }).translation.model).toBe(
        'gpt-4o-mini',
      );
    });
  });

  describe('googleAuth.clientIds', () => {
    it('combines the web, iOS and Android client ids', () => {
      expect(
        make({
          GOOGLE_WEB_CLIENT_ID: 'web',
          GOOGLE_IOS_CLIENT_ID: 'ios',
          GOOGLE_ANDROID_CLIENT_ID: 'android',
        }).googleAuth.clientIds,
      ).toEqual(['web', 'ios', 'android']);
    });

    it('accepts a comma-separated list in each and drops blanks', () => {
      expect(
        make({
          GOOGLE_WEB_CLIENT_ID: 'web-a, web-b,',
          GOOGLE_IOS_CLIENT_ID: 'ios',
        }).googleAuth.clientIds,
      ).toEqual(['web-a', 'web-b', 'ios']);
    });
  });

  describe('openai', () => {
    it.each(['gpt-image-1', 'gpt-image-1.5', 'dall-e-2', 'dall-e-3'])(
      'replaces the retired image model %s from a stale env with gpt-image-2',
      (model) => {
        const service = make({ OPENAI_IMAGE_MODEL: model });
        expect(service.openai.imageModel).toBe('gpt-image-2');
      },
    );

    it('returns the default when the env var is not set', () => {
      const service = make({});
      expect(service.openai.imageModel).toBe('gpt-image-2');
    });

    it('returns a different model when the env var is set to it', () => {
      const service = make({ OPENAI_IMAGE_MODEL: 'gpt-image-1-mini' });
      expect(service.openai.imageModel).toBe('gpt-image-1-mini');
    });
  });

  // Q3d, prod 18 Nov: publishing returned https://admin.helloally.ai/b/<slug>, a browser error
  // page; the page lives under the admin app's base path. The Share step, Overview "Your link",
  // the QR code and WhatsApp share all show `BotPageService.link`, `<botPage.baseUrl>/b/<slug>`.
  describe('botPage', () => {
    it('keeps a base path, so the link is app.helloally.ai/admin/b/<slug>', () => {
      const { baseUrl, origin } = make({
        ADMIN_APP_BASE_URL: 'https://admin.helloally.ai',
        BOT_PAGE_BASE_URL: 'https://app.helloally.ai/admin/',
      }).botPage;
      expect(`${baseUrl}/b/sunrise-mind`).toBe(
        'https://app.helloally.ai/admin/b/sunrise-mind',
      );
      // The public API's origin check compares origins, so the path doesn't matter there.
      expect(origin).toBe('https://app.helloally.ai');
    });

    it('falls back to the admin app URL when BOT_PAGE_BASE_URL is empty', () => {
      expect(
        make({
          ADMIN_APP_BASE_URL: 'https://app.helloally.ai/admin',
          BOT_PAGE_BASE_URL: '',
        }).botPage.baseUrl,
      ).toBe('https://app.helloally.ai/admin');
    });
  });
});
