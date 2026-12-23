import {
  BadRequestException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { ConfigRegistryService } from '../service/config-registry.service';
import { summaryOfInput } from '../service/change-event.service';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import {
  ChangeActor,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import { practiceScript } from '../../chatbot/sessions/test/session-fixtures';
import { SWITCHES } from '../../chatbot/safety/switches';
import { PRACTICE_UNAVAILABLE } from '../../chatbot/sessions/session-script';

/** The registry, as `config-registry.service.spec.ts` builds it. */
function setup(
  options: {
    roles?: ChatbotMemberRole[];
    live?: boolean;
    costLocked?: boolean;
    book?: Record<string, jest.Mock>;
    regroup?: Record<string, jest.Mock>;
    /** Good Bots phase 2: the owner-text check, and the switch that turns it on. */
    ownerTextCheck?: { check: jest.Mock };
    copilotTextCheckOn?: boolean;
  } = {},
) {
  const draftConfig: Record<string, unknown> = { tone: 'warm', name: 'Saathi' };
  const chatbot: Record<string, any> = {
    id: 'bot',
    createdBy: 1,
    model: null,
    answerMode: 'documents_only',
    accessMode: 'anyone',
    // Good Bots phase 1: no override reads as the "balanced" reading level.
    settings: {},
    safetyPack: 'general',
  };
  const ctx = () => ({
    draft: { draftConfig },
    chatbot,
    live: Boolean(options.live),
  });
  const events: any[] = [];
  const access = {
    assertCan: jest.fn(async () => ({
      chatbot,
      roles: options.roles ?? [ChatbotMemberRole.OWNER],
    })),
  };
  const workingCopy = {
    forChatbot: jest.fn(async () => ctx()),
    editField: jest.fn(async (_c, field, value) => {
      draftConfig[field] = value;
    }),
    pending: jest.fn(async () => ({
      live: true,
      changes: [{ field: 'tone', live: 'warm', working: draftConfig.tone }],
    })),
    apply: jest.fn(async (_c, fields: string[]) => ({
      applied: fields,
      notApplied: [],
      warnings: [],
    })),
    addWaitingPassage: jest.fn(async () => ({
      operationId: 'op-wait',
      waitingForCredits: false,
      documentId: 'waiting-doc',
    })),
    discardWaitingPassage: jest.fn(async () => undefined),
  };
  const home = {
    get: jest.fn(async () => ({
      fields: { avoidTopics: { value: [], version: 'v' } },
    })),
    saveField: jest.fn(),
    changePack: jest.fn(async (_id, dto) => {
      chatbot.safetyPack = dto.pack;
    }),
    undoFactCorrection: jest.fn(async () => undefined),
  };
  const chatbots = {
    update: jest.fn(async (_id, patch) => Object.assign(chatbot, patch)),
    setStatus: jest.fn(async (_id, status) => ({ status })),
  };
  const settings = {
    get: jest.fn(async () => DEFAULT_WHATSAPP_SETTINGS),
    updateChatbotSettings: jest.fn(async (_c, overrides) => {
      chatbot.settings = overrides;
    }),
  };
  const changes = {
    record: jest.fn(async (input) => {
      // As the store does: the summary is said in words (`summaryOfInput`).
      const event = {
        id: `e${events.length + 1}`,
        at: new Date(),
        ...input,
        summary: summaryOfInput(input),
      };
      events.push(event);
      return event;
    }),
    get: jest.fn(async (_c, id) => events.find((e) => e.id === id)),
    latestFor: jest.fn(
      async (_c, field) =>
        [...events].reverse().find((e) => e.field === field && !e.undoneBy) ??
        null,
    ),
    markOperationUndone: jest.fn(),
    markUndone: jest.fn(async (id, by) => {
      events.find((e) => e.id === id).undoneBy = by;
    }),
    waiting: jest.fn(async () =>
      [...events]
        .reverse()
        .filter((e) => e.state === ChangeState.WAITING && !e.undoneBy),
    ),
    setState: jest.fn(async (ids: string[], state: ChangeState) => {
      for (const e of events) if (ids.includes(e.id)) e.state = state;
    }),
  };
  const dataSource = {
    getRepository: () => ({
      findOne: async () => ({ costLocked: Boolean(options.costLocked) }),
    }),
    query: jest.fn(),
  };
  const service = new ConfigRegistryService(
    dataSource as never,
    access as never,
    workingCopy as never,
    home as never,
    chatbots as never,
    settings as never,
    changes as never,
    options.book as never,
    options.regroup as never,
    options.ownerTextCheck as never,
    {
      // FX21: the check is on by default, so a test without it says off.
      get: (name: string) =>
        name === 'ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED'
          ? options.copilotTextCheckOn
            ? 'true'
            : 'false'
          : undefined,
    } as never,
  );
  return {
    service,
    access,
    draftConfig,
    chatbot,
    workingCopy,
    home,
    chatbots,
    settings,
    changes,
    events,
  };
}

const person = {
  actor: ChangeActor.PERSON,
  origin: ChangeOrigin.FORM,
  userId: 5,
};

/**
 * Good Bots phase 5: a practice step's character brief gets the owner-text check before a session
 * with it is saved, on every path and without a switch, failing closed.
 */
describe('the owner-text check reads each practice character brief (Good Bots phase 5)', () => {
  // The practice step ships dark: these save one with its switch and the output screen's on (it
  // needs both), except the off spec.
  let savedEnv: NodeJS.ProcessEnv;
  beforeEach(() => {
    savedEnv = process.env;
    process.env = {
      ...savedEnv,
      ASSISTANT_SESSIONS_ENABLED: 'true',
      [SWITCHES.practiceStep]: 'true',
      [SWITCHES.outputScreen]: 'true',
    };
  });
  afterEach(() => {
    process.env = savedEnv;
  });
  const answering = (result: unknown) => ({
    check: jest.fn(async () => result),
  });

  it('checks a new brief before the session is written, framed as role-play', async () => {
    const check = answering({ ok: true, warnings: [] });
    const t = setup({ ownerTextCheck: check });
    await t.service.write('bot', 'session', practiceScript(), person);
    expect(check.check).toHaveBeenCalledWith(
      expect.objectContaining({
        chatbotId: 'bot',
        builderUserId: 1,
        changes: [
          {
            field: 'practiceBriefs',
            live: null,
            working: [
              expect.stringContaining(
                'labelled role-play, so a person can rehearse a conversation. Ravi, your manager: Busy and a little impatient, but fair.',
              ),
            ],
          },
        ],
      }),
    );
    expect(t.settings.updateChatbotSettings).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ session: expect.anything() }),
      { byOwner: true, practiceChecked: true },
    );
  });

  it('refuses a brief the check refuses, and writes nothing', async () => {
    const check = answering({
      ok: false,
      errorCode: 'safety_conflict',
      field: 'practiceBriefs',
      message: 'This would weaken a safety rule.',
    });
    const t = setup({ ownerTextCheck: check });
    await expect(
      t.service.write('bot', 'session', practiceScript(), person),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
  });

  it('fails closed when the check is unavailable', async () => {
    const t = setup({
      ownerTextCheck: { check: jest.fn().mockRejectedValue(new Error('down')) },
    });
    await expect(
      t.service.write('bot', 'session', practiceScript(), person),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    const none = setup();
    await expect(
      none.service.write('bot', 'session', practiceScript(), person),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(none.settings.updateChatbotSettings).not.toHaveBeenCalled();
  });

  it('does not check a brief the session already had, or a session with none', async () => {
    const check = answering({ ok: true, warnings: [] });
    const t = setup({ ownerTextCheck: check });
    t.chatbot.settings = { session: practiceScript() };
    const retitled = { ...practiceScript(), title: 'Asking for a day off' };
    await t.service.write('bot', 'session', retitled, person);
    const plain = { ...practiceScript() };
    plain.steps = plain.steps.filter((s) => s.kind !== 'practice');
    plain.steps.splice(1, 0, { id: 'ask', kind: 'ask', text: 'What is hard?' });
    await t.service.write('bot', 'session', plain, person);
    expect(check.check).not.toHaveBeenCalled();
  });

  it('with its switch off, the registry refuses a practice step before any check, and writes nothing', async () => {
    process.env[SWITCHES.practiceStep] = 'false';
    const check = answering({ ok: true, warnings: [] });
    const t = setup({ ownerTextCheck: check });
    const saving = t.service.write('bot', 'session', practiceScript(), person);
    await expect(saving).rejects.toBeInstanceOf(BadRequestException);
    await expect(saving).rejects.toMatchObject({
      response: { message: PRACTICE_UNAVAILABLE },
    });
    expect(check.check).not.toHaveBeenCalled();
    expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
  });
});
