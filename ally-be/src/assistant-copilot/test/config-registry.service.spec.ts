import { ConflictException, ForbiddenException } from '@nestjs/common';
import { versionOf } from '../../bot-draft/home/home-fields';
import {
  ChatbotMemberRole,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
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
    book?: Record<string, jest.Mock>;
    regroup?: Record<string, jest.Mock>;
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
    pending: jest.fn(async () => ({
      live: true,
      changes: [{ field: 'tone', live: 'warm', working: draftConfig.tone }],
    })),
    apply: jest.fn(async (_c, fields: string[]) => ({
      applied: fields,
      notApplied: [],
      warnings: [],
    })),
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
    updateChatbotSettings: jest.fn(async (_c, overrides) => {
      chatbot.settings = overrides;
    }),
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
    home,
  };
}

// The write mechanics below, once a change is approved (OX1 propose-first: see the next test).
const copilot = {
  actor: ChangeActor.COPILOT,
  origin: ChangeOrigin.COPILOT,
  userId: 5,
  confirmed: true,
};

describe('ConfigRegistryService', () => {
  it('OX1: undoes a fact correction from the History, once', async () => {
    const t = setup();
    const correction = await t.changes.record({
      chatbotId: 'bot',
      area: ChangeArea.KNOWLEDGE,
      field: 'fact',
      label: 'Detail',
      before: 'Sessions cost ₹2,000.',
      after: 'Sessions cost ₹2,500.',
      summary: 'Corrected a detail',
      detail: { kind: 'fact_correction', factId: 'f1' },
    });
    const result = await t.service.undo('bot', correction.id, 5);
    expect(t.home.undoFactCorrection).toHaveBeenCalledWith(
      'bot',
      expect.objectContaining({ factId: 'f1' }),
    );
    expect(result.after).toBe('Sessions cost ₹2,000.');
    expect(t.events[0].undoneBy).toBe(result.event.id);
    await expect(t.service.undo('bot', correction.id, 5)).rejects.toMatchObject(
      {
        response: expect.objectContaining({ errorCode: 'already_undone' }),
      },
    );
  });

  it('OX1 propose-first: the copilot proposes a change card and writes nothing until it is approved', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'tone', 'formal', {
        ...copilot,
        confirmed: false,
      }),
    ).rejects.toMatchObject({
      kind: 'change',
      before: 'warm',
      after: 'formal',
    });
    expect(t.workingCopy.editField).not.toHaveBeenCalled();
    expect(t.events).toEqual([]);
  });

  it('OX1: a change that needs a stronger confirm keeps its confirm card', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'accessMode', 'listed', {
        ...copilot,
        confirmed: false,
      }),
    ).rejects.toMatchObject({ kind: 'confirm' });
  });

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
      t.service.write('bot', 'accessMode', 'listed', {
        ...copilot,
        confirmed: false,
      }),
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

  it('holds the model on a live assistant until Apply, with a cost note (P6)', async () => {
    const t = setup({ live: true });
    const model = { provider: 'anthropic', model: 'claude-opus-4' };
    const result = await t.service.write('bot', 'model', model, copilot);
    expect(result).toMatchObject({ staged: true, before: null });
    expect(result.costNote).toMatch(/costs more/);
    // Nothing reached the live row yet.
    expect(t.chatbots.update).not.toHaveBeenCalled();
    expect(t.events[0]).toMatchObject({
      field: 'model',
      state: ChangeState.WAITING,
      before: null,
      after: {
        provider: 'anthropic',
        model: 'claude-opus-4',
        temperature: null,
      },
    });
  });

  it('shows the waiting value in the snapshot and edits on top of it, superseding the older one', async () => {
    const t = setup({ live: true });
    await t.service.write(
      'bot',
      'answerMode',
      'documents_and_general',
      copilot,
    );
    const snap = await t.service.snapshot('bot', 5);
    const mode = snap.fields.find((f) => f.name === 'answerMode')!;
    expect(mode).toMatchObject({
      value: 'documents_and_general',
      pending: true,
      staged: true,
      confirm: false,
    });
    await t.service.write('bot', 'answerMode', 'documents_only', {
      ...copilot,
      version: mode.version,
    });
    expect(t.events[0].state).toBe(ChangeState.DISCARDED);
    expect(t.events[1]).toMatchObject({
      state: ChangeState.WAITING,
      before: 'documents_only',
      after: 'documents_only',
    });
  });

  it('applies held settings through their own service and the working copy through its Apply', async () => {
    const t = setup({ live: true });
    await t.service.write('bot', 'tone', 'formal', copilot);
    await t.service.write(
      'bot',
      'answerMode',
      'documents_and_general',
      copilot,
    );
    const result = await t.service.applyWaiting('bot', 5);
    expect(t.workingCopy.apply).toHaveBeenCalledWith(expect.anything(), [
      'tone',
    ]);
    expect(t.chatbots.update).toHaveBeenCalledWith('bot', {
      answerMode: 'documents_and_general',
    });
    expect(result.applied).toEqual(['tone', 'answerMode']);
    expect(t.events[1].state).toBe(ChangeState.APPLIED);
  });

  it('refuses to apply a held change whose live value moved since (legacy form save, P8)', async () => {
    const t = setup({ live: true });
    await t.service.write(
      'bot',
      'answerMode',
      'documents_and_general',
      copilot,
    );
    // Someone saved through the legacy home form, straight to the live row.
    t.chatbot.answerMode = 'documents_only_v2';
    const moved = await t.service.heldChangedSince('bot');
    expect([...moved.values()]).toEqual(['documents_only_v2']);
    t.chatbots.update.mockClear();
    const result = await t.service.applyWaiting('bot', 5);
    expect(result.notApplied).toEqual([
      { field: 'answerMode', errorCode: 'changed_since' },
    ]);
    expect(t.chatbots.update).not.toHaveBeenCalled();
    expect(t.events[0].state).toBe(ChangeState.WAITING);
  });

  it('undoes a knowledge operation through the book service and marks all its rows (P8)', async () => {
    const undoOperation = jest.fn(async () => ({
      operationId: 'op-undo',
      undone: 1,
    }));
    const t = setup({ book: { undoOperation } });
    t.events.push({
      id: 'k1',
      area: ChangeArea.KNOWLEDGE,
      field: 'knowledge.chunk_added',
      operationId: 'op1',
      detail: { kind: 'chunk_added' },
      summary: 'Added a passage',
      before: null,
      after: { text: 'x' },
    });
    const result = await t.service.undo('bot', 'k1', 5);
    expect(undoOperation).toHaveBeenCalledWith('bot', 5, 'op1', {
      undoes: 'k1',
      origin: ChangeOrigin.FORM,
    });
    expect(t.changes.markOperationUndone).toHaveBeenCalledWith(
      'bot',
      'op1',
      'op-undo',
    );
    expect(result.event.summary).toBe('Undid: Added a passage');
    // A source operation has no Undo here.
    t.events.push({
      id: 'k2',
      area: ChangeArea.KNOWLEDGE,
      operationId: 'op2',
      detail: { kind: 'source_archived' },
      summary: 'Archived',
    });
    await expect(t.service.undo('bot', 'k2', 5)).rejects.toMatchObject({
      response: { errorCode: 'not_undoable' },
    });
  });

  it('undoes a reorganise switch from the History through the regroup’s own Undo (P9)', async () => {
    const undoOperation = jest.fn();
    const undoByOperation = jest.fn(async () => ({ operationId: 'op-back' }));
    const t = setup({ book: { undoOperation }, regroup: { undoByOperation } });
    t.events.push({
      id: 'r1',
      at: new Date(),
      area: ChangeArea.KNOWLEDGE,
      field: 'knowledge.book_regrouped',
      label: 'Knowledge',
      operationId: 'op-regroup',
      detail: { kind: 'book_regrouped', regroupId: 'g1' },
      summary: 'Switched to the reorganised knowledge',
    });
    const result = await t.service.undo('bot', 'r1', 5);
    expect(undoByOperation).toHaveBeenCalledWith('bot', 'op-regroup', 5);
    expect(undoOperation).not.toHaveBeenCalled();
    expect(t.changes.markOperationUndone).toHaveBeenCalledWith(
      'bot',
      'op-regroup',
      'op-back',
    );
    expect(result.event.summary).toBe(
      'Undid: Switched to the reorganised knowledge',
    );
  });

  it('passes the regroup’s refusal through: changed since, or past the 7 days (P9)', async () => {
    const undoByOperation = jest.fn(async () => {
      throw new ConflictException({
        errorCode: 'changed_since',
        message: '2 change(s) were made to the knowledge since the switch.',
      });
    });
    const t = setup({ book: {}, regroup: { undoByOperation } });
    t.events.push({
      id: 'r1',
      // Older than 7 days: the regroup service, not the History, says why.
      at: new Date(Date.now() - 30 * 86_400_000),
      area: ChangeArea.KNOWLEDGE,
      operationId: 'op-regroup',
      detail: { kind: 'book_regrouped' },
      summary: 'Switched',
    });
    await expect(t.service.undo('bot', 'r1', 5)).rejects.toMatchObject({
      response: { errorCode: 'changed_since' },
    });
    expect(t.changes.markOperationUndone).not.toHaveBeenCalled();
    // Without the regroup service there is nothing that can undo it.
    const bare = setup({ book: {} });
    bare.events.push({ ...t.events[0] });
    await expect(bare.service.undo('bot', 'r1', 5)).rejects.toMatchObject({
      response: { errorCode: 'not_undoable' },
    });
  });

  it('leaves a locked cost setting waiting when an Editor presses Apply', async () => {
    const t = setup({
      live: true,
      costLocked: true,
      roles: [ChatbotMemberRole.EDITOR],
    });
    // An Author held it before the lock went on.
    t.events.push({
      id: 'held',
      at: new Date(),
      area: ChangeArea.SETTING,
      field: 'retrieval',
      before: { topK: 4 },
      after: { topK: 8 },
      state: ChangeState.WAITING,
    });
    const result = await t.service.applyWaiting('bot', 5);
    expect(result.notApplied).toEqual([
      { field: 'retrieval', errorCode: 'cost_locked' },
    ]);
    expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
  });

  it('discards a held setting, and Undo of a waiting change discards it too', async () => {
    const t = setup({ live: true });
    const held = await t.service.write(
      'bot',
      'answerMode',
      'documents_and_general',
      copilot,
    );
    const result = await t.service.undo('bot', held.event.id, 5);
    expect(result.event.summary).toMatch(/^Discarded: /);
    expect(t.events[0].state).toBe(ChangeState.DISCARDED);
    expect(t.events[0].undoneBy).toBe(result.event.id);
    expect(t.chatbots.update).not.toHaveBeenCalled();
  });

  it('discards a working-copy change by putting the live value back without a second History line', async () => {
    const t = setup({ live: true });
    const staged = await t.service.write('bot', 'tone', 'formal', copilot);
    await t.service.discard('bot', staged.event.id, 5);
    expect(t.workingCopy.editField).toHaveBeenLastCalledWith(
      expect.anything(),
      'tone',
      'warm',
      versionOf('formal'),
      BotDraftActor.OWNER,
      { record: false },
    );
    expect(t.draftConfig.tone).toBe('warm');
    expect(t.events[0].state).toBe(ChangeState.DISCARDED);
  });

  it('refuses to discard a change that is not waiting', async () => {
    const t = setup();
    const live = await t.service.write('bot', 'tone', 'formal', copilot);
    await expect(t.service.discard('bot', live.event.id, 5)).rejects.toThrow(
      /not waiting/,
    );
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

  describe('OX1 D6: loosening safety is Authors only; the copilot never writes the crisis reply', () => {
    const form = {
      actor: ChangeActor.PERSON,
      origin: ChangeOrigin.FORM,
      userId: 5,
      confirmed: true,
    };
    const loosen: Array<[string, unknown, Record<string, unknown>]> = [
      ['audienceAge', 'adults', { audienceAge: 'includes_minors' }],
      ['retentionDays', 180, { retentionDays: 90 }],
      [
        'alertPolicy',
        { mode: 'digest' },
        { alertPolicy: { mode: 'immediate' } },
      ],
      ['crisisResumeRule', 'after_idle', { crisisResumeRule: 'never' }],
      [
        'waitBeforeNoOneAvailableMinutes',
        30,
        { waitBeforeNoOneAvailableMinutes: 10 },
      ],
    ];

    it.each(loosen)(
      'refuses an Editor loosening %s, on the form and behind a confirmed copilot card',
      async (field, value, stored) => {
        for (const options of [form, { ...copilot, confirmed: true }]) {
          const editor = setup({ roles: [ChatbotMemberRole.EDITOR] });
          editor.chatbot.settings = { ...stored };
          await expect(
            editor.service.write('bot', field, value, options),
          ).rejects.toThrow(/Only an Author can make .* less strict/);
          expect(editor.settings.updateChatbotSettings).not.toHaveBeenCalled();
        }
      },
    );

    it.each(loosen)(
      'lets an Author loosen %s',
      async (field, value, stored) => {
        const author = setup();
        author.chatbot.settings = { ...stored };
        await author.service.write('bot', field, value, form);
        expect(author.settings.updateChatbotSettings).toHaveBeenCalled();
      },
    );

    it('lets an Editor tighten them', async () => {
      const editor = setup({ roles: [ChatbotMemberRole.EDITOR] });
      editor.chatbot.settings = { retentionDays: 90, audienceAge: 'adults' };
      await editor.service.write('bot', 'retentionDays', 30, form);
      await editor.service.write('bot', 'audienceAge', 'includes_minors', form);
      expect(editor.settings.updateChatbotSettings).toHaveBeenCalledTimes(2);
    });

    it('refuses an Editor undoing a tightening, since that loosens it', async () => {
      const editor = setup({ roles: [ChatbotMemberRole.EDITOR] });
      editor.chatbot.settings = { retentionDays: 90 };
      const tightened = await editor.service.write(
        'bot',
        'retentionDays',
        30,
        form,
      );
      await expect(
        editor.service.undo('bot', tightened.event.id, 5),
      ).rejects.toThrow(/less strict/);
    });

    it('never writes the crisis reply for the copilot, even confirmed; a person still can', async () => {
      const t = setup();
      for (const options of [
        copilot,
        { ...copilot, confirmed: true },
        { ...form, origin: ChangeOrigin.COPILOT },
      ]) {
        await expect(
          t.service.write('bot', 'crisisText', 'Call me.', options),
        ).rejects.toMatchObject({
          response: { errorCode: 'copilot_never' },
        });
      }
      await t.service.write('bot', 'crisisText', 'Please call 14416.', form);
      expect(t.changes.record).toHaveBeenCalledWith(
        expect.objectContaining({ field: 'crisisText' }),
      );
    });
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

describe('set_status on the server (OX1 D8)', () => {
  it('pauses and resumes through the screen’s switch', async () => {
    const t = setup();
    t.chatbot.status = ChatbotStatus.PAUSED;
    await t.service.setStatus('bot', ChatbotStatus.LIVE, 5);
    expect(t.chatbots.setStatus).toHaveBeenCalledWith(
      'bot',
      ChatbotStatus.LIVE,
    );
  });

  it('never makes the first go-live, even from a confirmed card', async () => {
    const t = setup();
    t.chatbot.status = ChatbotStatus.DRAFT;
    await expect(
      t.service.setStatus('bot', ChatbotStatus.LIVE, 5),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(t.chatbots.setStatus).not.toHaveBeenCalled();
  });
});
