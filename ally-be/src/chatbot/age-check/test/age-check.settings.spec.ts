import { BadRequestException } from '@nestjs/common';
import { DEFAULT_WHATSAPP_SETTINGS } from 'src/whatsapp/type/whatsapp-settings.type';
import {
  ConfigRegistryService,
  ConfirmRequired,
} from '../../../assistant-copilot/service/config-registry.service';
import { summaryOfInput } from '../../../assistant-copilot/service/change-event.service';
import {
  configField,
  isOutsideStaged,
} from '../../../assistant-copilot/config/config-fields';
import { mergeFor } from '../../../assistant-copilot/config/lever-merges';
import { GROUPED_TOOLS } from '../../../assistant-copilot/config/grouped-tools';
import {
  ChangeActor,
  ChangeOrigin,
  ChangeState,
} from '../../../assistant-copilot/enum/assistant-copilot.enum';
import { ChatbotMemberRole } from '../../enum/chatbot.enum';
import { ChatbotSettingsService } from '../../service/chatbot-settings.service';
import { loosensSafetySetting } from '../../safety/safety-settings';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: { getUserId: () => 7, getExecutionId: () => undefined },
}));

/** The config registry over a bot held in memory, as `config-registry.service.spec.ts` builds it. */
function registry(
  options: { roles?: ChatbotMemberRole[]; live?: boolean } = {},
) {
  const chatbot: Record<string, any> = {
    id: 'bot',
    createdBy: 1,
    model: null,
    answerMode: 'documents_only',
    accessMode: 'anyone',
    settings: {},
    safetyPack: 'general',
  };
  const events: any[] = [];
  const ctx = () => ({
    draft: { draftConfig: { name: 'Saathi' } },
    chatbot,
    live: Boolean(options.live),
  });
  const changes = {
    record: jest.fn(async (input) => {
      const event = {
        id: `e${events.length + 1}`,
        at: new Date(),
        ...input,
        summary: summaryOfInput(input),
      };
      events.push(event);
      return event;
    }),
    latestFor: jest.fn(async () => null),
    waiting: jest.fn(async () =>
      [...events]
        .reverse()
        .filter((e) => e.state === ChangeState.WAITING && !e.undoneBy),
    ),
    setState: jest.fn(),
  };
  const settings = {
    get: jest.fn(async () => DEFAULT_WHATSAPP_SETTINGS),
    updateChatbotSettings: jest.fn(async (_c, overrides) => {
      chatbot.settings = overrides;
    }),
  };
  const service = new ConfigRegistryService(
    {
      getRepository: () => ({ findOne: async () => ({ costLocked: false }) }),
      query: jest.fn(),
    } as never,
    {
      assertCan: jest.fn(async () => ({
        chatbot,
        roles: options.roles ?? [ChatbotMemberRole.OWNER],
      })),
    } as never,
    { forChatbot: jest.fn(async () => ctx()) } as never,
    {} as never,
    { update: jest.fn() } as never,
    settings as never,
    changes as never,
    undefined as never,
    undefined as never,
    undefined as never,
    { get: () => undefined } as never,
  );
  return { service, chatbot, events, settings };
}

const person = {
  actor: ChangeActor.PERSON,
  origin: ChangeOrigin.FORM,
  userId: 5,
};
const formConfirmed = { ...person, confirmedBy: 'form' as const };
const refusedFor = (errorCode: string) => ({ response: { errorCode } });

