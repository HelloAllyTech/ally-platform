import {
  noteJourney,
  type NoteBugRow,
  type NoteDraftRow,
  type NoteTopicRow,
  writeUpProblem,
} from '../notes/note-journey.rules';
import { bugGroupsOf, noteTopicsOf } from '../generator/generator.rules';

/** 12-24 (owner): what happened to a note, as its page tells it. */
const day = (d: number, h = 9) => new Date(Date.UTC(2026, 11, d, h));
const note = { createdAt: day(1), readByAgentAt: day(2) };
const all = { seesReason: true, opensDraft: true };
const other = {
  id: 'n2',
  authorName: 'Asha',
  body: 'Same here',
  createdAt: day(1),
};

const topic = (over: Partial<NoteTopicRow> = {}): NoteTopicRow => ({
  noteId: 'n1',
  runId: 'r1',
  themeKey: 'offline',
  title: 'Working offline',
  outcome: 'evidence',
  needNotes: 1,
  needSignals: 0,
  at: day(2),
  others: [other],
  ...over,
});
const draft = (over: Partial<NoteDraftRow> = {}): NoteDraftRow => ({
  noteId: 'n1',
  draftId: 'd1',
  title: 'Work offline',
  state: 'with_owner',
  createdAt: day(5),
  updatedAt: day(5),
  withOwnerAt: day(5),
  sources: 4,
  reactedAt: null,
  reactedByName: null,
  reactionNote: null,
  decidedAt: null,
  decidedByName: null,
  feedback: null,
  code: null,
  leaderName: null,
  stageOverride: null,
  stageOverrideAt: null,
  releasedAt: null,
  notPursuingAt: null,
  archivedAt: null,
  ...over,
});
const kinds = (j: { steps: { kind: string }[] }) => j.steps.map((s) => s.kind);

