import { BadRequestException } from '@nestjs/common';
import {
  READER_ANCHOR_EXACT_MAX,
  READER_ANCHOR_PREFIX_MAX,
  READER_ANCHOR_SUFFIX_MAX,
  READER_CLOCK_SKEW_MS,
  READER_EARLIEST_TIMESTAMP_MS,
  READER_NOTE_BODY_MAX,
  READER_PREF_VALUES,
  READER_SYNC_ENTRIES_MAX,
} from '../constants/handbook-reader.constants';
import { cleanFeedbackText, textLength } from './handbook-public.util';

/**
 * Pure rules for a signed-in reader's synced state: validation, clean-up and the merge rules.
 * No I/O, so each rule is unit tested without a database (plans/book-ai §9.10, §9.11).
 *
 * Nothing here logs or echoes a value in an error: a note's text is personal.
 */

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string =>
  typeof v === 'string' && UUID_RE.test(v);

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// ── Timestamps ─────────────────────────────────────────────────────────────────────────────────

/**
 * An ISO timestamp from a reader's device. Malformed or implausibly old is a 400; one ahead of the
 * server clock by more than a few minutes is clamped to now, so a device with a wrong clock cannot
 * win every last-write-wins merge for ever.
 */
export function parseTimestamp(raw: unknown, now: Date): Date {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 40) {
    throw new BadRequestException('Invalid date'); // COPY: needs approval
  }
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms) || ms < READER_EARLIEST_TIMESTAMP_MS) {
    throw new BadRequestException('Invalid date'); // COPY: needs approval
  }
  const ceiling = now.getTime() + READER_CLOCK_SKEW_MS;
  return new Date(ms > ceiling ? now.getTime() : ms);
}

// ── Preferences ────────────────────────────────────────────────────────────────────────────────

export type PrefsRecord = Record<string, string | number | boolean>;

/**
 * Display settings the reader sent. A known setting with a value outside its list is a 400; a
 * setting this server does not know is dropped (a newer client may send more than an older server
 * understands).
 */
export function parsePrefs(raw: unknown): PrefsRecord {
  if (!isPlainObject(raw)) {
    throw new BadRequestException('Invalid reading settings'); // COPY: needs approval
  }
  const out: PrefsRecord = {};
  for (const [key, allowed] of Object.entries(READER_PREF_VALUES)) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (!(allowed as readonly unknown[]).includes(value)) {
      throw new BadRequestException('Invalid reading settings'); // COPY: needs approval
    }
    out[key] = value as string | number | boolean;
  }
  return out;
}

/** Read stored prefs back, keeping only values still allowed (a stored value can never break a response). */
export function sanitiseStoredPrefs(raw: unknown): PrefsRecord {
  try {
    return parsePrefs(isPlainObject(raw) ? raw : {});
  } catch {
    // One bad key must not hide the rest.
    const out: PrefsRecord = {};
    if (!isPlainObject(raw)) return out;
    for (const [key, allowed] of Object.entries(READER_PREF_VALUES)) {
      if ((allowed as readonly unknown[]).includes(raw[key])) {
        out[key] = raw[key] as string | number | boolean;
      }
    }
    return out;
  }
}

export interface PrefsMergeInput {
  stored: PrefsRecord;
  storedAt: Date | null;
  incoming: PrefsRecord;
  /** When the incoming settings were chosen; absent means "just now". */
  incomingAt: Date | null;
  firstSync: boolean;
}

/**
 * Settings are merged key by key. On a first sync the device's settings only FILL what the account
 * has not set (an account's choice is not overwritten by a new device's defaults). Otherwise the
 * newest write wins: an incoming set older than what is stored is ignored.
 */
export function mergePrefs(input: PrefsMergeInput): {
  prefs: PrefsRecord;
  changed: boolean;
  updatedAt: Date | null;
} {
  const { stored, storedAt, incoming, incomingAt, firstSync } = input;
  if (Object.keys(incoming).length === 0) {
    return { prefs: stored, changed: false, updatedAt: storedAt };
  }
  if (firstSync) {
    const prefs = { ...incoming, ...stored };
    const changed = Object.keys(prefs).length !== Object.keys(stored).length;
    return {
      prefs,
      changed,
      updatedAt: changed ? (incomingAt ?? storedAt) : storedAt,
    };
  }
  if (incomingAt && storedAt && incomingAt.getTime() < storedAt.getTime()) {
    return { prefs: stored, changed: false, updatedAt: storedAt };
  }
  const prefs = { ...stored, ...incoming };
  const changed =
    JSON.stringify(sortKeys(prefs)) !== JSON.stringify(sortKeys(stored));
  return { prefs, changed, updatedAt: incomingAt ?? new Date() };
}

