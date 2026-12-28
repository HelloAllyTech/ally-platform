import {
  ChangeEventService,
  FACT_CORRECTION_KIND,
  knowledgeUndoable,
  toView,
  badgeOf,
  summaryNow,
} from '../service/change-event.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import { AssistantChangeEvent } from '../entity/assistant-change-event.entity';

const event = (over: Partial<AssistantChangeEvent>): AssistantChangeEvent =>
  ({
    id: 'e1',
    chatbotId: 'c1',
    at: new Date('2026-11-03T10:00:00Z'),
    area: ChangeArea.SETTING,
    origin: ChangeOrigin.FORM,
    actor: ChangeActor.PERSON,
    userId: 7,
    field: 'tone',
    label: 'Tone',
    before: 'warm',
    after: 'formal',
    summary: 'Tone updated',
    state: ChangeState.LIVE,
    ...over,
  }) as AssistantChangeEvent;

describe('History rows', () => {
  it('offers Undo on the newest change to a field and Restore on older ones', () => {
    const newest = new Map([['tone', 'e2']]);
    const names = new Map([[7, 'Asha']]);
    expect(toView(event({ id: 'e2' }), names, newest).action).toBe('undo');
    expect(toView(event({ id: 'e1' }), names, newest).action).toBe('restore');
    expect(toView(event({ id: 'e2' }), names, newest).who).toBe('Asha');
  });

  it('never offers Undo on an undo itself, or on knowledge with no operation', () => {
    const newest = new Map([['tone', 'e1']]);
    expect(toView(event({ undoes: 'e0' }), new Map(), newest).action).toBe(
      'restore',
    );
    expect(
      toView(
        event({ area: ChangeArea.KNOWLEDGE, field: null }),
        new Map(),
        newest,
      ).action,
    ).toBeNull();
  });

  it('offers Undo on a passage operation (P8), never on a source operation or an undone one', () => {
    const knowledge = (over: Partial<AssistantChangeEvent>) =>
      event({
        area: ChangeArea.KNOWLEDGE,
        field: 'knowledge.chunk_added',
        operationId: 'op1',
        detail: { kind: 'chunk_added' },
        ...over,
      });
    expect(toView(knowledge({}), new Map(), new Map()).action).toBe('undo');
    expect(
      toView(
        knowledge({ detail: { kind: 'chunk_moved' } }),
        new Map(),
        new Map(),
      ).action,
    ).toBe('undo');
    expect(
      toView(
        knowledge({ detail: { kind: 'source_archived' } }),
        new Map(),
        new Map(),
      ).action,
    ).toBeNull();
    expect(
      toView(knowledge({ undoneBy: 'x' }), new Map(), new Map()).action,
    ).toBeNull();
    expect(
      toView(knowledge({ undoes: 'e0' }), new Map(), new Map()).action,
    ).toBeNull();
  });

  it('an applied held change no longer says it is waiting to go live', () => {
    const held = event({
      field: 'answerMode',
      label: 'How it answers',
      before: 'documents_only',
      after: 'documents_and_general',
      summary: 'How it answers changed, waiting to go live',
      state: ChangeState.APPLIED,
    });
    expect(toView(held, new Map(), new Map()).summary).toBe(
      'How it answers: Only its documents → Its documents, then general knowledge. Live now.',
    );
    expect(
      toView(
        { ...held, state: ChangeState.WAITING } as AssistantChangeEvent,
        new Map(),
        new Map(),
      ).summary,
    ).toBe(
      // FX21 TA-4: a waiting row is on a live bot, so it says "Not published yet", not "go live".
      'How it answers: Only its documents → Its documents, then general knowledge. Not published yet.',
    );
  });

  it('says every row in words, old ones too, from their stored before and after', () => {
    const view = toView(event({}), new Map(), new Map([['tone', 'e1']]));
    expect(view.summary).toBe('How it sounds: Warm → Formal. Live now.');
    // The title shows the whole before and after: Details would repeat it.
    expect(view.valuesInTitle).toBe(true);
    const notes = toView(
      event({
        field: 'ownerNotes',
        label: 'Notes it knows',
        before: 'Our clinic opens at nine. '.repeat(4),
        after: 'Our clinic opens at ten. '.repeat(4),
        summary: 'Notes it knows updated',
      }),
      new Map(),
      new Map(),
    );
    expect(notes.summary).toMatch(/^Notes it knows edited: “/);
    expect(notes.valuesInTitle).toBe(false);
  });

  it('says who made each change, "You" for the reader', () => {
    const names = new Map([[7, 'Asha']]);
    const newest = new Map([['tone', 'e1']]);
    expect(toView(event({}), names, newest, { viewerId: 7 }).by).toBe('You');
    expect(toView(event({}), names, newest, { viewerId: 5 }).by).toBe('Asha');
    expect(
      toView(event({ origin: ChangeOrigin.COPILOT }), names, newest, {
        viewerId: 7,
      }).by,
    ).toBe('The copilot, after you approved it');
  });

  it('an older change that was replaced went live; a draft’s changes are not live', () => {
    const inForce = new Map([['tone', 'e2']]);
    expect(
      toView(event({ id: 'e1' }), new Map(), inForce, { inForce }).summary,
    ).toBe('How it sounds: Warm → Formal. Went live.');
    expect(
      toView(event({ id: 'e2' }), new Map(), inForce, { inForce }).summary,
    ).toBe('How it sounds: Warm → Formal. Live now.');
    expect(
      toView(event({}), new Map(), new Map(), { botLive: false }).summary,
    ).toBe('How it sounds: Warm → Formal.');
  });

  it('never sends a secret’s value', () => {
    const view = toView(
      event({
        field: 'apiKey',
        label: 'API key',
        before: 'sk-old',
        after: 'sk-new',
        summary: 'API key updated',
      }),
      new Map(),
      new Map(),
    );
    expect(view.before).toBe('Hidden');
    expect(view.after).toBe('Hidden');
    expect(view.summary).not.toMatch(/sk-/);
  });

  it('labels knowledge "Live now" and staged settings "Waiting"', () => {
    expect(
      badgeOf({ area: ChangeArea.KNOWLEDGE, state: ChangeState.LIVE }),
    ).toBe('live_now');
    expect(
      badgeOf({ area: ChangeArea.SETTING, state: ChangeState.WAITING }),
    ).toBe('waiting');
    expect(
      badgeOf({ area: ChangeArea.SETTING, state: ChangeState.LIVE }),
    ).toBeNull();
  });

  it('labels a passage waiting for Apply "Waiting", never "Live now" (Good Bots phase 2)', () => {
    expect(
      badgeOf({ area: ChangeArea.KNOWLEDGE, state: ChangeState.WAITING }),
    ).toBe('waiting');
    expect(
      badgeOf({ area: ChangeArea.KNOWLEDGE, state: ChangeState.DISCARDED }),
    ).toBeNull();
    expect(
      summaryNow({
        area: ChangeArea.KNOWLEDGE,
        field: 'knowledge.chunk_added',
        after: { text: 'Parking is free.' },
        summary: 'Added a passage, waiting to go live',
        state: ChangeState.APPLIED,
      }),
    ).toBe('Added a passage: “Parking is free.” Live now.');
  });
});

