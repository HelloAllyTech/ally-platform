import {
  baseLanguage,
  contentWords,
  fitsLine,
  guessLanguage,
  suitsLanguage,
} from '../media-fit';

describe('MM1 media fit', () => {
  describe('suitsLanguage', () => {
    it('suits every language when none is set', () => {
      expect(suitsLanguage([], 'hi')).toBe(true);
    });
    it('matches the base language', () => {
      expect(suitsLanguage(['hi'], 'hi-latn')).toBe(true);
      expect(suitsLanguage(['en'], 'hi')).toBe(false);
    });
    it("lets a Hindi guess match Marathi (Devanagari can't tell them apart)", () => {
      expect(suitsLanguage(['mr'], 'hi')).toBe(true);
    });
    it('suits an unknown language', () => {
      expect(suitsLanguage(['hi'], null)).toBe(true);
    });
  });

  it('guesses the turn language like the reply language', () => {
    expect(guessLanguage('क्या आप हिंदी में बात करते हैं?')).toBe('hi');
    expect(guessLanguage('aap kahan ho, kya timing hai')).toBe('hi');
    expect(guessLanguage('Where is the clinic?')).toBe('en');
    expect(baseLanguage('hi-Latn')).toBe('hi');
  });

  it('keeps content words, roughly stemmed', () => {
    expect([
      ...contentWords('Someone has just booked their first sessions'),
    ]).toEqual(['book', 'first', 'session']);
  });

  describe('fitsLine', () => {
    const map = 'someone asks where we are or how to reach us';
    it('fits a question the line is about', () => {
      expect(
        fitsLine(map, {
          question: 'Where is the clinic?',
          reply: 'At 14 Lake Road.',
        }),
      ).toBe(true);
      expect(
        fitsLine(map, { question: 'How do I reach you by train?', reply: '' }),
      ).toBe(true);
    });
    it("doesn't fit a near-miss", () => {
      expect(
        fitsLine(map, {
          question: 'Is parking free there?',
          reply: "Yes, parking is free. I've sent a map below.",
        }),
      ).toBe(false);
    });
    it('fits the step just completed, from the reply', () => {
      expect(
        fitsLine('someone has just booked their first session', {
          question: 'Thursday 4 pm, yes please',
          reply: "Done: you're booked with Dr Mehta on Thursday at 4 pm.",
        }),
      ).toBe(true);
    });
    it('reads Hindi words', () => {
      expect(
        fitsLine('जब कोई फीस पूछे', {
          question: 'आपकी फीस कितनी है?',
          reply: '',
        }),
      ).toBe(true);
    });
    it('treats a line of only common words as fitting (nothing to compare)', () => {
      expect(
        fitsLine('when they ask', { question: 'anything', reply: '' }),
      ).toBe(true);
    });
  });
});
