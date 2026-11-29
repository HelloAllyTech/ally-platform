import { decide, selectPassages } from '../knowledge-tester.service';
import { ChatbotAnswerMode } from '../../enum/chatbot.enum';

const hit = (id: string, similarity: number, tokenCount = 100) => ({
  chunkId: id,
  chapterId: 'ch',
  chapterTitle: 'Fees',
  documentId: 'doc',
  documentTitle: 'Guide',
  text: `text ${id}`,
  similarity,
  tokenCount,
});

const thresholds = {
  minSimilarity: 0.35,
  declineSimilarity: 0.42,
  similarityBand: 0.08,
  maxPassages: 8,
};

const run = (over: Partial<Parameters<typeof decide>[0]>) =>
  decide({
    question: 'How much?',
    hits: [],
    meaning: 'on',
    answerMode: ChatbotAnswerMode.DOCUMENTS_ONLY,
    thresholds,
    maxContextTokens: 3000,
    ...over,
  });

describe('Retrieval tester (K8)', () => {
  it('answers when the best passage clears the decline threshold, citing the band', () => {
    const result = run({
      hits: [hit('a', 0.61), hit('b', 0.55), hit('c', 0.44)],
    });
    expect(result.decision).toBe('answers');
    expect(result.reason).toBe('above_threshold');
    expect(
      result.hits.map((h) => [h.chunkId, h.cited, h.strongEnough]),
    ).toEqual([
      ['a', true, true],
      ['b', true, true],
      // Below the band (0.61 - 0.08): found, but the answer would not read it.
      ['c', false, true],
    ]);
  });

  it('declines under the threshold, and with nothing found, citing nothing', () => {
    const under = run({ hits: [hit('a', 0.4)] });
    expect(under).toMatchObject({
      decision: 'declines',
      reason: 'below_threshold',
    });
    expect(under.hits[0].cited).toBe(false);
    expect(run({ hits: [] })).toMatchObject({
      decision: 'declines',
      reason: 'no_hits',
    });
  });

  it('answers generally when allowed, still reading what it found', () => {
    const result = run({
      hits: [hit('a', 0.38)],
      answerMode: ChatbotAnswerMode.DOCUMENTS_AND_GENERAL,
    });
    expect(result).toMatchObject({
      decision: 'general',
      reason: 'general_allowed',
    });
    expect(result.hits[0].cited).toBe(true);
  });

  it('never guesses when meaning search is paused for credits', () => {
    expect(run({ meaning: 'paused' })).toMatchObject({
      decision: 'unknown',
      reason: 'meaning_paused',
    });
  });

  it('caps the passages by count and by the token budget', () => {
    const many = Array.from({ length: 10 }, (_, i) => hit(`h${i}`, 0.6));
    expect(
      selectPassages(many, {
        band: 0.08,
        maxPassages: 3,
        maxContextTokens: 3000,
      }),
    ).toHaveLength(3);
    expect(
      selectPassages([hit('a', 0.6, 2000), hit('b', 0.6, 2000)], {
        band: 0.08,
        maxPassages: 8,
        maxContextTokens: 3000,
      }).map((h) => h.chunkId),
    ).toEqual(['a']);
  });
});
