import { cardProblem } from '../decision-cards/decision-cards.rules';
import { DecisionCardsService } from '../decision-cards/decision-cards.service';
import {
  BUG_QUESTION_SOURCE,
  bugCard,
  type BugNote,
} from '../bug-questions/bug-questions.rules';
import { HubBugQuestionsService } from '../bug-questions/bug-questions.service';
import type {
  BugQuestionRow,
  BugQuestionStorePort,
} from '../bug-questions/bug-questions.store';
import { MemoryCards } from './decision-cards.fake';

/** "Looks like a bug" (12-25, owner): who is asked, what each answer does, what is remembered. */
const OWNER = 1;
const OWNER2 = 2;
const WRITER = 3;
const OTHER = 4;
const NO_HUB = 9;

const note = (
  id: string,
  authorUserId: number | null,
  body: string,
): BugNote => ({
  id,
  source: authorUserId == null ? 'pm_agent' : 'person',
  authorUserId,
  authorName: authorUserId == null ? null : `User ${authorUserId}`,
  body,
});

/** The notes a run may name, oldest first. */
const NOTES: BugNote[] = [
  note('agent', null, 'Exports fail for three sites'),
  note('n1', WRITER, 'The export shows an error'),
  note('n2', OTHER, 'Export is broken for me too'),
  note('n3', OTHER, 'Still broken today'),
  note('x', NO_HUB, 'Login page is blank'),
];

class MemoryBugs implements BugQuestionStorePort {
  rows: (BugQuestionRow & { answeredAt?: Date; report?: { id: string } })[] =
    [];
  linked = new Map<string, string>();
  done = new Set<string>();
  constructor(private readonly cards: MemoryCards) {}
  private by = (id: string) => this.rows.find((r) => r.id === id)!;
  async notes(ids: string[]) {
    return NOTES.filter((n) => ids.includes(n.id));
  }
  async notesOf(q: string) {
    return NOTES.filter((n) => this.linked.get(n.id) === q);
  }
  takenUp = jest.fn(async () => [] as string[]);
  async links(ids: string[]) {
    return ids
      .filter((id) => this.linked.has(id))
      .map((noteId) => {
        const questionId = this.linked.get(noteId)!;
        return {
          noteId,
          questionId,
          status: this.by(questionId).status,
          reportDone: this.done.has(questionId),
        };
      });
  }
  async create(q: { noteIds: string[]; askedUserId: number | null }) {
    const row: BugQuestionRow = {
      id: `q${this.rows.length + 1}`,
      status: 'open',
      askedUserId: q.askedUserId,
      askedAt: new Date('2026-12-21T04:00:00Z'), // a Monday
      answeredBy: null,
    };
    this.rows.push(row);
    q.noteIds.forEach((n) => this.linked.set(n, row.id));
    return { ...row };
  }
  async addNotes(q: string, ids: string[]) {
    ids.forEach((n) => this.linked.set(n, q));
  }
  async open() {
    return this.rows.filter((r) => r.status === 'open').map((r) => ({ ...r }));
  }
  async unfiled(before: Date) {
    return this.rows.filter(
      (r) => r.status === 'reported' && !r.report && r.answeredAt! < before,
    );
  }
  async toOwners(id: string, now: Date) {
    Object.assign(this.by(id), { askedUserId: null, askedAt: now });
  }
  async settle(
    id: string,
    status: 'reported' | 'not_bug',
    answeredBy: number,
    answeredAt: Date,
  ) {
    if (this.by(id).status !== 'open') return null;
    return Object.assign(this.by(id), { status, answeredBy, answeredAt });
  }
  async reopen(id: string) {
    Object.assign(this.by(id), { status: 'open', answeredBy: null });
  }
  async setReport(id: string, report: { id: string }) {
    this.by(id).report = report;
  }
  async withdraw(id: string) {
    this.by(id).status = 'withdrawn';
    for (const [n, q] of this.linked) if (q === id) this.linked.delete(n);
  }
  async openCardRefs(id: string) {
    return this.cards.rows
      .filter((c) => c.status === 'open' && c.externalRef.startsWith(`${id}:`))
      .map((c) => c.externalRef);
  }
  async tenantOf() {
    return 'tenant';
  }
  async reminderWorkingDays() {
    return 2;
  }
}

