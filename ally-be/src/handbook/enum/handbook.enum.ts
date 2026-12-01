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
}
