/** Handbook (plans/book-ai): staff upload documents, the system keeps only paraphrased key points. */

/** A document's place in the pipeline. Plain words for staff live in the admin app, not here. */
export enum HandbookSourceStatus {
  /** Presigned URL issued; the browser has not confirmed the upload yet. */
  UPLOADING = 'uploading',
  QUEUED = 'queued',
  READING = 'reading',
  READY = 'ready',
  FAILED = 'failed',
  /** Same file bytes as a document already added. */
  DUPLICATE = 'duplicate',
  /** Removed by staff. The row stays as an empty tombstone so labels never get reused. */
  REMOVED = 'removed',
}

export enum HandbookJobType {
  DISTIL = 'distil',
}

export enum HandbookJobStatus {
  QUEUED = 'queued',
  RUNNING = 'running',
  DONE = 'done',
  FAILED = 'failed',
}

export enum HandbookNoteKind {
  DEFINITION = 'definition',
  CLAIM = 'claim',
  MECHANISM = 'mechanism',
  EXAMPLE = 'example',
  STANCE = 'stance',
  CAVEAT = 'caveat',
}

export enum HandbookLevel {
  BEGINNER = 'beginner',
  INTERMEDIATE = 'intermediate',
}

export enum HandbookVisibility {
  HIDDEN = 'hidden',
  LIVE = 'live',
}

export type HandbookFileType = 'pdf' | 'epub';

/**
 * The ONLY failure vocabulary that is ever stored. A parser or model exception message can echo
 * document text, so it is mapped to one of these before it touches the database or a log.
 */
export enum HandbookErrorCode {
  SCANNED_PDF = 'scanned_pdf',
  PROTECTED_FILE = 'protected_file',
  UNREADABLE = 'unreadable',
  TOO_LONG = 'too_long',
  NO_KEY_POINTS = 'no_key_points',
  UPLOAD_INCOMPLETE = 'upload_incomplete',
  PROCESSING_FAILED = 'processing_failed',
  /** Generation stopped: spending limit reached. Finished work is kept. */
  CAP_REACHED = 'cap_reached',
  /** Generation: a quality gate held the version. */
  GATE_FAILED = 'gate_failed',
  /** An update or run is already in flight for this book. */
  RUN_IN_PROGRESS = 'run_in_progress',
}

export enum HandbookNodeType {
  SECTION = 'section',
  SUBSECTION = 'subsection',
  CHAPTER = 'chapter',
}

export enum HandbookNodeStatus {
  ACTIVE = 'active',
  TOMBSTONED = 'tombstoned',
}

/** A node's level for readers: who it is written for. `mixed` has both layers. */
export enum HandbookNodeLevel {
  BEGINNER = 'beginner',
  INTERMEDIATE = 'intermediate',
  MIXED = 'mixed',
}

/** How big a chapter change was; drives the reader's "Updated" mark. `small` stays silent. */
export enum HandbookChangeGrade {
  NEW = 'new',
  SMALL = 'small',
  MEANINGFUL = 'meaningful',
  MAJOR = 'major',
}

export enum HandbookVersionStatus {
  DRAFT = 'draft',
  PUBLISHED = 'published',
  SUPERSEDED = 'superseded',
}

export enum HandbookRunKind {
  FIRST = 'first',
  UPDATE = 'update',
}

export enum HandbookRunStatus {
  PREVIEWED = 'previewed',
  RUNNING = 'running',
  PAUSED_CAP = 'paused_cap',
  HELD = 'held',
  FAILED = 'failed',
  DONE = 'done',
  CANCELLED = 'cancelled',
}

export enum HandbookRunPhase {
  SORTING = 'sorting',
  OUTLINING = 'outlining',
  WRITING = 'writing',
  CHECKING = 'checking',
  PUBLISHING = 'publishing',
}

export enum HandbookRedirectReason {
  MOVED = 'moved',
  MERGED = 'merged',
  REMOVED = 'removed',
}

export enum HandbookFeedbackKind {
  HELPFUL = 'helpful',
  UNCLEAR = 'unclear',
  WRONG = 'wrong',
  OTHER = 'other',
}

export enum HandbookFeedbackStatus {
  NEW = 'new',
  SEEN = 'seen',
  RESOLVED = 'resolved',
}