describe('what happened to a note', () => {
  it('starts with only the post, unread', () => {
    const j = noteJourney({ ...note, readByAgentAt: null }, [], [], all);
    expect(j).toEqual({
      status: 'unread',
      steps: [{ kind: 'posted', at: day(1) }],
    });
  });

  it('says only that it was read when the run kept no topic', () => {
    const j = noteJourney(note, [], [], all);
    expect(kinds(j)).toEqual(['posted', 'read']);
    expect(j.status).toBe('read');
  });

  it('groups it, says what is missing, and repeats neither when nothing changed', () => {
    const j = noteJourney(
      note,
      [topic(), topic({ runId: 'r2', at: day(3) })],
      [],
      all,
    );
    expect(kinds(j)).toEqual(['posted', 'read', 'grouped', 'not_enough']);
    expect(j.steps[3]).toMatchObject({ needNotes: 1, needSignals: 0 });
    expect(j.status).toBe('watching');
  });

  it('adds a line when the group or what is missing changes', () => {
    const j = noteJourney(
      note,
      [
        topic({ others: [] }),
        topic({ runId: 'r2', at: day(3), outcome: 'other', needNotes: 0 }),
      ],
      [],
      all,
    );
    expect(kinds(j)).toEqual([
      'posted',
      'read',
      'grouped',
      'not_enough',
      'grouped',
      'passed',
    ]);
  });

  it('follows the proposal to release, and leaves later groupings out', () => {
    const j = noteJourney(
      note,
      [topic(), topic({ runId: 'r9', at: day(9), outcome: 'other' })],
      [
        draft({
          state: 'accepted',
          decidedAt: day(6),
          decidedByName: 'Sandeep',
          code: 'OPP-0001',
          leaderName: 'Gopi',
          stageOverride: 'building',
          stageOverrideAt: day(7),
          releasedAt: day(8),
        }),
      ],
      all,
    );
    expect(kinds(j)).toEqual([
      'posted',
      'read',
      'grouped',
      'not_enough',
      'proposed',
      'accepted',
      'building',
      'released',
    ]);
    expect(j.status).toBe('released');
  });

  it('gives the written reason only to those who may read it', () => {
    const d = draft({
      state: 'rejected',
      decidedAt: day(6),
      decidedByName: 'Sandeep',
      feedback: 'Not now',
    });
    const mine = noteJourney(note, [], [d], all);
    const theirs = noteJourney(note, [], [d], {
      seesReason: false,
      opensDraft: false,
    });
    expect(mine.steps.slice(-1)[0]).toMatchObject({
      kind: 'declined',
      reason: 'Not now',
    });
    expect(theirs.steps.slice(-1)[0]).toMatchObject({
      kind: 'declined',
      by: 'Sandeep',
      reason: null,
    });
    expect(theirs.steps.find((s) => s.kind === 'proposed')).toMatchObject({
      draftId: null,
    });
    expect(theirs.status).toBe('declined');
  });

  it.each([
    ["claim without a cited signal: 'The chatbot'", 'unsourced'],
    ['a claim cites a signal the draft does not list', 'unsourced'],
    ['the reviewer found claims it could not support: x', 'unsourced'],
    ['reviewer said no to supported: a duplicate of x', 'unsourced'],
    ['reviewer said no to supported, not_duplicate: x', 'already_there'],
    ['reviewer said no to fits_strategy: no claim', 'off_strategy'],
    ['duplicate of OPP-1 (Export)', 'already_there'],
    ['a duplicate of "Export", which is open or accepted', 'already_there'],
    ['already proposed in run-1 (waiting or accepted)', 'already_there'],
    ['like rejected OPP-2, with no evidence', 'turned_down'],
    ['the product owner rejected this theme before; no', 'turned_down'],
    ['close to "Export", which was rejected, with no', 'turned_down'],
    ['below the evidence bar: 1 more signal', 'too_little'],
    ['not a good opportunity by our definitions: big', 'not_good'],
    ["question with no one to ask: 'Which'", 'unfinished'],
    ['not reviewed (budget)', 'unfinished'],
    [
      'below the evidence bar: 1 more signal; nobody was asked: it fits no strategy, a duplicate',
      'too_little',
    ],
    [null, 'unfinished'],
  ])('sorts %s as %s', (reason, kind) => {
    expect(writeUpProblem(reason)).toBe(kind);
  });

  it('still says someone was asked when the idea is refused after the answer', () => {
    const waiting = {
      kind: 'evidence' as const,
      since: day(5).toISOString(),
      understood: 'Setup is slow.',
      missing: 'Who else has it.',
      unsure: [],
    };
    const j = noteJourney(
      note,
      [topic()],
      [
        draft({
          state: 'dropped',
          updatedAt: day(6),
          dropReason: 'below the evidence bar: 1 more signal',
          waiting,
        }),
      ],
      all,
    );
    expect(j.steps.slice(-2)).toEqual([
      { kind: 'asked', at: day(5), missing: 'Who else has it.' },
      { kind: 'not_written', at: day(6), why: 'too_little' },
    ]);
  });

  it('says a write-up was refused, once per kind and never in raw words', () => {
    const refused = (d: number, dropReason: string) =>
      draft({ state: 'dropped', updatedAt: day(d), dropReason });
    const j = noteJourney(
      note,
      [topic()],
      [
        refused(6, "claim without a cited signal: 'Secret words'"),
        refused(7, "claim without a cited signal: 'Secret words'"),
        refused(8, 'duplicate of OPP-1 (Secret words)'),
      ],
      all,
    );
    expect(j.steps.slice(-2)).toEqual([
      { kind: 'not_written', at: day(7), why: 'unsourced' },
      { kind: 'not_written', at: day(8), why: 'already_there' },
    ]);
    expect(j.status).toBe('watching');
    expect(JSON.stringify(j)).not.toContain('Secret');
    // Its proposal is on the page: "it was there already" adds nothing.
    const used = noteJourney(
      note,
      [],
      [draft(), refused(8, 'already proposed in r1 (waiting)')],
      all,
    );
    expect(kinds(used)).not.toContain('not_written');
  });

  it('never shows a dropped draft as a proposal, nor a lapsed card, and copes with no read stamp', () => {
    const j = noteJourney(
      { ...note, readByAgentAt: null },
      [],
      [draft({ state: 'dropped' }), draft({ state: 'lapsed' })],
      all,
    );
    expect(kinds(j)).toEqual(['posted', 'not_written']);
    const used = noteJourney(
      { ...note, readByAgentAt: null },
      [],
      [draft()],
      all,
    );
    expect(used.status).toBe('with_owner');
  });

  it('shows the proposal that went furthest when two use the note', () => {
    const j = noteJourney(
      note,
      [],
      [
        draft({ state: 'accepted', decidedAt: day(6), code: 'OPP-0001' }),
        draft({ draftId: 'd2', state: 'rejected', decidedAt: day(7) }),
      ],
      all,
    );
    expect(j.status).toBe('roadmap');
  });
});