const make = (
  hub = [OWNER, OWNER2, WRITER, OTHER],
  owners = [OWNER, OWNER2],
) => {
  const holders = new Set(hub);
  const toggles = { hasToggle: async (id: number) => holders.has(id) } as never;
  const cardStore = new MemoryCards();
  const cards = new DecisionCardsService(cardStore, toggles);
  const store = new MemoryBugs(cardStore);
  const file = jest.fn<
    Promise<{ id: string; code: string | null; queued: boolean }>,
    [{ userId: number; words: string }]
  >(async () => ({
    id: 'report-1',
    code: 'OPP-0001',
    queued: true,
  }));
  const service = new HubBugQuestionsService(
    store,
    cards,
    { ownerIds: async () => owners },
    { file, on: async () => false } as never,
    toggles,
  );
  service.onModuleInit();
  const open = () =>
    cardStore.rows
      .filter((c) => c.status === 'open')
      .map((c) => c.recipientUserId);
  const card = (userId: number) =>
    cardStore.rows.find(
      (c) => c.recipientUserId === userId && c.status === 'open',
    )!;
  const answer = (userId: number, optionKey: string) =>
    cards.answer(userId, card(userId).id, { optionKey });
  return {
    service,
    cards,
    cardStore,
    store,
    file,
    open,
    card,
    answer,
    holders,
  };
};
const exportBug = { title: 'Export fails', noteIds: ['n1', 'n2'] };

describe('the card', () => {
  it('is valid, shows the note’s words, and recommends neither answer', () => {
    const c = bugCard('q1', [NOTES[2], NOTES[1]], WRITER);
    expect(cardProblem(c)).toBeNull();
    expect(c.context).toBe('Export is broken for me too');
    expect(c.options.map((o) => o.label)).toEqual(['Report bug', 'Not a bug']);
    expect(c.options.some((o) => o.recommended)).toBe(false);
    expect(c.sources.map((s) => [s.label, s.url])).toEqual([
      ["User 4's note", '/product-hub/notes/n2'],
      ['Your note', '/product-hub/notes/n1'],
    ]);
  });

  it('is valid for an agent’s note and for a very long one', () => {
    expect(cardProblem(bugCard('q1', [NOTES[0]], OWNER))).toBeNull();
    const long = note('n1', WRITER, 'x'.repeat(5000));
    expect(cardProblem(bugCard('q1', [long], WRITER))).toBeNull();
  });
});

describe('who is asked', () => {
  it('asks the first writer only, once, however many runs hold it', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.service.afterRun([exportBug], []);
    expect(t.open()).toEqual([WRITER]);
    expect(t.card(WRITER).title).toBe('Your note looks like a bug. Report it?');
    expect(t.file).not.toHaveBeenCalled();
  });

  it('adds a later note about the same problem without a second card', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.service.afterRun(
      [{ title: 'Export fails', noteIds: ['n1', 'n2', 'n3'] }],
      [],
    );
    expect(t.open()).toEqual([WRITER]);
    await t.answer(WRITER, 'not_bug');
    expect((await t.service.answers(['n3'])).get('n3')).toBe('not_bug');
  });

  it('asks the product owners about an agent’s note, or a writer without the Hub', async () => {
    const t = make();
    await t.service.afterRun(
      [
        { title: 'Sites', noteIds: ['agent'] },
        { title: 'Login', noteIds: ['x'] },
      ],
      [],
    );
    expect(t.open()).toEqual([OWNER, OWNER2, OWNER, OWNER2]);
    expect(t.cardStore.rows.some((c) => c.recipientUserId === NO_HUB)).toBe(
      false,
    );
  });

  it('moves to the product owners after two working days, not before', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.service.advance(new Date('2026-12-22T04:00:00Z'));
    expect(t.open()).toEqual([WRITER]);
    await t.service.advance(new Date('2026-12-23T05:00:00Z'));
    expect(t.open()).toEqual([OWNER, OWNER2]);
    // It never goes round again.
    await t.service.advance(new Date('2026-12-31T05:00:00Z'));
    expect(t.open()).toEqual([OWNER, OWNER2]);
  });

  it('leaves the card with a writer who is a product owner, and asks the others too', async () => {
    const t = make(undefined, [WRITER, OWNER]);
    await t.service.afterRun([exportBug], []);
    await t.service.advance(new Date('2026-12-23T05:00:00Z'));
    expect(t.open()).toEqual([WRITER, OWNER]);
  });

  it('moves on at once when the writer loses the Hub', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    t.holders.delete(WRITER);
    await t.service.advance(new Date('2026-12-21T05:00:00Z'));
    expect(t.open()).toEqual([OWNER, OWNER2]);
  });

  it('gives nobody a card with the Hub off', async () => {
    const t = make([]);
    await t.service.afterRun([exportBug], []);
    await t.service.advance(new Date('2026-12-31T05:00:00Z'));
    expect(t.cardStore.rows).toEqual([]);
  });
});

