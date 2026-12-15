import { testableLanguages } from '../../chatbot/safety/go-live-gate';
import { enabledLanguagesPatch } from '../service/bot-draft-publish.service';

// FIX-14DEC P12: Assamese was ticked, never tested (the suite has no Assamese), and the live bot
// still answered in it. A language the safety test can't check is never enabled.
describe('testableLanguages', () => {
  it('drops a language the safety test cannot check', () => {
    expect(testableLanguages(['en', 'hi', 'as'])).toEqual(['en', 'hi']);
  });

  it('keeps tags the suite covers by tag or base language', () => {
    expect(testableLanguages(['hi-Latn', 'en-IN', 'ta'])).toEqual([
      'hi-Latn',
      'en-IN',
      'ta',
    ]);
  });

  it('never empties the list (the gate then holds the go-live)', () => {
    expect(testableLanguages(['as'])).toEqual(['as']);
  });
});

describe('enabledLanguagesPatch', () => {
  it('writes only testable languages', () => {
    expect(enabledLanguagesPatch(['en', 'as', 'hi-Latn'])).toEqual({
      enabledLanguages: ['en', 'hi-Latn'],
    });
  });

  it('writes nothing for no languages', () => {
    expect(enabledLanguagesPatch([])).toEqual({});
  });
});
