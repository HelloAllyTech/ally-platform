import { InterviewStore } from '../interview/interview.store';

/**
 * 12-10: correcting an earlier answer carries its evidence over to the corrected words, so the
 * PRD writer reads what the person says now (it used to keep quoting the old words).
 */
describe('Product Hub: a corrected answer carries its evidence (chunk 10p)', () => {
  const IDEA = '00000000-0000-4000-8000-0000000000aa';
  const PIECE = '00000000-0000-4000-8000-0000000000bb';
  const OLD =
    'Tamil, Hindi and Kannada roleplays sound weaker than English ones.';
  const NEW = 'Only Hindi roleplays sound weaker; Tamil and Kannada are fine.';

  const fakeDb = (evidence: { id: string; quote: string }[]) => {
    const calls: { sql: string; params: unknown[] }[] = [];
    const m = {
      query: async (sql: string, params: unknown[] = []) => {
        calls.push({ sql, params });
        if (sql.includes('FOR UPDATE'))
          return [{ answer: OLD, ideaPieceId: PIECE }];
        if (sql.includes('UPDATE "product_hub_interview_questions"'))
          return [[{ id: 'q1' }], 1];
        if (sql.includes('FROM "product_hub_criterion_evidence"'))
          return evidence.map((e) => ({
            ...e,
            ideaPieceId: PIECE,
            criterionKey: 'names_who',
            criteriaSetId: 'set-1',
            grade: 'met',
            counts: true,
          }));
        return [];
      },
    };
    const db = { transaction: async (fn: (x: unknown) => unknown) => fn(m) };
    return { db, calls };
  };

  it('withdraws the evidence quoting the old words and records it again with the new ones', async () => {
    const { db, calls } = fakeDb([
      { id: 'e1', quote: OLD },
      { id: 'e2', quote: 'Hindi and Kannada roleplays sound weaker' },
      { id: 'e3', quote: 'Costs went up last quarter.' },
    ]);
    const ok = await new InterviewStore(db as never).correctAnswer(
      IDEA,
      'q1',
      NEW,
      7,
    );
    expect(ok).toBe(true);
    const withdraw = calls.find((c) =>
      c.sql.includes('"withdrawnReason" = \'The answer was corrected.\''),
    );
    expect(withdraw?.params).toEqual([7, ['e1', 'e2']]);
    const inserts = calls.filter((c) =>
      c.sql.includes('INSERT INTO "product_hub_criterion_evidence"'),
    );
    expect(inserts).toHaveLength(2);
    for (const i of inserts)
      expect(i.params).toEqual([
        IDEA,
        PIECE,
        'names_who',
        'set-1',
        'met',
        NEW,
        7,
        true,
      ]);
  });

  it('changes no evidence when none quotes the old words', async () => {
    const { db, calls } = fakeDb([
      { id: 'e3', quote: 'Costs went up last quarter.' },
    ]);
    await new InterviewStore(db as never).correctAnswer(IDEA, 'q1', NEW, 7);
    expect(calls.some((c) => c.sql.includes('withdrawnReason'))).toBe(false);
    expect(
      calls.some((c) =>
        c.sql.includes('INSERT INTO "product_hub_criterion_evidence"'),
      ),
    ).toBe(false);
  });
});
