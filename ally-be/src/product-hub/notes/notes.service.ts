import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { cleanWords } from '../capture/capture.rules';
import { NOTE_LIMITS, noteInput, noteTitle } from './notes.rules';
import {
  NOTES_STORE,
  type NoteCursor,
  type NoteRow,
  type NotesStorePort,
} from './notes.store';

const NOT_FOUND = "We couldn't find that note.";

/** A note as the admin shows it: read-only. */
export interface NoteView {
  id: string;
  title: string;
  body: string;
  source: NoteRow['source'];
  input: NoteRow['input'];
  authorName: string | null;
  createdAt: Date;
  withdrawnAt: Date | null;
}

/** A note as the batch packer reads it: who wrote it, the words and when. */
export interface BatchNote {
  id: string;
  source: NoteRow['source'];
  authorUserId: number | null;
  authorName: string | null;
  body: string;
  createdAt: Date;
}

const view = (row: NoteRow): NoteView => ({
  id: row.id,
  title: noteTitle(row.body),
  body: row.body,
  source: row.source,
  input: row.input,
  authorName: row.authorName,
  createdAt: row.createdAt,
  withdrawnAt: row.withdrawnAt,
});

/**
 * Notes (12-15, owner): Home's Note kind saves the words as they are and replies "Saved". A note
 * is never edited (no update path anywhere); its author may withdraw one posted by mistake, which
 * hides it and keeps its words. Nothing consumes notes yet: `batch` is the read the weekly
 * Opportunity generator will page through. Every person-facing entry checks PRODUCT_HUB, and a note is readable by its author
 * only while the Hub is owner-only.
 */
@Injectable()
export class NotesService {
  constructor(
    @Inject(NOTES_STORE) private readonly store: NotesStorePort,
    private readonly toggles: FeatureToggleService,
  ) {}

  async save(
    userId: number,
    input: { words: unknown; input?: unknown },
  ): Promise<NoteView> {
    await this.assertHub(userId);
    const body = cleanWords(input.words);
    if (!body) throw new BadRequestException('Write or say something first.');
    return view(
      await this.store.insert({
        source: 'person',
        authorUserId: userId,
        body,
        input: noteInput(input.input),
      }),
    );
  }

  /** My notes, newest first, for Recent chats. Withdrawn ones are left out. */
  async mine(userId: number): Promise<NoteView[]> {
    await this.assertHub(userId);
    return (await this.store.mine(userId, NOTE_LIMITS.MINE_MAX)).map(view);
  }

  /** One of my notes, read-only. A withdrawn one still opens for its author, marked withdrawn. */
  async get(userId: number, id: string): Promise<NoteView> {
    await this.assertHub(userId);
    const row = await this.store.note(id);
    if (!row || row.authorUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    return view(row);
  }

  /** Withdraw my note: hidden from Recent; its words stay as they were. Idempotent for its author. */
  async withdraw(
    userId: number,
    id: string,
    now: Date = new Date(),
  ): Promise<NoteView> {
    await this.assertHub(userId);
    const row = await this.store.note(id);
    if (!row || row.authorUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    if (!row.withdrawnAt) await this.store.withdraw(id, userId, now);
    const after = await this.store.note(id);
    return view(after ?? row);
  }

  /**
   * For the batch packer (the weekly Opportunity generator; nothing calls this yet): notes posted
   * from `after` on, withdrawn ones left out, oldest first, at most `limit` (capped). `next` is the
   * cursor for the following page, or null when this page is the last. A system read: no toggle
   * check, and it carries every person's notes, so it must never back a person-facing route.
   */
  async batch(
    after: NoteCursor,
    limit: number = NOTE_LIMITS.BATCH_MAX,
  ): Promise<{ notes: BatchNote[]; next: NoteCursor | null }> {
    const size = Math.max(1, Math.min(limit, NOTE_LIMITS.BATCH_MAX));
    const rows = await this.store.batch(after, size);
    const last = rows[rows.length - 1];
    return {
      notes: rows.map((r) => ({
        id: r.id,
        source: r.source,
        authorUserId: r.authorUserId,
        authorName: r.authorName,
        body: r.body,
        createdAt: r.createdAt,
      })),
      next:
        rows.length === size && last
          ? { at: last.createdAt, id: last.id }
          : null,
    };
  }

  private async assertHub(userId: number): Promise<void> {
    const ok = await this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
    if (!ok) throw new ForbiddenException();
  }
}