const sortKeys = (o: PrefsRecord): PrefsRecord =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => a.localeCompare(b)));

// ── Last chapter opened ────────────────────────────────────────────────────────────────────────

export interface LastRead {
  chapterId: string;
  at: Date;
}

/** The newest "last opened" wins. Equal timestamps keep what is stored. */
export function mergeLast(
  stored: LastRead | null,
  incoming: LastRead | null,
): LastRead | null {
  if (!incoming) return stored;
  if (!stored) return incoming;
  return incoming.at.getTime() > stored.at.getTime() ? incoming : stored;
}

// ── Progress ───────────────────────────────────────────────────────────────────────────────────

export interface ProgressValue {
  readRevision: number;
  readAt: Date;
}

/**
 * One chapter's progress, stored against incoming. Returns the value to store, or null when the
 * stored row already stands.
 *
 * - No stored row: the incoming one.
 * - First sync (a device that has never synced, bringing its local progress): a union. Take the
 *   highest revision read and the later date, so nothing a reader has done on either side is lost.
 * - Otherwise, last write wins by `readAt`, so "mark as unread" (revision 0, newer date) sticks.
 *   The same instant keeps the higher revision.
 */
export function mergeProgress(
  stored: ProgressValue | undefined,
  incoming: ProgressValue,
  firstSync: boolean,
): ProgressValue | null {
  if (!stored) return incoming;
  if (firstSync) {
    const merged: ProgressValue = {
      readRevision: Math.max(stored.readRevision, incoming.readRevision),
      readAt:
        incoming.readAt.getTime() > stored.readAt.getTime()
          ? incoming.readAt
          : stored.readAt,
    };
    return merged.readRevision === stored.readRevision &&
      merged.readAt.getTime() === stored.readAt.getTime()
      ? null
      : merged;
  }
  const dt = incoming.readAt.getTime() - stored.readAt.getTime();
  if (dt > 0) return incoming;
  if (dt === 0 && incoming.readRevision > stored.readRevision) {
    return { readRevision: incoming.readRevision, readAt: stored.readAt };
  }
  return null;
}

// ── PUT /me/state ──────────────────────────────────────────────────────────────────────────────

export interface ParsedSync {
  firstSync: boolean;
  prefs: PrefsRecord;
  prefsUpdatedAt: Date | null;
  /** Keyed by chapter id. Entries whose key is not an id are dropped here. */
  progress: Map<string, ProgressValue>;
  bookmarks: string[];
  last: LastRead | null;
}

const MAX_REVISION = 1_000_000;

/**
 * Validate and normalise a state upload. The shape and every value are checked strictly (a 400 on a
 * malformed one); what is merely not ours to keep is dropped without a word: an id that is not an
 * id, and settings this server does not know. Ids that are well formed but not a visible chapter
 * are dropped later, against the published tree.
 */
