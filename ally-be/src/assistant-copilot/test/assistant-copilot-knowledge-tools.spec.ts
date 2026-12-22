import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  AssistantCopilotToolsService,
  KNOWLEDGE_TOOL_NAMES,
  MAX_PASSAGES_PER_CARD,
} from '../service/assistant-copilot-tools.service';
import { AssistantCopilotConfirmService } from '../service/assistant-copilot-confirm.service';
import { ChangeOrigin } from '../enum/assistant-copilot.enum';
import { REGROUP_COPY } from '../../knowledge-base/book/kb-book-regroup.service';
import {
  isAssistantCopilotEdit,
  isAssistantCopilotLookup,
} from '../util/assistant-copilot-turn.util';
import { withConfirmationWrites } from './session-writes.fixture';

/** K10 (assistant book P8): the copilot adds and tidies knowledge through the book service. */

const passage = (id: string, chapter: string | null = 'Fees') => ({
  id,
  sourceId: 'doc',
  sourceTitle: 'Guide',
  chapter,
  chapterId: chapter ? `ch-${chapter}` : null,
  section: 'Page 3 > Prices',
  text: `Words of ${id}`,
});

/** P9's refusal while a reorganise is in flight, as `KbBookRegroupService.assertUnlocked` throws it. */
const LOCKED = REGROUP_COPY.locked;
const regrouping = () =>
  new ConflictException({ errorCode: 'book_regrouping', message: LOCKED });

function setup(
  options: { bookOn?: boolean; regrouping?: boolean; live?: boolean } = {},
) {
  const patched: any[] = [];
  const book = {
    assertUnlocked: jest.fn(async () => {
      if (options.regrouping) throw regrouping();
    }),
    assertBook: jest.fn(async () => {
      if (options.bookOn === false) throw new NotFoundException('off');
      return { createdBy: 1 };
    }),
    addChunk: jest.fn(async () => ({
      chunk: { id: 'new' },
      waitingForCredits: false,
      operationId: 'op-add',
    })),
    moveChunk: jest.fn(async () => ({
      chunkId: 'p1',
      unchanged: false,
      waitingForCredits: false,
      operationId: 'op-move',
    })),
    editChunk: jest.fn(),
    deleteChunk: jest.fn(),
    archive: jest.fn(),
  };
  const knowledge = {
    outline: jest.fn(async () => [
      { id: 'doc', title: 'Guide', chunks: 4, shared: false },
      { id: 'shared', title: 'Org', chunks: 2, shared: true },
    ]),
    readChunk: jest.fn(async (_bot: string, id: string) =>
      id.startsWith('p') ? passage(id) : null,
    ),
    search: jest.fn(async () => []),
    chapters: jest.fn(async () => [
      {
        id: 'ch-Hours',
        title: 'Opening hours',
        description: null,
        passages: 3,
      },
    ]),
  };
  // Good Bots phase 2: the registry decides where an added passage lands (its own spec covers
  // the routing): live at once before go-live, waiting for Apply on a live good bot.
  const registry = {
    write: jest.fn(),
    snapshot: jest.fn(),
    addPassage: jest.fn(async (...args: unknown[]) => {
      const result = options.live
        ? { operationId: 'op-wait', waitingForCredits: false }
        : await (book.addChunk as (...a: unknown[]) => Promise<any>)(...args);
      return {
        operationId: result.operationId,
        waitingForCredits: result.waitingForCredits,
        waiting: Boolean(options.live),
      };
    }),
  };
  const service = new AssistantCopilotToolsService(
    registry as never,
    { history: jest.fn(async () => []) } as never,
    knowledge as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(
        jest.fn(async (_id, patch) => patched.push(patch)),
      ),
    } as never,
    { checklist: jest.fn() } as never,
    {} as never,
    { record: jest.fn() } as never,
    { complete: jest.fn() } as never,
    { getPromptByCode: jest.fn() } as never,
    book as never,
  );
  return { service, book, knowledge, patched, registry };
}

const ctx = () => ({
  chatbotId: 'bot',
  sessionId: 's1',
  userId: 5,
  creatorUserId: 1,
  messageId: 'm2',
  sideCalls: 0,
});

