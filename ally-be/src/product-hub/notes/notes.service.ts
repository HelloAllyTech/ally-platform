import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { cleanWords } from '../capture/capture.rules';
import { hubAgentSettings } from '../generator/generator.rules';
import { planPathOf } from '../plans/plans.rules';
import {
  type NoteBugRow,
  noteJourney,
  type NoteJourney,
  type NoteStatus,
} from './note-journey.rules';
import { NOTE_LIMITS, noteInput, noteTitle } from './notes.rules';
import {
  NOTES_STORE,
  type FeedPerson,
  type FeedRow,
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
  /** The reader wrote it. */
  mine: boolean;
  /** 12-22: they may withdraw it: it is theirs and the agent has not read it yet. */
  canWithdraw: boolean;
  /**
   * 12-23: for a saved plan (`input = 'plan'`), its file on the private repository's plans branch,
   * where the whole plan is. Null on any other note.
   */
  planPath: string | null;
}

/** A row of the team's feed, as the admin shows it. */
export type FeedItemView = FeedRow & {
  mine: boolean;
  canWithdraw: boolean;
  /** 12-24: where the note stands; null on an interview. */
  status: NoteStatus | null;
};

/** 12-24: one note with what happened to it. */
export interface NotePageView extends NoteView {
  journey: NoteJourney & {
    /** How often the Hub agent reads new notes, for "what comes next". */
    reads: 'daily' | 'weekly' | 'off';
    /** 12-25: who is being asked whether it is a bug, while they are. */
    bugAsked: { who: 'you' | 'writer' | 'owners'; name: string | null } | null;
  };
}

export interface FeedView {
  items: FeedItemView[];
  /** Everyone in the feed, whoever it is filtered to. */
  people: FeedPerson[];
  /** Where the next (older) page starts; null on the last one. */
  next: { before: Date; beforeId: string } | null;
}

/** A note as the batch packer reads it: who wrote it, the words and when. */
export interface BatchNote {
  id: string;
  source: NoteRow['source'];
  authorUserId: number | null;
  authorName: string | null;
  body: string;
  createdAt: Date;
  /** 12-23: set on a saved plan, which meets the generator's evidence bar by itself. */
  plan?: true;
}

const view = (row: NoteRow, userId: number): NoteView => ({
  id: row.id,
  // A saved plan's words start with its title on a line of its own.
  title: noteTitle(
    row.input === 'plan' ? row.body.split('\n', 1)[0] : row.body,
  ),
  body: row.body,
  source: row.source,
  input: row.input,
  authorName: row.authorName,
  createdAt: row.createdAt,
  withdrawnAt: row.withdrawnAt,
  mine: row.authorUserId === userId,
  canWithdraw:
    row.authorUserId === userId && !row.readByAgentAt && !row.withdrawnAt,
  planPath: row.input === 'plan' ? planPathOf(row.sourceRef) : null,
});

/** Who a bug question waits on, as the reader sees it. */
const bugAsked = (
  bug: NoteBugRow | null,
  userId: number,
  owner: boolean,
): NotePageView['journey']['bugAsked'] => {
  if (bug?.status !== 'open') return null;
  if (bug.askedUserId === userId || (bug.askedUserId == null && owner))
    return { who: 'you', name: null };
  return bug.askedUserId == null
    ? { who: 'owners', name: null }
    : { who: 'writer', name: bug.askedName };
};

