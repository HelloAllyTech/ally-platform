import { caseEvidence } from '../generator/case-evidence.rules';

/** Piece 12: a generated draft's answers become evidence, settled as the owner decided 12-18. */
describe('caseEvidence (piece 12)', () => {
  const keys = new Set(['for_whom', 'what_hurts', 'aim', 'scope']);
  const signals = [
    {
      ref: 's1',
      source: 'notes',
      sourceRef: 'note:a',
      quote: 'Lost my draft',
      noteAuthorUserId: 7,
    },
    {
      ref: 's2',
      source: 'notes',
      sourceRef: 'note:b',
      quote: 'Same here',
      noteAuthorUserId: 7,
    },
    { ref: 's3', source: 'quality_judges', sourceRef: 'judge:x', quote: null },
  ];
  const draft = {
    prd: {
      for_whom: 'Field counsellors',
      what_hurts: 'They lose work offline',
      aim: 'Work survives a dropped network',
      unknown_key: 'ignored',
    },
    claims: [
      { section: 'for_whom', text: 'c', signalRefs: ['s1', 's3'] },
      { section: 'what_hurts', text: 'c', signalRefs: ['s1', 's2', 'nope'] },
    ],
    questions: [
      {
        text: 'Where does it stop?',
        criterionKey: 'scope',
        status: 'answered',
        answer: { text: 'Sessions only', userId: 9 },
      },
      { text: 'Q?', criterionKey: 'aim', status: 'asked', answer: null },
    ],
  };

  it('two people or sources settle an answer; one, or none, leaves it partly met', () => {
    const rows = caseEvidence(draft, signals, keys);
    const answer = (k: string) =>
      rows.find(
        (r) =>
          r.criterionKey === k &&
          r.recordedBy === 'code_check' &&
          r.kind === 'answer',
      );
    expect(answer('for_whom')?.grade).toBe('met'); // a person and a judge figure
    expect(answer('what_hurts')?.grade).toBe('partly_met'); // two notes, one person
    expect(answer('aim')?.grade).toBe('partly_met'); // No source yet
    expect(rows.some((r) => r.criterionKey === 'unknown_key')).toBe(false);
  });

  it('what the code and docs say is shown, but never settles an answer', () => {
    const fact = {
      ref: 'f1',
      source: 'codebase',
      sourceRef: 'codebase:change/12',
      quote: 'Weekly report',
    };
    const rows = caseEvidence(
      {
        ...draft,
        claims: [{ section: 'for_whom', text: 'c', signalRefs: ['s1', 'f1'] }],
      },
      [...signals, fact],
      keys,
    ).filter((r) => r.criterionKey === 'for_whom');
    expect(rows.every((r) => r.grade === 'partly_met')).toBe(true);
    expect(rows.map((r) => r.sourceLabel)).toContain(
      'Code and docs · Weekly report',
    );
  });

  it("an answer the agent's own check found not met never counts as met, whatever it cites", () => {
    const checked = (met: boolean) =>
      caseEvidence(
        { ...draft, reviewer: { checklist: [{ key: 'for_whom', met }] } },
        signals,
        keys,
      ).filter((r) => r.criterionKey === 'for_whom');
    expect(checked(true).every((r) => r.grade === 'met')).toBe(true);
    expect(checked(false).length).toBeGreaterThan(0);
    expect(checked(false).every((r) => r.grade === 'partly_met')).toBe(true);
    // A person's own answer still settles it.
    const person = caseEvidence(
      { ...draft, reviewer: { checklist: [{ key: 'scope', met: false }] } },
      signals,
      keys,
    ).find((r) => r.criterionKey === 'scope');
    expect(person?.grade).toBe('met');
  });

  it('each cited signal is a source row with a readable label and the answer’s grade', () => {
    const rows = caseEvidence(draft, signals, keys).filter(
      (r) => r.kind === 'source',
    );
    expect(rows.map((r) => [r.criterionKey, r.sourceRef, r.grade])).toEqual([
      ['for_whom', 'note:a', 'met'],
      ['for_whom', 'judge:x', 'met'],
      ['what_hurts', 'note:a', 'partly_met'],
      ['what_hurts', 'note:b', 'partly_met'],
    ]);
    expect(rows[0].sourceLabel).toBe('Hub note · Lost my draft');
    expect(rows[1].sourceLabel).toBe('Quality judges');
    expect(
      rows.every((r) => r.recordedByCheck === 'hub_agent' && r.counts),
    ).toBe(true);
  });

  it('a person’s answer to a question naming the criterion is their answer; an unanswered one is nothing', () => {
    const person = caseEvidence(draft, signals, keys).filter(
      (r) => r.recordedBy === 'person',
    );
    expect(person).toEqual([
      expect.objectContaining({
        criterionKey: 'scope',
        kind: 'answer',
        grade: 'met',
        recordedByUserId: 9,
        quote: 'Where does it stop? Sessions only',
      }),
    ]);
  });
});