describe('Copilot knowledge tools (K10)', () => {
  it('are offered only with the knowledge book on', async () => {
    const t = setup();
    const names = (book: boolean) =>
      t.service.definitions({ book }).map((d) => d.name);
    expect(names(false)).not.toContain('add_passage');
    for (const name of KNOWLEDGE_TOOL_NAMES) {
      expect(names(true)).toContain(name);
    }
    expect(await t.service.bookEnabled('bot')).toBe(true);
    expect(await setup({ bookOn: false }).service.bookEnabled('bot')).toBe(
      false,
    );
  });

  it('classifies the tools for the validated turn', () => {
    expect(isAssistantCopilotLookup('list_chapters')).toBe(true);
    for (const name of [
      'add_passage',
      'move_passage',
      'edit_passage',
      'delete_passages',
      'archive_source',
    ]) {
      expect(isAssistantCopilotEdit(name)).toBe(true);
    }
  });

  it('OX1 propose-first: adding a passage is a change card, written only on Approve', async () => {
    const t = setup();
    const outcome = await t.service.execute(
      'add_passage',
      { text: '  Parking is free.  ', chapterId: 'ch-Hours' },
      ctx(),
    );
    expect(t.book.addChunk).not.toHaveBeenCalled();
    expect(outcome.endTurn).toBe(false);
    expect(outcome.events?.[0]).toMatchObject({
      event: 'confirm',
      data: {
        kind: 'change',
        label: 'Add a passage',
        after: 'Parking is free.',
        knowledge: {
          op: 'add',
          text: 'Parking is free.',
          chapterId: 'ch-Hours',
        },
      },
    });
    expect(outcome.modelResult).toMatchObject({ ok: true });
    expect(outcome.modelResult).not.toHaveProperty('waitsForApply');
  });

  it('on a live good bot, still only proposes the passage: nothing is added until Approve', async () => {
    const t = setup({ live: true });
    const outcome = await t.service.execute(
      'add_passage',
      { text: 'Parking is free.' },
      ctx(),
    );
    expect(t.book.addChunk).not.toHaveBeenCalled();
    expect(outcome.events?.[0]).toMatchObject({
      event: 'confirm',
      data: { kind: 'change', knowledge: { op: 'add' } },
    });
  });

  it('tells the model, in the tool description, that a live bot’s passage waits', () => {
    const add = setup()
      .service.definitions({ book: true })
      .find((d) => d.name === 'add_passage');
    expect(add?.description).toContain('waits for Apply');
    expect(add?.description).not.toContain('It goes live at once');
  });

  it('moving a passage is a change card that names the chapters, never the section heading', async () => {
    const t = setup();
    const outcome = await t.service.execute(
      'move_passage',
      { passageId: 'p1', chapterId: 'ch-Hours' },
      ctx(),
    );
    expect(t.book.moveChunk).not.toHaveBeenCalled();
    expect(outcome.events?.[0].data).toMatchObject({
      kind: 'change',
      before: 'Fees',
      after: 'Opening hours',
      label: 'Move a passage to “Opening hours”',
      knowledge: { op: 'move', passageIds: ['p1'], chapterId: 'ch-Hours' },
    });
    expect(JSON.stringify(outcome)).not.toContain('Page 3');
  });

  it('never edits words or deletes by itself: each is a confirm card that ends the turn', async () => {
    const t = setup();
    const edit = await t.service.execute(
      'edit_passage',
      { passageId: 'p1', text: 'Fees are 250 rupees.' },
      ctx(),
    );
    expect(edit.endTurn).toBe(true);
    expect(edit.events?.[0].event).toBe('confirm');
    expect(t.book.editChunk).not.toHaveBeenCalled();

    const del = await t.service.execute(
      'delete_passages',
      { passageIds: ['p1', 'p2', 'p2', 'gone'], reason: 'duplicates' },
      ctx(),
    );
    expect(del.events?.[0].data).toMatchObject({
      label: 'Delete 2 passages',
      knowledge: { op: 'delete', passageIds: ['p1', 'p2'] },
    });
    expect(t.book.deleteChunk).not.toHaveBeenCalled();
    const cards = t.patched[t.patched.length - 1].confirmations;
    expect(Object.keys(cards)).toHaveLength(1);
  });

  it('refuses too many passages on one card, and a shared source', async () => {
    const t = setup();
    const many = await t.service.execute(
      'delete_passages',
      {
        passageIds: Array.from(
          { length: MAX_PASSAGES_PER_CARD + 1 },
          (_, i) => `p${i}`,
        ),
      },
      ctx(),
    );
    expect(many.modelResult.ok).toBe(false);
    const shared = await t.service.execute(
      'archive_source',
      { sourceId: 'shared' },
      ctx(),
    );
    expect(shared.modelResult.ok).toBe(false);
    const own = await t.service.execute(
      'archive_source',
      { sourceId: 'doc' },
      ctx(),
    );
    expect(own.events?.[0].event).toBe('confirm');
  });

  it('says so when the book is off, and changes nothing', async () => {
    const t = setup({ bookOn: false });
    const outcome = await t.service.execute(
      'add_passage',
      { text: 'x' },
      ctx(),
    );
    expect(outcome.modelResult).toMatchObject({ ok: false, error: 'book_off' });
    expect(t.book.addChunk).not.toHaveBeenCalled();
  });
});

