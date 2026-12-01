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
  /** Execute (or resume) one generation run. */
  GENERATE = 'generate',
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
  /** Generation: a model reply could not be used after a retry. */
  MODEL_OUTPUT_UNUSABLE = 'model_output_unusable',
  /** Generation: there are no ready key points to build from. */
  NO_MATERIAL = 'no_material',
}

/**
 * Quality-gate codes (plans/book-ai §7.7). A failing gate HOLDS the version as a draft; the run is
 * not failed. Plain words for staff live in the admin app.
 */
export enum HandbookGateCode {
  DIAGRAM_BROKEN = 'diagram_broken',
  DIAGRAM_ALT_MISSING = 'diagram_alt_missing',
  DEAD_LINK = 'dead_link',
  WORD_COUNT = 'word_count',
  MISSING_IN_SHORT = 'missing_in_short',
  MISSING_TAKEAWAYS = 'missing_takeaways',
  COPY_OVERLAP = 'copy_overlap',
  /** Wording that names or points at a source document (owner's rule). */
  SOURCE_REFERENCE = 'source_reference',
  IA_LIMITS = 'ia_limits',
  CYCLE = 'cycle',
  TOO_FEW_KEY_POINTS = 'too_few_key_points',
  /** A "Where views differ" block with fewer than two views, or with written "One view" labels. */
  VIEWS_FORMAT = 'views_format',
  /** Raw HTML in a chapter body (the reader never renders it). */
  RAW_HTML = 'raw_html',
  /** A chapter in the tree has no written version (should not happen; held, never published). */
  MISSING_CHAPTER = 'missing_chapter',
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

/** How a chapter version came to be (see `HandbookChapterVersion.writeKind`). */
export enum HandbookWriteKind {
  WRITE = 'write',
  REVISE = 'revise',
  RETITLE = 'retitle',
  RESTORE = 'restore',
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

/** A reader's saved passage: a plain highlight, or one with the reader's own words attached. */
export enum HandbookReaderNoteKind {
  HIGHLIGHT = 'highlight',
  NOTE = 'note',
}

/** `orphaned`: the passage changed beyond recognition. The note is kept and flagged, never deleted. */
export enum HandbookReaderNoteStatus {
  OK = 'ok',
  ORPHANED = 'orphaned',
}
