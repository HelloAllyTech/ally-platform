import {
  SIZING_ASSUMPTIONS,
  mapAfter,
  addSizing,
  estimateCost,
  sizeDocument,
  skipReason,
  ZERO_SIZING,
} from '../book-migration-plan';

const BOT = 'bot-1';
const doc = (over: Record<string, unknown> = {}) => ({
  id: 'd',
  title: 'T',
  status: 'indexed',
  sourceType: 'paste',
  piiReview: null,
  ownerChatbotId: BOT,
  hasText: true,
  ...over,
});

describe('book migration plan (P7)', () => {
  it('reads only the assistant’s own, indexed, unheld documents with stored text', () => {
    expect(skipReason(doc(), BOT)).toBeNull();
    expect(skipReason(doc({ ownerChatbotId: 'other' }), BOT)).toBe('shared');
    expect(skipReason(doc({ ownerChatbotId: null }), BOT)).toBe('shared');
    expect(skipReason(doc({ sourceType: 'manual' }), BOT)).toBe(
      'typed_by_hand',
    );
    expect(skipReason(doc({ status: 'needs_review' }), BOT)).toBe(
      'held_for_privacy',
    );
    expect(skipReason(doc({ piiReview: 'excluded' }), BOT)).toBe(
      'held_for_privacy',
    );
    expect(skipReason(doc({ status: 'failed' }), BOT)).toBe('not_indexed');
    expect(skipReason(doc({ hasText: false }), BOT)).toBe('no_stored_text');
    // Approved after review: read (chaptering masks it anyway).
    expect(skipReason(doc({ piiReview: 'approved' }), BOT)).toBeNull();
  });

  it('counts one chaptering call per 40 passages, cuts passages to 500 characters and grows the map', () => {
    const s = sizeDocument(
      { tokens: Array(41).fill(250), chars: Array(41).fill(1000) },
      10,
    );
    expect(s.passages).toBe(41);
    expect(s.chapteringCalls).toBe(2);
    // Each passage is half sent (500 of 1000 chars): 125 tokens. The map: 10 chapters, then 12.
    expect(s.chapteringInputTokens).toBe(
      41 * 125 +
        2 * SIZING_ASSUMPTIONS.promptTokensPerCall +
        (10 + 12) * SIZING_ASSUMPTIONS.mapTokensPerChapter,
    );
    expect(s.embeddingTokens).toBe(41 * 250 + 41 * 8);
    // The names scan reads the first 12,000 characters: 12 passages' worth.
    expect(s.namesScanCalls).toBe(1);
    expect(s.namesScanInputTokens).toBe(
      12 * 250 + SIZING_ASSUMPTIONS.namesScanPromptTokens,
    );
    expect(mapAfter(10, 40)).toBe(12);
    expect(mapAfter(79, 400)).toBe(80);
  });

  it('prices at the static table, with a worst case that retries every call', () => {
    const total = addSizing(
      ZERO_SIZING,
      sizeDocument(
        { tokens: Array(1000).fill(200), chars: Array(1000).fill(400) },
        0,
      ),
    );
    const cost = estimateCost(total);
    expect(cost.embeddingUsd).toBeCloseTo(
      (total.embeddingTokens * 0.02) / 1e6,
      4,
    );
    expect(cost.totalUsd).toBeCloseTo(
      cost.chapteringUsd + cost.namesScanUsd + cost.embeddingUsd,
      3,
    );
    expect(cost.worstCaseUsd).toBeCloseTo(
      (2 / SIZING_ASSUMPTIONS.retryFactor) * cost.chapteringUsd +
        cost.namesScanUsd +
        cost.embeddingUsd,
      3,
    );
    expect(cost.totalUsd).toBeLessThan(0.1);
  });
});