describe('what an answer does', () => {
  it('Report bug files the words on the card, as whoever answered', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.answer(WRITER, 'report');
    expect(t.file).toHaveBeenCalledTimes(1);
    expect(t.file.mock.calls[0][0]).toMatchObject({
      userId: WRITER,
      tenantId: 'tenant',
      words: 'The export shows an error',
    });
    expect(t.store.rows[0]).toMatchObject({
      status: 'reported',
      report: { id: 'report-1' },
    });
    expect(await t.service.answers(['n1', 'n2'])).toEqual(
      new Map([
        ['n1', 'bug'],
        ['n2', 'bug'],
      ]),
    );
  });

  it('one product owner’s answer settles it for all of them', async () => {
    const t = make();
    await t.service.afterRun([{ title: 'Sites', noteIds: ['agent'] }], []);
    await t.answer(OWNER2, 'report');
    expect(t.open()).toEqual([]);
    expect(t.file).toHaveBeenCalledTimes(1);
  });

  it('two answers at the same moment file one bug', async () => {
    const t = make();
    await t.service.afterRun([{ title: 'Sites', noteIds: ['agent'] }], []);
    await Promise.all([t.answer(OWNER, 'report'), t.answer(OWNER2, 'report')]);
    expect(t.file).toHaveBeenCalledTimes(1);
  });

  it('Not a bug files nothing, and it is not asked again', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.answer(WRITER, 'not_bug');
    await t.service.afterRun(
      [{ title: 'Export fails', noteIds: ['n1', 'n2', 'n3'] }],
      [],
    );
    expect(t.file).not.toHaveBeenCalled();
    expect(t.open()).toEqual([]);
  });

  it('a report that fails brings the card back', async () => {
    const t = make();
    t.file.mockRejectedValueOnce(new Error('down'));
    await t.service.afterRun([exportBug], []);
    const after = await t.answer(WRITER, 'report');
    expect(after).toMatchObject({
      status: 'open',
      resumeError: "The bug couldn't be reported. Try again.",
    });
    await t.answer(WRITER, 'report');
    expect(t.store.rows[0].status).toBe('reported');
  });

  it('files a report the server stopped in the middle of', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.store.settle('q1', 'reported', WRITER, new Date('2026-12-21'));
    await t.service.advance(new Date('2026-12-22T05:00:00Z'));
    await t.service.advance(new Date('2026-12-22T06:00:00Z'));
    expect(t.file).toHaveBeenCalledTimes(1);
  });

  it('asks again when a fixed bug is noted once more', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.answer(WRITER, 'report');
    t.store.done.add('q1');
    expect((await t.service.answers(['n1'])).size).toBe(0);
    await t.service.afterRun(
      [{ title: 'Export fails', noteIds: ['n1', 'n2', 'n3'] }],
      [],
    );
    expect(t.open()).toEqual([OTHER]);
    expect(t.card(OTHER).source).toBe(BUG_QUESTION_SOURCE);
  });

  it('takes the card back when a run proposes the notes after all', async () => {
    const t = make();
    await t.service.afterRun([exportBug], []);
    await t.service.afterRun([], ['n1', 'n2']);
    expect(t.open()).toEqual([]);
  });
});
