import { ConflictException, ForbiddenException } from '@nestjs/common';
import { versionOf } from '../../bot-draft/home/home-fields';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { BotDraftActor } from '../../bot-draft/enum/bot-draft.enum';
import {
  ConfigRegistryService,
  ConfirmRequired,
} from '../service/config-registry.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';

function setup(
  options: {
    roles?: ChatbotMemberRole[];
    live?: boolean;
    costLocked?: boolean;
  } = {},
) {
  const draftConfig: Record<string, unknown> = { tone: 'warm', name: 'Saathi' };
  const chatbot: Record<string, any> = {
    id: 'bot',
    createdBy: 1,
    model: null,
    answerMode: 'documents_only',
    accessMode: 'anyone',
    settings: { retrieval: { topK: 4 } },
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
  };
  const home = {
    get: jest.fn(async () => ({
      fields: { avoidTopics: { value: [], version: 'v' } },
    })),
    saveField: jest.fn(),
    changePack: jest.fn(async (_id, dto) => {
      chatbot.safetyPack = dto.pack;
    }),
  };
  const chatbots = {
    update: jest.fn(async (_id, patch) => Object.assign(chatbot, patch)),
  };
  const settings = {
    updateChatbotSettings: jest.fn(async (_c, overrides) => {
      chatbot.settings = overrides;
    }),
  };
  const ledger = {
    budgetView: jest.fn(async () => ({ userLimits: {} })),
    setUserLimits: jest.fn(),
  };
  const changes = {
    record: jest.fn(async (input) => {
      const event = { id: `e${events.length + 1}`, at: new Date(), ...input };
      events.push(event);
      return event;
    }),
    get: jest.fn(async (_c, id) => events.find((e) => e.id === id)),
    latestFor: jest.fn(
      async (_c, field) =>
        [...events].reverse().find((e) => e.field === field && !e.undoneBy) ??
        null,
    ),
    markUndone: jest.fn(async (id, by) => {
      events.find((e) => e.id === id).undoneBy = by;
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
    ledger as never,
    changes as never,
  );
  return {
    service,
    draftConfig,
    chatbot,
    workingCopy,
    chatbots,
    settings,
    changes,
    events,
  };
}

const copilot = {
  actor: ChangeActor.COPILOT,
  origin: ChangeOrigin.COPILOT,
  userId: 5,
};

describe('ConfigRegistryService', () => {
  it('writes a working-copy field through the working copy, as the copilot, and records it', async () => {
    const t = setup();
    const result = await t.service.write('bot', 'tone', 'formal', copilot);
    expect(t.workingCopy.editField).toHaveBeenCalledWith(
      expect.anything(),
      'tone',
      'formal',
      versionOf('warm'),
      BotDraftActor.COPILOT,
    );
    expect(result).toMatchObject({
      before: 'warm',
      after: 'formal',
      staged: false,
      tryIt: true,
    });
    expect(t.events[0]).toMatchObject({
      area: ChangeArea.SETTING,
      actor: ChangeActor.COPILOT,
      field: 'tone',
      state: ChangeState.LIVE,
    });
  });

  it('marks a staged field as waiting to go live once the assistant is live', async () => {
    const t = setup({ live: true });
    const result = await t.service.write('bot', 'tone', 'formal', copilot);
    expect(result.staged).toBe(true);
    expect(t.events[0].state).toBe(ChangeState.WAITING);
  });

  it('asks first for safety and access, and writes only once confirmed', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'accessMode', 'listed', copilot),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    expect(t.chatbots.update).not.toHaveBeenCalled();
    await t.service.write('bot', 'accessMode', 'listed', {
      ...copilot,
      confirmed: true,
    });
    expect(t.chatbots.update).toHaveBeenCalledWith('bot', {
      accessMode: 'listed',
    });
  });

  it('asks first for the model on a live assistant, and adds a cost note', async () => {
    const t = setup({ live: true });
    const model = { provider: 'anthropic', model: 'claude-opus-4' };
    await expect(
      t.service.write('bot', 'model', model, copilot),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    const result = await t.service.write('bot', 'model', model, {
      ...copilot,
      confirmed: true,
    });
    expect(result.costNote).toMatch(/costs more/);
  });

  it('refuses a read-only field, an Author-only field for an Editor, and a locked cost field', async () => {
    const owner = setup();
    await expect(
      owner.service.write('bot', 'pageStatus', 'on', copilot),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const editor = setup({
      roles: [ChatbotMemberRole.EDITOR],
      costLocked: true,
    });
    await expect(
      editor.service.write('bot', 'safetyPack', 'youth', {
        ...copilot,
        confirmed: true,
      }),
    ).rejects.toThrow(/Only an Author/);
    await expect(
      editor.service.write('bot', 'retrieval', { topK: 8 }, copilot),
    ).rejects.toThrow(/locked/);
  });

  it('refuses a write based on a stale version', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'tone', 'formal', { ...copilot, version: 'old' }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('undoes only the newest change to a field, and restores an older one as a new change', async () => {
    const t = setup();
    const first = await t.service.write('bot', 'tone', 'formal', copilot);
    await t.service.write('bot', 'tone', 'playful', copilot);
    await expect(t.service.undo('bot', first.event.id, 5)).rejects.toThrow(
      /Restore/,
    );

    const restored = await t.service.restore('bot', first.event.id, 5);
    expect(t.draftConfig.tone).toBe('formal');
    expect(restored.event.summary).toMatch(/Restored Tone/);

    const undone = await t.service.undo('bot', restored.event.id, 5);
    expect(t.draftConfig.tone).toBe('playful');
    expect(undone.event.undoes).toBe(restored.event.id);
    expect(t.events.find((e) => e.id === restored.event.id).undoneBy).toBe(
      undone.event.id,
    );
  });

  it('writes a settings key over the stored override, keeping the rest', async () => {
    const t = setup();
    t.chatbot.settings = { retrieval: { topK: 4 }, timeZone: 'Asia/Kolkata' };
    await t.service.write('bot', 'retrieval', { topK: 6 }, copilot);
    expect(t.settings.updateChatbotSettings).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'bot' }),
      { retrieval: { topK: 6 }, timeZone: 'Asia/Kolkata' },
      { byOwner: true },
    );
  });

  it('validates the columns no service checks on this path', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'answerMode', 'whatever', copilot),
    ).rejects.toThrow(/How it answers/);
  });
});
