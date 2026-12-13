import { LANGUAGE_CHOICE } from '../../actions/action-copy';
import { languageChoiceOf } from '../language-choice';

/**
 * RX1 K4: the chat page's language chips are the bot's own languages, one per enabled tag. Before,
 * any bot with an English and a Hindi base got the same three (English, हिंदी, Hinglish), so
 * English + Hinglish offered हिंदी, English + Hindi offered Hinglish, and Marathi never showed.
 */
const bot = (languages: string[]) => ({
  settings: { enabledLanguages: languages },
});
const labels = (languages: string[]) =>
  languageChoiceOf(bot(languages)).map((c) => c.label);

describe('languageChoiceOf (RX1 K4)', () => {
  it('offers exactly the bot’s languages, in its order', () => {
    expect(labels(['en', 'hi-Latn'])).toEqual(['English', 'Hinglish']);
    expect(labels(['en', 'hi'])).toEqual(['English', 'हिंदी']);
    expect(labels(['en', 'hi', 'hi-Latn'])).toEqual(
      LANGUAGE_CHOICE.map((c) => c.label),
    );
    expect(labels(['hi', 'mr'])).toEqual(['हिंदी', 'मराठी']);
  });

  it('offers no choice to a bot with one language', () => {
    expect(languageChoiceOf(bot(['en']))).toEqual([]);
    expect(languageChoiceOf({ settings: {}, persona: {} })).toEqual([]);
  });

  it('leaves out a language it has no chip for, and a tag listed twice', () => {
    expect(labels(['en', 'xx', 'EN'])).toEqual([]);
    expect(labels(['en', 'ta', 'kn'])).toEqual(['English', 'தமிழ்', 'ಕನ್ನಡ']);
  });
});
