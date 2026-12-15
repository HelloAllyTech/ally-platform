import type { NoteCursor, NoteRow, NotesStorePort } from '../notes/notes.store';
import type { NoteInput, NoteSource } from '../notes/notes.rules';

const byTimeThenId = (a: NoteRow, b: NoteRow) =>
  +a.createdAt - +b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** An in-memory notes store for specs: the same append-only shape as the real one. */
export class FakeNotesStore implements NotesStorePort {
  rows: NoteRow[] = [];
  private n = 0;
  /** Set to post the next notes at one fixed time (to test same-millisecond paging). */
  at: Date | null = null;
  constructor(private readonly names: Record<number, string> = {}) {}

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
      .filter((r) => r.authorUserId === userId && !r.withdrawnAt)
      .sort((a, b) => byTimeThenId(b, a))
      .slice(0, limit)
      .map((r) => ({ ...r }));
  }
  async withdraw(id: string, userId: number, at: Date) {
    const r = this.rows.find(
      (x) => x.id === id && x.authorUserId === userId && !x.withdrawnAt,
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
}
