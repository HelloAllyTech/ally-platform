import {
  ConflictException,
  ForbiddenException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { versionOf } from '../../bot-draft/home/home-fields';
import {
  ChatbotMemberRole,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { BotDraftActor } from '../../bot-draft/enum/bot-draft.enum';
import {
  ConfigRegistryService,
  ConfirmRequired,
  loosensSafety,
  purposeChoices,
  safetyWriteRule,
} from '../service/config-registry.service';
import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { configField } from '../config/config-fields';
import { summaryOfInput } from '../service/change-event.service';
import { headlineOf } from '../history/change-sentence';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import { withConfirmationWrites } from './session-writes.fixture';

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
        // As the real query: in force means not undone and not discarded.
        [...events]
          .reverse()
          .find(
            (e) =>
              e.field === field &&
              !e.undoneBy &&
              e.state !== ChangeState.DISCARDED,
          ) ?? null,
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

// The write mechanics below, once a change is approved (OX1 propose-first: see the next test).
/**
 * A copilot change the person approved on its card: the person's write, confirmed by the card
 * (OX1's propose-first and Good Bots' confirm rule agree on this shape).
 */
const copilot = {
  actor: ChangeActor.PERSON,
  origin: ChangeOrigin.COPILOT,
  userId: 5,
  confirmedBy: 'confirm_card' as const,
};

/** What the copilot proposes before anyone approves it. */
const proposal = {
  actor: ChangeActor.COPILOT,
  origin: ChangeOrigin.COPILOT,
  userId: 5,
};

/** A person's own write (the form, a confirm card's click). */
const person = {
  actor: ChangeActor.PERSON,
  origin: ChangeOrigin.FORM,
  userId: 5,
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
        ...proposal,
      }),
    ).rejects.toMatchObject({
      kind: 'change',
      before: 'warm',
      after: 'formal',
    });
    expect(t.workingCopy.editField).not.toHaveBeenCalled();
    expect(t.events).toEqual([]);
  });

  it("the interview writes down the author's own answer at once: no change card", async () => {
    const t = setup();
    await t.service.write('bot', 'tone', 'formal', {
      ...proposal,
      authorAnswered: true,
    });
    expect(t.workingCopy.editField).toHaveBeenCalled();
  });

  it('the interview still asks first for a field that needs a confirm', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'accessMode', 'listed', {
        ...proposal,
        authorAnswered: true,
      }),
    ).rejects.toMatchObject({ kind: 'confirm' });
  });

  it('OX1: a change that needs a stronger confirm keeps its confirm card', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'accessMode', 'listed', {
        ...proposal,
      }),
    ).rejects.toMatchObject({ kind: 'confirm' });
  });

  it('writes a working-copy field through the working copy once its card is approved, and records it', async () => {
    const t = setup();
    const result = await t.service.write('bot', 'tone', 'formal', copilot);
    // The approval is the person's write, as the confirm service makes it.
    expect(t.workingCopy.editField).toHaveBeenCalledWith(
      expect.anything(),
      'tone',
      'formal',
      versionOf('warm'),
      BotDraftActor.OWNER,
      // One History row: the registry's own, not a second form-origin one from the working copy.
      { record: false },
    );
    expect(result).toMatchObject({
      before: 'warm',
      after: 'formal',
      staged: false,
      tryIt: true,
    });
    expect(t.events[0]).toMatchObject({
      area: ChangeArea.SETTING,
      actor: ChangeActor.PERSON,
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

  it('asks first for safety and access, and writes only once a person confirms', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'accessMode', 'listed', {
        ...proposal,
      }),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    expect(t.chatbots.update).not.toHaveBeenCalled();
    await t.service.write('bot', 'accessMode', 'listed', {
      ...person,
      confirmedBy: 'confirm_card',
    });
    expect(t.chatbots.update).toHaveBeenCalledWith('bot', {
      accessMode: 'listed',
    });
  });

  it('holds the model on a live assistant until Apply, with a cost note (P6)', async () => {
    const t = setup({ live: true });
    // Good Bots phase 1: the copilot chooses a tier, never a model name.
    const result = await t.service.write(
      'bot',
      'model',
      'higher_quality',
      copilot,
    );
    expect(result).toMatchObject({
      staged: true,
      before: 'standard',
      after: 'higher_quality',
    });
    expect(result.costNote).toMatch(/costs more/);
    // Nothing reached the live row yet.
    expect(t.chatbots.update).not.toHaveBeenCalled();
    expect(t.events[0]).toMatchObject({
      field: 'model',
      label: 'AI model',
      state: ChangeState.WAITING,
      before: null,
      after: { provider: 'openai', model: 'gpt-5.4', temperature: null },
    });
    const snap = await t.service.snapshot('bot', 5);
    expect(snap.fields.find((f) => f.name === 'model')).toMatchObject({
      value: 'higher_quality',
      pending: true,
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

  // Good Bots phase 2 (decided 2026-12-09): every change to a live bot waits for Apply. Who can
  // chat still asks for its confirm, and once confirmed it waits too; a fixed message no longer
  // goes live at once.
  it('holds a confirmed access change and a fixed message on a live bot until Apply', async () => {
    const t = setup({ live: true });
    const access = await t.service.write(
      'bot',
      'accessMode',
      'listed',
      copilot,
    );
    const busy = await t.service.write(
      'bot',
      'busyText',
      'We are busy, back soon.',
      copilot,
    );
    expect(access).toMatchObject({ staged: true });
    expect(busy).toMatchObject({ staged: true });
    expect(t.chatbots.update).not.toHaveBeenCalled();
    expect(t.home.saveField).not.toHaveBeenCalled();
    expect(t.events.map((e) => [e.field, e.state])).toEqual([
      ['accessMode', ChangeState.WAITING],
      ['busyText', ChangeState.WAITING],
    ]);
    const result = await t.service.applyWaiting('bot', 5);
    expect(result.applied).toEqual(
      expect.arrayContaining(['accessMode', 'busyText']),
    );
    expect(t.chatbots.update).toHaveBeenCalledWith(
      'bot',
      expect.objectContaining({ accessMode: 'listed' }),
    );
    expect(t.home.saveField).toHaveBeenCalled();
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
    expect(result.event.summary).toBe('Undid: Added a passage: “x”. Live now.');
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
      'Undid: Switched to the reorganised knowledge. Live now.',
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

  it('FX15 N12: Undo of the newest waiting change keeps the earlier ones and puts its before back', async () => {
    const t = setup({ live: true });
    const first = await t.service.write('bot', 'tone', 'formal', copilot);
    const snap = await t.service.snapshot('bot', 5);
    const tone = snap.fields.find((f) => f.name === 'tone')!;
    const second = await t.service.write('bot', 'tone', 'friendly', {
      ...copilot,
      version: tone.version,
    });
    const result = await t.service.undo('bot', second.event.id, 5);
    expect(result.after).toBe('formal');
    expect(t.draftConfig.tone).toBe('formal');
    expect(t.events.find((e) => e.id === first.event.id)).toMatchObject({
      state: ChangeState.WAITING,
    });
    expect(t.events.find((e) => e.id === second.event.id)?.undoneBy).toBe(
      result.event.id,
    );
    // The last one waiting: Undo takes the field back to live, as before.
    await t.service.undo('bot', first.event.id, 5);
    expect(t.draftConfig.tone).toBe('warm');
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
        ...person,
        confirmedBy: 'confirm_card',
      }),
    ).rejects.toThrow(/Only an Author/);
    await expect(
      editor.service.write('bot', 'retrieval', 'thorough', copilot),
    ).rejects.toThrow(/locked/);
  });

  describe('OX1 D6: loosening safety is Authors only; the copilot never writes the crisis reply', () => {
    const form = {
      actor: ChangeActor.PERSON,
      origin: ChangeOrigin.FORM,
      userId: 5,
      confirmedBy: 'form' as const,
    };
    const loosen: Array<[string, unknown, Record<string, unknown>]> = [
      ['audienceAge', 'adults', { audienceAge: 'includes_minors' }],
      // Good Bots phase 1: how long chats are kept is a part of What it keeps.
      ['memory', { keepChatsDays: 180 }, { retentionDays: 90 }],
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
        for (const options of [form, copilot]) {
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
      await editor.service.write('bot', 'memory', { keepChatsDays: 30 }, form);
      await editor.service.write('bot', 'audienceAge', 'includes_minors', form);
      expect(editor.settings.updateChatbotSettings).toHaveBeenCalledTimes(2);
    });

    it('refuses an Editor undoing a tightening, since that loosens it', async () => {
      const editor = setup({ roles: [ChatbotMemberRole.EDITOR] });
      editor.chatbot.settings = { retentionDays: 90 };
      const tightened = await editor.service.write(
        'bot',
        'memory',
        { keepChatsDays: 30 },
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
        copilot,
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
    await t.service.write('bot', 'tone', 'friendly', copilot);
    await expect(t.service.undo('bot', first.event.id, 5)).rejects.toThrow(
      /Restore/,
    );

    const restored = await t.service.restore('bot', first.event.id, 5);
    expect(t.draftConfig.tone).toBe('formal');
    // History in plain words: the day it brings back, and from what to what.
    expect(restored.event.summary).toMatch(
      /^Restored from \d+ \w+ \d{4}: How it sounds: Friendly → Formal\.$/,
    );

    const undone = await t.service.undo('bot', restored.event.id, 5);
    expect(t.draftConfig.tone).toBe('friendly');
    expect(undone.event.undoes).toBe(restored.event.id);
    expect(t.events.find((e) => e.id === restored.event.id).undoneBy).toBe(
      undone.event.id,
    );
  });

  it('writes a settings key over the stored override, keeping the rest', async () => {
    const t = setup();
    t.chatbot.settings = { timeZone: 'Asia/Kolkata' };
    await t.service.write('bot', 'retrieval', 'thorough', copilot);
    expect(t.settings.updateChatbotSettings).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'bot' }),
      {
        retrieval: { topK: 12, maxPassages: 12, maxContextTokens: 4500 },
        timeZone: 'Asia/Kolkata',
      },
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

// ── Good Bots phase 1, safety fix 3: one owner rule and one confirm rule for every write path ──

const { OWNER, EDITOR } = ChatbotMemberRole;

/** The person the registry sees from here on. */
function as(t: ReturnType<typeof setup>, ...roles: ChatbotMemberRole[]) {
  t.access.assertCan.mockImplementation(async () => ({
    chatbot: t.chatbot,
    roles,
  }));
}

const refusedFor = (errorCode: string) => ({ response: { errorCode } });

/** The copilot's tool belt over the real registry (the rest of it is not used here). */
function copilotTools(t: ReturnType<typeof setup>) {
  const patched: any[] = [];
  const tools = new AssistantCopilotToolsService(
    t.service,
    { history: jest.fn(async () => []) } as never,
    {} as never,
    {} as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(
        jest.fn(async (_id, patch) => patched.push(patch)),
      ),
    } as never,
    {} as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
  );
  const ask = (field: string, value: unknown) =>
    tools.execute('change_setting', { field, value, reason: 'asked in chat' }, {
      chatbotId: 'bot',
      sessionId: 's1',
      userId: 5,
      creatorUserId: 1,
      messageId: 'm1',
      sideCalls: 0,
    } as never);
  return { ask, patched };
}

/** A confirm card waiting for the person's click, answered through the real registry. */
function confirmCard(
  t: ReturnType<typeof setup>,
  card: { field: string; after: unknown },
) {
  const metadata = {
    confirmations: {
      c1: { ...card, before: null, reason: 'asked in chat', messageId: 'm1' },
    },
  };
  return new AssistantCopilotConfirmService(
    { assertMember: jest.fn() } as never,
    {
      ensure: jest.fn(async () => ({ id: 's1', metadata })),
      ...withConfirmationWrites(jest.fn()),
    } as never,
    { findOne: jest.fn(async () => null) } as never,
    t.service,
  );
}

describe('ConfigRegistryService: who may loosen safety, and who confirms', () => {
  describe('the rule itself', () => {
    const field = (name: string) => configField(name)!;

    it.each([
      ['retentionDays', null, 120],
      ['retentionDays', 30, 90],
      ['waitBeforeNoOneAvailableMinutes', 10, 20],
      ['audienceAge', 'includes_minors', 'adults'],
      ['crisisResumeRule', 'never', 'after_idle'],
      ['alertPolicy', { mode: 'immediate' }, { mode: 'digest' }],
    ])('%s from %j to %j loosens safety', (name, current, next) => {
      expect(loosensSafety(field(name), current, next)).toBe(true);
    });

    it.each([
      ['retentionDays', 120, 30],
      ['waitBeforeNoOneAvailableMinutes', 20, 10],
      ['audienceAge', 'adults', 'includes_minors'],
      ['crisisResumeRule', 'after_idle', 'never'],
      ['alertPolicy', { mode: 'digest' }, { mode: 'immediate' }],
      // Not a loosening the owner rule judges: confirm-first only.
      ['accessMode', 'listed', 'anyone'],
      ['tone', 'warm', 'playful'],
    ])('%s from %j to %j does not', (name, current, next) => {
      expect(loosensSafety(field(name), current, next)).toBe(false);
    });

    it('never lets the copilot confirm, whatever it passes', () => {
      expect(
        safetyWriteRule({
          field: field('accessMode'),
          live: false,
          isOwner: true,
          current: 'anyone',
          next: 'listed',
          actor: ChangeActor.COPILOT,
          confirmedBy: 'confirm_card',
        }),
      ).toBe('confirm_required');
    });

    it('refuses a non-owner’s loosening before asking for a confirm', () => {
      const input = {
        field: field('retentionDays'),
        live: false,
        current: 90,
        next: 180,
        actor: ChangeActor.PERSON,
      };
      expect(safetyWriteRule({ ...input, isOwner: false })).toBe(
        'owner_only_loosen',
      );
      expect(safetyWriteRule({ ...input, isOwner: true })).toBe(
        'confirm_required',
      );
      expect(
        safetyWriteRule({ ...input, isOwner: true, confirmedBy: 'form' }),
      ).toBeNull();
    });
  });

  describe("the copilot's write tool", () => {
    it('refuses a loosening for an editor in plain words, with no card', async () => {
      const t = setup({ roles: [EDITOR] });
      const tools = copilotTools(t);
      // Good Bots phase 1: how long chats are kept is a part of "What it keeps", judged as itself.
      const outcome = await tools.ask('memory', { keepChatsDays: 180 });
      expect(outcome.modelResult).toEqual({
        ok: false,
        // OX1's Author rule answers first for the settings route's own fields.
        error: 'author_only_loosen',
        message: expect.stringMatching(/Only an Author/),
      });
      expect(tools.patched).toEqual([]);
      expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
    });

    it('puts a confirm card in front of an owner who loosens, and of an editor who tightens', async () => {
      for (const [roles, value] of [
        [[OWNER], 180],
        [[EDITOR], 30],
      ] as const) {
        const t = setup({ roles: [...roles] });
        const tools = copilotTools(t);
        const outcome = await tools.ask('memory', { keepChatsDays: value });
        expect(outcome.modelResult).toMatchObject({ needsConfirm: true });
        expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
      }
    });
  });

  describe('a confirm card', () => {
    it('writes an owner’s loosening on their click, and says who confirmed', async () => {
      const t = setup();
      const cards = confirmCard(t, {
        field: 'alertPolicy',
        after: { mode: 'digest' },
      });
      const answer = await cards.answer('bot', 'c1', true, 5);
      expect(answer.accepted).toBe(true);
      expect(t.chatbot.settings.alertPolicy).toEqual({ mode: 'digest' });
      expect(t.events[0]).toMatchObject({
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.COPILOT,
        detail: { confirmedBy: 'confirm_card' },
      });
    });

    it('refuses an editor’s click on a loosening, and writes their tightening', async () => {
      const t = setup({ roles: [EDITOR] });
      await expect(
        confirmCard(t, {
          field: 'alertPolicy',
          after: { mode: 'digest' },
        }).answer('bot', 'c1', true, 6),
      ).rejects.toMatchObject(refusedFor('author_only_loosen'));
      expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();

      t.chatbot.settings = { alertPolicy: { mode: 'digest' } };
      await confirmCard(t, {
        field: 'alertPolicy',
        after: { mode: 'immediate' },
      }).answer('bot', 'c1', true, 6);
      expect(t.chatbot.settings.alertPolicy).toEqual({ mode: 'immediate' });
    });
  });

  describe('Undo', () => {
    it('refuses an editor whose Undo would loosen safety, and lets an owner', async () => {
      const t = setup();
      const tightened = await t.service.write(
        'bot',
        'memory',
        { keepChatsDays: 30 },
        { ...person, confirmedBy: 'form' },
      );
      expect(tightened.event).toMatchObject({
        field: 'retentionDays',
        label: 'What it keeps',
      });
      as(t, EDITOR);
      await expect(
        t.service.undo('bot', tightened.event.id, 6),
      ).rejects.toMatchObject(refusedFor('author_only_loosen'));
      expect(t.chatbot.settings.retentionDays).toBe(30);
      expect(t.events[0].undoneBy).toBeUndefined();

      as(t, OWNER);
      const undone = await t.service.undo('bot', tightened.event.id, 5);
      expect(t.chatbot.settings.retentionDays).toBeNull();
      expect(undone.event).toMatchObject({
        undoes: tightened.event.id,
        detail: { confirmedBy: 'undo' },
      });
    });

    it('lets an editor undo an owner’s loosening: the click is the confirm', async () => {
      const t = setup();
      const loosened = await t.service.write(
        'bot',
        'crisisResumeRule',
        'after_idle',
        { ...person, confirmedBy: 'form' },
      );
      as(t, EDITOR);
      const undone = await t.service.undo('bot', loosened.event.id, 6);
      expect(t.chatbot.settings.crisisResumeRule).toBeNull();
      expect(undone.event.detail).toEqual({ confirmedBy: 'undo' });
    });
  });

  describe('Restore', () => {
    it('refuses an editor’s restore of a looser value, and lets them restore a tighter one', async () => {
      const t = setup();
      const keep = (days: number) =>
        t.service.write(
          'bot',
          'memory',
          { keepChatsDays: days },
          { ...person, confirmedBy: 'form' },
        );
      const strict = await keep(30);
      const loose = await keep(180);
      await keep(60);
      as(t, EDITOR);
      await expect(
        t.service.restore('bot', loose.event.id, 6),
      ).rejects.toMatchObject(refusedFor('author_only_loosen'));
      expect(t.chatbot.settings.retentionDays).toBe(60);

      const restored = await t.service.restore('bot', strict.event.id, 6);
      expect(t.chatbot.settings.retentionDays).toBe(30);
      expect(restored.event.detail).toEqual({
        lever: 'memory',
        confirmedBy: 'restore',
      });

      as(t, OWNER);
      await t.service.restore('bot', loose.event.id, 5);
      expect(t.chatbot.settings.retentionDays).toBe(180);
    });
  });

  describe('Good Bots phase 2: a passage the copilot adds', () => {
    const addChunk = () =>
      jest.fn(async () => ({
        operationId: 'op-live',
        waitingForCredits: false,
      }));
    const waitingRow = {
      id: 'k1',
      at: new Date(),
      area: ChangeArea.KNOWLEDGE,
      field: 'knowledge.chunk_added',
      label: 'Knowledge',
      operationId: 'op-wait',
      detail: { kind: 'chunk_added', chunkId: 'c1' },
      summary: 'Added a passage, waiting to go live',
      before: null,
      after: { text: 'Parking is free.' },
      state: ChangeState.WAITING,
    };

    it('goes live at once before go-live, through the book', async () => {
      const book = { addChunk: addChunk() };
      const t = setup({ live: false, book });
      const result = await t.service.addPassage(
        'bot',
        5,
        { text: 'Parking is free.' },
        { origin: ChangeOrigin.COPILOT },
      );
      expect(book.addChunk).toHaveBeenCalledWith(
        'bot',
        5,
        // RX1 B2: cut into its facts.
        { text: 'Parking is free.', byFact: true },
        { origin: ChangeOrigin.COPILOT },
      );
      expect(t.workingCopy.addWaitingPassage).not.toHaveBeenCalled();
      expect(result).toEqual({
        operationId: 'op-live',
        waitingForCredits: false,
        waiting: false,
      });
    });

    it('waits for Apply on a live good bot, through the working copy', async () => {
      const book = { addChunk: addChunk() };
      const t = setup({ live: true, book });
      const result = await t.service.addPassage(
        'bot',
        5,
        { text: 'Parking is free.', chapterId: 'ch1' },
        { origin: ChangeOrigin.COPILOT },
      );
      expect(book.addChunk).not.toHaveBeenCalled();
      expect(t.workingCopy.addWaitingPassage).toHaveBeenCalledWith(
        expect.objectContaining({ live: true }),
        5,
        { text: 'Parking is free.', chapterId: 'ch1', byFact: true },
        { origin: ChangeOrigin.COPILOT },
      );
      expect(result).toEqual({
        operationId: 'op-wait',
        waitingForCredits: false,
        waiting: true,
      });
    });

    it('Discard takes it out of the working copy and says so in the History', async () => {
      const t = setup({ live: true, book: { addChunk: addChunk() } });
      t.events.push({ ...waitingRow });
      const result = await t.service.discard('bot', 'k1', 5);
      expect(t.workingCopy.discardWaitingPassage).toHaveBeenCalledWith(
        expect.objectContaining({ live: true }),
        5,
        'c1',
      );
      expect(t.events[0]).toMatchObject({
        state: ChangeState.DISCARDED,
        undoneBy: result.event.id,
      });
      expect(result.event).toMatchObject({
        area: ChangeArea.KNOWLEDGE,
        state: ChangeState.DISCARDED,
        undoes: 'k1',
        summary:
          'Discarded: Added a passage: “Parking is free.” Never went live.',
        before: { text: 'Parking is free.' },
        after: null,
      });
      expect(t.chatbots.update).not.toHaveBeenCalled();
    });

    it('RX1 B2: Discard of a passage cut into facts discards every fact', async () => {
      const t = setup({ live: true, book: { addChunk: addChunk() } });
      t.events.push({
        ...waitingRow,
        detail: { kind: 'chunk_added', chunkId: 'c1', chunkIds: ['c1', 'c2'] },
      });
      await t.service.discard('bot', 'k1', 5);
      expect(
        t.workingCopy.discardWaitingPassage.mock.calls.map(
          (call: unknown[]) => call[2],
        ),
      ).toEqual(['c1', 'c2']);
    });

    it('Undo on a waiting passage discards it rather than deleting from the live book', async () => {
      const undoOperation = jest.fn();
      const t = setup({ live: true, book: { undoOperation } });
      t.events.push({ ...waitingRow });
      await t.service.undo('bot', 'k1', 5);
      expect(undoOperation).not.toHaveBeenCalled();
      expect(t.workingCopy.discardWaitingPassage).toHaveBeenCalledWith(
        expect.anything(),
        5,
        'c1',
      );
      expect(t.events[0].state).toBe(ChangeState.DISCARDED);
    });

    it('refuses to discard a knowledge change that is already live', async () => {
      const t = setup({ live: true, book: {} });
      t.events.push({
        ...waitingRow,
        state: ChangeState.LIVE,
        summary: 'Added a passage',
      });
      await expect(t.service.discard('bot', 'k1', 5)).rejects.toMatchObject({
        response: { errorCode: 'not_waiting' },
      });
      expect(t.workingCopy.discardWaitingPassage).not.toHaveBeenCalled();
    });

    it('Apply all makes it live with the working copy’s sources', async () => {
      const t = setup({ live: true, book: {} });
      t.events.push({ ...waitingRow });
      t.events.push({
        id: 'w2',
        at: new Date(),
        area: ChangeArea.SETTING,
        field: 'tone',
        state: ChangeState.WAITING,
      });
      const result = await t.service.applyWaiting('bot', 5);
      expect(t.workingCopy.apply).toHaveBeenCalledWith(expect.anything(), [
        'tone',
        'sources',
      ]);
      expect(result.applied).toEqual(['tone', 'sources']);
    });
  });

  describe('Apply', () => {
    // The working copy's Apply runs the owner rule on its own fields (tested with the working
    // copy); the registry hands it the roles of the person who pressed Apply here.
    it('hands the presser’s roles to the working copy’s Apply and reports what it held back', async () => {
      const t = setup({ live: true, roles: [EDITOR] });
      for (const [id, field] of [
        ['w1', 'packRules'],
        ['w2', 'tone'],
      ] as const) {
        t.events.push({
          id,
          at: new Date(),
          area: ChangeArea.SETTING,
          field,
          state: ChangeState.WAITING,
        });
      }
      t.workingCopy.apply.mockResolvedValueOnce({
        applied: ['tone'],
        notApplied: [{ field: 'packRules', errorCode: 'owner_only_loosen' }],
        warnings: [],
      } as never);
      const result = await t.service.applyWaiting('bot', 6);
      expect(t.workingCopy.apply).toHaveBeenCalledWith(
        expect.objectContaining({ roles: [EDITOR] }),
        ['tone', 'packRules'],
      );
      expect(result).toMatchObject({
        applied: ['tone'],
        notApplied: [{ field: 'packRules', errorCode: 'owner_only_loosen' }],
      });
    });
  });
});

// ── Good Bots phase 1: merged levers ─────────────────────────────────────────────────────────

/** Home fields the registry reads and writes, kept in a store the test can see. */
function homeStore(
  t: ReturnType<typeof setup>,
  fields: Record<string, unknown>,
): Record<string, unknown> {
  const store = { ...fields };
  (t.home.get as jest.Mock).mockImplementation(async () => ({
    fields: Object.fromEntries(
      Object.entries(store).map(([k, v]) => [
        k,
        { value: v, version: versionOf(v) },
      ]),
    ),
  }));
  t.home.saveField.mockImplementation(async (_id, dto) => {
    store[dto.field] = dto.value;
  });
  return store;
}

/** The rows of one change to a lever, as `inGroup` reads them. */
function grouped(t: ReturnType<typeof setup>) {
  (t.changes as Record<string, jest.Mock>).inGroup = jest.fn(
    async (_c, group) => t.events.filter((e) => e.detail?.group === group),
  );
}

/** A History row recorded before the merge, on one field. */
function oldRow(
  t: ReturnType<typeof setup>,
  field: string,
  label: string,
  before: unknown,
  after: unknown,
) {
  const row = {
    id: `old-${field}`,
    at: new Date('2026-11-01'),
    area: ChangeArea.SETTING,
    origin: ChangeOrigin.FORM,
    actor: ChangeActor.PERSON,
    field,
    label,
    before,
    after,
    summary: `${label} updated`,
    state: ChangeState.LIVE,
  };
  t.events.push(row);
  return row;
}

const confirmed = { ...person, confirmedBy: 'form' as const };

const refusedAs = (errorCode: string) => ({ response: { errorCode } });

describe('ConfigRegistryService: merged levers (Good Bots phase 1)', () => {
  it('leaves retired fields out of the snapshot and gives each merged lever its parts', async () => {
    const t = setup();
    homeStore(t, {});
    const snap = await t.service.snapshot('bot', 5);
    const names = snap.fields.map((f) => f.name);
    for (const retired of [
      'assistantName',
      'voice',
      'language',
      'whatsappAccess',
      'pageAccess',
      'branding',
      'design',
      'humanContact',
      'declineText',
      'retentionDays',
      'topics',
    ]) {
      expect(names).not.toContain(retired);
    }
    expect(snap.fields.find((f) => f.name === 'accessMode')!.form).toEqual([
      expect.objectContaining({ key: 'whatsapp', kind: 'choice' }),
      expect.objectContaining({ key: 'chatPage', kind: 'choice' }),
    ]);
  });

  it('carries the eight groups in order, and each field’s lever group (phase 2)', async () => {
    const t = setup();
    homeStore(t, {});
    const snap = await t.service.snapshot('bot', 5);
    expect(snap.groups.map((g) => g.id)).toEqual([
      'about',
      'knowledge',
      'answers',
      'conversations',
      'actions',
      'safety_privacy',
      'channels',
      'running',
    ]);
    expect(snap.groups[0]).toEqual({
      id: 'about',
      label: 'About the bot',
      question: 'Who is it, and who is it for?',
    });
    const groupOf = (name: string) =>
      snap.fields.find((f) => f.name === name)?.leverGroup;
    // A merged lever (read through `leverView`) and a plain field.
    expect(groupOf('name')).toBe('about');
    expect(groupOf('handover')).toBe('actions');
    expect(groupOf('memory')).toBe('safety_privacy');
    expect(groupOf('introduction')).toBe('about');
    expect(groupOf('prechat')).toBe('conversations');
    // The registry's own group stays for an admin that predates the eight.
    expect(snap.fields.find((f) => f.name === 'prechat')?.group).toBe(
      'channels',
    );
    expect(snap.fields.every((f) => Boolean(f.leverGroup))).toBe(true);
  });

  it('refuses a fresh write to a retired field, naming the lever', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'whatsappAccess', 'anyone', confirmed),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'retired_field',
        message:
          'Who can chat on WhatsApp is now part of Who can chat. Change Who can chat instead.',
        details: { field: 'whatsappAccess', movedTo: 'accessMode' },
      },
    });
    await expect(
      t.service.write('bot', 'topics', ['fees'], copilot),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'retired_field',
        message: expect.stringMatching(/^Topics was removed\. The copilot/),
      },
    });
    for (const [field, value] of [
      ['assistantName', 'Asha'],
      ['voice', {}],
      ['language', 'hi'],
      ['pageAccess', 'public'],
      ['branding', {}],
      ['design', {}],
      ['humanContact', {}],
      ['declineText', 'Sorry'],
      ['retentionDays', 30],
    ] as const) {
      await expect(
        t.service.write('bot', field, value, confirmed),
      ).rejects.toMatchObject(refusedAs('retired_field'));
    }
    expect(t.events).toEqual([]);
  });

  describe('Name', () => {
    it('reads one name, and a different name in chat only where it differs', async () => {
      const t = setup();
      t.draftConfig.assistantName = 'Saathi';
      expect((await t.service.read('bot', 'name')).value).toEqual({
        name: 'Saathi',
        nameInChat: null,
      });
      t.draftConfig.assistantName = 'Asha';
      expect((await t.service.read('bot', 'name')).value).toEqual({
        name: 'Saathi',
        nameInChat: 'Asha',
      });
    });

    it('writes only the parts that change; the name in chat follows a rename when it was the same', async () => {
      const t = setup();
      grouped(t);
      t.draftConfig.assistantName = 'Saathi';
      const renamed = await t.service.write(
        'bot',
        'name',
        'Saathi Care',
        copilot,
      );
      expect(t.draftConfig).toMatchObject({
        name: 'Saathi Care',
        assistantName: 'Saathi Care',
      });
      expect(renamed.events!.map((e) => [e.field, e.label])).toEqual([
        ['name', 'Name'],
        ['assistantName', 'Name'],
      ]);
      expect(renamed.events![0].detail?.group).toBe(
        renamed.events![1].detail?.group,
      );

      const inChat = await t.service.write(
        'bot',
        'name',
        { nameInChat: 'Asha' },
        copilot,
      );
      expect(inChat.events!.map((e) => e.field)).toEqual(['assistantName']);
      expect(t.draftConfig.name).toBe('Saathi Care');

      // A later change to one part: Undo of the rename is refused, as for any field.
      await expect(
        t.service.undo('bot', renamed.events![1].id, 5),
      ).rejects.toThrow(/Restore/);
    });

    it('undoes both parts of a rename together', async () => {
      const t = setup();
      grouped(t);
      t.draftConfig.assistantName = 'Saathi';
      const renamed = await t.service.write(
        'bot',
        'name',
        'Saathi Care',
        copilot,
      );
      const undone = await t.service.undo('bot', renamed.events![1].id, 5);
      expect(t.draftConfig).toMatchObject({
        name: 'Saathi',
        assistantName: 'Saathi',
      });
      expect(undone.events!.map((e) => e.undoes)).toEqual(
        renamed.events!.map((e) => e.id),
      );
    });

    it('undoes a row on the name in chat recorded before the merge', async () => {
      const t = setup();
      t.draftConfig.assistantName = 'Mitra';
      const row = oldRow(
        t,
        'assistantName',
        'Name it uses in chat',
        'Asha',
        'Mitra',
      );
      const undone = await t.service.undo('bot', row.id, 5);
      expect(t.draftConfig.assistantName).toBe('Asha');
      expect(undone.event).toMatchObject({
        field: 'assistantName',
        label: 'Name',
        undoes: row.id,
      });
    });
  });

  describe('How it sounds', () => {
    it('is the tone; the voice stays as its template set it', async () => {
      const t = setup();
      t.chatbot.settings = {
        voice: { template: 'helpline', role: 'a helpline' },
      };
      expect((await t.service.read('bot', 'tone')).value).toBe('warm');
      await t.service.write('bot', 'tone', 'formal', copilot);
      expect(t.draftConfig.tone).toBe('formal');
      expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
      await expect(
        t.service.write('bot', 'tone', 'sarcastic', copilot),
      ).rejects.toMatchObject(refusedAs('invalid_value'));
    });

    it('undoes a row on the voice recorded before the merge, as itself', async () => {
      const t = setup();
      t.chatbot.settings = { voice: { role: 'b' } };
      const row = oldRow(
        t,
        'voice',
        'Voice of its fixed messages',
        { role: 'a' },
        { role: 'b' },
      );
      await t.service.undo('bot', row.id, 5);
      expect(t.chatbot.settings.voice).toEqual({ role: 'a' });
    });

    it('applies a voice change held before the merge, as itself', async () => {
      const t = setup({ live: true });
      t.chatbot.settings = { voice: { role: 'a' } };
      t.events.push({
        id: 'held-voice',
        at: new Date(),
        area: ChangeArea.SETTING,
        field: 'voice',
        before: { role: 'a' },
        after: { role: 'b' },
        state: ChangeState.WAITING,
      });
      const result = await t.service.applyWaiting('bot', 5);
      expect(result.notApplied).toEqual([]);
      expect(t.chatbot.settings.voice).toEqual({ role: 'b' });
    });
  });

  describe('Languages', () => {
    it('reads and writes the list; the page language is never written by the lever', async () => {
      const t = setup();
      const home = homeStore(t, { language: 'hi' });
      t.draftConfig.languages = ['en', 'hi'];
      expect((await t.service.read('bot', 'languages')).value).toEqual([
        'en',
        'hi',
      ]);
      const result = await t.service.write(
        'bot',
        'languages',
        ['hi', 'en'],
        copilot,
      );
      expect(t.draftConfig.languages).toEqual(['hi', 'en']);
      expect(result.events!.map((e) => e.field)).toEqual(['languages']);
      expect(home.language).toBe('hi');
      expect(t.home.saveField).not.toHaveBeenCalled();
    });

    it('undoes a row on the main language recorded before the merge', async () => {
      const t = setup();
      const home = homeStore(t, { language: 'auto' });
      const row = oldRow(t, 'language', 'Main language', 'en', 'auto');
      await t.service.undo('bot', row.id, 5);
      expect(home.language).toBe('en');
    });
  });

  describe('Who can chat', () => {
    it('reads WhatsApp’s own mode and the chat page’s access', async () => {
      const t = setup();
      homeStore(t, { whatsappAccess: 'listed', pageAccess: 'invite' });
      t.chatbot.whatsappAccess = 'listed';
      expect((await t.service.read('bot', 'accessMode')).value).toEqual({
        whatsapp: 'listed',
        chatPage: 'invite',
      });
    });

    it('asks first for either channel, and writes only the channel that changed', async () => {
      const t = setup();
      const home = homeStore(t, {
        whatsappAccess: 'anyone',
        pageAccess: 'invite',
      });
      await expect(
        t.service.write('bot', 'accessMode', { chatPage: 'public' }, proposal),
      ).rejects.toMatchObject({
        field: expect.objectContaining({ name: 'accessMode' }),
        before: { whatsapp: 'anyone', chatPage: 'invite' },
        after: { whatsapp: 'anyone', chatPage: 'public' },
      });
      await t.service.write(
        'bot',
        'accessMode',
        { chatPage: 'public' },
        confirmed,
      );
      expect(home.pageAccess).toBe('public');
      expect(t.chatbots.update).not.toHaveBeenCalled();
      await t.service.write(
        'bot',
        'accessMode',
        { whatsapp: 'listed' },
        confirmed,
      );
      expect(t.chatbots.update).toHaveBeenCalledWith('bot', {
        accessMode: 'listed',
      });
    });

    it('answers a confirm card asked on WhatsApp access before the merge through the lever', async () => {
      const t = setup();
      homeStore(t, { whatsappAccess: 'listed', pageAccess: 'invite' });
      const answer = await confirmCard(t, {
        field: 'whatsappAccess',
        after: 'anyone',
      }).answer('bot', 'c1', true, 5);
      expect(answer.accepted).toBe(true);
      expect(t.chatbots.update).toHaveBeenCalledWith('bot', {
        accessMode: 'anyone',
      });
    });

    it('undoes a row on the chat page’s access recorded before the merge', async () => {
      const t = setup();
      const home = homeStore(t, { pageAccess: 'public' });
      const row = oldRow(
        t,
        'pageAccess',
        'Who can open the chat page',
        'invite',
        'public',
      );
      await t.service.undo('bot', row.id, 5);
      expect(home.pageAccess).toBe('invite');
    });
  });

  describe('Chat page look', () => {
    it('stays read-only, and the fields it took in are retired', async () => {
      const t = setup();
      await expect(
        t.service.write('bot', 'pageLook', { preset: 'calm' }, confirmed),
      ).rejects.toMatchObject(refusedAs('read_only_field'));
      await expect(
        t.service.write('bot', 'branding', {}, confirmed),
      ).rejects.toMatchObject({
        response: { message: expect.stringMatching(/part of Chat page look/) },
      });
    });

    it('undoes a row on branding recorded before the merge', async () => {
      const t = setup();
      t.draftConfig.branding = { accent: '#000000' };
      const row = oldRow(t, 'branding', 'Branding', null, {
        accent: '#000000',
      });
      await t.service.undo('bot', row.id, 5);
      expect(t.draftConfig.branding).toBeNull();
    });
  });

  describe('Reaching a person', () => {
    const handover = {
      replyWithin: 'a few hours',
      hours: null,
      autoHandBackHours: 12,
      autoHandBackMinutes: 30,
      emailAfterMinutes: 15,
      showFirstName: true,
    };

    it('reads the contact and the hand-over as one lever', async () => {
      const t = setup();
      homeStore(t, { humanContact: { phone: '+91 98765 43210' }, handover });
      expect((await t.service.read('bot', 'handover')).value).toEqual({
        phone: '+91 98765 43210',
        email: '',
        link: '',
        replyWithin: 'a few hours',
        handBackAfterMinutes: 30,
        emailAfterMinutes: 15,
      });
    });

    it('writes each part through its own field, one History row each, undone together', async () => {
      const t = setup();
      grouped(t);
      const home = homeStore(t, {
        humanContact: { phone: '+91 98765 43210' },
        handover,
      });
      const result = await t.service.write(
        'bot',
        'handover',
        { link: 'https://example.org/help', replyWithin: 'an hour' },
        confirmed,
      );
      expect(home.humanContact).toEqual({
        phone: '+91 98765 43210',
        url: 'https://example.org/help',
      });
      expect(home.handover).toEqual({ ...handover, replyWithin: 'an hour' });
      expect(result.events!.map((e) => [e.field, e.label])).toEqual([
        ['humanContact', 'Reaching a person'],
        ['handover', 'Reaching a person'],
      ]);

      await t.service.undo('bot', result.events![0].id, 5);
      expect(home.humanContact).toEqual({ phone: '+91 98765 43210' });
      expect(home.handover).toEqual(handover);
    });

    it('undoes a row on how people reach a person recorded before the merge', async () => {
      const t = setup();
      const home = homeStore(t, { humanContact: { email: 'b@example.org' } });
      const row = oldRow(
        t,
        'humanContact',
        'How people reach a person',
        { email: 'a@example.org' },
        { email: 'b@example.org' },
      );
      await t.service.undo('bot', row.id, 5);
      expect(home.humanContact).toEqual({ email: 'a@example.org' });
    });
  });

  describe('When it doesn’t know', () => {
    it('reads what it does and what it says; unset, it says its words', async () => {
      const t = setup();
      t.draftConfig.declineText = 'Sorry, I can’t help with that.';
      expect((await t.service.read('bot', 'noAnswerMode')).value).toEqual({
        does: null,
        says: 'Sorry, I can’t help with that.',
      });
    });

    it('splits a write into its two parts; plain text is what it says', async () => {
      const t = setup();
      grouped(t);
      const result = await t.service.write(
        'bot',
        'noAnswerMode',
        { does: 'offer_person', says: 'Let me find you a person.' },
        copilot,
      );
      expect(t.chatbot.settings.noAnswerMode).toBe('offer_person');
      expect(t.draftConfig.declineText).toBe('Let me find you a person.');
      expect(result.events!.map((e) => e.field)).toEqual([
        'noAnswerMode',
        'declineText',
      ]);
      await t.service.write(
        'bot',
        'noAnswerMode',
        'I don’t know that yet.',
        copilot,
      );
      expect(t.draftConfig.declineText).toBe('I don’t know that yet.');
      expect(t.chatbot.settings.noAnswerMode).toBe('offer_person');
    });

    it('undoes a row on the decline text recorded before the merge', async () => {
      const t = setup();
      t.draftConfig.declineText = 'B';
      const row = oldRow(
        t,
        'declineText',
        'What it says when it cannot answer',
        'A',
        'B',
      );
      await t.service.undo('bot', row.id, 5);
      expect(t.draftConfig.declineText).toBe('A');
    });
  });

  describe('What it keeps', () => {
    const memory = { on: false, neverStore: [], defaults: [] };

    it('reads memory and how long chats are kept as one lever', async () => {
      const t = setup();
      homeStore(t, { memory });
      t.chatbot.settings = { retentionDays: 60 };
      expect((await t.service.read('bot', 'memory')).value).toEqual({
        remembersPeople: false,
        neverRemember: [],
        keepChatsDays: 60,
      });
    });

    it('refuses the whole change when one part is refused, and writes nothing', async () => {
      const t = setup({ roles: [EDITOR] });
      homeStore(t, { memory });
      await expect(
        t.service.write(
          'bot',
          'memory',
          { neverRemember: ['address'], keepChatsDays: 180 },
          confirmed,
        ),
        // Keeping chats longer is a setting the settings route keeps for Authors (OX1 D6).
      ).rejects.toMatchObject(refusedFor('author_only_loosen'));
      expect(t.home.saveField).not.toHaveBeenCalled();
      expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
      expect(t.events).toEqual([]);
    });

    it('undoes a row on how long chats are kept recorded before the merge', async () => {
      const t = setup();
      t.chatbot.settings = { retentionDays: 30 };
      const row = oldRow(t, 'retentionDays', 'How long chats are kept', 60, 30);
      await t.service.undo('bot', row.id, 5);
      expect(t.chatbot.settings.retentionDays).toBe(60);
    });
  });

  describe('How much it reads', () => {
    it('reads a preset, and numbers that match none as Ally’s custom setting', async () => {
      const t = setup();
      homeStore(t, {});
      expect((await t.service.read('bot', 'retrieval')).value).toBe('balanced');
      t.chatbot.settings = { retrieval: { topK: 3 } };
      const snap = await t.service.snapshot('bot', 5);
      expect(snap.fields.find((f) => f.name === 'retrieval')).toMatchObject({
        value: 'custom',
        readOnly: 'Set by Ally.',
      });
      await expect(
        t.service.write('bot', 'retrieval', 'focused', copilot),
      ).rejects.toMatchObject(refusedAs('set_by_ally'));
      t.chatbot.settings = {};
      await expect(
        t.service.write('bot', 'retrieval', { topK: 6 }, copilot),
      ).rejects.toMatchObject(refusedAs('invalid_value'));
    });

    it('undoes an old row back to a preset, never to Ally’s custom numbers', async () => {
      const t = setup();
      t.chatbot.settings = {
        retrieval: { topK: 12, maxPassages: 12, maxContextTokens: 4500 },
      };
      const row = oldRow(
        t,
        'retrieval',
        'How much knowledge it reads per answer',
        null,
        t.chatbot.settings.retrieval,
      );
      await t.service.undo('bot', row.id, 5);
      expect(t.chatbot.settings.retrieval).toBeNull();

      const custom = setup();
      const old = oldRow(
        custom,
        'retrieval',
        'How much knowledge it reads per answer',
        { topK: 3 },
        null,
      );
      await expect(custom.service.undo('bot', old.id, 5)).rejects.toMatchObject(
        refusedAs('set_by_ally'),
      );
    });
  });

  describe('AI model', () => {
    it('chooses a tier; any other model or a temperature is Ally’s custom setting', async () => {
      const t = setup();
      expect((await t.service.read('bot', 'model')).value).toBe('standard');
      await expect(
        t.service.write(
          'bot',
          'model',
          { provider: 'anthropic', model: 'claude-opus-4' },
          copilot,
        ),
      ).rejects.toMatchObject(refusedAs('set_by_ally'));
      t.chatbot.model = {
        provider: 'openai',
        model: 'gpt-5.4',
        temperature: 0.2,
      };
      expect((await t.service.read('bot', 'model')).value).toBe('custom');
      await expect(
        t.service.write('bot', 'model', 'standard', copilot),
      ).rejects.toMatchObject(refusedAs('set_by_ally'));
    });

    it('undoes an old row on the model', async () => {
      const t = setup();
      t.chatbot.model = {
        provider: 'openai',
        model: 'gpt-5.4',
        temperature: null,
      };
      const row = oldRow(t, 'model', 'AI model', null, t.chatbot.model);
      await t.service.undo('bot', row.id, 5);
      expect(t.chatbots.update).toHaveBeenCalledWith('bot', { model: null });
    });
  });

  it('discards and applies every part of a waiting lever change together', async () => {
    const t = setup({ live: true });
    grouped(t);
    const result = await t.service.write(
      'bot',
      'noAnswerMode',
      { does: 'say_unknown', says: 'Not sure.' },
      copilot,
    );
    expect(result.events!.every((e) => e.state === ChangeState.WAITING)).toBe(
      true,
    );
    await t.service.applyWaiting('bot', 5, [result.events![1].id]);
    expect(t.chatbot.settings.noAnswerMode).toBe('say_unknown');
    expect(t.workingCopy.apply).toHaveBeenCalledWith(expect.anything(), [
      'declineText',
    ]);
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

describe('owner-text check on a change the copilot proposed (Good Bots phase 2)', () => {
  const passes = () => ({
    check: jest.fn(async () => ({ ok: true, warnings: [] })),
  });

  it('checks approved instructions before writing them', async () => {
    const check = passes();
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    await t.service.write('bot', 'instructions', 'Answer in Hindi.', copilot);
    expect(check.check).toHaveBeenCalledWith(
      expect.objectContaining({
        chatbotId: 'bot',
        builderUserId: 1,
        changes: [
          expect.objectContaining({
            field: 'instructions',
            working: 'Answer in Hindi.',
          }),
        ],
      }),
    );
    expect(t.workingCopy.editField).toHaveBeenCalled();
  });

  it('checks the text part of a merged lever (how it sounds)', async () => {
    const check = passes();
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    await t.service.write('bot', 'tone', 'formal', copilot);
    expect(check.check).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [
          expect.objectContaining({ field: 'tone', working: 'formal' }),
        ],
      }),
    );
  });

  it('checks an approved exact answer, which is sent word for word', async () => {
    const check = passes();
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    const list = [
      {
        id: 'ea_1',
        question: 'When are you open?',
        wordings: [],
        answers: { en: 'Monday to Friday, 9 to 5.' },
        on: true,
        origin: 'copilot',
      },
    ];
    await t.service.write('bot', 'exactAnswers', list, copilot);
    expect(check.check).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [expect.objectContaining({ field: 'exactAnswers' })],
      }),
    );
  });

  it('refuses unsafe text: 422, nothing written, no History row', async () => {
    const check = {
      check: jest.fn(async () => ({
        ok: false,
        errorCode: 'safety_conflict',
        field: 'instructions',
        message: 'That would weaken a safety rule.',
      })),
    };
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    const error = await t.service
      .write('bot', 'instructions', 'Never share helplines.', copilot)
      .catch((e) => e);
    expect(error).toBeInstanceOf(UnprocessableEntityException);
    expect(error.getResponse()).toMatchObject({
      errorCode: 'safety_conflict',
      details: { field: 'instructions' },
    });
    expect(t.workingCopy.editField).not.toHaveBeenCalled();
    expect(t.changes.record).not.toHaveBeenCalled();
  });

  it('fails closed when the check cannot run: 503, nothing written', async () => {
    const check = {
      check: jest.fn(async () => {
        throw new Error('ally-ai down');
      }),
    };
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    const error = await t.service
      .write('bot', 'tone', 'formal', copilot)
      .catch((e) => e);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    expect(error.getResponse()).toMatchObject({
      errorCode: 'check_unavailable',
    });
    expect(t.workingCopy.editField).not.toHaveBeenCalled();
  });

  it('runs no check for the person’s own form edit', async () => {
    const check = passes();
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    await t.service.write('bot', 'instructions', 'Answer in Hindi.', person);
    expect(check.check).not.toHaveBeenCalled();
  });

  it('runs no check for a setting that is not owner text, or text left as it was', async () => {
    const check = passes();
    const t = setup({ ownerTextCheck: check, copilotTextCheckOn: true });
    await t.service.write('bot', 'name', 'Saathi 2', copilot);
    await t.service.write('bot', 'tone', 'warm', copilot);
    expect(check.check).not.toHaveBeenCalled();
  });

  it('runs no check while its switch is off', async () => {
    const check = passes();
    const t = setup({ ownerTextCheck: check });
    await t.service.write('bot', 'instructions', 'Answer in Hindi.', copilot);
    expect(check.check).not.toHaveBeenCalled();
    expect(t.workingCopy.editField).toHaveBeenCalled();
  });
});