describe('Apply settles the waiting passages it made live (Good Bots phase 2)', () => {
  it('marks only those passages’ waiting rows applied', async () => {
    const qb: Record<string, jest.Mock> = {
      execute: jest.fn(async () => ({ affected: 1 })),
    };
    for (const step of ['update', 'set', 'where', 'andWhere']) {
      qb[step] = jest.fn(() => qb);
    }
    const update = jest.fn();
    const repo = { createQueryBuilder: () => qb, update };
    const service = new ChangeEventService({
      manager: { getRepository: () => repo },
    } as never);
    await service.onApplied({
      chatbotId: 'c1',
      fields: ['sources'],
      passages: ['p1', 'p2'],
    });
    expect(qb.set).toHaveBeenCalledWith({ state: ChangeState.APPLIED });
    expect(qb.where).toHaveBeenCalledWith(expect.any(String), {
      chatbotId: 'c1',
      waiting: ChangeState.WAITING,
      area: ChangeArea.KNOWLEDGE,
    });
    expect(qb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('chunkId'),
      {
        passages: ['p1', 'p2'],
      },
    );
    // The settings rows by field, as before.
    expect(update).toHaveBeenCalled();

    qb.execute.mockClear();
    await service.onApplied({ chatbotId: 'c1', fields: ['tone'] });
    expect(qb.execute).not.toHaveBeenCalled();
  });
});

