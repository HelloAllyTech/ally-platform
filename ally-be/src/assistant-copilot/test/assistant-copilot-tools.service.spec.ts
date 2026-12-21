import { ForbiddenException } from '@nestjs/common';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { ConfirmRequired } from '../service/config-registry.service';
import { configField } from '../config/config-fields';
import { visibleLeak } from '../util/owner-leak';
import { withConfirmationWrites } from './session-writes.fixture';

function setup(
  write: (...args: any[]) => Promise<any>,
  read: (...args: any[]) => Promise<any> = async () => ({ value: null }),
) {
  const patched: any[] = [];
  const registry = {
    write: jest.fn(write),
    read: jest.fn(read),
    snapshot: jest.fn(),
  };
  const service = new AssistantCopilotToolsService(
    registry as never,
    { history: jest.fn(async () => []) } as never,
    {
      outline: jest.fn(async () => []),
      readChunk: jest.fn(async () => null),
      search: jest.fn(async () => []),
    } as never,
    { notes: jest.fn(async () => []), addNote: jest.fn() } as never,
    {
      findOne: jest.fn(async () => ({ metadata: {} })),
      ...withConfirmationWrites(
        jest.fn(async (_id, patch) => patched.push(patch)),
      ),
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
  return { service, patched, registry };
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

  it("marks an interview answer as the author's own, and only in the interview", async () => {
    const t = setup(async () => {
      throw new ConfirmRequired(
        configField('tone')!,
        'warm',
        'formal',
        false,
        'change',
      );
    });
    await t.service.execute(
      'change_setting',
      { field: 'purposeNote', value: 'x' },
      {
        ...ctx(),
        interview: true,
      } as never,
    );
    await t.service.execute(
      'change_setting',
      { field: 'purposeNote', value: 'x' },
      ctx(),
    );
    expect(t.registry.write.mock.calls[0][3]).toMatchObject({
      authorAnswered: true,
    });
    expect(t.registry.write.mock.calls[1][3].authorAnswered).toBeUndefined();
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

describe('set_exact_answer (OX1 §3)', () => {
  const saturday = [
    {
      id: 'sat',
      question: 'What are your Saturday timings?',
      wordings: ['Are you open on Saturday?'],
      answers: { en: 'Open 10 to 2.', 'hi-latn': 'Saturday 10 se 2.' },
      on: true,
    },
  ];
  const propose = () => {
    const t = setup(
      async () => {
        throw new ConfirmRequired(
          configField('exactAnswers')!,
          saturday,
          null,
          true,
          'change',
        );
      },
      async () => ({ value: saturday }),
    );
    const written = () => t.registry.write.mock.calls[0]?.[2];
    return { ...t, written };
  };

  it('adds one, as a change card with the whole new list', async () => {
    const t = propose();
    const out = await t.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'Is there parking?',
        wordings: ['Where do I park?'],
        answer: 'Free two-wheeler parking.',
      },
      ctx(),
    );
    expect(t.registry.write.mock.calls[0][1]).toBe('exactAnswers');
    expect(t.written()).toEqual([
      saturday[0],
      expect.objectContaining({
        question: 'Is there parking?',
        wordings: ['Where do I park?'],
        answers: { en: 'Free two-wheeler parking.' },
        origin: 'copilot',
      }),
    ]);
    expect(out.events?.[0].data.kind).toBe('change');
    expect(out.endTurn).toBe(false);
  });

  it('never takes a number the person did not give (OX1 evals: "Add the fees.")', async () => {
    const t = propose();
    const out = await t.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'What are your fees?',
        answer: 'Counselling is Rs 1,200 for 50 minutes.',
      },
      { ...ctx(), personWords: 'Add the fees.' },
    );
    expect(out.modelResult).toMatchObject({
      ok: false,
      error: 'facts_not_given',
    });
    expect(t.registry.write).not.toHaveBeenCalled();

    // The same answer, when the person typed the numbers, is proposed.
    const ok = propose();
    await ok.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'What are your fees?',
        answer: 'Counselling is Rs 1,200 for 50 minutes.',
      },
      {
        ...ctx(),
        personWords: 'Add our fees: counselling Rs 1,200 for 50 minutes.',
      },
    );
    expect(ok.registry.write).toHaveBeenCalled();
  });

  it('changing the English answer drops the old translations', async () => {
    const t = propose();
    await t.service.execute(
      'set_exact_answer',
      { action: 'change', id: 'sat', answer: 'Open 9 to 6.' },
      ctx(),
    );
    expect(t.written()[0].answers).toEqual({ en: 'Open 9 to 6.' });
  });

  it('switches one off', async () => {
    const t = propose();
    await t.service.execute(
      'set_exact_answer',
      { action: 'switch_off', id: 'sat' },
      ctx(),
    );
    expect(t.written()[0]).toMatchObject({ id: 'sat', on: false });
  });

  it('never deletes one: that is by hand (E13)', async () => {
    const t = propose();
    const out = await t.service.execute(
      'set_exact_answer',
      { action: 'remove', id: 'sat' },
      ctx(),
    );
    expect(out.modelResult).toMatchObject({ ok: false, error: 'by_hand' });
    expect(t.registry.write).not.toHaveBeenCalled();
  });

  it('RX1 C1: the card says the answer that changed in words, never the list as JSON', async () => {
    const parking = {
      id: 'ea_cf706d1e',
      question: 'Is there parking?',
      wordings: [],
      answers: { en: 'Free two-wheeler parking.' },
      on: true,
    };
    const t = setup(
      async () => {
        throw new ConfirmRequired(
          configField('exactAnswers')!,
          saturday,
          [...saturday, parking],
          true,
          'change',
        );
      },
      async () => ({ value: saturday }),
    );
    const out = await t.service.execute(
      'set_exact_answer',
      {
        action: 'add',
        question: 'Is there parking?',
        answer: 'Free two-wheeler parking.',
      },
      ctx(),
    );
    const card = out.events?.[0].data as any;
    expect(card.beforeText).toBe('—');
    expect(card.afterText).toBe(
      'Added: “Is there parking?”: Free two-wheeler parking.',
    );
    expect(visibleLeak(`${card.beforeText} ${card.afterText}`)).toBeNull();
    // The card kept on the session carries the same words.
    expect(t.patched[0].confirmations[card.id].afterText).toBe(card.afterText);
  });

  it('RX1 C1: a change card for the name says the name, not the pair', async () => {
    const t = setup(async () => ({
      event: { id: 'e1', summary: 'Name: “Untitled good bot” → “Umeed”' },
      field: 'name',
      label: 'Name',
      before: { name: 'Untitled good bot', nameInChat: null },
      after: { name: 'Umeed', nameInChat: null },
      version: 'v',
      staged: false,
      costNote: null,
      tryIt: null,
    }));
    const out = await t.service.execute(
      'change_setting',
      { field: 'name', value: { name: 'Umeed' } },
      ctx(),
    );
    const change = out.events?.[0].data as any;
    expect(change.beforeText).toBe('Untitled good bot');
    expect(change.afterText).toBe('Umeed');
  });

  it('change_setting refuses the whole list', async () => {
    const t = propose();
    const out = await t.service.execute(
      'change_setting',
      { field: 'exactAnswers', value: [] },
      ctx(),
    );
    expect(out.modelResult.error).toBe('use_set_exact_answer');
    expect(t.registry.write).not.toHaveBeenCalled();
  });
});

