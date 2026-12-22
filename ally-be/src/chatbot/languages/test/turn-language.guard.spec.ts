import { HOLDING_COPY, NO_ONE_AVAILABLE_COPY } from '../../safety/crisis-copy';
import { LANGUAGE_REGISTRY } from '../language-registry';
import {
  APPROVED_SAFETY_LANGUAGES,
  fixedLanguageOf,
  fixedTextLanguage,
  PENDING_SAFETY_LANGUAGES,
  turnLanguage,
  unaccountedSafetyLanguages,
} from '../turn-language';

/**
 * FX20 A guard (T20-2, TR-2): one language picker for every fixed text. A language is either
 * approved (its own safety texts) or pending review (English with the numbers); nothing in
 * between, so a new registry language can't silently borrow another language's crisis text.
 */
describe('FX20 A: the one turn-language picker', () => {
  it('every registry language is approved or pending review', () => {
    expect(unaccountedSafetyLanguages()).toEqual([]);
  });

  it('every approved language has its own fixed texts', () => {
    for (const lang of Object.values(APPROVED_SAFETY_LANGUAGES)) {
      expect(HOLDING_COPY[lang]).toBeTruthy();
      expect(NO_ONE_AVAILABLE_COPY[lang]).toBeTruthy();
    }
  });

  it('a pending language gets English, never another Indian language', () => {
    for (const code of Object.keys(PENDING_SAFETY_LANGUAGES)) {
      expect(fixedLanguageOf(code)).toBe('en');
    }
    const enCodes = LANGUAGE_REGISTRY.map((e) => e.code).filter(
      (c) => !APPROVED_SAFETY_LANGUAGES[c],
    );
    for (const code of enCodes) expect(fixedLanguageOf(code)).toBe('en');
  });

  it.each([
    ['I want to end it all', 'en'],
    ['मैं अब जीना नहीं चाहता', 'hi'],
    ['main ab jeena nahi chahta yaar', 'hi-latn'],
    ['मला आता जगायचं नाही', 'en'],
  ])('a crisis line %p gets its fixed text in %p', (text, want) => {
    expect(fixedTextLanguage({ text })).toBe(want);
  });

  it('a bot that lists languages narrows; one that lists none keeps the person’s', () => {
    const enOnly = { settings: { enabledLanguages: ['en'] } };
    expect(
      turnLanguage({ text: 'मैं अब जीना नहीं चाहता', chatbot: enOnly }),
    ).toBe('en');
    expect(turnLanguage({ text: 'मैं अब जीना नहीं चाहता', chatbot: {} })).toBe(
      'hi',
    );
    const hindi = { settings: { enabledLanguages: ['en', 'hi'] } };
    expect(
      turnLanguage({ text: 'main ab jeena nahi chahta yaar', chatbot: hindi }),
    ).toBe('hi-Latn');
  });

  it('a message with no language of its own takes the last one that had one', () => {
    expect(
      fixedTextLanguage({
        text: '112',
        history: [{ role: 'user', content: 'मैं अब जीना नहीं चाहता' }],
      }),
    ).toBe('hi');
  });
});
