import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  READER_BOOKMARKS_PER_BOOK_MAX,
  READER_BOOKMARK_LIMIT_CODE,
  READER_NOTES_PER_BOOK_MAX,
  READER_NOTES_PER_CHAPTER_MAX,
  READER_NOTE_LIMIT_CODE,
} from '../constants/handbook-reader.constants';
import {
  CreateHandbookReaderNoteDto,
  UpdateHandbookReaderNoteDto,
} from '../dto/handbook-reader.dto';
import {
  HandbookReaderNoteKind,
  HandbookVisibility,
} from '../enum/handbook.enum';
import {
  ReaderNoteView,
  ReaderPrefs,
  ReaderProgressView,
  ReaderStateView,
} from '../type/handbook-reader.types';
import { Snapshot, buildSnapshot } from '../util/handbook-public.util';
import {
  cleanAnchor,
  cleanNoteBody,
  mergeLast,
  mergePrefs,
  mergeProgress,
  parseSyncBody,
} from '../util/handbook-reader.util';
import {
  HandbookPublicStoreService,
  PublicBookRow,
  PublishedVersionRow,
} from './handbook-public-store.service';
import { HANDBOOK_UNAVAILABLE_MESSAGE } from './handbook-public.service';
import {
  HandbookReaderStoreService,
  NotePatch,
  Queryable,
} from './handbook-reader-store.service';

interface Loaded {
  book: PublicBookRow;
  version: PublishedVersionRow;
  snap: Snapshot;
  /** The chapters a reader can open right now, in reading order. */
  visible: string[];
}

const CHAPTER_NOT_FOUND = 'Chapter not found';
const NOTE_NOT_FOUND = 'Note not found'; // COPY: needs approval

/**
 * A signed-in reader's own data for a book: settings, progress, bookmarks, highlights and notes
 * (plans/book-ai §9.4, §9.10, §9.11).
 *
 * - **Scoped to the caller.** Every call takes the user id from the verified token and every
 *   statement filters on it; a note that is not the caller's answers 404, exactly like one that
 *   does not exist. Nothing here reads another user's rows, and no admin route reads these tables.
 * - **Dark with the book.** The book must be live with a published version, else 404, like the
 *   public routes.
 * - **Only visible chapters.** A chapter id that is not a published, un-hidden chapter is ignored
 *   in a sync and answers 404 elsewhere. Rows for a chapter that is hidden or gone are kept, not
 *   deleted: they come back if it does, and a note is never lost because its chapter changed.
 * - **Never logs a value.** A note's text and quote are personal. This class has no logger and
 *   every error message is fixed text.
 */
@Injectable()
export class HandbookReaderService {
  constructor(
    private readonly publicStore: HandbookPublicStoreService,
    private readonly store: HandbookReaderStoreService,
  ) {}

  // ── Loading ──────────────────────────────────────────────────────────────────────────────────

  private async liveBook(
    slug: string,
  ): Promise<{ book: PublicBookRow; version: PublishedVersionRow }> {
    const book = await this.publicStore.findBook(slug);
    if (!book || book.visibility !== HandbookVisibility.LIVE) {
      throw new NotFoundException(HANDBOOK_UNAVAILABLE_MESSAGE);
    }
    const version = await this.publicStore.publishedVersion(book.id);
    if (!version) throw new NotFoundException(HANDBOOK_UNAVAILABLE_MESSAGE);
    return { book, version };
  }

  private async load(slug: string): Promise<Loaded> {
    const { book, version } = await this.liveBook(slug);
    const snap = buildSnapshot(await this.publicStore.snapshotRows(version.id));
    return { book, version, snap, visible: snap.chapterOrder };
  }

  // ── State ────────────────────────────────────────────────────────────────────────────────────

  async getState(slug: string, userId: number): Promise<ReaderStateView> {
    const { book, visible } = await this.load(slug);
    return this.readView(this.store.db, userId, book.id, visible);
  }

  private async readView(
    db: Queryable,
    userId: number,
    handbookId: string,
    visible: string[],
  ): Promise<ReaderStateView> {
    // One after the other: `db` may be a single transaction connection, which runs one query at a time.
    const state = await this.store.getState(db, userId, handbookId);
    const progress = await this.store.getProgress(db, userId, visible);
    const bookmarks = await this.store.getBookmarks(db, userId, visible);
    const progressView: Record<string, ReaderProgressView> = {};
    for (const id of visible) {
      const p = progress.get(id);
      if (p) {
        progressView[id] = {
          readRevision: p.readRevision,
          readAt: p.readAt.toISOString(),
        };
      }
    }
    const view: ReaderStateView = {
      prefs: (state?.prefs ?? {}) as ReaderPrefs,
      progress: progressView,
      bookmarks,
    };
    if (state?.last && visible.includes(state.last.chapterId)) {
      view.last = {
        chapterId: state.last.chapterId,
        at: state.last.at.toISOString(),
      };
    }
    return view;
  }

