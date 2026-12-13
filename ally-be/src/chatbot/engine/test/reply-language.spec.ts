import { buttonLanguageOf, replyLanguageOf } from '../reply-language';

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

/**
 * RX1 B7: buttons and cards under a reply (Confirm, Change…) never come in Devanagari for a
 * message typed in Latin letters (2nd pass S3: पक्का करें in an English or Hinglish chat, after
 * "Sneha, 3-5 pm" had no signal words and the model's tag was `hi`). Marathi gets English
 * (decision 6), never the Hindi texts.
 */
describe('buttonLanguageOf (RX1 B7)', () => {
  it.each([
    // A name and a time window in a chat the model tagged `hi`: Latin letters, Hinglish copy.
    ['Sneha, kal 3-5 pm', 'hi', 'hi-latn'],
    ['Sneha 9822012345', 'hi', 'hi-latn'],
    // Signals still decide first.
    [
      'can someone call me back tomorrow afternoon, my name is Sneha',
      'hi',
      'en',
    ],
    ['mujhe kal call karna hai', 'en', 'hi-latn'],
    ['मुझे कल कॉल चाहिए', 'en', 'hi'],
    // Marathi: English, never the Hindi texts.
    ['ADHD फी किती', 'hi', 'en'],
    ['पहिल्या भेटीला काय आणायचे?', 'hi', 'en'],
    ['ok', 'en', 'en'],
  ] as const)('%s (%s) → %s', (text, locale, expected) => {
    expect(buttonLanguageOf(text, locale)).toBe(expected);
  });

  it('a tap with no text keeps the stored language', () => {
    expect(buttonLanguageOf('', 'hi')).toBe('hi');
  });
});
