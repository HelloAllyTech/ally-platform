import type {
  FeedFilter,
  FeedQuery,
  FeedRow,
  NoteCursor,
  NoteRow,
  NotesStorePort,
} from '../notes/notes.store';
import type {
  NoteBugRow,
  NoteDraftRow,
  NoteMoveRow,
  NoteTopicRow,
} from '../notes/note-journey.rules';
import type { NoteInput, NoteSource } from '../notes/notes.rules';

const byTimeThenId = (a: NoteRow, b: NoteRow) =>
  +a.createdAt - +b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** An in-memory notes store for specs: the same append-only shape as the real one. */
export class FakeNotesStore implements NotesStorePort {
  rows: NoteRow[] = [];
  /** Finished interviews, which the real store reads from the owners' decisions. */
  interviews: FeedRow[] = [];
  private n = 0;
  /** Set to post the next notes at one fixed time (to test same-millisecond paging). */
  at: Date | null = null;
  constructor(private readonly names: Record<number, string> = {}) {}

  bugs: NoteBugRow[] = [];
  async bugsOf(ids: string[]) {
    return this.bugs.filter((b) => ids.includes(b.noteId));
  }

  moves: NoteMoveRow[] = [];
  async movesOf(ids: string[]) {
    return this.moves.filter((m) => ids.includes(m.noteId));
  }

  async insert(row: {
    source: NoteSource;
    authorUserId: number | null;
    body: string;
    input: NoteInput;
  }) {
    this.n += 1;
    const note: NoteRow = {
      id: `00000000-0000-4000-8000-${String(this.n).padStart(12, '0')}`,
      source: row.source,
      authorUserId: row.authorUserId,
      authorName:
        row.authorUserId === null
          ? null
          : (this.names[row.authorUserId] ?? null),
      body: row.body,
      input: row.input,
      createdAt: this.at ?? new Date(Date.UTC(2026, 11, 15, 9, this.n)),
      withdrawnAt: null,
      readByAgentAt: null,
    };
    this.rows.push(note);
    return { ...note };
  }
  async note(id: string) {
    const r = this.rows.find((x) => x.id === id);
    return r ? { ...r } : null;
  }
  async mine(userId: number, limit: number) {
    return this.rows
      .filter(
        (r) => r.authorUserId === userId && !r.withdrawnAt && !r.oldRoadmapCode,
      )
      .sort((a, b) => byTimeThenId(b, a))
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }
  async markRead(ids: string[], at: Date) {
    for (const r of this.rows)
      if (ids.includes(r.id) && !r.readByAgentAt) r.readByAgentAt = at;
  }
  async withdraw(id: string, userId: number, at: Date) {
    const r = this.rows.find(
      (x) =>
        x.id === id &&
        x.authorUserId === userId &&
        !x.withdrawnAt &&
        !x.readByAgentAt,
    );
    if (!r) return false;
    r.withdrawnAt = at;
    return true;
  }
  async batch(after: NoteCursor, limit: number) {
    return this.rows
      .filter((r) => !r.withdrawnAt)
      .filter((r) =>
        after.id
          ? +r.createdAt > +after.at ||
            (+r.createdAt === +after.at && r.id > after.id)
          : +r.createdAt >= +after.at,
      )
      .sort(byTimeThenId)
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }

  /** What Hub agent runs made of the notes, which the real store reads from their tables. */
  topics: NoteTopicRow[] = [];
  drafts: NoteDraftRow[] = [];
  settings: { hubAgent: unknown; ownerIds: number[] } = {
    hubAgent: { enabled: true },
    ownerIds: [],
  };
  async topicsOf(ids: string[]) {
    return this.topics.filter((t) => ids.includes(t.noteId));
  }
  async draftsOf(ids: string[]) {
    return this.drafts.filter((d) => ids.includes(d.noteId));
  }
  async hubSettings() {
    return this.settings;
  }

  private feedRows(): FeedRow[] {
    const notes = this.rows
      .filter(
        (r) => (r.source === 'person' || r.oldRoadmapCode) && !r.withdrawnAt,
      )
      .map((r) => ({
        kind: 'note' as const,
        id: r.id,
        authorUserId: r.authorUserId,
        authorName: r.authorName,
        body: r.body,
        input: r.input,
        at: r.writtenAt ?? r.createdAt,
        readByAgentAt: r.readByAgentAt,
        oldRoadmapCode: r.oldRoadmapCode ?? null,
      }));
    return [...notes, ...this.interviews].sort(
      (a, b) => +b.at - +a.at || (a.id < b.id ? 1 : -1),
    );
  }
  private matching({ authorUserId, search, oldRoadmap }: FeedFilter) {
    const has = (r: FeedRow) =>
      [r.body, r.authorName, r.oldRoadmapCode]
        .join(' ')
        .toLowerCase()
        .includes((search ?? '').toLowerCase());
    return this.feedRows()
      .filter((r) => !authorUserId || r.authorUserId === authorUserId)
      .filter((r) => has(r) && (!oldRoadmap || !!r.oldRoadmapCode));
  }
  async feedCounts(filter: FeedFilter) {
    return {
      matching: this.matching(filter).length,
      oldRoadmap: this.feedRows().filter((r) => r.oldRoadmapCode).length,
    };
  }
  async feed({ before, sort, offset = 0, limit, ...filter }: FeedQuery) {
    const rows = this.matching(filter);
    return (sort === 'oldest' ? rows.reverse() : rows)
      .filter(
        (r) =>
          !before ||
          +r.at < +before.at ||
          (+r.at === +before.at && r.id < before.id),
      )
      .slice(offset, offset + limit);
  }
  async feedPeople() {
    const people = new Map<
      number,
      { userId: number; name: string | null; count: number }
    >();
    for (const r of this.feedRows()) {
      if (!r.authorUserId) continue;
      const p = people.get(r.authorUserId) ?? {
        userId: r.authorUserId,
        name: r.authorName,
        count: 0,
      };
      p.count += 1;
      people.set(r.authorUserId, p);
    }
    return [...people.values()].sort((a, b) =>
      a.name && b.name
        ? a.name.localeCompare(b.name)
        : Number(!a.name) - Number(!b.name),
    );
  }
}
