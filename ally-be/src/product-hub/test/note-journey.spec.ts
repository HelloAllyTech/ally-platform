import {
  noteJourney,
  type NoteDraftRow,
  type NoteTopicRow,
} from '../notes/note-journey.rules';
import { noteTopicsOf } from '../generator/generator.rules';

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

  it('never shows a dropped draft or a lapsed card, and copes with no read stamp', () => {
    const j = noteJourney(
      { ...note, readByAgentAt: null },
      [],
      [draft({ state: 'dropped' }), draft({ state: 'lapsed' })],
      all,
    );
    expect(kinds(j)).toEqual(['posted']);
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