describe('Copilot knowledge tools while a reorganise is in flight (P9 lock)', () => {
  const calls = {
    add_passage: { text: 'Parking is free.' },
    move_passage: { passageId: 'p1', chapterId: 'ch-Hours' },
    edit_passage: { passageId: 'p1', text: 'Fees are 250 rupees.' },
    delete_passages: { passageIds: ['p1'] },
    archive_source: { sourceId: 'doc' },
  } as const;

  it.each(Object.keys(calls))(
    '%s answers the book’s own plain refusal, changes nothing and shows no card',
    async (name) => {
      const t = setup({ regrouping: true });
      const outcome = await t.service.execute(
        name,
        calls[name as keyof typeof calls] as never,
        ctx(),
      );
      expect(t.book.assertUnlocked).toHaveBeenCalledWith('bot');
      expect(outcome.modelResult).toEqual({
        ok: false,
        error: 'book_regrouping',
        message: LOCKED,
      });
      expect(outcome.events ?? []).toEqual([]);
      expect(outcome.endTurn).toBeFalsy();
      expect(t.book.addChunk).not.toHaveBeenCalled();
      expect(t.book.moveChunk).not.toHaveBeenCalled();
      expect(t.patched).toEqual([]);
    },
  );

  it('reading the chapters still works', async () => {
    const t = setup({ regrouping: true });
    const outcome = await t.service.execute('list_chapters', {}, ctx());
    expect(outcome.modelResult.ok).toBe(true);
  });
});

describe('Confirming a knowledge card (K10)', () => {
  const build = (card: Record<string, any>, regroupingNow = false) => {
    const locked = async () => {
      if (regroupingNow) throw regrouping();
    };
    // Typed with the book service's arguments, so the tests can read what each call was given.
    const write = () =>
      jest.fn<Promise<void>, [string, number, string, Record<string, any>]>(
        locked,
      );
    const book = {
      editChunk: write(),
      deleteChunk: write(),
      archive: write(),
    };
    const sessions = {
      ensure: jest.fn(async () => ({
        id: 's1',
        metadata: { confirmations: { c1: card } },
      })),
      ...withConfirmationWrites(jest.fn()),
    };
    const service = new AssistantCopilotConfirmService(
      { assertMember: jest.fn() } as never,
      sessions as never,
      { findOne: jest.fn(async () => null) } as never,
      { write: jest.fn() } as never,
      book as never,
    );
    return { service, book, sessions };
  };

  it('runs exactly the card, as one operation from the copilot', async () => {
    const t = build({
      id: 'c1',
      field: 'knowledge',
      label: 'Delete 2 passages',
      knowledge: { op: 'delete', passageIds: ['p1', 'p2'] },
      messageId: 'm2',
    });
    const result = await t.service.answer('bot', 'c1', true, 5);
    expect(t.book.deleteChunk).toHaveBeenCalledTimes(2);
    const ops = t.book.deleteChunk.mock.calls.map((c) => c[3].operationId);
    expect(new Set(ops).size).toBe(1);
    expect(t.book.deleteChunk.mock.calls[0][3]).toMatchObject({
      origin: ChangeOrigin.COPILOT,
      copilotMessageId: 'm2',
    });
    expect(result.change).toMatchObject({
      operationId: ops[0],
      summary: 'Deleted 2 passages',
      undoable: true,
    });
  });

  it('a card confirmed while a reorganise runs is refused by the book and stays pending', async () => {
    const t = build(
      {
        id: 'c1',
        field: 'knowledge',
        label: 'Delete a passage',
        knowledge: { op: 'delete', passageIds: ['p1'] },
        messageId: 'm2',
      },
      true,
    );
    await expect(t.service.answer('bot', 'c1', true, 5)).rejects.toMatchObject({
      response: { errorCode: 'book_regrouping', message: LOCKED },
    });
    // The card was not settled, so the author can confirm it once the reorganise is done.
    expect(t.sessions.patchMetadata).not.toHaveBeenCalled();
  });

  it('declining changes nothing', async () => {
    const t = build({
      id: 'c1',
      field: 'knowledge',
      label: 'Change a passage',
      knowledge: { op: 'edit', passageIds: ['p1'], text: 'New' },
      messageId: 'm2',
    });
    const result = await t.service.answer('bot', 'c1', false, 5);
    expect(result).toEqual({ accepted: false, change: null });
    expect(t.book.editChunk).not.toHaveBeenCalled();
  });
});
