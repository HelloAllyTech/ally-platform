/**
 * Limits for a signed-in reader's synced state (plans/book-ai §9.10, §9.11). Every write is held to
 * these: the client's own checks are a courtesy, these are the rule.
 */

/** A note's quoted passage, and the context either side of it that lets the client find it again. */
export const READER_ANCHOR_EXACT_MAX = 300;
export const READER_ANCHOR_PREFIX_MAX = 60;
export const READER_ANCHOR_SUFFIX_MAX = 60;
export const READER_NOTE_BODY_MAX = 2_000;

/** Per reader, per book. Generous for real reading, small enough to bound a response. */
export const READER_NOTES_PER_BOOK_MAX = 1_000;
export const READER_NOTES_PER_CHAPTER_MAX = 100;
export const READER_BOOKMARKS_PER_BOOK_MAX = 1_000;

/**
 * Entries in one `PUT /me/state`. A book has at most 9 x 9 x 9 chapters (three levels, nine
 * children each), so a real client never sends more than this.
 */
export const READER_SYNC_ENTRIES_MAX = 1_000;

/** A timestamp this far ahead of the server clock is clamped to "now", so a skewed clock cannot win every merge. */
export const READER_CLOCK_SKEW_MS = 5 * 60_000;
/** Earlier than this is not a date a reader's device could have written. */
export const READER_EARLIEST_TIMESTAMP_MS = Date.UTC(2000, 0, 1);

/** The reader's display settings (CONTRACT `BookLocalState.prefs`). Anything outside this list is refused. */
export const READER_PREF_VALUES = {
  theme: ['system', 'light', 'sepia', 'dark'],
  size: [16, 18, 20, 22, 24],
  font: ['serif', 'sans', 'hyperlegible', 'dyslexic'],
  depth: ['essentials', 'full'],
  width: ['narrow', 'comfortable', 'wide'],
  spacing: ['compact', 'comfortable', 'airy'],
  navCollapsed: [true, false],
} as const;

/** Per signed-in reader (not per address). Writes are small and frequent; state sync is debounced by the client. */
export const HANDBOOK_READER_RATE_LIMITS = {
  read: {
    LIMIT: 120,
    TTL_MS: 60_000,
    MESSAGE: 'Too many requests. Please slow down.', // COPY: needs approval
  },
  write: {
    LIMIT: 60,
    TTL_MS: 60_000,
    MESSAGE: 'Too many changes at once. Please wait a moment.', // COPY: needs approval
  },
  sync: {
    LIMIT: 30,
    TTL_MS: 60_000,
    MESSAGE: 'Too many syncs at once. Please wait a moment.', // COPY: needs approval
  },
} as const;

/** `code` on the 409 a client can act on. */
export const READER_NOTE_LIMIT_CODE = 'note_limit';
export const READER_BOOKMARK_LIMIT_CODE = 'bookmark_limit';
