import { HandbookFileType } from '../enum/handbook.enum';

/**
 * AI task registry row id (`ai-task-registry.constants.ts`). The embedding row, `handbook-embed`, is
 * recorded by `HandbookEmbeddingService` directly (it does not go through `LlmCompletionService`).
 */
export const HANDBOOK_DISTIL_TASK_ID = 'handbook-distil';

/**
 * Where a confidential upload waits for the worker. A RANDOM key under this prefix: the original
 * filename is never sent to the server, so it cannot appear in a key, a row or a log.
 */
export const HANDBOOK_TEMP_PREFIX = 'handbook-temp';

export const HANDBOOK_MAX_FILE_BYTES = 50 * 1024 * 1024;
/** Longer than the assistant knowledge base allows (1.5M): a handbook source is a whole book. */
export const HANDBOOK_MAX_EXTRACTED_CHARS = 6_000_000;
/** A PDF averaging fewer characters per page than this has no usable text layer. */
export const HANDBOOK_MIN_CHARS_PER_PAGE = 120;
export const HANDBOOK_MIN_TOTAL_CHARS = 1_500;

export const HANDBOOK_UPLOAD_URL_TTL_SECONDS = 900;
/** An upload never confirmed within this long is failed and its object deleted. */
export const HANDBOOK_UPLOAD_STALE_MS = 2 * 60 * 60 * 1000;

export const HANDBOOK_CONTENT_TYPES: Record<HandbookFileType, string> = {
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
};

// ── Chunking (transient, in memory only; never stored) ──────────────────────────────────────────
export const HANDBOOK_CHUNK_TARGET_CHARS = 9_000;
export const HANDBOOK_CHUNK_MAX_CHARS = 14_000;
export const HANDBOOK_CHUNK_MIN_CHARS = 400;

// ── Distillation ───────────────────────────────────────────────────────────────────────────────
export const HANDBOOK_NOTE_MAX_WORDS = 60;
export const HANDBOOK_NOTE_MIN_WORDS = 6;
export const HANDBOOK_NOTES_PER_CHUNK_MAX = 30;
export const HANDBOOK_DISTIL_MAX_OUTPUT_TOKENS = 6_000;
export const HANDBOOK_DISTIL_CHUNK_CONCURRENCY = 4;
/** Fail the document when more than this share of its chunks produced nothing usable. */
export const HANDBOOK_MAX_SKIPPED_CHUNK_SHARE = 0.3;

/**
 * No-copy guard. A key point is rejected when too many of its 7-word runs also occur in the chunk
 * it was written from, or when any verbatim run reaches the word limit. Paraphrase passes; lifting
 * a sentence does not.
 */
export const HANDBOOK_NOCOPY_SHINGLE = 7;
export const HANDBOOK_NOCOPY_MAX_SHARED_FRACTION = 0.15;
export const HANDBOOK_NOCOPY_MAX_VERBATIM_RUN_WORDS = 12;

// ── Embeddings ─────────────────────────────────────────────────────────────────────────────────
export const HANDBOOK_EMBEDDING_MODEL = 'text-embedding-3-small';
/** text-embedding-3 accepts a shorter output; 512 keeps 150 documents of key points in memory. */
export const HANDBOOK_EMBEDDING_DIMENSIONS = 512;
export const HANDBOOK_EMBEDDING_BATCH = 96;

// ── Durable queue ──────────────────────────────────────────────────────────────────────────────
export const HANDBOOK_QUEUE_POLL_MS = 15_000;
export const HANDBOOK_JOB_LEASE_MS = 15 * 60 * 1000;
export const HANDBOOK_JOB_MAX_ATTEMPTS = 3;
export const HANDBOOK_JOB_CONCURRENCY = 2;
export const HANDBOOK_JOB_RETRY_DELAY_MS = 60_000;

export const HANDBOOK_ALIAS_MAX_LENGTH = 80;
