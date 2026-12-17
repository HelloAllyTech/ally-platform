import { buttonLanguageOf, languageSource } from '../reply-language';

/**
 * FX15 B-C6: in a Hinglish chat, the confirmation card turned Devanagari after the person sent
 * their phone number. A number has no language of its own, so the card fell back to the model's
 * tag, which says `hi` for Hinglish too. The chat's language now carries over.
 */
describe('FX15 B-C6: a message with no language of its own keeps the chat’s', () => {
  const hinglish = [
    { role: 'user', content: 'mujhe waiting list mein naam likhwana hai' },
    { role: 'assistant', content: 'Zaroor. Aapka naam aur number kya hai?' },
  ];

  it('a phone number in a Hinglish chat gets Hinglish buttons, whatever the model’s tag', () => {
    for (const said of ['9876500011', '98765 00011', 'ok', '👍']) {
      expect(buttonLanguageOf(languageSource(said, hinglish), 'hi')).toBe(
        'hi-latn',
      );
    }
  });

  it('in a Hindi chat, the same number gets Hindi buttons', () => {
    const hindi = [
      { role: 'user', content: 'मुझे वेटिंग लिस्ट में नाम लिखवाना है' },
    ];
    expect(buttonLanguageOf(languageSource('9876500011', hindi), 'hi')).toBe(
      'hi',
    );
  });

  it('a message with a language of its own goes by itself', () => {
    expect(languageSource('Yes please, book it', hinglish)).toBe(
      'Yes please, book it',
    );
    expect(
      buttonLanguageOf(languageSource('haan mujhe yeh karna hai', []), 'en'),
    ).toBe('hi-latn');
  });

  it('only the person’s messages count, not the bot’s', () => {
    const history = [
      { role: 'user', content: 'I want to join the waiting list' },
      { role: 'assistant', content: 'Aapka naam aur number kya hai?' },
    ];
    expect(buttonLanguageOf(languageSource('9876500011', history), 'hi')).toBe(
      'en',
    );
  });

  it('with nothing to go by, the tag decides as before', () => {
    expect(buttonLanguageOf(languageSource('9876500011', []), 'hi')).toBe('hi');
  });
});
