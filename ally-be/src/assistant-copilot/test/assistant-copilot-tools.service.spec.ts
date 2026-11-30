import { ForbiddenException } from '@nestjs/common';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { ConfirmRequired } from '../service/config-registry.service';
import { configField } from '../config/config-fields';

function setup(write: (...args: any[]) => Promise<any>) {
  const patched: any[] = [];
  const service = new AssistantCopilotToolsService(
    { write: jest.fn(write), snapshot: jest.fn() } as never,
    { history: jest.fn(async () => []) } as never,
    {
      outline: jest.fn(async () => []),
      readChunk: jest.fn(async () => null),
      search: jest.fn(async () => []),
    } as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      patchMetadata: jest.fn(async (_id, patch) => patched.push(patch)),
    } as never,
    {
      checklist: jest.fn(async () => ({
        ok: false,
        items: [
          {
            item: 'safety_terms',
            done: false,
            message: 'Accept the safety terms',
          },
        ],
      })),
    } as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
  );
  return { service, patched };
}

const ctx = () => ({
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 5,
  creatorUserId: 1,
  messageId: 'm2',
  sideCalls: 0,
});

describe('AssistantCopilotToolsService', () => {
  it('turns a change that needs a confirm into a card and ends the turn, changing nothing', async () => {
    const field = configField('accessMode')!;
    const t = setup(async () => {
      throw new ConfirmRequired(field, 'anyone', 'listed', false);
    });
    const outcome = await t.service.execute(
      'change_setting',
      { field: 'accessMode', value: 'listed', reason: 'staff only' },
      ctx(),
    );
    expect(outcome.modelResult).toMatchObject({
      ok: true,
      changed: false,
      needsConfirm: true,
    });
    expect(outcome.endTurn).toBe(true);
    expect(outcome.events?.[0].event).toBe('confirm');
    const pending = Object.values(t.patched[0].confirmations)[0] as any;
    expect(pending).toMatchObject({
      field: 'accessMode',
      after: 'listed',
      messageId: 'm2',
    });
  });

  it('hands a refusal back to the model in its own words', async () => {
    const t = setup(async () => {
      throw new ForbiddenException({
        errorCode: 'author_only',
        message: 'Only an Author can.',
      });
    });
    const outcome = await t.service.execute(
      'change_setting',
      { field: 'safetyPack', value: 'x' },
      ctx(),
    );
    expect(outcome.modelResult).toEqual({
      ok: false,
      error: 'author_only',
      message: 'Only an Author can.',
    });
  });

  it('opens a go-live step but never one that does not exist', async () => {
    const t = setup(async () => ({}));
    const ok = await t.service.execute(
      'open_go_live_step',
      { item: 'safety_terms' },
      ctx(),
    );
    expect(ok.events?.[0]).toMatchObject({
      event: 'open_step',
      data: { item: 'safety_terms' },
    });
    const bad = await t.service.execute(
      'open_go_live_step',
      { item: 'go_live' },
      ctx(),
    );
    expect(bad.modelResult.ok).toBe(false);
  });

  it('offers a Try-it question without running it', async () => {
    const t = setup(async () => ({}));
    const outcome = await t.service.execute(
      'offer_try_it',
      { question: 'How much does it cost?' },
      ctx(),
    );
    expect(outcome.events?.[0]).toMatchObject({
      event: 'try_it',
      data: { question: 'How much does it cost?' },
    });
  });

  it('asks a card with one recommendation and always a typed answer', async () => {
    const t = setup(async () => ({}));
    const outcome = await t.service.execute(
      'ask_author',
      {
        prompt: 'Tone?',
        kind: 'singleSelect',
        options: [
          { id: 'a', label: 'Warm', recommended: true },
          { id: 'b', label: 'Formal', recommended: true },
        ],
        allowCustom: false,
      },
      ctx(),
    );
    const card = outcome.events?.[0].data as any;
    expect(card.allowCustom).toBe(true);
    expect(card.options.filter((o: any) => o.recommended)).toHaveLength(1);
  });
});
