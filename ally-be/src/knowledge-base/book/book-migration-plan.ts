import { MODEL_PRICING } from 'src/analytics/constants/llm-pricing.constants';
import { CHAPTERING_BATCH, PASSAGE_CHARS } from './kb-chaptering.service';

/**
 * Pure arithmetic for the one-off book migration (plan P7): which documents it reads, and what it
 * should cost. No database and no model here, so the numbers are testable and the same code sizes
 * the scratch run and production.
 */

/** What a document needs to be read into the book by the migration. */
export interface MigrationCandidate {
  id: string;
  title: string;
  status: string;
  sourceType: string;
  piiReview: string | null;
  ownerChatbotId: string | null;
  hasText: boolean;
}

export type SkipReason =
  | 'shared'
  | 'typed_by_hand'
  | 'held_for_privacy'
  | 'not_indexed'
  | 'no_stored_text';

/** Why a document stays as it is, or null when the migration reads it. */
export function skipReason(
  doc: MigrationCandidate,
  chatbotId: string,
): SkipReason | null {
  // Another assistant or the organisation owns it: shared chapters keep the owner's titles and
  // are never regrouped by one assistant (plan P9 risk "Shared documents").
  if (doc.ownerChatbotId !== chatbotId) return 'shared';
  if (doc.sourceType === 'manual') return 'typed_by_hand';
  // Held for its owner's privacy review, or excluded by them: never read by the job.
  if (
    doc.status === 'needs_review' ||
    doc.piiReview === 'needs_review' ||
    doc.piiReview === 'excluded'
  ) {
    return 'held_for_privacy';
  }
  // Failed or still waiting: it is read into the book the next time it is retried, once the flag
  // is on, so the job does not race the queue for it.
  if (doc.status !== 'indexed') return 'not_indexed';
  if (!doc.hasText) return 'no_stored_text';
  return null;
}

/** Plain words for a skip, for the staff response. */
export const SKIP_LABEL: Record<SkipReason, string> = {
  shared: 'Shared from another assistant or the organisation: left as it is',
  typed_by_hand: 'Typed by hand: nothing to read again',
  held_for_privacy: 'Held for its privacy review: never read by this job',
  not_indexed:
    'Not indexed (failed or waiting): read into the book when it is retried',
  no_stored_text: 'No stored text to read again',
};

/** The token counts of one document's passages (the current ones, or a fresh cut's). */
export interface PassageTokens {
  /** Tokens of each passage, in order. */
  tokens: number[];
  /** Characters of each passage, same order. */
  chars: number[];
}

/**
 * Model and price assumptions, written into every sizing so a reader sees what was assumed.
 * Calibrated on the scratch run of 29 Nov 2026 (a 50-page crawled site, 628 passages, English and
 * Hindi): 80 chaptering calls for 51 batches, 211k input tokens; 50 names scans, 76k input tokens.
 */
export const SIZING_ASSUMPTIONS = {
  chapteringModel: 'gpt-4o-mini',
  namesScanModel: 'gpt-4o-mini',
  embeddingModel: 'text-embedding-3-small',
  /** The chaptering prompt and the reply's JSON wrapper, per call (prompt is ~1,200 chars). */
  promptTokensPerCall: 450,
  /** Each chapter in the map offered for reuse: "- id <uuid>: title (description)". */
  mapTokensPerChapter: 60,
  /** The book's map holds at most this many chapters (MAP_LIMIT). */
  mapLimit: 80,
  /** Chapters made per passage, measured: 33 for 628 passages (1 for 6, 2 for 10 elsewhere). */
  chaptersPerPassage: 0.05,
  /** The reply: a chapter list of passage numbers, about 8 tokens per passage plus titles. */
  outputTokensPerPassage: 8,
  outputTokensPerCall: 120,
  /** Calls per batch, expected: a batch leaving over 10% of passages out is asked again. */
  retryFactor: 1.6,
  /** The names scan: one call per document over its first 12,000 characters. */
  namesScanChars: 12_000,
  namesScanPromptTokens: 150,
  namesScanOutputTokens: 20,
  /** A chapter title embedded in front of every passage. */
  titleTokensPerPassage: 8,
} as const;

export interface DocumentSizing {
  passages: number;
  /** Before retries: one per 40 passages. */
  chapteringCalls: number;
  chapteringInputTokens: number;
  chapteringOutputTokens: number;
  namesScanCalls: number;
  namesScanInputTokens: number;
  embeddingTokens: number;
}

/**
 * One document: its chaptering calls and tokens (before retries), its names scan, and its
 * embedding tokens. `mapChapters` is the size of the assistant's chapter map before it: the map
 * goes into every call, so later documents cost more than earlier ones.
 */
