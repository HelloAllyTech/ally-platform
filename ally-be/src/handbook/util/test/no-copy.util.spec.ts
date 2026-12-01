import {
  buildSourceIndex,
  copiesSource,
  overlapOf,
  referencesSource,
  wordsOf,
} from '../no-copy.util';

const SOURCE =
  'Large language models are trained on enormous collections of text, and during training they ' +
  'learn to predict the next word in a sentence. Because of that single objective they pick up ' +
  'grammar, facts and some reasoning patterns as a side effect, although they can also repeat ' +
  'mistakes that were present in the data they learned from.';

describe('no-copy guard', () => {
  const index = buildSourceIndex(SOURCE);

  it('passes a genuine paraphrase', () => {
    const note =
      'A language model gets its abilities from one simple training task: guessing what word comes next, over a huge amount of writing.';
    expect(copiesSource(note, index)).toBe(false);
  });

  it('rejects a lifted sentence', () => {
    const note =
      'Because of that single objective they pick up grammar, facts and some reasoning patterns as a side effect.';
    expect(copiesSource(note, index)).toBe(true);
    expect(overlapOf(note, index).longestRunWords).toBeGreaterThanOrEqual(12);
  });

  it('is not fooled by case or punctuation', () => {
    const note =
      'BECAUSE OF THAT, single objective? they pick up grammar — facts, and some reasoning patterns as a side effect';
    // "because of that single objective" is broken by the inserted comma-free word order, but the
    // later run is verbatim.
    expect(overlapOf(note, index).longestRunWords).toBeGreaterThanOrEqual(8);
  });

  it('keeps combining marks inside a word', () => {
    expect(wordsOf('नमस्ते दुनिया')).toEqual(['नमस्ते', 'दुनिया']);
  });

  it('treats very short notes as not copied (no shingles to compare)', () => {
    expect(copiesSource('Models predict words', index)).toBe(false);
  });

  describe('source references', () => {
    it.each([
      'The author argues that models learn from text.',
      'In this book, models are explained step by step.',
      'See Figure 3 for how attention works.',
      'According to the report, costs fell.',
      'Refer to chapter 4 for details.',
      'All rights reserved by the publisher.',
    ])('flags %s', (note) => {
      expect(referencesSource(note)).toBe(true);
    });

    it('lets a plain statement through', () => {
      expect(
        referencesSource(
          'Models learn patterns from examples rather than rules.',
        ),
      ).toBe(false);
    });
  });
});