describe('A reorganise switch in the History (P9)', () => {
  const switched = (over: Partial<AssistantChangeEvent> = {}) =>
    event({
      area: ChangeArea.KNOWLEDGE,
      field: 'knowledge.book_regrouped',
      label: 'Knowledge',
      operationId: 'op-regroup',
      detail: { kind: 'book_regrouped', regroupId: 'r1' },
      at: new Date('2026-11-20T10:00:00Z'),
      ...over,
    });
  const day = 86_400_000;
  const at = switched().at.getTime();

  it('offers Undo for the same 7 days as the Reorganise panel, then not', () => {
    expect(knowledgeUndoable(switched(), new Date(at + 6 * day))).toBe(true);
    expect(knowledgeUndoable(switched(), new Date(at + 7 * day))).toBe(false);
    expect(knowledgeUndoable(switched({ undoneBy: 'u1' }))).toBe(false);
    expect(knowledgeUndoable(switched({ operationId: null }))).toBe(false);
    // The undo's own row is never offered an Undo.
    expect(
      knowledgeUndoable(
        switched({ detail: { kind: 'book_regroup_undone', undoes: 'op' } }),
        new Date(at + day),
      ),
    ).toBe(false);
    expect(
      toView(switched({ at: new Date() }), new Map(), new Map()).action,
    ).toBe('undo');
  });

  it('an undone reorganise marks the switch’s own History entry, wherever it was undone', async () => {
    const service = new ChangeEventService({} as never);
    const record = jest
      .spyOn(service, 'record')
      .mockResolvedValue({ id: 'row-undo' } as AssistantChangeEvent);
    const mark = jest
      .spyOn(service, 'markOperationUndone')
      .mockResolvedValue(undefined);
    const input = {
      chatbotId: 'c1',
      area: ChangeArea.KNOWLEDGE,
      origin: ChangeOrigin.FORM,
      actor: ChangeActor.PERSON,
      summary: 'Undid the reorganise',
    };
    await service.onChange({
      ...input,
      detail: { kind: 'book_regroup_undone', undoes: 'op-regroup' },
    });
    expect(record).toHaveBeenCalled();
    expect(mark).toHaveBeenCalledWith('c1', 'op-regroup', 'row-undo');

    mark.mockClear();
    await service.onChange({ ...input, detail: { kind: 'chunk_added' } });
    expect(mark).not.toHaveBeenCalled();
  });
});

describe('OX1: a fact correction in the History', () => {
  const row = (over: Record<string, unknown> = {}) =>
    ({
      area: ChangeArea.KNOWLEDGE,
      operationId: null,
      undoneBy: null,
      undoes: null,
      detail: { kind: FACT_CORRECTION_KIND },
      ...over,
    }) as never;

  it('offers Undo until it is undone', () => {
    expect(knowledgeUndoable(row())).toBe(true);
    expect(knowledgeUndoable(row({ undoneBy: 'u1' }))).toBe(false);
  });
});