describe('an idea a person is asked about (12-25)', () => {
  const waiting = {
    kind: 'evidence' as const,
    since: day(6).toISOString(),
    understood: null,
    missing: 'Only one person has said so.',
    unsure: [],
  };
  const idea = (over: Partial<NoteDraftRow> = {}) =>
    draft({ state: 'waiting', withOwnerAt: null, waiting, ...over });
  const ended = (dropReason: string | null, over = {}) =>
    idea({ state: 'lapsed', updatedAt: day(8), dropReason, ...over });

  it('says what is missing while it waits, and is no proposal', () => {
    const j = noteJourney(note, [], [idea()], all);
    expect(j.steps.slice(-2)).toEqual([
      { kind: 'shortlisted', at: day(5), title: 'Work offline' },
      { kind: 'asked', at: day(6), missing: waiting.missing },
    ]);
    expect(j.status).toBe('shortlisted');
  });

  it('says it was set aside when nobody could say, and later runs count again', () => {
    const j = noteJourney(note, [topic({ at: day(7) })], [ended(null)], all);
    expect(kinds(j)).toEqual([
      'posted',
      'read',
      'shortlisted',
      'asked',
      'no_answer',
    ]);
    expect(j.status).toBe('watching');
    const again = noteJourney(
      note,
      [topic({ at: day(9), outcome: 'bug' })],
      [ended(null)],
      all,
    );
    expect(kinds(again).slice(-3)).toEqual(['no_answer', 'grouped', 'bug']);
    expect(again.status).toBe('bug');
  });

  it('gives the answer that ended it only to those who may read answers', () => {
    const d = ended('stopped:not_a_problem:q1:', {
      stopAnswer: { name: 'Asha', text: 'It was a one-off' },
    });
    const last = (viewer: typeof all) =>
      noteJourney(note, [], [d], viewer).steps.slice(-1)[0];
    expect(last(all)).toEqual({
      kind: 'not_a_problem',
      at: day(8),
      by: 'Asha',
      words: 'It was a one-off',
    });
    expect(last({ seesReason: false, opensDraft: false })).toMatchObject({
      by: 'Asha',
      words: null,
    });
    expect(noteJourney(note, [], [d], all).status).toBe('read');
  });

  it('points to the item it is the same as', () => {
    const j = noteJourney(
      note,
      [],
      [
        ended('stopped:same_as:q1:OPP-0007', {
          stopAnswer: { name: 'Asha', text: 'Same as OPP-0007' },
          sameAsTitle: 'Voice notes',
        }),
      ],
      all,
    );
    expect(j.steps.slice(-1)[0]).toEqual({
      kind: 'same_as',
      at: day(8),
      by: 'Asha',
      code: 'OPP-0007',
      title: 'Voice notes',
    });
  });

  it('follows a new proposal from the same note', () => {
    const j = noteJourney(
      note,
      [],
      [
        ended(null),
        draft({ draftId: 'd2', createdAt: day(10), withOwnerAt: day(10) }),
      ],
      all,
    );
    expect(kinds(j).slice(-2)).toEqual(['no_answer', 'proposed']);
    expect(j.status).toBe('with_owner');
  });
});

describe('the topics a run sends', () => {
  const notes = new Map([
    ['n1', { person: true, authorUserId: 1 }],
    ['pm', { person: false, authorUserId: null }],
    ['idea', { person: true, authorUserId: 1, idea: true }],
  ]);
  const raw = (over = {}) => ({
    themeKey: 't',
    title: 'T',
    outcome: 'evidence',
    needNotes: 1,
    needSignals: 0,
    noteIds: ['n1'],
    ...over,
  });

  it('keeps only people’s notes the run was given', () => {
    expect(
      noteTopicsOf(
        [raw({ noteIds: ['n1', 'n1', 'pm', 'idea', 'made-up'] })],
        notes,
        new Set(),
      ),
    ).toEqual([raw()]);
    expect(
      noteTopicsOf([raw({ noteIds: ['made-up'] })], notes, new Set()),
    ).toEqual([]);
  });

  it('says proposed only where something was written', () => {
    const sent = [raw({ outcome: 'proposed' })];
    expect(noteTopicsOf(sent, notes, new Set())[0].outcome).toBe('other');
    expect(noteTopicsOf(sent, notes, new Set(['t']))[0].outcome).toBe(
      'proposed',
    );
  });

  it('copes with an older AI service that sends none, and with junk', () => {
    expect(noteTopicsOf(undefined, notes, new Set())).toEqual([]);
    expect(noteTopicsOf([null, 3, {}], notes, new Set())).toEqual([]);
  });
});