  /**
   * Merge a device's state into the account's. A merge, never a replace: it cannot delete a
   * bookmark or a note, and an older write cannot overwrite a newer one. Answers with the merged
   * state so the device adopts it.
   */
  async syncState(
    slug: string,
    userId: number,
    body: unknown,
  ): Promise<ReaderStateView> {
    const { book, version, visible } = await this.load(slug);
    const now = new Date();
    const sync = parseSyncBody(body, now);
    const visibleSet = new Set(visible);
    const revisions = await this.store.publishedRevisions(version.id);

    return this.store.transaction(userId, book.id, async (db) => {
      // Settings and last chapter.
      const stored = await this.store.getState(db, userId, book.id);
      const prefs = mergePrefs({
        stored: stored?.prefs ?? {},
        storedAt: stored?.prefsUpdatedAt ?? null,
        incoming: sync.prefs,
        incomingAt: sync.prefsUpdatedAt,
        firstSync: sync.firstSync,
      });
      const incomingLast =
        sync.last && visibleSet.has(sync.last.chapterId) ? sync.last : null;
      const last = mergeLast(stored?.last ?? null, incomingLast);
      const lastChanged =
        last !== (stored?.last ?? null) &&
        (last?.chapterId !== stored?.last?.chapterId ||
          last?.at.getTime() !== stored?.last?.at.getTime());
      if (prefs.changed || lastChanged) {
        await this.store.upsertState(db, userId, book.id, {
          prefs: prefs.prefs,
          prefsUpdatedAt: prefs.updatedAt,
          last,
        });
      }

      // Progress: visible chapters only, never ahead of what is published.
      const incoming = [...sync.progress].filter(([id]) => visibleSet.has(id));
      if (incoming.length > 0) {
        const have = await this.store.getProgress(
          db,
          userId,
          incoming.map(([id]) => id),
        );
        const writes: { nodeId: string; value: ReturnType<typeof clamp> }[] =
          [];
        for (const [id, value] of incoming) {
          const merged = mergeProgress(
            have.get(id),
            clamp(value, revisions.get(id) ?? 0),
            sync.firstSync,
          );
          if (merged) writes.push({ nodeId: id, value: merged });
        }
        await this.store.upsertProgress(db, userId, writes);
      }

      // Bookmarks: add what is missing, up to the cap. Never removes.
      const wanted = sync.bookmarks.filter((id) => visibleSet.has(id));
      if (wanted.length > 0) {
        const have = new Set(await this.store.getBookmarks(db, userId, wanted));
        const total = await this.store.countBookmarks(db, userId, book.id);
        const room = Math.max(0, READER_BOOKMARKS_PER_BOOK_MAX - total);
        await this.store.insertBookmarks(
          db,
          userId,
          wanted.filter((id) => !have.has(id)).slice(0, room),
        );
      }

      return this.readView(db, userId, book.id, visible);
    });
  }

  // ── Bookmarks ────────────────────────────────────────────────────────────────────────────────

  /** Idempotent. Only a visible chapter can be bookmarked. */
  async addBookmark(
    slug: string,
    userId: number,
    chapterId: string,
  ): Promise<void> {
    const { book, visible } = await this.load(slug);
    const id = chapterId.toLowerCase();
    if (!visible.includes(id)) throw new NotFoundException(CHAPTER_NOT_FOUND);
    await this.store.transaction(userId, book.id, async (db) => {
      if ((await this.store.getBookmarks(db, userId, [id])).length > 0) return;
      const total = await this.store.countBookmarks(db, userId, book.id);
      if (total >= READER_BOOKMARKS_PER_BOOK_MAX) {
        throw new ConflictException({
          message: 'You have saved as many chapters as you can', // COPY: needs approval
          code: READER_BOOKMARK_LIMIT_CODE,
        });
      }
      await this.store.insertBookmarks(db, userId, [id]);
    });
  }

  /** Idempotent, and allowed for a chapter that has since been hidden: a reader can always tidy up. */
  async removeBookmark(
    slug: string,
    userId: number,
    chapterId: string,
  ): Promise<void> {
    await this.liveBook(slug);
    await this.store.deleteBookmark(
      this.store.db,
      userId,
      chapterId.toLowerCase(),
    );
  }

  // ── Notes ────────────────────────────────────────────────────────────────────────────────────

