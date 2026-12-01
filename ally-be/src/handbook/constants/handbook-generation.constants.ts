/**
 * Generation engine limits (plans/book-ai §6–§8). Everything here is enforced in CODE: a model is
 * asked nicely as well, but its answer is checked against these numbers and repaired or held.
 */

// ── AI task registry ids (`ai-task-registry.constants.ts`) ──────────────────────────────────────
/** Cheap model: names and briefs one subsection's chapters from their key points. */
export const HANDBOOK_OUTLINE_NAME_TASK_ID = 'handbook-outline';
/** Strong model: names subsections/sections, learning order, prerequisites. */
export const HANDBOOK_ORDER_TASK_ID = 'handbook-order';
/** Strong model: writes one chapter from its key points. */
export const HANDBOOK_WRITE_TASK_ID = 'handbook-chapter-write';
/** Cheap model: how big a rewrite was, in one line, for the reader's "Updated" mark. */
export const HANDBOOK_GRADE_TASK_ID = 'handbook-change-grade';

/**
 * Bumping this marks every chapter dirty on purpose (its `input_hash` changes). The book's voice
 * setting is folded in too, so changing voice rewrites chapters on the next update.
 */
export const HANDBOOK_STYLE_VERSION = 'w1';

// ── Information architecture (§6) ───────────────────────────────────────────────────────────────
export const HANDBOOK_IA_MIN_CHILDREN = 4;
export const HANDBOOK_IA_MAX_CHILDREN = 9;
/** Aim for this many children when there is a choice (middle of the band). */
export const HANDBOOK_IA_TARGET_CHILDREN = 6;
export const HANDBOOK_TITLE_MAX_WORDS = 7;
/** 9 sections x 9 subsections x 9 chapters. A bigger corpus makes chapters denser, not the tree deeper. */
export const HANDBOOK_MAX_CHAPTERS =
  HANDBOOK_IA_MAX_CHILDREN *
  HANDBOOK_IA_MAX_CHILDREN *
  HANDBOOK_IA_MAX_CHILDREN;

/** Key points a chapter is planned around. 10 short paraphrases fill 800–1,500 words of teaching. */
export const HANDBOOK_TARGET_NOTES_PER_CHAPTER = 10;
/** Below this a chapter is too thin to stand alone (a quality gate). */
export const HANDBOOK_MIN_NOTES_PER_CHAPTER = 3;
/** The writer sees at most this many (the most central ones); the rest stay linked for grounding. */
export const HANDBOOK_WRITER_MAX_NOTES = 40;
/** Key points per chapter shown to the cheap naming model. */
export const HANDBOOK_NAMING_NOTES_PER_CHAPTER = 8;

export const HANDBOOK_KMEANS_ITERATIONS = 8;

// ── Chapters (§8) ───────────────────────────────────────────────────────────────────────────────
export const HANDBOOK_WORDS_TARGET_MIN = 800;
export const HANDBOOK_WORDS_TARGET_MAX = 1_500;
/** The soft band the quality gate holds outside of. */
export const HANDBOOK_WORDS_GATE_MIN = 600;
export const HANDBOOK_WORDS_GATE_MAX = 1_800;
export const HANDBOOK_WORDS_PER_MINUTE = 220;
export const HANDBOOK_TAKEAWAYS_MIN = 3;
export const HANDBOOK_TAKEAWAYS_MAX = 5;
export const HANDBOOK_GLOSSARY_MAX = 8;
/** Diagrams must stay legible on a phone. */
export const HANDBOOK_DIAGRAM_MAX_NODES = 8;
export const HANDBOOK_RELATED_MAX = 4;
export const HANDBOOK_START_PATH_TARGET = 8;
export const HANDBOOK_START_PATH_MAX = 10;
/** Distinct stance key points needed before a "Where views differ" block may stay. */
export const HANDBOOK_VIEWS_MIN_STANCES = 2;

/** No-copy check of a chapter against its own key points: a verbatim run this long is copying. */
export const HANDBOOK_CHAPTER_COPY_MAX_RUN_WORDS = 12;
export const HANDBOOK_CHAPTER_COPY_MAX_SHARED_FRACTION = 0.15;

// ── Model call budgets ──────────────────────────────────────────────────────────────────────────
export const HANDBOOK_NAME_MAX_OUTPUT_TOKENS = 4_000;
export const HANDBOOK_ORDER_MAX_OUTPUT_TOKENS = 8_000;
/** Generous: on gpt-5-family models the cap also counts reasoning tokens. */
export const HANDBOOK_WRITE_MAX_OUTPUT_TOKENS = 16_000;
export const HANDBOOK_GRADE_MAX_OUTPUT_TOKENS = 1_000;
/** Chapters written at once. The spending limit is checked before each one starts. */
export const HANDBOOK_WRITE_CONCURRENCY = 3;

// ── Estimates (free preview; real spend is counted from each call's usage) ─────────────────────
export const HANDBOOK_EST_WRITE_INPUT_TOKENS_BASE = 3_500;
export const HANDBOOK_EST_TOKENS_PER_NOTE = 90;
export const HANDBOOK_EST_WRITE_OUTPUT_TOKENS = 6_000;
export const HANDBOOK_EST_NAME_TOKENS_PER_CHAPTER = { in: 900, out: 250 };
export const HANDBOOK_EST_ORDER_TOKENS_PER_SECTION = { in: 6_000, out: 2_500 };
export const HANDBOOK_EST_GRADE_TOKENS = { in: 1_500, out: 150 };
export const HANDBOOK_EST_LOW_FACTOR = 0.7;
export const HANDBOOK_EST_HIGH_FACTOR = 1.6;

// ── Update preview (§7.1) ───────────────────────────────────────────────────────────────────────
/** A new key point this similar to a chapter's brief (or centroid) makes that chapter change. */
export const HANDBOOK_ASSIGN_STRONG_SIMILARITY = 0.55;

/** A finished run stays on the Overview this long, so the admin sees "Version 8 is live". */
export const HANDBOOK_RUN_RECENT_MS = 24 * 60 * 60 * 1000;

// ── Settings bounds ─────────────────────────────────────────────────────────────────────────────
export const HANDBOOK_VOICES = [
  'beginner_friendly',
  'balanced',
  'intermediate',
] as const;
export type HandbookVoice = (typeof HANDBOOK_VOICES)[number];
export const HANDBOOK_TAGLINE_MAX = 200;
export const HANDBOOK_ABOUT_MAX = 4_000;
export const HANDBOOK_CAP_MIN_USD = 0.5;
export const HANDBOOK_CAP_MAX_USD = 1_000;