describe('a note that looks like a bug (12-25)', () => {
  const held = topic({ outcome: 'bug', needNotes: 0 });
  const bug = (over: Partial<NoteBugRow> = {}): NoteBugRow => ({
    noteId: 'n1',
    status: 'open',
    askedUserId: 3,
    askedName: 'Asha',
    answeredAt: null,
    answeredByName: null,
    reportId: null,
    reportCode: null,
    ...over,
  });

  it('stays "looks like a bug" while someone is asked', () => {
    const j = noteJourney(note, [held], [], all, bug());
    expect(kinds(j)).toEqual(['posted', 'read', 'grouped', 'bug']);
    expect(j.status).toBe('bug');
  });

  it('shows it was reported, by whom, and links to the report', () => {
    const j = noteJourney(
      note,
      [held, topic({ runId: 'r2', at: day(6), outcome: 'other' })],
      [],
      all,
      bug({
        status: 'reported',
        answeredAt: day(3),
        answeredByName: 'Asha',
        reportId: 'rep',
        reportCode: 'OPP-9',
      }),
    );
    expect(j.status).toBe('bug_reported');
    expect(j.steps[4]).toEqual({
      kind: 'bug_reported',
      at: day(3),
      by: 'Asha',
      reportId: 'rep',
      code: 'OPP-9',
    });
  });

  it('says why a topic was left out instead of asking for more notes (12-25)', () => {
    const j = noteJourney(
      note,
      [topic({ reason: 'matches a non-goal (nongoal-3)' })],
      [],
      all,
    );
    expect(j.steps.pop()).toEqual({
      kind: 'left_out',
      at: day(2),
      why: 'not_doing',
    });
    expect(j.status).toBe('read');
    // Too little behind it is still "needs more notes", in numbers.
    const short = noteJourney(
      note,
      [topic({ reason: 'below the evidence bar: 1 more' })],
      [],
      all,
    );
    expect(kinds(short)).not.toContain('left_out');
    expect(short.status).toBe('watching');
    expect(writeUpProblem('already released as OPP-3 (Logo)')).toBe('shipped');
    expect(
      writeUpProblem(
        'mostly open Strategy questions: they are answered on Strategy',
      ),
    ).toBe('strategy_question');
  });

  it('goes back with the others once someone says it is not a bug', () => {
    const no = bug({ status: 'not_bug', answeredAt: day(3) });
    const j = noteJourney(note, [held], [], all, no);
    expect(kinds(j).pop()).toBe('not_a_bug');
    expect(j.status).toBe('watching');
    const used = noteJourney(note, [held], [draft()], all, no);
    expect(used.status).toBe('with_owner');
  });

  it('asks about every note in a held group, agents\u2019 too, but never a Roadmap idea', () => {
    const notes = new Map([
      ['a', { person: true, authorUserId: 1 }],
      ['b', { person: false, authorUserId: null }],
      ['c', { person: true, authorUserId: 1, idea: true }],
    ]);
    const raw = [
      {
        themeKey: 'x',
        title: 'X',
        outcome: 'bug',
        noteIds: ['a', 'b', 'c', 'z'],
      },
      { themeKey: 'y', title: 'Y', outcome: 'other', noteIds: ['a'] },
      { themeKey: 'w', title: 'W', outcome: 'bug', noteIds: ['a'] },
    ];
    expect(bugGroupsOf(raw, notes, new Set(['w']))).toEqual([
      { title: 'X', noteIds: ['a', 'b'] },
    ]);
    expect(bugGroupsOf(undefined, notes, new Set())).toEqual([]);
  });
});
