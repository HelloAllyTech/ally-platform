import { BadRequestException } from '@nestjs/common';
import { DEFAULT_WHATSAPP_SETTINGS } from 'src/whatsapp/type/whatsapp-settings.type';
import {
  ConfigRegistryService,
  ConfirmRequired,
} from '../../../assistant-copilot/service/config-registry.service';
import { summaryOfInput } from '../../../assistant-copilot/service/change-event.service';
import {
  configField,
  costNoteFor,
  isOutsideStaged,
  needsConfirm,
} from '../../../assistant-copilot/config/config-fields';
import { mergeFor } from '../../../assistant-copilot/config/lever-merges';
import { GROUPED_TOOLS } from '../../../assistant-copilot/config/grouped-tools';
import { composeSummary } from '../../../assistant-copilot/history/change-sentence';
import { leverEntry } from '../../../assistant-copilot/levers/lever-catalogue';
import {
  templateLeverIssues,
  templateLeverPlan,
} from '../../templates/template-levers';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../../../assistant-copilot/enum/assistant-copilot.enum';
import { ChatbotMemberRole } from '../../enum/chatbot.enum';
import { ChatbotSettingsService } from '../../service/chatbot-settings.service';
import { DEFAULT_CHECK_IN, DEFAULT_CHECK_IN_TEXT } from '../follow-ups';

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
const copilotProposal = {
  actor: ChangeActor.COPILOT,
  origin: ChangeOrigin.COPILOT,
  userId: 5,
};
const refusedFor = (errorCode: string) => ({ response: { errorCode } });