/**
 * Notes (12-15, owner): Home's Note kind saves the words as they are and replies "Saved". A note
 * is never edited (no update path anywhere); its author may withdraw one posted by mistake, which
 * hides it and keeps its words. `batch` is the read the weekly Opportunity generator pages through.
 * 12-22: notes are the team's. Anyone with PRODUCT_HUB reads everyone's in the feed and opens any
 * of them; only its author may withdraw one, or open it once withdrawn.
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
      userId,
    );
  }

  /** My notes, newest first, for Recent chats. Withdrawn ones are left out. */
  async mine(userId: number): Promise<NoteView[]> {
    await this.assertHub(userId);
    return (await this.store.mine(userId, NOTE_LIMITS.MINE_MAX)).map((row) =>
      view(row, userId),
    );
  }

  /**
   * 12-22: the team's feed, newest first, one page at a time: everyone's notes, and Opportunities
   * whose interview is finished. `author` keeps one person's.
   */
  async feed(
    userId: number,
    query: { author?: number; before?: Date; beforeId?: string } = {},
  ): Promise<FeedView> {
    await this.assertHub(userId);
    const [rows, people] = await Promise.all([
      this.store.feed({
        authorUserId: query.author,
        before:
          query.before && query.beforeId
            ? { at: query.before, id: query.beforeId }
            : undefined,
        // One more than a page, to know whether there is another.
        limit: NOTE_LIMITS.FEED_PAGE + 1,
      }),
      this.store.feedPeople(),
    ]);
    const page = rows.slice(0, NOTE_LIMITS.FEED_PAGE);
    const last = page[page.length - 1];
    const status = await this.statuses(page.filter((r) => r.kind === 'note'));
    return {
      items: page.map((row) => {
        const mine = row.authorUserId === userId;
        return {
          ...row,
          mine,
          canWithdraw: mine && row.kind === 'note' && !row.readByAgentAt,
          status: status.get(row.id) ?? null,
        };
      }),
      people,
      next:
        rows.length > page.length && last
          ? { before: last.at, beforeId: last.id }
          : null,
    };
  }

  /**
   * One person's note, read-only, for anyone with the Hub. A withdrawn one opens for its author
   * only, marked withdrawn. The PM Agent's notes have no page. 12-24: with what happened to it.
   */
  async get(userId: number, id: string): Promise<NotePageView> {
    await this.assertHub(userId);
    const row = await this.store.note(id);
    const mine = row?.authorUserId === userId;
    if (!row || row.source !== 'person' || (row.withdrawnAt && !mine))
      throw new NotFoundException(NOT_FOUND);
    const [topics, drafts, bugs, settings] = await Promise.all([
      this.store.topicsOf([id]),
      this.store.draftsOf([id]),
      this.store.bugsOf([id]),
      this.store.hubSettings(),
    ]);
    const owner = settings.ownerIds.includes(userId);
    const agent = hubAgentSettings(settings.hubAgent);
    const bug = bugs[0] ?? null;
    return {
      ...view(row, userId),
      journey: {
        ...noteJourney(
          row,
          topics,
          drafts,
          { seesReason: mine || owner, opensDraft: owner },
          bug,
        ),
        bugAsked: bugAsked(bug, userId, owner),
        reads:
          !agent.enabled || !agent.sources.notes
            ? 'off'
            : agent.dailyNotes
              ? 'daily'
              : 'weekly',
      },
    };
  }

  /** Where each of these notes stands. Nothing private is in a status, so it is the same for all. */
  private async statuses(notes: FeedRow[]): Promise<Map<string, NoteStatus>> {
    const ids = notes.map((n) => n.id);
    const [topics, drafts, bugs] = await Promise.all([
      this.store.topicsOf(ids),
      this.store.draftsOf(ids),
      this.store.bugsOf(ids),
    ]);
    const viewer = { seesReason: false, opensDraft: false };
    return new Map(
      notes.map((n) => [
        n.id,
        noteJourney(
          { createdAt: n.at, readByAgentAt: n.readByAgentAt ?? null },
          topics.filter((t) => t.noteId === n.id),
          drafts.filter((d) => d.noteId === n.id),
          viewer,
          bugs.find((b) => b.noteId === n.id) ?? null,
        ).status,
      ]),
    );
  }

  /** Withdraw my note: hidden from everyone; its words stay as they were. Idempotent for its author. */
  async withdraw(
    userId: number,
    id: string,
    now: Date = new Date(),
  ): Promise<NoteView> {
    await this.assertHub(userId);
    const row = await this.store.note(id);
    if (!row || row.authorUserId !== userId)
      throw new NotFoundException(NOT_FOUND);
    if (!row.withdrawnAt) {
      // 12-22: only until the agent has read it.
      if (row.readByAgentAt)
        throw new ConflictException(
          'The agent has already read this note, so it can no longer be withdrawn.',
        );
      if (!(await this.store.withdraw(id, userId, now)))
        throw new ConflictException(
          'The agent has already read this note, so it can no longer be withdrawn.',
        );
    }
    const after = await this.store.note(id);
    return view(after ?? row, userId);
  }

  /** The generator read these notes: they can no longer be withdrawn (12-22). */
  async markReadByAgent(ids: string[], at: Date = new Date()): Promise<void> {
    if (ids.length) await this.store.markRead(ids, at);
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
        ...(r.source === 'person' && r.input === 'plan'
          ? { plan: true as const }
          : {}),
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
