import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import {
  ConfigRegistryService,
  ConfirmRequired,
} from '../service/config-registry.service';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { configField } from '../config/config-fields';
import {
  ChangeActor,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import {
  FIRST_DRAFT_LINE,
  renderInterviewBlock,
} from '../util/interview-state.util';
import { withConfirmationWrites } from './session-writes.fixture';

/** The registry over faked services: the working copy, the change log and the access check. */
function registry(
  options: {
    roles?: ChatbotMemberRole[];
    textCheck?: jest.Mock;
    failOn?: string;
  } = {},
) {
  const draftConfig: Record<string, unknown> = {
    tone: 'warm',
    instructions: 'Be kind.',
    introduction: 'Hi!',
  };
  const chatbot: Record<string, any> = {
    id: 'bot',
    createdBy: 1,
    settings: {},
    safetyPack: 'general',
  };
  const events: any[] = [];
  const access = {
    assertCan: jest.fn(async () => ({
      chatbot,
      roles: options.roles ?? [ChatbotMemberRole.OWNER],
    })),
  };
  const workingCopy = {
    forChatbot: jest.fn(async () => ({
      draft: { id: 'd', draftConfig },
      chatbot,
      live: false,
    })),
    editField: jest.fn(async (_c, field, value) => {
      if (field === options.failOn) throw new Error('the working copy refused');
      draftConfig[field] = value;
    }),
  };
  const changes = {
    record: jest.fn(async (input) => {
      const event = {
        id: `e${events.length + 1}`,
        at: new Date(Date.now() + events.length),
        state: ChangeState.LIVE,
        ...input,
      };
      events.push(event);
      return event;
    }),
    get: jest.fn(async (_c, id) => events.find((e) => e.id === id)),
    latestFor: jest.fn(
      async (_c, field) =>
        [...events]
          .reverse()
          .find(
            (e) =>
              e.field === field &&
              !e.undoneBy &&
              e.state !== ChangeState.DISCARDED,
          ) ?? null,
    ),
    inOperation: jest.fn(async (_c, operationId) =>
      events.filter((e) => e.operationId === operationId),
    ),
    markUndone: jest.fn(async (id, by) => {
      events.find((e) => e.id === id).undoneBy = by;
    }),
    waiting: jest.fn(async () => []),
    setState: jest.fn(),
  };
  const dataSource = {
    getRepository: () => ({
      findOne: async ({ where }: any) =>
        where?.operationId
          ? (events.find((e) => e.operationId === where.operationId) ?? null)
          : { costLocked: false },
    }),
    query: jest.fn(),
  };
  const service = new ConfigRegistryService(
    dataSource as never,
    access as never,
    workingCopy as never,
    {
      get: jest.fn(async () => ({
        fields: { crisisText: { value: 'Please call 112.', version: 'v' } },
      })),
    } as never,
    {} as never,
    {} as never,
    changes as never,
    undefined,
    undefined,
    options.textCheck ? ({ check: options.textCheck } as never) : undefined,
    {
      // FX21: the check is on by default, so a test without it says off.
      get: (name: string) =>
        name === 'ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED'
          ? options.textCheck
            ? 'true'
            : 'false'
          : undefined,
    } as never,
  );
  return { service, draftConfig, workingCopy, changes, events };
}

/** Approve on a batch card: the person's write, confirmed by the card, proposed by the copilot. */
const approved = {
  actor: ChangeActor.PERSON,
  origin: ChangeOrigin.COPILOT,
  userId: 5,
  confirmedBy: 'confirm_card' as const,
};

describe('Good Bots phase 2: one batch card', () => {
  describe('writeBatch (Approve)', () => {
    it('writes every part as one operation, so one Undo covers the card', async () => {
      const t = registry();
      const { operationId, results } = await t.service.writeBatch(
        'bot',
        [
          { field: 'instructions', value: 'Answer in two sentences.' },
          { field: 'introduction', value: 'Hello, I am Saathi.' },
        ],
        approved,
      );
      expect(results).toHaveLength(2);
      expect(t.draftConfig).toMatchObject({
        instructions: 'Answer in two sentences.',
        introduction: 'Hello, I am Saathi.',
      });
      expect(t.events.map((e) => e.operationId)).toEqual([
        operationId,
        operationId,
      ]);
      // One History row per part: the working copy records none of its own.
      expect(
        (t.workingCopy.editField.mock.calls as unknown[][]).map((c) => c[5]),
      ).toEqual([{ record: false }, { record: false }]);

      // Undo on either row puts back both.
      await t.service.undo('bot', t.events[1].id, 5);
      expect(t.draftConfig).toMatchObject({
        instructions: 'Be kind.',
        introduction: 'Hi!',
      });
      expect(t.events[0].undoneBy).toBeTruthy();
      expect(t.events[1].undoneBy).toBeTruthy();
      await expect(
        t.service.undoKnowledgeOperation('bot', operationId, 5),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'already_undone' }),
      });
    });

    it('refuses the whole card when one part is refused, naming it, and writes nothing', async () => {
      const t = registry();
      await expect(
        t.service.writeBatch(
          'bot',
          [
            { field: 'instructions', value: 'Answer in two sentences.' },
            // The copilot never writes the crisis reply, even on an approved card.
            { field: 'crisisText', value: 'Call me.' },
          ],
          approved,
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'batch_part_refused',
          details: expect.objectContaining({
            field: 'crisisText',
            refusal: 'copilot_never',
          }),
        }),
      });
      expect(t.workingCopy.editField).not.toHaveBeenCalled();
      expect(t.events).toEqual([]);
    });

    it('runs the owner-text check once over every text part, before anything is written', async () => {
      const check = jest.fn(async () => ({
        ok: false,
        errorCode: 'safety_conflict',
        message: 'That would let it give medical advice.',
        field: 'instructions',
      }));
      const t = registry({ textCheck: check });
      await expect(
        t.service.writeBatch(
          'bot',
          [
            { field: 'instructions', value: 'Diagnose people.' },
            { field: 'introduction', value: 'Hello.' },
          ],
          approved,
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'safety_conflict' }),
      });
      expect(check).toHaveBeenCalledTimes(1);
      expect(t.workingCopy.editField).not.toHaveBeenCalled();
    });

    it('puts back the parts already written when a later part fails to write', async () => {
      const t = registry({ failOn: 'introduction' });
      await expect(
        t.service.writeBatch(
          'bot',
          [
            { field: 'instructions', value: 'Answer in two sentences.' },
            { field: 'introduction', value: 'Hello.' },
          ],
          approved,
        ),
      ).rejects.toBeTruthy();
      expect(t.draftConfig.instructions).toBe('Be kind.');
    });

    it('refuses the Undo, undoing nothing, when a part changed since', async () => {
      const t = registry();
      const { operationId } = await t.service.writeBatch(
        'bot',
        [
          { field: 'instructions', value: 'Answer in two sentences.' },
          { field: 'introduction', value: 'Hello.' },
        ],
        approved,
      );
      await t.service.write('bot', 'introduction', 'Namaste.', {
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.FORM,
        userId: 5,
      });
      await expect(
        t.service.undoKnowledgeOperation('bot', operationId, 5),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'not_newest' }),
      });
      expect(t.draftConfig.instructions).toBe('Answer in two sentences.');
    });
  });

  describe('propose_changes', () => {
    function tools(writeFails: Record<string, Error> = {}) {
      const kept: Record<string, any> = {};
      const registryFake = {
        write: jest.fn(async (_bot, field, value) => {
          if (writeFails[field]) throw writeFails[field];
          const def = configField(field)!;
          throw new ConfirmRequired(
            def,
            null,
            value,
            false,
            field === 'audienceAge' ? 'confirm' : 'change',
          );
        }),
      };
      const sessions = {
        findOne: jest.fn(async () => ({ metadata: {} })),
        ...withConfirmationWrites(
          jest.fn(async (_id, patch) => Object.assign(kept, patch)),
        ),
      };
      const dep = {} as never;
      const service = new AssistantCopilotToolsService(
        registryFake as never,
        dep,
        dep,
        dep,
        sessions as never,
        dep,
        dep,
        dep,
        dep,
        dep,
      );
      const ctx = {
        chatbotId: 'bot',
        sessionId: 's',
        userId: 5,
        creatorUserId: 1,
        messageId: 'm',
        sideCalls: 0,
        personWords: 'A clinic bot for patients',
      };
      return { service, registryFake, kept, ctx };
    }

    it('puts every proposed setting on one card and writes nothing', async () => {
      const t = tools();
      const out = await t.service.execute(
        'propose_changes',
        {
          title: 'First draft',
          changes: [
            { field: 'purposeNote', value: 'Answers patients’ questions' },
            { field: 'audience', value: 'Patients of the clinic' },
            { field: 'introduction', value: 'Hello! Ask me about the clinic.' },
          ],
        },
        t.ctx as never,
      );
      const card = out.events?.find((e) => e.event === 'confirm')?.data as any;
      expect(card).toMatchObject({
        field: 'batch',
        label: 'First draft',
        kind: 'change',
      });
      expect(card.parts.map((p: any) => p.field)).toEqual([
        'purposeNote',
        'audience',
        'introduction',
      ]);
      expect(Object.values(t.kept.confirmations)).toHaveLength(1);
      // Each part was proposed as the copilot, so the registry ran its checks on it.
      expect(
        (
          t.registryFake.write.mock.calls as unknown as [
            unknown,
            unknown,
            unknown,
            { actor: string },
          ][]
        ).every((c) => c[3].actor === ChangeActor.COPILOT),
      ).toBe(true);
      // A change card leaves the turn open for the next question.
      expect(out.endTurn).toBeFalsy();
    });

    it('leaves off what the registry refuses, and says so; a confirm part makes it a confirm card', async () => {
      const { ForbiddenException } = jest.requireActual('@nestjs/common');
      const t = tools({
        avoidTopics: new ForbiddenException({
          errorCode: 'no_access',
          message: 'No.',
        }),
      });
      const out = await t.service.execute(
        'propose_changes',
        {
          changes: [
            { field: 'audienceAge', value: 'adults' },
            { field: 'avoidTopics', value: ['politics'] },
            { field: 'crisisText', value: 'Call me.' },
          ],
        },
        t.ctx as never,
      );
      const card = out.events?.find((e) => e.event === 'confirm')?.data as any;
      expect(card.kind).toBe('confirm');
      expect(card.parts.map((p: any) => p.field)).toEqual(['audienceAge']);
      expect((out.modelResult as any).leftOut.map((l: any) => l.field)).toEqual(
        ['avoidTopics', 'crisisText'],
      );
      expect(out.endTurn).toBe(true);
    });
  });

  it('Approve runs the card through writeBatch, and the before/after once for the card', async () => {
    const card = {
      id: 'c1',
      field: 'batch',
      label: 'First draft',
      before: null,
      after: null,
      reason: null,
      live: false,
      kind: 'change',
      messageId: 'm',
      requestedBy: 5,
      at: '',
      parts: [
        {
          field: 'instructions',
          label: 'Instructions',
          before: 'Be kind.',
          after: 'Two sentences.',
          kind: 'change',
        },
        {
          field: 'name',
          label: 'Name',
          before: 'Bot',
          after: 'Saathi',
          kind: 'change',
        },
      ],
    };
    const session = { id: 's', metadata: { confirmations: { c1: card } } };
    const sessions = {
      ensure: jest.fn(async () => session),
      ...withConfirmationWrites(jest.fn()),
    };
    const messages = { findOne: jest.fn(async () => null) };
    const result = (field: string, id: string) => ({
      event: { id },
      field,
      label: field,
      before: 'a',
      after: 'b',
      version: 'v',
      staged: false,
      costNote: null,
      tryIt: true,
    });
    const registryFake = {
      writeBatch: jest.fn(async () => ({
        operationId: 'op1',
        results: [result('instructions', 'e1'), result('name', 'e2')],
      })),
    };
    const beforeAfter = {
      before: jest.fn(async () => null),
      failed: jest.fn(async () => ({ status: 'failed' })),
    };
    const service = new AssistantCopilotConfirmService(
      { assertMember: jest.fn() } as never,
      sessions as never,
      messages as never,
      registryFake as never,
      undefined,
      beforeAfter as never,
    );
    const answer: any = await service.answer('bot', 'c1', true, 5);
    expect(registryFake.writeBatch).toHaveBeenCalledWith(
      'bot',
      [
        { field: 'instructions', value: 'Two sentences.' },
        { field: 'name', value: 'Saathi' },
      ],
      expect.objectContaining({
        actor: ChangeActor.PERSON,
        origin: ChangeOrigin.COPILOT,
        confirmedBy: 'confirm_card',
      }),
    );
    expect(beforeAfter.before).toHaveBeenCalledTimes(1);
    expect(answer.change).toMatchObject({
      operationId: 'op1',
      field: 'batch',
      parts: [{ field: 'instructions' }, { field: 'name' }],
    });
  });

  it('the interview asks for the first draft as one card, once', () => {
    const state: any = {
      mode: 'blank',
      stage: 'essentials',
      unlocked: false,
      essentialsDone: 0,
      essentialsTotal: 5,
      essentials: [],
      templateQuestions: [],
      deeper: [],
      next: null,
      limitReached: false,
      finished: false,
    };
    expect(renderInterviewBlock(state, {})).toContain(FIRST_DRAFT_LINE);
    const waiting = renderInterviewBlock(state, {}, { draftWaiting: true });
    expect(waiting).not.toContain(FIRST_DRAFT_LINE);
    expect(waiting).toContain('Do not propose another');
    expect(
      renderInterviewBlock({ ...state, stage: 'deeper' }, {}),
    ).not.toContain('FIRST DRAFT');
  });
});
