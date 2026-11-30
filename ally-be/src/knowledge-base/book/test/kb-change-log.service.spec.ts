import { EventEmitter2 } from '@nestjs/event-emitter';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from 'src/assistant-copilot/enum/assistant-copilot.enum';
import { ASSISTANT_CHANGE } from 'src/assistant-copilot/type/change-event.type';
import { KbChangeLogService } from '../kb-change-log.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The knowledge log feeds P4's unified change history: every knowledge operation is also an
 * `assistant.change` event with area `knowledge` and an operation id.
 */
describe('KbChangeLogService: unified change history', () => {
  const build = (opts: { saveFails?: boolean; noEmitter?: boolean } = {}) => {
    const saved: Array<Record<string, unknown>> = [];
    const repo = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) => {
        if (opts.saveFails) throw new Error('db down');
        saved.push(v);
        return v;
      }),
    };
    const dataSource = { getRepository: jest.fn(() => repo) };
    const emitter = new EventEmitter2();
    const events: Array<Record<string, any>> = [];
    emitter.on(ASSISTANT_CHANGE, (e) => events.push(e));
    const service = new KbChangeLogService(
      dataSource as never,
      opts.noEmitter ? undefined : emitter,
    );
    return { service, saved, events };
  };

  it('emits a knowledge change by a person, with one operation id for both stores', async () => {
    const { service, saved, events } = build();
    const operationId = await service.record({
      chatbotId: 'bot-1',
      userId: 7,
      kind: 'chunk_edited',
      summary: 'Edited a passage',
      subject: { chunkId: 'new', supersedes: 'old' },
      before: { text: 'a' },
      after: { text: 'b' },
    });
    expect(operationId).toMatch(UUID);
    expect(saved[0].subject).toEqual(
      expect.objectContaining({ chunkId: 'new', operationId }),
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual(
      expect.objectContaining({
        chatbotId: 'bot-1',
        area: ChangeArea.KNOWLEDGE,
        origin: ChangeOrigin.FORM,
        actor: ChangeActor.PERSON,
        userId: 7,
        field: 'knowledge.chunk_edited',
        label: 'Passage',
        before: { text: 'a' },
        after: { text: 'b' },
        summary: 'Edited a passage',
        operationId,
        detail: expect.objectContaining({
          kind: 'chunk_edited',
          supersedes: 'old',
        }),
      }),
    );
  });

  it('a source read by the system is an upload, made by the system', async () => {
    const { service, events } = build();
    await service.record({
      chatbotId: 'bot-1',
      userId: null,
      kind: 'source_chaptered',
      summary: 'Read “Clinic” into 2 chapter(s)',
      origin: ChangeOrigin.UPLOAD,
    });
    expect(events[0]).toEqual(
      expect.objectContaining({
        origin: ChangeOrigin.UPLOAD,
        actor: ChangeActor.SYSTEM,
        label: 'Source',
      }),
    );
  });

  it('keeps a caller’s operation id, and makes a fresh one per operation otherwise', async () => {
    const { service, events } = build();
    const given = '11111111-2222-4333-8444-555555555555';
    await service.record({
      chatbotId: 'b',
      userId: 1,
      kind: 'chunk_deleted',
      summary: 'x',
      operationId: given,
    });
    const a = await service.record({
      chatbotId: 'b',
      userId: 1,
      kind: 'source_archived',
      summary: 'y',
    });
    const b = await service.record({
      chatbotId: 'b',
      userId: 1,
      kind: 'source_removed',
      summary: 'z',
    });
    expect(events.map((e) => e.operationId)).toEqual([given, a, b]);
    expect(a).not.toBe(b);
  });

  it('still reaches the History when the knowledge log cannot save', async () => {
    const { service, events } = build({ saveFails: true });
    await expect(
      service.record({
        chatbotId: 'b',
        userId: 1,
        kind: 'source_resynced',
        summary: 'x',
      }),
    ).resolves.toMatch(UUID);
    expect(events).toHaveLength(1);
  });

  it('works without an event emitter (a plain construction, as in older specs)', async () => {
    const { service, saved } = build({ noEmitter: true });
    await service.record({
      chatbotId: 'b',
      userId: 1,
      kind: 'chunk_added',
      summary: 'x',
    });
    expect(saved).toHaveLength(1);
  });
});
