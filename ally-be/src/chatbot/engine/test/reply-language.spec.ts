import { replyLanguageOf } from '../reply-language';

/** FX1 N5: fixed replies follow the current message, not the conversation's earlier language. */
describe('replyLanguageOf (FX1 N5)', () => {
  it.each([
    ['मुझे मदद चाहिए', null, 'hi'],
    ['mujhe jeena nahi hai', 'en', 'hi-latn'],
    ['bachche ko kisi ne chhua', 'en', 'hi-latn'],
    // Clearly English, after a Hindi message (the stored locale is Hindi).
    [
      'My son says a volunteer touched him inappropriately. Who do I report this to?',
      'hi',
      'en',
    ],
    ['My beti was touched by a volunteer', 'hi', 'en'],
    ["the beta version isn't responding", 'hi', 'en'],
    // No signal: the language last used.
    ['ok', 'hi', 'hi'],
    ['ok', 'en', 'en'],
    ['ok', null, 'en'],
    // RX1 K5: a Hinglish locale stays Hinglish, never Devanagari (a name and a number have no cue).
    ['Sneha 98200 12345', 'hi-Latn', 'hi-latn'],
    ['ok', 'hi-latn', 'hi-latn'],
    ['Sneha 98200 12345', 'hi-IN', 'hi'],
  ])('%s (locale %s) → %s', (text, locale, expected) => {
    expect(replyLanguageOf(text, locale)).toBe(expected);
  });
});