export function sizeDocument(
  passages: PassageTokens,
  mapChapters: number,
): DocumentSizing {
  const n = passages.tokens.length;
  const a = SIZING_ASSUMPTIONS;
  const calls = Math.ceil(n / CHAPTERING_BATCH);
  let input = 0;
  let scanned = 0;
  let scanTokens = 0;
  for (let i = 0; i < n; i += 1) {
    // Each passage is cut to PASSAGE_CHARS for the model.
    const share =
      passages.chars[i] > PASSAGE_CHARS ? PASSAGE_CHARS / passages.chars[i] : 1;
    input += Math.ceil(passages.tokens[i] * share);
    // The names scan reads the document's first 12,000 characters.
    if (scanned < a.namesScanChars) {
      const take = Math.min(passages.chars[i], a.namesScanChars - scanned);
      scanTokens += Math.ceil(
        (passages.tokens[i] * take) / Math.max(1, passages.chars[i]),
      );
      scanned += take;
    }
  }
  for (let c = 0; c < calls; c += 1) {
    const map = Math.min(
      a.mapLimit,
      Math.round(mapChapters + c * CHAPTERING_BATCH * a.chaptersPerPassage),
    );
    input += a.promptTokensPerCall + map * a.mapTokensPerChapter;
  }
  const embedding =
    passages.tokens.reduce((sum, t) => sum + t, 0) +
    n * a.titleTokensPerPassage;
  return {
    passages: n,
    chapteringCalls: calls,
    chapteringInputTokens: input,
    chapteringOutputTokens:
      n * a.outputTokensPerPassage + calls * a.outputTokensPerCall,
    namesScanCalls: n ? 1 : 0,
    namesScanInputTokens: n ? scanTokens + a.namesScanPromptTokens : 0,
    embeddingTokens: embedding,
  };
}

/** The assistant's chapter map after a document of `passages` passages. */
export const mapAfter = (mapChapters: number, passages: number) =>
  Math.min(
    SIZING_ASSUMPTIONS.mapLimit,
    mapChapters + passages * SIZING_ASSUMPTIONS.chaptersPerPassage,
  );

export interface CostEstimate {
  chapteringUsd: number;
  namesScanUsd: number;
  embeddingUsd: number;
  /** With the measured retry rate (SIZING_ASSUMPTIONS.retryFactor). */
  totalUsd: number;
  /** If every chaptering call is retried once. */
  worstCaseUsd: number;
}

const usd = (tokens: number, per1M: number) => (tokens * per1M) / 1_000_000;

/** The cost of a sum of document sizings, at the static price table. */
export function estimateCost(total: DocumentSizing): CostEstimate {
  const a = SIZING_ASSUMPTIONS;
  const chat = MODEL_PRICING[a.chapteringModel];
  const scan = MODEL_PRICING[a.namesScanModel];
  const embed = MODEL_PRICING[a.embeddingModel];
  const oneEach =
    usd(total.chapteringInputTokens, chat.inputPer1MUsd) +
    usd(total.chapteringOutputTokens, chat.outputPer1MUsd);
  const namesScanUsd =
    usd(total.namesScanInputTokens, scan.inputPer1MUsd) +
    usd(total.namesScanCalls * a.namesScanOutputTokens, scan.outputPer1MUsd);
  const embeddingUsd = usd(total.embeddingTokens, embed.inputPer1MUsd);
  const round = (v: number) => Math.round(v * 10_000) / 10_000;
  return {
    chapteringUsd: round(oneEach * a.retryFactor),
    namesScanUsd: round(namesScanUsd),
    embeddingUsd: round(embeddingUsd),
    totalUsd: round(oneEach * a.retryFactor + namesScanUsd + embeddingUsd),
    worstCaseUsd: round(2 * oneEach + namesScanUsd + embeddingUsd),
  };
}

export function addSizing(
  a: DocumentSizing,
  b: DocumentSizing,
): DocumentSizing {
  return {
    passages: a.passages + b.passages,
    chapteringCalls: a.chapteringCalls + b.chapteringCalls,
    chapteringInputTokens: a.chapteringInputTokens + b.chapteringInputTokens,
    chapteringOutputTokens: a.chapteringOutputTokens + b.chapteringOutputTokens,
    namesScanCalls: a.namesScanCalls + b.namesScanCalls,
    namesScanInputTokens: a.namesScanInputTokens + b.namesScanInputTokens,
    embeddingTokens: a.embeddingTokens + b.embeddingTokens,
  };
}

export const ZERO_SIZING: DocumentSizing = {
  passages: 0,
  chapteringCalls: 0,
  chapteringInputTokens: 0,
  chapteringOutputTokens: 0,
  namesScanCalls: 0,
  namesScanInputTokens: 0,
  embeddingTokens: 0,
};
