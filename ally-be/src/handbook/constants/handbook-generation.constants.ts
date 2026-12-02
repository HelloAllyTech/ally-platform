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
/** Strong model: revises one chapter from its current text plus only the added/removed key points. */
export const HANDBOOK_REVISE_TASK_ID = 'handbook-revise';
/** Strong model: proposes outline operations from the outline, briefs and orphan-group summaries. */
export const HANDBOOK_RESTRUCTURE_TASK_ID = 'handbook-restructure';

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
/** A revision reads the current chapter (~2,500 tokens) instead of all its key points. */
export const HANDBOOK_EST_REVISE_INPUT_TOKENS_BASE = 6_000;
export const HANDBOOK_EST_RESTRUCTURE_TOKENS = { in: 5_000, out: 2_500 };
export const HANDBOOK_EST_LOW_FACTOR = 0.7;
export const HANDBOOK_EST_HIGH_FACTOR = 1.6;

// ── Incremental updates (§7.1–§7.4) ────────────────────────────────────────────────────────────
/*
 * Assignment of a new key point to an existing chapter (§7.1). A key point's score against a
 * chapter is the better of its cosine similarity to the chapter's brief embedding and to the
 * centroid of the chapter's key points (both unit vectors, `dot()`).
 *
 * - STRONG: the top chapter must score at least this. 0.55 is the P2 engine's threshold, kept so
 *   the preview does not change meaning. It has NOT yet been tuned on a real corpus (tune it here,
 *   nowhere else).
 * - MARGIN: the top chapter must also beat the runner-up by this much. Sibling chapters sit close
 *   together in embedding space (that is why they are siblings), so a key point that scores
 *   0.61 vs 0.60 genuinely belongs to neither more than the other: putting it in one of them is a
 *   coin toss that later shows up as the same idea taught twice. Ambiguous key points go to the
 *   orphan pool instead, where the restructure step sees them as a group, next to the chapters
 *   they were torn between. 0.02 treats differences in the second decimal place as noise; like
 *   STRONG it is a starting value, not a measured one.
 *
 * Both are free (embeddings only) and decide which chapters the preview says will change.
 */
export const HANDBOOK_ASSIGN_STRONG_SIMILARITY = 0.55;
export const HANDBOOK_ASSIGN_MARGIN = 0.02;

/**
 * Revise, don't rewrite (§7.3): after this many revisions in a row a chapter is written again in
 * full from all its key points (compaction), so many small patches never drift into a patchwork.
 */
export const HANDBOOK_COMPACT_EVERY_REVISIONS = 5;
/**
 * When the added + removed key points are more than this share of the chapter's key points, a
 * revision would be a rewrite in disguise: write it in full instead (cleaner, about the same cost).
 */
export const HANDBOOK_REVISE_MAX_DELTA_SHARE = 0.5;
/**
 * Change-grading guard: when less than this share of the body's words changed (word-level diff),
 * the change is `small` (silent to readers) and no model is asked.
 */
export const HANDBOOK_GRADE_SMALL_DIFF_SHARE = 0.05;

/**
 * Restructure (§7.4): at most this share of the book's nodes may be touched by outline operations
 * in one run (at least one), so the book never churns under returning readers. Deleting a chapter
 * that has no key points left is exempt: its material is gone and it cannot stay.
 */
export const HANDBOOK_RESTRUCTURE_MAX_OP_SHARE = 0.1;
/** A chapter this many key points or more is offered to the restructure step as a split candidate. */
export const HANDBOOK_SPLIT_CANDIDATE_NOTES =
  HANDBOOK_TARGET_NOTES_PER_CHAPTER * 3;
/** A split must leave each half with at least the minimum key points. */
export const HANDBOOK_SPLIT_MIN_NOTES = HANDBOOK_MIN_NOTES_PER_CHAPTER * 2;
/** Briefs are cut to this many characters in the restructure prompt (it stays a few thousand tokens). */
export const HANDBOOK_RESTRUCTURE_BRIEF_CHARS = 280;
/** Topic labels shown per orphan group (labels only, never key-point text). */
export const HANDBOOK_RESTRUCTURE_TOPICS_PER_GROUP = 4;
export const HANDBOOK_RESTRUCTURE_MAX_OUTPUT_TOKENS = 6_000;
export const HANDBOOK_REVISE_MAX_OUTPUT_TOKENS = 16_000;

/**
 * What the admin is told about key points that no chapter took in: they were read, and deliberately
 * left waiting. Shown on the Overview and in the update preview, never as a pending update.
 * COPY: needs approval
 */
export const HANDBOOK_WAITING_MESSAGE =
  "They didn't fit any chapter yet; they'll be used when more material on the topic arrives.";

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