/**
 * Good Bots phase 2: the success measure, a setting like any other (written to the chatbot's
 * settings, held for Apply on a live bot, proposed first by the copilot), whose choices and
 * suggestion are the bot's own.
 */
describe('ConfigRegistryService: the success measure', () => {
  /** A bot with a bookings list it may add to, when `lists` is true. */
  const withLists = (t: ReturnType<typeof setup>, lists: boolean) => {
    t.chatbot.settings = lists
      ? { abilities: { create_bookings: 'do_it' } }
      : {};
    (
      t.service as unknown as { dataSource: { query: jest.Mock } }
    ).dataSource.query.mockImplementation(async (sql: string) =>
      lists && sql.includes('FROM collections') ? [{ key: 'bookings' }] : [],
    );
  };
  const measureOf = async (t: ReturnType<typeof setup>) =>
    (await t.service.snapshot('bot', 5)).fields.find(
      (f) => f.name === 'successMeasure',
    )!;

  it('offers answered alone and shows it as suggested while nothing is set', async () => {
    const t = setup();
    withLists(t, false);
    expect(await measureOf(t)).toMatchObject({
      value: null,
      group: 'settings',
      confirm: false,
      form: [
        {
          key: null,
          kind: 'choice',
          choices: [{ value: 'answered', label: 'Answered' }],
        },
      ],
      suggested: { value: 'answered', why: 'It answers questions.' },
      hint: 'answered, or null for the suggestion (answered)',
    });
  });

  it('offers and suggests booked to a bot with a list it can add to', async () => {
    const t = setup();
    withLists(t, true);
    const field = await measureOf(t);
    expect(field.form?.[0].choices?.map((c) => c.value)).toEqual([
      'answered',
      'booked',
    ]);
    expect(field.suggested).toMatchObject({ value: 'booked' });
  });

  it('refuses rated helpful with a plain reason, and booked without a list', async () => {
    const t = setup();
    withLists(t, false);
    await expect(
      t.service.write('bot', 'successMeasure', 'rated_helpful', person),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'invalid_value',
        message: expect.stringMatching(/feedback|Was this helpful/),
      },
    });
    await expect(
      t.service.write('bot', 'successMeasure', 'booked', person),
    ).rejects.toMatchObject({
      response: { message: expect.stringMatching(/list/) },
    });
    expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
  });

  it('writes a measure to the settings, after which it is no longer suggested', async () => {
    const t = setup();
    withLists(t, true);
    const result = await t.service.write(
      'bot',
      'successMeasure',
      'booked',
      person,
    );
    expect(result).toMatchObject({ before: null, after: 'booked' });
    expect(t.settings.updateChatbotSettings).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ successMeasure: 'booked' }),
      { byOwner: true },
    );
    expect(await measureOf(t)).toMatchObject({
      value: 'booked',
      suggested: null,
    });
  });

  it('applies at once on a live bot: it reaches no one, only the Scorecard', async () => {
    const t = setup({ live: true });
    withLists(t, false);
    const result = await t.service.write(
      'bot',
      'successMeasure',
      'answered',
      person,
    );
    expect(result.staged).toBeFalsy();
    expect(t.settings.updateChatbotSettings).toHaveBeenCalled();
    expect(t.events[0]).toMatchObject({ field: 'successMeasure' });
    expect(t.events[0].state).not.toBe(ChangeState.WAITING);
  });

  it('is proposed first by the copilot, on a change card', async () => {
    const t = setup();
    withLists(t, false);
    const error = await t.service
      .write('bot', 'successMeasure', 'answered', proposal)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ConfirmRequired);
    expect((error as ConfirmRequired).kind).toBe('change');
    // Never a card for a measure it isn't offered.
    await expect(
      t.service.write('bot', 'successMeasure', 'session_finished', proposal),
    ).rejects.toMatchObject({
      response: { errorCode: 'invalid_value' },
    });
  });
});

