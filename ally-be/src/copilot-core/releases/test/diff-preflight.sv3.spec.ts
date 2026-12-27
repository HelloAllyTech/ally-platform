import { BehaviourDiffService } from '../behaviour-diff.service';
import { DiffCapService, MemoryDiffCapStore } from '../diff-cap';
import { checkChangesTool } from '../release-tools';

/**
 * SV3-4 (E-29b): on MT Arogya Mitra a $1.38 behaviour check ran, then Publish refused the owner's
 * rule. The owner texts are judged before a check starts: a refusal is said at once, naming the
 * change, and no check is run or counted.
 */
const ctx = {
  live: true,
  chatbot: { id: 'bot-1', createdBy: 7 },
  draft: { id: 'draft-1', version: 3, draftConfig: { safetyPackId: null } },
};
const CHANGES = [
  {
    field: 'ownerNotes',
    live: '',
    working: 'never suggest or change a medicine or dose',
    safetyRelevant: true,
  },
  {
    field: 'languages',
    live: ['en'],
    working: ['en', 'mr'],
    safetyRelevant: true,
  },
];

const build = (check: jest.Mock | undefined) => {
  const db = { query: jest.fn(async () => [{ id: 'diff-1' }]) };
  const cap = DiffCapService.over(new MemoryDiffCapStore());
  const hold = jest.spyOn(cap, 'hold');
  const service = new BehaviourDiffService(
    db as never,
    {
      forChatbot: jest.fn(async () => ctx),
      pending: jest.fn(async () => ({ changes: CHANGES })),
    } as never,
    {} as never,
    {} as never,
    { ensureBaseline: jest.fn(async () => ({ number: 1 })) } as never,
    cap,
    {} as never,
    {} as never,
    check ? ({ check } as never) : undefined,
  );
  jest.spyOn(service, 'latest').mockResolvedValue(null);
  (service as unknown as { run: jest.Mock }).run = jest.fn();
  return { service, hold, db };
};

describe('SV3-4: owner texts are judged before a behaviour check', () => {
  it('a refused owner text stops the check before it is held or run', async () => {
    const check = jest.fn(async () => ({
      ok: false,
      errorCode: 'safety_conflict',
      field: 'ownerNotes',
      message: 'It tells the chatbot to avoid medical dosing questions.',
    }));
    const { service, hold, db } = build(check);
    await expect(service.start('bot-1', 7, 'mr')).resolves.toEqual({
      refused: true,
      field: 'ownerNotes',
      message: 'It tells the chatbot to avoid medical dosing questions.',
    });
    expect(hold).not.toHaveBeenCalled();
    expect(db.query).not.toHaveBeenCalled();
    // Only owner texts, in the builder's language; the language crisis suite waits for Publish.
    const sent = (check.mock.calls[0] as unknown as [Record<string, any>])[0];
    expect(sent.changes.map((c: { field: string }) => c.field)).toEqual([
      'ownerNotes',
    ]);
    expect(sent.language).toBe('mr');
  });

  it('starts the check when the texts pass, or when the judge cannot be reached', async () => {
    for (const check of [
      jest.fn(async () => ({ ok: true, warnings: [] })),
      jest.fn(async () => {
        throw new Error('down');
      }),
      jest.fn(async () => ({
        ok: false,
        errorCode: 'check_unavailable',
        field: 'ownerNotes',
        message: 'x',
      })),
    ]) {
      const { service, hold } = build(check);
      await expect(service.start('bot-1', 7, 'en')).resolves.toMatchObject({
        started: true,
        checksLeft: expect.any(Number),
      });
      expect(hold).toHaveBeenCalled();
    }
  });
});

describe('SV3-4: the Copilot says the refusal, naming the change, and who pays first', () => {
  const deps = (started: unknown) => ({
    access: { assertMember: jest.fn() },
    releases: {
      startDiff: jest.fn(async () => started),
      botName: jest.fn(async () => 'MT Arogya Mitra'),
    },
  });
  const claims = { chatbotId: 'bot-1', userId: 7 } as never;

  it('names the refused change and says no check was run', async () => {
    const out = await checkChangesTool(
      deps({
        refused: true,
        field: 'ownerNotes',
        message: 'It tells the chatbot to avoid medical dosing questions.',
      }) as never,
      claims,
      { language: 'en' },
    );
    expect(out).toMatchObject({ ok: false, field: 'ownerNotes' });
    expect(out.refused).toContain('Your notes');
    expect(out.refused).toContain('avoid medical dosing questions');
    expect(out.refused).toContain('No check was run');
  });

  it('says Ally pays and how many checks are left when one starts', async () => {
    const out = await checkChangesTool(
      deps({ started: true, id: 'd1', checksLeft: 2 }) as never,
      claims,
      { language: 'en' },
    );
    expect(out.items).toEqual([
      expect.objectContaining({ text_id: 'BD-12' }),
      { text_id: 'BD-17', values: { left: 2 } },
    ]);
  });
});