  /**
   * The caller's notes for one chapter, or for the whole book (the "My notes" view). Notes on a
   * chapter that is hidden or gone are kept but not returned until it is back.
   */
  async listNotes(
    slug: string,
    userId: number,
    chapterId?: string,
  ): Promise<{ notes: ReaderNoteView[] }> {
    const { book, visible } = await this.load(slug);
    let nodeIds = visible;
    if (chapterId !== undefined) {
      const id = chapterId.toLowerCase();
      if (!visible.includes(id)) throw new NotFoundException(CHAPTER_NOT_FOUND);
      nodeIds = [id];
    }
    return {
      notes: await this.store.listNotes(
        this.store.db,
        userId,
        book.id,
        nodeIds,
      ),
    };
  }

  async createNote(
    slug: string,
    userId: number,
    dto: CreateHandbookReaderNoteDto,
  ): Promise<ReaderNoteView> {
    const { book, version, visible } = await this.load(slug);
    const nodeId = dto.chapterId.toLowerCase();
    if (!visible.includes(nodeId))
      throw new NotFoundException(CHAPTER_NOT_FOUND);
    const published = (await this.store.publishedRevisions(version.id)).get(
      nodeId,
    );
    if (!published || dto.revision > published) {
      throw new BadRequestException('Unknown revision');
    }
    const anchor = cleanAnchor(dto.anchor);
    const body = cleanNoteBody(dto.body);
    if (dto.kind === HandbookReaderNoteKind.HIGHLIGHT && body !== null) {
      throw new BadRequestException('A highlight has no note'); // COPY: needs approval
    }
    if (dto.kind === HandbookReaderNoteKind.NOTE && body === null) {
      throw new BadRequestException('A note needs some text'); // COPY: needs approval
    }

    return this.store.transaction(userId, book.id, async (db) => {
      const counts = await this.store.countNotes(db, userId, book.id, nodeId);
      if (
        counts.book >= READER_NOTES_PER_BOOK_MAX ||
        counts.chapter >= READER_NOTES_PER_CHAPTER_MAX
      ) {
        throw new ConflictException({
          message: 'You have saved as many notes here as you can', // COPY: needs approval
          code: READER_NOTE_LIMIT_CODE,
        });
      }
      return this.store.insertNote(db, {
        userId,
        handbookId: book.id,
        nodeId,
        revision: dto.revision,
        kind: dto.kind,
        anchor,
        body,
      });
    });
  }

  /**
   * Change a note: its text, or what the client found when it re-anchored it against the current
   * chapter text (`status`, `revision`, `anchor`). Never lowers the stored revision. Clearing the
   * text turns a note back into a plain highlight.
   */
  async updateNote(
    slug: string,
    userId: number,
    id: string,
    dto: UpdateHandbookReaderNoteDto,
  ): Promise<ReaderNoteView> {
    const { book, version, visible } = await this.load(slug);
    const existing = await this.store.getNote(
      this.store.db,
      userId,
      book.id,
      id.toLowerCase(),
    );
    if (!existing || !visible.includes(existing.chapterId)) {
      throw new NotFoundException(NOTE_NOT_FOUND);
    }
    if (
      dto.body === undefined &&
      dto.status === undefined &&
      dto.revision === undefined &&
      dto.anchor === undefined
    ) {
      throw new BadRequestException('Nothing to change'); // COPY: needs approval
    }
    const patch: NotePatch = {};
    if (dto.body !== undefined) patch.body = { value: cleanNoteBody(dto.body) };
    if (dto.status !== undefined) patch.status = dto.status;
    if (dto.revision !== undefined) {
      const published = (await this.store.publishedRevisions(version.id)).get(
        existing.chapterId,
      );
      if (!published || dto.revision > published) {
        throw new BadRequestException('Unknown revision');
      }
      patch.revision = dto.revision;
    }
    if (dto.anchor !== undefined) patch.anchor = cleanAnchor(dto.anchor);

    const updated = await this.store.updateNote(
      this.store.db,
      userId,
      book.id,
      existing.id,
      patch,
    );
    if (!updated) throw new NotFoundException(NOTE_NOT_FOUND);
    return updated;
  }

  /** Always allowed while the book is live, even for a chapter that is now hidden: it is the reader's own data. */
  async deleteNote(slug: string, userId: number, id: string): Promise<void> {
    const { book } = await this.liveBook(slug);
    const removed = await this.store.deleteNote(
      this.store.db,
      userId,
      book.id,
      id.toLowerCase(),
    );
    if (!removed) throw new NotFoundException(NOTE_NOT_FOUND);
  }
}

/** A revision read can never be ahead of the revision that is published. */
function clamp(
  value: { readRevision: number; readAt: Date },
  published: number,
): { readRevision: number; readAt: Date } {
  return {
    readRevision: Math.min(value.readRevision, published),
    readAt: value.readAt,
  };
}
