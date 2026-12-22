import { ShelfAddService } from '../shelf-add.service';
import { officialParts, ANSWER_TO_FILL } from '../official-parts';
import { previewOf, type PendingPart } from '../pending-parts';
import type { ShelfPart } from '../part-format';

const part = (key: string): ShelfPart =>
  structuredClone(officialParts().find((p) => p.key === key)!.part);

/** A part that needs no clinician and adds two lists and their scoped rules. */
const SHIFTS = 'list:volunteer_shifts+shift_bookings';

function build(opts: {
  live: boolean;
  waiting?: PendingPart[];
  lists?: { key: string; fields: { key: string }[] }[];
  rules?: string[];
  crisis?: string | null;
}) {
  const editField = jest.fn().mockResolvedValue(undefined);
  const install = jest.fn().mockResolvedValue(undefined);
  const markLive = jest.fn().mockResolvedValue(undefined);
  const save = jest.fn(async (row) => ({ id: 'use-1', ...row }));
  const ctx = {
    chatbot: { id: 'bot-1', settings: {}, safetyPack: null },
    draft: { draftConfig: { pendingParts: opts.waiting ?? [] } },
    live: opts.live,
  };
  const service = new ShelfAddService(
    { uses: { save, update: jest.fn() } } as never,
    { install, markLive } as never,
    { forChatbot: jest.fn().mockResolvedValue(ctx), editField } as never,
    {
      listLists: jest
        .fn()
        .mockResolvedValue(
          (opts.lists ?? []).map((l) => ({ ...l, deleted_at: null })),
        ),
    } as never,
    {
      list: jest
        .fn()
        .mockResolvedValue((opts.rules ?? []).map((key) => ({ key }))),
    } as never,
    {
      live: jest.fn().mockResolvedValue([]),
      crisisQuestion: jest.fn().mockResolvedValue(opts.crisis ?? null),
    } as never,
  );
  const from = { partId: 'part-1', version: 1, userId: 7 };
  return { service, ctx, editField, install, markLive, save, from };
}

describe('MESH5 adding a part (decision 1)', () => {
  const before = process.env.MESH_SHELF_ENABLED;
  beforeAll(() => (process.env.MESH_SHELF_ENABLED = 'true'));
  afterAll(() => (process.env.MESH_SHELF_ENABLED = before));

  it('a draft bot gets the part at once', async () => {
    const t = build({ live: false });
    const out = await t.service.addPart(
      t.ctx as never,
      part(SHIFTS),
      [],
      {},
      t.from,
    );
    expect(out.status).toBe('added');
    expect(t.install).toHaveBeenCalledTimes(1);
    expect(t.editField).not.toHaveBeenCalled();
    expect(t.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'live' }),
    );
  });

  it('a live bot keeps the part in the working copy until Publish', async () => {
    const t = build({ live: true });
    const out = await t.service.addPart(
      t.ctx as never,
      part(SHIFTS),
      [],
      {},
      t.from,
    );
    expect(out.status).toBe('waiting');
    expect(t.install).not.toHaveBeenCalled();
    const [, field, value] = t.editField.mock.calls[0];
    expect(field).toBe('pendingParts');
    expect(value).toHaveLength(1);
    expect(value[0]).toEqual(
      expect.objectContaining({ useId: 'use-1', partId: 'part-1' }),
    );
    expect(t.save).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'waiting', liveAt: null }),
    );
  });

  it('a clash with a waiting part is shown, and nothing is saved', async () => {
    const first = build({ live: true });
    await first.service.addPart(
      first.ctx as never,
      part(SHIFTS),
      [],
      {},
      first.from,
    );
    const waiting = first.editField.mock.calls[0][2] as PendingPart[];
    const t = build({ live: true, waiting });
    const out = await t.service.addPart(
      t.ctx as never,
      part(SHIFTS),
      [],
      {},
      t.from,
    );
    expect(out.status).toBe('clashes');
    expect(t.save).not.toHaveBeenCalled();
    expect(t.editField).not.toHaveBeenCalled();
  });

  it('an official exact answer must be written before it is added', async () => {
    const t = build({ live: true });
    const supporters = part('exact_answers:supporters');
    const out = await t.service.addPart(
      t.ctx as never,
      supporters,
      [],
      {},
      t.from,
    );
    expect(out.status).toBe('problems');
    expect(t.save).not.toHaveBeenCalled();

    const body = supporters.body as { answers: { question: string }[] };
    const answers = Object.fromEntries(
      body.answers.map((a) => [a.question, 'Our answer.']),
    );
    const done = await t.service.addPart(
      t.ctx as never,
      part('exact_answers:supporters'),
      [],
      answers,
      t.from,
    );
    expect(done.status).toBe('waiting');
    const [, field, value] = t.editField.mock.calls[0];
    expect(field).toBe('exactAnswers');
    expect(JSON.stringify(value)).not.toContain(ANSWER_TO_FILL);
  });

  it('a crisis question is refused before any row is written', async () => {
    const t = build({ live: true, crisis: 'This reads as a crisis.' });
    const supporters = part('exact_answers:supporters');
    const body = supporters.body as { answers: { question: string }[] };
    const answers = Object.fromEntries(
      body.answers.map((a) => [a.question, 'Our answer.']),
    );
    const out = await t.service.addPart(
      t.ctx as never,
      supporters,
      [],
      answers,
      t.from,
    );
    expect(out).toEqual({
      status: 'problems',
      problems: [{ path: 'answers', message: 'This reads as a crisis.' }],
    });
    expect(t.save).not.toHaveBeenCalled();
    expect(t.editField).not.toHaveBeenCalled();
  });

  it('a helper is refused here (it has its own card)', async () => {
    const t = build({ live: true });
    const out = await t.service.addPart(
      t.ctx as never,
      part('helper:translate'),
      [],
      {},
      t.from,
    );
    expect(out.status).toBe('problems');
  });
});

describe('MESH5 Try it sees waiting parts', () => {
  it('reads waiting rules and a waiting session; lists add nothing', () => {
    const rule = part('rule:no_eligibility_verdict');
    const steps = officialParts().find((p) => p.part.body.kind === 'steps')!;
    const shifts = part(SHIFTS);
    const wrap = (p: ShelfPart): PendingPart => ({
      useId: null,
      partId: null,
      version: null,
      part: p,
      addedAt: '2026-12-18T00:00:00Z',
    });
    const out = previewOf([wrap(shifts), wrap(rule), wrap(steps.part)]);
    const listRules =
      shifts.body.kind === 'list' ? (shifts.body.rules ?? []).length : 0;
    const ruleCount = rule.body.kind === 'rule' ? rule.body.rules.length : 0;
    expect(out.rules).toHaveLength(listRules + ruleCount);
    expect(out.rules.every((r) => r.on && r.mode === 'live')).toBe(true);
    expect(out.session).toEqual(
      steps.part.body.kind === 'steps' ? steps.part.body.script : null,
    );
  });

  it('nothing waiting means nothing extra', () => {
    expect(previewOf([])).toEqual({ rules: [], session: undefined });
  });
});