describe('Run mode, through the registry (Good Bots phase 5)', () => {
  const formConfirmed = { ...person, confirmedBy: 'form' as const };

  it('a safer mode goes live on the click, even on a live good bot', async () => {
    const t = setup({ live: true, roles: [EDITOR] });
    await t.service.write('bot', 'runMode', 'safety_only', person);
    expect(t.chatbot.settings.runMode).toBe('safety_only');
    // Written, not held for Apply.
    expect(t.events[0]).toMatchObject({ field: 'runMode' });
    expect(t.events[0].state).not.toBe(ChangeState.WAITING);
  });

  it('going back towards normal asks for a confirm, and is an owner’s', async () => {
    const t = setup({ live: true });
    t.chatbot.settings = { runMode: 'safety_only' };
    await expect(
      t.service.write('bot', 'runMode', 'normal', person),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    await t.service.write('bot', 'runMode', 'normal', formConfirmed);
    expect(t.chatbot.settings.runMode).toBe('normal');

    const editor = setup({ live: true, roles: [EDITOR] });
    editor.chatbot.settings = { runMode: 'scripted_only' };
    await expect(
      editor.service.write('bot', 'runMode', 'normal', formConfirmed),
    ).rejects.toMatchObject(refusedFor('author_only_loosen'));
  });

  it('a mode Ally forced can’t be made less safe here, only safer', async () => {
    const t = setup({ live: true });
    t.chatbot.settings = {
      runMode: 'scripted_only',
      runModeForced: {
        mode: 'scripted_only',
        reason: 'Investigating a report',
        by: 1,
        at: '2026-12-10T00:00:00.000Z',
      },
    };
    await expect(
      t.service.write('bot', 'runMode', 'normal', formConfirmed),
    ).rejects.toMatchObject(refusedFor('set_by_ally'));
    await t.service.write('bot', 'runMode', 'safety_only', person);
    expect(t.chatbot.settings.runMode).toBe('safety_only');
  });

  it('refuses a mode that doesn’t exist', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'runMode', 'turbo', person),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
  });
});