// Good Bots phase 3: the mistakes checklist as a copilot tool.
describe('read_mistakes', () => {
  const withMistakes = (found: unknown[] | null) =>
    new AssistantCopilotToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      found ? ({ open: jest.fn(async () => found) } as never) : undefined,
    );
  const mistake = {
    key: 'no_knowledge',
    what: 'It has nothing to answer from',
    why: 'It can only say it doesn’t know.',
    fix: 'Add a document or a website.',
    lever: 'documents_and_websites',
    blocking: false,
    left: null,
  };

  it('shows each finding as a Heads-up card and tells the model in one line', async () => {
    const outcome = await withMistakes([mistake]).execute(
      'read_mistakes',
      {},
      ctx(),
    );
    expect(outcome.modelResult).toEqual({
      ok: true,
      mistakes: [
        {
          key: 'no_knowledge',
          what: mistake.what,
          blocking: false,
          fix: mistake.fix,
        },
      ],
    });
    expect(outcome.events).toEqual([
      {
        event: 'heads_up',
        data: expect.objectContaining({
          key: 'no_knowledge',
          source: 'look_over',
        }),
      },
    ]);
    expect(outcome.summary).toBe('Found one thing to look at');
  });

  it('says none were found', async () => {
    const outcome = await withMistakes([]).execute('read_mistakes', {}, ctx());
    expect(outcome.modelResult).toMatchObject({
      ok: true,
      mistakes: [],
      note: 'No common mistakes found.',
    });
    expect(outcome.events).toEqual([]);
  });

  it('is offered only when the checklist is there', () => {
    const names = (s: AssistantCopilotToolsService) =>
      s.definitions({ interview: false }).map((d) => d.name);
    expect(names(withMistakes([]))).toContain('read_mistakes');
    expect(names(withMistakes(null))).not.toContain('read_mistakes');
  });
});