/** Good Bots phase 5, the age check as a setting: its lever, its safety rules, its fit. */
describe('Age check, through the registry (Good Bots phase 5)', () => {
  it('is a safety setting that goes live when saved, with a two-part form', () => {
    const field = configField('ageCheck')!;
    expect(field).toMatchObject({
      group: 'safety',
      source: 'settings',
      affectsAnswers: true,
      confirmToLoosen: true,
      liveSafety: true,
    });
    expect(isOutsideStaged(field)).toBe(false);
    expect(mergeFor('ageCheck')?.form).toEqual([
      { key: 'on', label: 'Ask their age', kind: 'toggle' },
      {
        key: 'minimumAge',
        label: 'Minimum age',
        kind: 'number',
        min: 13,
        max: 21,
      },
    ]);
    expect(
      GROUPED_TOOLS.find((t) => t.name === 'set_safety_settings')?.fields,
    ).toContain('ageCheck');
  });

  it('reads as off until its owner turns it on', async () => {
    const t = registry();
    expect((await t.service.read('bot', 'ageCheck')).value).toEqual({
      on: false,
      minimumAge: null,
    });
  });

  it('turning it on goes live on the click, even on a live good bot, for an Editor too', async () => {
    const t = registry({ live: true, roles: [ChatbotMemberRole.EDITOR] });
    await t.service.write(
      'bot',
      'ageCheck',
      { on: true, minimumAge: 16 },
      person,
    );
    expect(t.chatbot.settings.ageCheck).toEqual({ on: true, minimumAge: 16 });
    expect(t.events[0]).toMatchObject({ field: 'ageCheck' });
    expect(t.events[0].state).not.toBe(ChangeState.WAITING);
    // A part left out stays as it is: raising the age is stricter, so no confirm.
    await t.service.write('bot', 'ageCheck', { minimumAge: 18 }, person);
    expect(t.chatbot.settings.ageCheck).toEqual({ on: true, minimumAge: 18 });
  });

  it('turning it off or lowering the age asks for a confirm, and is an owner’s', async () => {
    const t = registry({ live: true });
    t.chatbot.settings = { ageCheck: { on: true, minimumAge: 18 } };
    await expect(
      t.service.write('bot', 'ageCheck', { on: false }, person),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    await expect(
      t.service.write('bot', 'ageCheck', { minimumAge: 16 }, person),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    await t.service.write('bot', 'ageCheck', { minimumAge: 16 }, formConfirmed);
    expect(t.chatbot.settings.ageCheck).toEqual({ on: true, minimumAge: 16 });

    const editor = registry({ live: true, roles: [ChatbotMemberRole.EDITOR] });
    editor.chatbot.settings = { ageCheck: { on: true, minimumAge: 18 } };
    await expect(
      editor.service.write('bot', 'ageCheck', { on: false }, formConfirmed),
    ).rejects.toMatchObject(refusedFor('author_only_loosen'));
    expect(editor.chatbot.settings.ageCheck).toEqual({
      on: true,
      minimumAge: 18,
    });
  });

  it('the copilot only proposes it: a person’s click turns it on', async () => {
    const t = registry();
    await expect(
      t.service.write(
        'bot',
        'ageCheck',
        { on: true, minimumAge: 16 },
        { actor: ChangeActor.COPILOT, origin: ChangeOrigin.COPILOT, userId: 5 },
      ),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    expect(t.chatbot.settings.ageCheck).toBeUndefined();
  });

  it('refuses an age check with no minimum age, or one out of range', async () => {
    const t = registry();
    for (const value of [
      { on: true },
      { on: true, minimumAge: 12 },
      { on: true, minimumAge: 22 },
      { on: true, minimumAge: 16.5 },
      'on',
    ]) {
      await expect(
        t.service.write('bot', 'ageCheck', value, person),
      ).rejects.toMatchObject(refusedFor('invalid_value'));
    }
    expect(t.chatbot.settings.ageCheck).toBeUndefined();
  });

  it('refuses one that contradicts who the bot serves, in plain words, from either side', async () => {
    const minors = registry();
    minors.chatbot.settings = { audienceAge: 'includes_minors' };
    await expect(
      minors.service.write(
        'bot',
        'ageCheck',
        { on: true, minimumAge: 18 },
        person,
      ),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'age_check_conflict',
        message: expect.stringContaining('serves people under 18 too'),
      },
    });
    await minors.service.write(
      'bot',
      'ageCheck',
      { on: true, minimumAge: 16 },
      person,
    );
    expect(minors.chatbot.settings.ageCheck).toEqual({
      on: true,
      minimumAge: 16,
    });

    const adults = registry();
    adults.chatbot.settings = { audienceAge: 'adults' };
    await expect(
      adults.service.write(
        'bot',
        'ageCheck',
        { on: true, minimumAge: 16 },
        person,
      ),
    ).rejects.toMatchObject(refusedFor('age_check_conflict'));

    const switching = registry();
    switching.chatbot.settings = { ageCheck: { on: true, minimumAge: 18 } };
    await expect(
      switching.service.write(
        'bot',
        'audienceAge',
        'includes_minors',
        formConfirmed,
      ),
    ).rejects.toMatchObject(refusedFor('age_check_conflict'));
  });
});

describe('Age check on the settings routes (Good Bots phase 5)', () => {
  const make = (stored: Record<string, unknown> = {}) => {
    const chatbotRepository = { update: jest.fn() };
    const globalSettingsRepository = {
      findOne: jest
        .fn()
        .mockResolvedValue({ id: 1, value: DEFAULT_WHATSAPP_SETTINGS }),
      update: jest.fn(),
      save: jest.fn(),
      create: jest.fn((row) => row),
    };
    const service = new ChatbotSettingsService(
      globalSettingsRepository as never,
      chatbotRepository as never,
    );
    return {
      service,
      chatbotRepository,
      globalSettingsRepository,
      chatbot: { id: 'bot-1', settings: stored },
    };
  };

  it('is per bot only: the platform-wide settings refuse it', async () => {
    const { service, globalSettingsRepository } = make();
    await expect(
      service.update({ ageCheck: { on: true, minimumAge: 16 } } as never),
    ).rejects.toThrow(BadRequestException);
    expect(globalSettingsRepository.update).not.toHaveBeenCalled();
    expect(globalSettingsRepository.save).not.toHaveBeenCalled();
  });

  it('is kept by an owner’s save from a screen that leaves it out', async () => {
    const { service, chatbotRepository, chatbot } = make({
      ageCheck: { on: true, minimumAge: 16 },
    });
    await service.updateChatbotSettings(
      chatbot,
      { declineText: 'Ask us.' },
      { byOwner: true },
    );
    expect(chatbotRepository.update).toHaveBeenCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        settings: expect.objectContaining({
          ageCheck: { on: true, minimumAge: 16 },
        }),
      }),
    );
  });

  it('refuses a malformed value, and one that contradicts the audience', async () => {
    const { service, chatbotRepository, chatbot } = make();
    await expect(
      service.updateChatbotSettings(chatbot, {
        ageCheck: { on: true },
      } as never),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.updateChatbotSettings(chatbot, {
        audienceAge: 'includes_minors',
        ageCheck: { on: true, minimumAge: 18 },
      } as never),
    ).rejects.toThrow(/serves people under 18 too/);
    expect(chatbotRepository.update).not.toHaveBeenCalled();
  });

  it('counts turning it off or lowering the age as loosening safety', () => {
    const on = { ageCheck: { on: true, minimumAge: 18 } };
    expect(
      loosensSafetySetting(on as never, { ageCheck: { on: false } } as never),
    ).toBe(true);
    expect(
      loosensSafetySetting(
        on as never,
        { ageCheck: { on: true, minimumAge: 16 } } as never,
      ),
    ).toBe(true);
    expect(loosensSafetySetting({} as never, on as never)).toBe(false);
  });
});