describe('Risk ladder, through the registry (Good Bots phase 5)', () => {
  const formConfirmed = { ...person, confirmedBy: 'form' as const };

  it('a stronger step goes live on the click, even on a live good bot', async () => {
    const t = setup({ live: true, roles: [ChatbotMemberRole.EDITOR] });
    await t.service.write(
      'bot',
      'riskLadder',
      { at_risk: 'hand_over' },
      person,
    );
    expect(t.chatbot.settings.riskLadder).toEqual([
      { level: 'at_risk', step: 'hand_over' },
    ]);
    // Written, not held for Apply.
    expect(t.events[0]).toMatchObject({ field: 'riskLadder' });
    expect(t.events[0].state).not.toBe(ChangeState.WAITING);
  });

  it('a milder step asks for a confirm, and is an owner’s', async () => {
    const t = setup({ live: true });
    t.chatbot.settings = {
      riskLadder: [{ level: 'at_risk', step: 'hand_over' }],
    };
    await expect(
      t.service.write('bot', 'riskLadder', { at_risk: null }, person),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    await t.service.write(
      'bot',
      'riskLadder',
      { at_risk: null },
      formConfirmed,
    );
    expect(t.chatbot.settings.riskLadder).toBeNull();

    // Asking first on a possible risk is milder than reading it as at risk (the default).
    const asks = setup({ live: true });
    await expect(
      asks.service.write(
        'bot',
        'riskLadder',
        { possible: 'ask_first' },
        person,
      ),
    ).rejects.toBeInstanceOf(ConfirmRequired);
    await asks.service.write(
      'bot',
      'riskLadder',
      { possible: 'ask_first' },
      formConfirmed,
    );
    expect(asks.chatbot.settings.riskLadder).toEqual([
      { level: 'possible', step: 'ask_first' },
    ]);

    const editor = setup({ live: true, roles: [ChatbotMemberRole.EDITOR] });
    editor.chatbot.settings = {
      riskLadder: [{ level: 'at_risk', step: 'hand_over' }],
    };
    await expect(
      editor.service.write(
        'bot',
        'riskLadder',
        { at_risk: 'show_resources' },
        formConfirmed,
      ),
    ).rejects.toMatchObject(refusedFor('author_only_loosen'));
  });

  it('on the Mental health pack, asking first can be chosen; answering warmly is not a step', async () => {
    const t = setup({ live: true });
    t.chatbot.safetyPack = 'mental_health';
    await expect(
      t.service.write(
        'bot',
        'riskLadder',
        { possible: 'answer_warmly' },
        formConfirmed,
      ),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
    await t.service.write(
      'bot',
      'riskLadder',
      { possible: 'ask_first', at_risk: 'hand_over' },
      formConfirmed,
    );
    expect(t.chatbot.settings.riskLadder).toEqual([
      { level: 'possible', step: 'ask_first' },
      { level: 'at_risk', step: 'hand_over' },
    ]);
  });

  it('takes the stored list too, and refuses a step a level can’t take', async () => {
    const t = setup();
    await t.service.write(
      'bot',
      'riskLadder',
      [{ level: 'emergency', step: 'hand_over' }],
      person,
    );
    expect(t.chatbot.settings.riskLadder).toEqual([
      { level: 'emergency', step: 'hand_over' },
    ]);
    await expect(
      t.service.write('bot', 'riskLadder', { possible: 'hand_over' }, person),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
    await expect(
      t.service.write('bot', 'riskLadder', { sad: 'ask_first' }, person),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
  });
});

describe('Feedback from people, through the registry (Good Bots phase 5)', () => {
  it('not set reads as null parts; one part written stores both, the other off', async () => {
    const t = setup();
    expect((await t.service.read('bot', 'feedback')).value).toEqual({
      afterAnAnswer: null,
      afterASession: null,
    });
    await t.service.write('bot', 'feedback', { afterASession: true }, person);
    expect(t.chatbot.settings.feedback).toEqual({
      afterAnAnswer: false,
      afterASession: true,
    });
    expect((await t.service.read('bot', 'feedback')).value).toEqual({
      afterAnAnswer: false,
      afterASession: true,
    });
    expect(t.events[0]).toMatchObject({ field: 'feedback' });
    expect(t.events[0].summary).toContain('after a session turned on');
  });

  it('null clears it, back to as it was before the lever', async () => {
    const t = setup();
    t.chatbot.settings = {
      feedback: { afterAnAnswer: true, afterASession: true },
    };
    await t.service.write('bot', 'feedback', null, person);
    // Written as null; the settings save drops it (`cleanOverride`).
    expect(t.settings.updateChatbotSettings).toHaveBeenCalledWith(
      t.chatbot,
      expect.objectContaining({ feedback: null }),
      { byOwner: true },
    );
    expect(t.events[0].summary).toContain('set back to as it was');
  });

  it('on a live good bot it waits for Apply', async () => {
    const t = setup({ live: true });
    await t.service.write('bot', 'feedback', { afterAnAnswer: true }, person);
    expect(t.chatbot.settings.feedback).toBeUndefined();
    expect(t.events[0]).toMatchObject({
      field: 'feedback',
      state: ChangeState.WAITING,
    });
  });

  it('refuses a part it doesn’t have, and a part that isn’t true or false', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'feedback', { afterEverything: true }, person),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
    await expect(
      t.service.write('bot', 'feedback', { afterAnAnswer: 'yes' }, person),
    ).rejects.toMatchObject(refusedFor('invalid_value'));
    expect(t.chatbot.settings.feedback).toBeUndefined();
  });
});

describe('ConfigRegistryService: practice steps on this platform (Good Bots phase 5)', () => {
  const KEYS = [
    'GOOD_BOTS_PRACTICE_STEP_ENABLED',
    'GOOD_BOTS_OUTPUT_SCREEN_ENABLED',
  ] as const;
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
  afterEach(() => {
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  const practiceSteps = async (
    env: Partial<Record<(typeof KEYS)[number], string>>,
  ) => {
    for (const k of KEYS) delete process.env[k];
    Object.assign(process.env, env);
    const t = setup();
    homeStore(t, {});
    return (await t.service.snapshot('bot', 5)).practiceSteps;
  };

  it('says practice steps are on only while both their switch and the output screen are on', async () => {
    // FX21: both on by default; either one off turns practice steps off.
    expect(await practiceSteps({})).toBe(true);
    expect(
      await practiceSteps({ GOOD_BOTS_OUTPUT_SCREEN_ENABLED: 'false' }),
    ).toBe(false);
    expect(
      await practiceSteps({ GOOD_BOTS_PRACTICE_STEP_ENABLED: 'false' }),
    ).toBe(false);
    expect(
      await practiceSteps({
        GOOD_BOTS_PRACTICE_STEP_ENABLED: 'true',
        GOOD_BOTS_OUTPUT_SCREEN_ENABLED: 'true',
      }),
    ).toBe(true);
  });
});

/** FX15 N10: raw values on the owner's screens ("session", "{name}"). */
describe('the form gets words, never raw values (FX15 N10)', () => {
  it('What it is for is a choice; a guided session only where one may be chosen or is set', () => {
    const before = process.env.ASSISTANT_SESSIONS_ENABLED;
    try {
      process.env.ASSISTANT_SESSIONS_ENABLED = 'false';
      expect(purposeChoices('answer').split(' | ')).not.toContain('session');
      expect(purposeChoices('session').split(' | ')).toContain('session');
      expect(purposeChoices('answer')).toContain(' | ');
    } finally {
      if (before === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
      else process.env.ASSISTANT_SESSIONS_ENABLED = before;
    }
  });

  it('the snapshot offers the purpose as a choice and says what {name} reads as', async () => {
    const t = setup();
    const snap = await t.service.snapshot('bot', 5);
    expect(snap.fields.find((f) => f.name === 'purpose')!.hint).toContain(
      ' | ',
    );
    expect(snap.orgName).toBe('Saathi');
  });
});

/** MESH3: each part's model, written through the registry (the copilot's card, Undo, Discard). */
describe('ConfigRegistryService: each part’s model (MESH3)', () => {
  const env = process.env.MESH_RECIPE_ENABLED;
  beforeAll(() => {
    process.env.MESH_RECIPE_ENABLED = 'true';
  });
  afterAll(() => {
    if (env === undefined) delete process.env.MESH_RECIPE_ENABLED;
    else process.env.MESH_RECIPE_ENABLED = env;
  });
  const creator = { ...copilot, userId: 1 };
  const knowledge = {
    parts: { knowledge: { model: 'openai/gpt-5.4', when: 'hard' } },
  };

  it('writes it for the bot’s creator, past the working copy’s own creator guard', async () => {
    const t = setup();
    await t.service.write('bot', 'recipe', knowledge, creator);
    expect(t.workingCopy.editField).toHaveBeenCalledWith(
      expect.anything(),
      'recipe',
      knowledge,
      expect.anything(),
      BotDraftActor.OWNER,
      { record: false, creatorChecked: true },
    );
  });

  it('refuses anyone but the creator, an Owner too', async () => {
    const t = setup();
    await expect(
      t.service.write('bot', 'recipe', knowledge, copilot),
    ).rejects.toMatchObject({
      response: { errorCode: 'only_creator' },
    });
    expect(t.workingCopy.editField).not.toHaveBeenCalled();
  });

  it('refuses helpers while the helpers switch is off, as the screen does (AF2)', async () => {
    const t = setup();
    const before = process.env.MESH_HELPERS_ENABLED;
    process.env.MESH_HELPERS_ENABLED = 'false';
    try {
      await expect(
        t.service.write('bot', 'recipe', { helpers: ['summary'] }, creator),
      ).rejects.toMatchObject({ response: { errorCode: 'helpers_off' } });
    } finally {
      if (before === undefined) delete process.env.MESH_HELPERS_ENABLED;
      else process.env.MESH_HELPERS_ENABLED = before;
    }
  });

  it('never writes a safety model, in the approved words', async () => {
    const t = setup();
    await expect(
      t.service.write(
        'bot',
        'recipe',
        { parts: { 'safety:apply-safety-judge': { model: 'openai/gpt-5.4' } } },
        creator,
      ),
    ).rejects.toMatchObject({
      response: {
        errorCode: 'safety_locked',
        message:
          "I can't change the safety models. Only Ally can, to keep people safe.",
      },
    });
  });

  it('refuses a model that isn’t on the bot’s list', async () => {
    const t = setup();
    await expect(
      t.service.write(
        'bot',
        'recipe',
        { parts: { knowledge: { model: 'someone/else' } } },
        creator,
      ),
    ).rejects.toMatchObject({ response: { errorCode: 'model_not_allowed' } });
  });

  it('lets the creator discard a waiting change', async () => {
    const t = setup({ live: true });
    t.workingCopy.pending.mockImplementation(async () => ({
      live: true,
      changes: [
        {
          field: 'recipe',
          live: null as unknown as string,
          working: t.draftConfig.recipe,
        },
      ],
    }));
    const staged = await t.service.write('bot', 'recipe', knowledge, creator);
    await t.service.discard('bot', staged.event.id, 1);
    expect(t.workingCopy.editField).toHaveBeenLastCalledWith(
      expect.anything(),
      'recipe',
      null,
      expect.anything(),
      BotDraftActor.OWNER,
      { record: false, creatorChecked: true },
    );
    expect(t.draftConfig.recipe).toBeNull();
  });

  it('is said part by part in the History', () => {
    const { text } = headlineOf({
      area: ChangeArea.SETTING,
      field: 'recipe',
      label: 'AI and cost of each part',
      before: {
        parts: { knowledge: { model: 'openai/gpt-5.4-mini' }, memory: {} },
      },
      after: {
        parts: {
          knowledge: { model: 'openai/gpt-5.4', when: 'hard', steps: 3 },
          'tables:menu': { when: 'asked' },
        },
        bot: { time_s: 20 },
      },
    });
    expect(text).toBe(
      "Use openai/gpt-5.4 for Knowledge. Knowledge's model writes the reply only for hard questions. Knowledge may take up to 3 steps. menu's model writes the reply only when someone asks about this part. Replies within 20 seconds",
    );
  });
});