describe('read_recipes (Good Bots phase 4)', () => {
  const service = () =>
    new AssistantCopilotToolsService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

  it('lists only the recipes that are built, with what each writes and conflicts with', async () => {
    const outcome = await service().execute('read_recipes', {}, ctx());
    const result = outcome.modelResult as {
      ok: boolean;
      recipes: { id: string; changes: unknown[]; conflicts: string[] }[];
    };
    expect(result.ok).toBe(true);
    expect(result.recipes.map((r) => r.id)).toEqual([
      'answer_from_documents',
      'take_bookings',
      'guided_session',
    ]);
    expect(result.recipes[0]).toMatchObject({
      changes: [{ field: 'answerMode', value: 'documents_only' }],
      conflicts: ['practice_conversation'],
    });
    expect(outcome.summary).toBe('3 recipes');
  });

  it('is offered on every bot, and writes nothing', async () => {
    const s = service();
    expect(s.definitions({ interview: false }).map((d) => d.name)).toContain(
      'read_recipes',
    );
    const outcome = await s.execute('read_recipes', {}, ctx());
    expect(outcome.events ?? []).toEqual([]);
  });
});

describe('FIX-14DEC 7: no database words in the copilot', () => {
  it('reads a title passed as a passage id as "not found", without asking the database', async () => {
    const t = setup(async () => ({}));
    const knowledge = (t.service as any).knowledge;
    const outcome = await t.service.execute(
      'read_knowledge',
      { passageId: 'brahmaputra-mann-directory-2027' },
      ctx() as never,
    );
    expect(knowledge.readChunk).not.toHaveBeenCalled();
    expect(outcome.modelResult).toMatchObject({
      ok: false,
      error: 'not_found',
    });
  });

  it('turns a database error into plain words and keeps it out of the card', async () => {
    const { QueryFailedError } = jest.requireActual('typeorm');
    const t = setup(async () => ({}));
    (t.service as any).knowledge.readChunk = jest.fn(async () => {
      throw new QueryFailedError(
        'SELECT',
        [],
        new Error('invalid input syntax for type uuid'),
      );
    });
    const outcome = await t.service.execute(
      'read_knowledge',
      { passageId: '6f1c2b1e-0d2a-4c8e-9a51-3f2f3c1d2e4a' },
      ctx() as never,
    );
    expect(JSON.stringify(outcome)).not.toContain('uuid');
    expect(outcome.modelResult).toMatchObject({ ok: false, error: 'not_done' });
    expect(outcome.summary).toContain('nothing changed');
  });
});
