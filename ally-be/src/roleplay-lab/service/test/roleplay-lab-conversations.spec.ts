import {
  ConversationNotes,
  ConversationRun,
  conversationOf,
  cursorOf,
  cutToFit,
  parseCursor,
  sizeOf,
} from '../roleplay-lab-conversations';

const line = (seq: number, speaker: 'player' | 'character', text: string) => ({
  seq,
  t: seq * 10,
  speaker,
  text,
  interrupted: false,
});

const aRun = (over: Partial<ConversationRun> = {}): ConversationRun => ({
  runNumber: 12,
  roleplayCode: 'LAB-001',
  roleplayVersion: '0.2.1',
  startedAt: new Date('2026-12-10T10:00:00Z'),
  durationS: 120,
  endReason: 'roleplay_lab_closed_user_initiated',
  transcript: [
    line(1, 'character', 'Hello? Is this the helpline?'),
    line(2, 'player', 'Yes, I am here. What is going on tonight?'),
    {
      ...line(3, 'character', "I can't sleep, the mock is"),
      interrupted: true,
    },
    line(4, 'player', 'Take your time.'),
  ],
  activity: [
    {
      seq: 1,
      t: 1,
      agent: 'stage',
      kind: 'start',
      text: 'Priya joins',
      data: {},
    },
    {
      seq: 2,
      t: 21,
      agent: 'mind',
      kind: 'appraisal',
      text: 'validating: trust 0.30',
      data: { trust: 0.3 },
      ingredient: 'ING-005',
    },
  ],
  trimmed: null,
  ...over,
});

const notes = (over: Partial<ConversationNotes> = {}): ConversationNotes => ({
  comments: [
    {
      startSeq: 3,
      endSeq: 3,
      quote: "can't sleep",
      body: 'Symptom first: good',
    },
    { startSeq: 2, endSeq: 3, quote: 'What is going', body: 'Open question' },
  ],
  feedback: [{ rating: 4, whatWorked: 'Felt real', whatToChange: null }],
  ...over,
});

describe('conversationOf', () => {
  it("names a practice run's player, and says nothing of it for a person's run", () => {
    expect(
      conversationOf(aRun({ practicePlayer: 'warms-up' }), notes()),
    ).toMatchObject({ ref: 'LAB-001-R12', practicePlayer: 'warms-up' });
    expect(conversationOf(aRun(), notes())).not.toHaveProperty(
      'practicePlayer',
    );
    expect(
      conversationOf(aRun({ practicePlayer: null }), notes()),
    ).not.toHaveProperty('practicePlayer');
  });

  it('keeps every line, with comments on the line they start on and the feedback', () => {
    const c = conversationOf(aRun(), notes());
    expect(c).toMatchObject({
      ref: 'LAB-001-R12',
      roleplay: 'LAB-001',
      version: '0.2.1',
      playedAt: '2026-12-10T10:00:00.000Z',
      complete: true,
      linesTotal: 4,
      feedback: [{ rating: 4, whatWorked: 'Felt real', whatToChange: '' }],
    });
    expect(c.lines.map((l) => l.seq)).toEqual([1, 2, 3, 4]);
    expect(c.lines[2]).toMatchObject({ interrupted: true });
    expect(c.lines[0]).not.toHaveProperty('interrupted');
    expect(c.lines[1].comments).toEqual([
      { quote: 'What is going', comment: 'Open question', toSeq: 3 },
    ]);
    expect(c.lines[2].comments).toEqual([
      { quote: "can't sleep", comment: 'Symptom first: good' },
    ]);
    expect(c).not.toHaveProperty('part');
    expect(c).not.toHaveProperty('before');
    expect(c.lines[0]).not.toHaveProperty('then');
  });

  it('puts what each agent did after the line it followed, when asked', () => {
    const c = conversationOf(aRun(), notes(), { withActivity: true });
    expect(c.before).toEqual([
      { t: 1, agent: 'stage', kind: 'start', text: 'Priya joins' },
    ]);
    expect(c.lines[1].then).toEqual([
      {
        t: 21,
        agent: 'mind',
        kind: 'appraisal',
        text: 'validating: trust 0.30',
        ingredient: 'ING-005',
      },
    ]);
    // Structured data stays out: the text says it.
    expect(JSON.stringify(c)).not.toContain('"trust":0.3');
  });

  it('says when the worker had to drop lines', () => {
    const c = conversationOf(
      aRun({ trimmed: { transcriptLines: 7 } }),
      notes(),
    );
    expect(c.complete).toBe(false);
    expect(c.linesDropped).toBe(7);
  });

  it('goes on from a line, as a part without the feedback', () => {
    const c = conversationOf(aRun(), notes(), { fromSeq: 3 });
    expect(c.lines.map((l) => l.seq)).toEqual([3, 4]);
    expect(c.part).toEqual({ fromSeq: 3, toSeq: 4 });
    expect(c).not.toHaveProperty('feedback');
    expect(c.linesTotal).toBe(4);
  });

  it('copes with a run whose log has no lines', () => {
    const c = conversationOf(aRun({ transcript: null as never }), notes(), {
      withActivity: true,
    });
    expect(c.lines).toEqual([]);
    expect(c.before).toHaveLength(2);
  });
});

describe('cutToFit', () => {
  const long = () =>
    conversationOf(
      aRun({
        transcript: Array.from({ length: 50 }, (_, i) =>
          line(i + 1, i % 2 ? 'player' : 'character', 'w'.repeat(100)),
        ),
      }),
      notes({ comments: [] }),
    );

  it('returns it whole when it fits', () => {
    const c = long();
    expect(cutToFit(c, sizeOf(c))).toEqual({ part: c, nextSeq: null });
  });

  it('keeps the most whole lines that fit, and says where the rest starts', () => {
    const c = long();
    const room = Math.floor(sizeOf(c) / 2);
    const { part, nextSeq } = cutToFit(c, room);
    expect(sizeOf(part)).toBeLessThanOrEqual(room);
    expect(part.lines.length).toBeGreaterThan(10);
    expect(part.lines.every((l) => l.text.length === 100)).toBe(true);
    expect(nextSeq).toBe(part.lines.length + 1);
    expect(part.part).toEqual({ fromSeq: 1, toSeq: part.lines.length });
    // The first part keeps the run's feedback.
    expect(part.feedback).toHaveLength(1);
  });

  it('always moves on by at least one line', () => {
    const { part, nextSeq } = cutToFit(long(), 10);
    expect(part.lines).toHaveLength(1);
    expect(nextSeq).toBe(2);
  });

  it('numbers a later part from where it started', () => {
    const c = conversationOf(
      aRun({
        transcript: Array.from({ length: 50 }, (_, i) =>
          line(i + 1, 'player', 'w'.repeat(100)),
        ),
      }),
      notes(),
      { fromSeq: 21 },
    );
    const { part } = cutToFit(c, Math.floor(sizeOf(c) / 2));
    expect(part.part?.fromSeq).toBe(21);
    expect(part.lines[0].seq).toBe(21);
  });
});

describe('cursors', () => {
  it('round-trips', () => {
    expect(cursorOf({ runNumber: 12, seq: 40 })).toBe('R12@40');
    expect(parseCursor(' R12@40 ')).toEqual({ runNumber: 12, seq: 40 });
  });

  it('refuses anything else', () => {
    for (const bad of [
      '',
      'R12',
      '12@40',
      'R0@1',
      'R12@0',
      'LAB-001-R12@4',
      null,
    ]) {
      expect(parseCursor(bad)).toBeNull();
    }
  });
});