export function parseSyncBody(body: unknown, now: Date): ParsedSync {
  if (!isPlainObject(body)) {
    throw new BadRequestException('Invalid request'); // COPY: needs approval
  }
  const firstSync = body.firstSync === true;
  if (body.firstSync !== undefined && typeof body.firstSync !== 'boolean') {
    throw new BadRequestException('Invalid request'); // COPY: needs approval
  }

  const prefs = body.prefs === undefined ? {} : parsePrefs(body.prefs);
  const prefsUpdatedAt =
    body.prefsUpdatedAt === undefined
      ? null
      : parseTimestamp(body.prefsUpdatedAt, now);

  const progress = new Map<string, ProgressValue>();
  if (body.progress !== undefined) {
    if (!isPlainObject(body.progress)) {
      throw new BadRequestException('Invalid progress'); // COPY: needs approval
    }
    const entries = Object.entries(body.progress);
    if (entries.length > READER_SYNC_ENTRIES_MAX) {
      throw new BadRequestException('Too much progress to sync at once'); // COPY: needs approval
    }
    for (const [id, entry] of entries) {
      if (!isPlainObject(entry)) {
        throw new BadRequestException('Invalid progress'); // COPY: needs approval
      }
      const rev = entry.readRevision;
      if (
        typeof rev !== 'number' ||
        !Number.isInteger(rev) ||
        rev < 0 ||
        rev > MAX_REVISION
      ) {
        throw new BadRequestException('Invalid progress'); // COPY: needs approval
      }
      const readAt = parseTimestamp(entry.readAt, now);
      if (!isUuid(id)) continue;
      progress.set(id.toLowerCase(), { readRevision: rev, readAt });
    }
  }

  const bookmarks: string[] = [];
  if (body.bookmarks !== undefined) {
    if (!Array.isArray(body.bookmarks)) {
      throw new BadRequestException('Invalid bookmarks'); // COPY: needs approval
    }
    if (body.bookmarks.length > READER_SYNC_ENTRIES_MAX) {
      throw new BadRequestException('Too many bookmarks to sync at once'); // COPY: needs approval
    }
    const seen = new Set<string>();
    for (const id of body.bookmarks) {
      if (typeof id !== 'string') {
        throw new BadRequestException('Invalid bookmarks'); // COPY: needs approval
      }
      if (!isUuid(id) || seen.has(id.toLowerCase())) continue;
      seen.add(id.toLowerCase());
      bookmarks.push(id.toLowerCase());
    }
  }

  let last: LastRead | null = null;
  if (body.last !== undefined && body.last !== null) {
    if (!isPlainObject(body.last) || typeof body.last.chapterId !== 'string') {
      throw new BadRequestException('Invalid last chapter'); // COPY: needs approval
    }
    const at = parseTimestamp(body.last.at, now);
    if (isUuid(body.last.chapterId)) {
      last = { chapterId: body.last.chapterId.toLowerCase(), at };
    }
  }

  return { firstSync, prefs, prefsUpdatedAt, progress, bookmarks, last };
}

// ── Notes ──────────────────────────────────────────────────────────────────────────────────────

export interface Anchor {
  exact: string;
  prefix: string;
  suffix: string;
}

/**
 * A text-quote anchor. It is stored VERBATIM: the client finds the passage again by matching these
 * strings against the chapter's text, so trimming or stripping a character would break the match.
 * Only what the database cannot hold (NUL) or a person cannot have selected (other control
 * characters) is refused, and the length caps count characters, not bytes.
 */
export function cleanAnchor(raw: unknown): Anchor {
  if (!isPlainObject(raw)) {
    throw new BadRequestException('Invalid highlight'); // COPY: needs approval
  }
  const take = (value: unknown, max: number, required: boolean): string => {
    if (value === undefined || value === null) {
      if (required) {
        throw new BadRequestException('Invalid highlight'); // COPY: needs approval
      }
      return '';
    }
    if (typeof value !== 'string' || textLength(value) > max) {
      throw new BadRequestException('That highlight is too long'); // COPY: needs approval
    }
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value)) {
      throw new BadRequestException('Invalid highlight'); // COPY: needs approval
    }
    return value;
  };
  const exact = take(raw.exact, READER_ANCHOR_EXACT_MAX, true);
  if (exact.trim().length === 0) {
    throw new BadRequestException('Invalid highlight'); // COPY: needs approval
  }
  return {
    exact,
    prefix: take(raw.prefix, READER_ANCHOR_PREFIX_MAX, false),
    suffix: take(raw.suffix, READER_ANCHOR_SUFFIX_MAX, false),
  };
}

/**
 * The reader's own words, trimmed and cleaned of control and bidirectional-override characters.
 * Empty is null. Over the cap is a 400 (never truncated: a reader's note is never silently cut).
 */
export function cleanNoteBody(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid note'); // COPY: needs approval
  }
  const text = cleanFeedbackText(raw);
  if (text !== null && textLength(text) > READER_NOTE_BODY_MAX) {
    throw new BadRequestException('That note is too long'); // COPY: needs approval
  }
  return text;
}
