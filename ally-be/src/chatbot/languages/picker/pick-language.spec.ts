import { languageNameOf, pickLanguage } from './pick-language';

const name = (text: string) =>
  languageNameOf(pickLanguage({ text, fallback: 'en' }));

describe('AF1 language picker', () => {
  it('reads Devanagari without marker words by its script', () => {
    expect(name('इस महीने कितना खर्च हुआ?')).toBe('hi');
    expect(name('लाईव्ह करण्याआधी काय राहिलंय?')).toBe('mr');
    expect(name('रोज किती पैसे खर्च होतात?')).toBe('mr');
    expect(name('माझ्या बॉटचे नाव बदला')).toBe('mr');
    expect(name('कितने काम बचे हैं?')).toBe('hi');
    expect(name('credits kitne bache hain?')).toBe('hinglish');
  });

  it('keeps the detector for the rest', () => {
    expect(name('go live se pehle kya kya baaki hai yaar')).toBe('hinglish');
    expect(name('What am I allowed to do on this bot?')).toBe('en');
    expect(name('👍')).toBe('en');
  });
});