describe('Follow-ups, through the registry (Good Bots phase 5)', () => {
  it('is a confirm-first setting that can raise cost, in the hours and contact tool', () => {
    const field = configField('followUps')!;
    expect(field).toMatchObject({
      source: 'settings',
      role: 'build',
      confirm: true,
      costRaising: true,
    });
    expect(needsConfirm(field, false)).toBe(true);
    expect(isOutsideStaged(field)).toBe(true);
    expect(
      GROUPED_TOOLS.find((t) => t.name === 'set_hours_and_contact')?.fields,
    ).toContain('followUps');
    expect(mergeFor('followUps')?.form?.map((p) => p.key)).toEqual([
      'on',
      'delayHours',
      'text',
      'textHi',
      'textHiLatn',
      'textMr',
      'templateName',
      'quietStart',
      'quietEnd',
      'nightMode',
    ]);
    // The catalogue: live through this field, a confirm for any builder.
    const lever = leverEntry('follow_ups')!;
    expect(lever.status).toMatchObject({
      kind: 'live',
      fields: ['followUps'],
      reach: { by: 'field' },
    });
  });

  it('reads as off until someone turns it on', async () => {
    const t = registry();
    expect((await t.service.read('bot', 'followUps')).value).toMatchObject({
      on: false,
      delayHours: null,
      nightMode: true,
      checkIns: [],
    });
  });

  it('needs a confirm, from the copilot’s card or the form, before anything is written', async () => {
    const t = registry();
    await expect(
      t.service.write('bot', 'followUps', { on: true }, copilotProposal),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    await expect(
      t.service.write('bot', 'followUps', { on: true }, person),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    expect(t.chatbot.settings.followUps).toBeUndefined();

    // An Editor confirms it too: a builder's lever both ways.
    const editor = registry({ roles: [ChatbotMemberRole.EDITOR] });
    await editor.service.write('bot', 'followUps', { on: true }, formConfirmed);
    expect(editor.chatbot.settings.followUps).toEqual({
      checkIns: [DEFAULT_CHECK_IN],
      nightMode: true,
    });
    expect(editor.events[0]).toMatchObject({ field: 'followUps' });
  });

  it('edits the first check-in and the quiet hours part by part', async () => {
    const t = registry();
    await t.service.write('bot', 'followUps', { on: true }, formConfirmed);
    await t.service.write(
      'bot',
      'followUps',
      { delayHours: 20, textHi: '  कल कैसा रहा?  ', templateName: 'next_day' },
      formConfirmed,
    );
    // One end alone takes the usual other end.
    await t.service.write(
      'bot',
      'followUps',
      { quietStart: '22:00' },
      formConfirmed,
    );
    expect(t.chatbot.settings.followUps).toEqual({
      checkIns: [
        {
          ...DEFAULT_CHECK_IN,
          delayHours: 20,
          text: { ...DEFAULT_CHECK_IN_TEXT, hi: 'कल कैसा रहा?' },
          templateName: 'next_day',
        },
      ],
      quietHours: { start: '22:00', end: '08:00' },
      nightMode: true,
    });
    const read = (await t.service.read('bot', 'followUps')).value;
    expect(read).toMatchObject({
      on: true,
      delayHours: 20,
      textHi: 'कल कैसा रहा?',
      templateName: 'next_day',
      quietStart: '22:00',
      quietEnd: '08:00',
    });

    // Turning it off clears it.
    await t.service.write('bot', 'followUps', { on: false }, formConfirmed);
    expect(t.chatbot.settings.followUps).toBeNull();
  });

  it('takes a template’s preset in the shape its catalogue entry declares', async () => {
    // The library's presets are 20 hours: inside WhatsApp's 24-hour window, so no template needed.
    const preset = {
      on: true,
      delayHours: 20,
      text: 'How did yesterday go, {name}?',
      quietStart: '21:00',
      quietEnd: '08:00',
      nightMode: true,
    };
    // The template check accepts the merge's record and refuses a list of check-ins.
    expect(templateLeverIssues({ levers: { follow_ups: preset } })).toEqual([]);
    expect(
      templateLeverIssues({
        levers: { follow_ups: [{ afterHours: 24, wording: 'Hi' }] },
      }).map((i) => i.message),
    ).toEqual(['Follow-ups is a set of named parts.']);
    // What install writes is what the registry stores.
    const [write] = templateLeverPlan(
      { levers: { follow_ups: preset } } as never,
      'Coach',
    ).writes;
    expect(write).toMatchObject({ field: 'followUps', asksFirst: true });
    const t = registry();
    await t.service.write('bot', 'followUps', write.value, formConfirmed);
    expect(t.chatbot.settings.followUps).toEqual({
      checkIns: [
        {
          ...DEFAULT_CHECK_IN,
          delayHours: 20,
          text: {
            ...DEFAULT_CHECK_IN_TEXT,
            en: 'How did yesterday go, Coach?',
          },
        },
      ],
      quietHours: { start: '21:00', end: '08:00' },
      nightMode: true,
    });
  });

  it('refuses a check-in that could never be sent, from the form and the copilot', async () => {
    const t = registry();
    const never =
      /^Check-in 1 goes 24 hours after the session\. .* Add the template's name, or make it under 24 hours\.$/;
    await expect(
      t.service.write(
        'bot',
        'followUps',
        { on: true, delayHours: 24 },
        formConfirmed,
      ),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'invalid_value',
        message: expect.stringMatching(never),
      },
    });
    // Refused before the copilot's card, so no card is shown that can't be confirmed.
    await expect(
      t.service.write(
        'bot',
        'followUps',
        { on: true, delayHours: 36 },
        copilotProposal,
      ),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
    expect(t.chatbot.settings.followUps).toBeUndefined();

    // Turned on as it comes: 12 hours, inside the window.
    await t.service.write('bot', 'followUps', { on: true }, formConfirmed);
    expect(t.chatbot.settings.followUps.checkIns[0].delayHours).toBe(12);
    // With an approved template it can go later.
    await t.service.write(
      'bot',
      'followUps',
      { delayHours: 24, templateName: 'check_in_tomorrow' },
      formConfirmed,
    );
    expect(t.chatbot.settings.followUps.checkIns[0]).toMatchObject({
      delayHours: 24,
      templateName: 'check_in_tomorrow',
    });
    // Taking the template away again would leave it unsendable.
    await expect(
      t.service.write(
        'bot',
        'followUps',
        { templateName: null },
        formConfirmed,
      ),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
  });

  it('keeps a check-in saved before the rule while its other parts change', async () => {
    const t = registry();
    const stored = {
      checkIns: [{ ...DEFAULT_CHECK_IN, delayHours: 24 }],
      nightMode: true,
    };
    t.chatbot.settings = { followUps: stored };
    await t.service.write(
      'bot',
      'followUps',
      { quietStart: '22:00', text: 'How did it go?' },
      formConfirmed,
    );
    expect(t.chatbot.settings.followUps.checkIns[0]).toMatchObject({
      delayHours: 24,
      text: { en: 'How did it go?' },
    });
    expect(t.chatbot.settings.followUps.quietHours).toEqual({
      start: '22:00',
      end: '08:00',
    });
  });

  it('waits for Apply on a live good bot, after its confirm', async () => {
    const t = registry({ live: true });
    await t.service.write('bot', 'followUps', { on: true }, formConfirmed);
    expect(t.events[0].state).toBe(ChangeState.WAITING);
    expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
  });

  it.each([
    ['a delay of 0 hours', { on: true, delayHours: 0 }],
    ['a delay of 100 hours', { on: true, delayHours: 100 }],
    ['quiet hours in words', { on: true, quietStart: '9 pm' }],
    [
      'a template name Meta would refuse',
      { on: true, templateName: 'Bad Name' },
    ],
    ['a text over 1024 characters', { on: true, text: 'a'.repeat(1025) }],
    [
      'four check-ins',
      {
        checkIns: [1, 2, 3, 4].map((h) => ({
          ...DEFAULT_CHECK_IN,
          id: `c${h}`,
          delayHours: h,
        })),
      },
    ],
    ['a list that isn’t one', { checkIns: 'tomorrow' }],
    ['not a record', 'tomorrow'],
  ])('refuses %s', async (_what, value) => {
    const t = registry();
    await expect(
      t.service.write('bot', 'followUps', value, formConfirmed),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
    expect(t.chatbot.settings.followUps).toBeUndefined();
  });

  it('says what changed in History words, and notes a template’s cost', () => {
    const on = { checkIns: [DEFAULT_CHECK_IN], nightMode: true };
    const two = {
      checkIns: [
        DEFAULT_CHECK_IN,
        { ...DEFAULT_CHECK_IN, id: 'later', delayHours: 72 },
      ],
      nightMode: true,
    };
    const facts = {
      area: ChangeArea.SETTING,
      field: 'followUps',
      label: 'Follow-ups',
      state: ChangeState.LIVE,
    };
    expect(composeSummary({ ...facts, before: null, after: on })).toBe(
      'Follow-ups: turned on (a check-in 12 hours after a session). Live now.',
    );
    expect(composeSummary({ ...facts, before: on, after: two })).toBe(
      'Follow-ups: a check-in 12 hours after a session → 2 check-ins, 12 and 72 hours after a session. Live now.',
    );
    expect(composeSummary({ ...facts, before: on, after: null })).toBe(
      'Follow-ups: turned off. Live now.',
    );
    const field = configField('followUps')!;
    expect(costNoteFor(field, on, on)).toBeNull();
    expect(
      costNoteFor(field, on, {
        ...on,
        checkIns: [{ ...DEFAULT_CHECK_IN, templateName: 'next_day' }],
      }),
    ).toMatch(/template message, which Meta charges for/);
  });
});

describe('Follow-ups on the settings route (Good Bots phase 5)', () => {
  const make = (stored: Record<string, unknown> = {}) => {
    const chatbotRepository = { update: jest.fn() };
    const service = new ChatbotSettingsService(
      {
        findOne: jest
          .fn()
          .mockResolvedValue({ id: 1, value: DEFAULT_WHATSAPP_SETTINGS }),
      } as never,
      chatbotRepository as never,
    );
    return {
      service,
      chatbotRepository,
      chatbot: { id: 'bot-1', settings: stored },
    };
  };

  it('is kept by an owner’s save from a screen that leaves it out', async () => {
    const stored = { checkIns: [DEFAULT_CHECK_IN], nightMode: true };
    const { service, chatbotRepository, chatbot } = make({
      followUps: stored,
    });
    await service.updateChatbotSettings(
      chatbot,
      { declineText: 'Ask us.' },
      { byOwner: true },
    );
    expect(chatbotRepository.update).toHaveBeenCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        settings: expect.objectContaining({ followUps: stored }),
      }),
    );
  });

  it('refuses a check-in that could never be sent, unless it was stored that way', async () => {
    const never = { checkIns: [{ ...DEFAULT_CHECK_IN, delayHours: 24 }] };
    const fresh = make();
    await expect(
      fresh.service.updateChatbotSettings(fresh.chatbot, {
        followUps: never,
      } as never),
    ).rejects.toThrow(/past WhatsApp's 24-hour window/);
    expect(fresh.chatbotRepository.update).not.toHaveBeenCalled();

    // Saved before the rule: night mode can still change around it.
    const old = make({ followUps: never });
    await old.service.updateChatbotSettings(
      old.chatbot,
      { followUps: { ...never, nightMode: false } } as never,
      { byOwner: true },
    );
    expect(old.chatbotRepository.update).toHaveBeenCalled();
  });

  it('refuses a value the engine couldn’t read', async () => {
    const { service, chatbotRepository, chatbot } = make();
    await expect(
      service.updateChatbotSettings(chatbot, {
        followUps: { checkIns: [{ ...DEFAULT_CHECK_IN, delayHours: 0 }] },
      } as never),
    ).rejects.toThrow(BadRequestException);
    expect(chatbotRepository.update).not.toHaveBeenCalled();
  });
});
