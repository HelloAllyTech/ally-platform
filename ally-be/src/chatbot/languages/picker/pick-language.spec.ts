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
    for (const mr of [
      'कालचा टोनचा बदल रद्द करा.',
      'सध्या बॉट कोणत्या भाषांमध्ये उत्तर देतो?',
      'हे जोडा: शिबिराला येताना पासपोर्ट साइज फोटो दोन आणा.',
      'मराठी भाषा पण चालू करा.',
      'भाषा जरा मैत्रीपूर्ण ठेवा.',
      'परीक्षेपूर्वी शांत होण्यासाठी छोटा सराव.',
    ])
      expect(name(mr)).toBe('mr');
    for (const hi of [
      'टोन को थोड़ा दोस्ताना करो',
      'स्वागत संदेश बदलो और फ़ीस बताओ',
      'इस बॉट के लिए भाषाएँ कौन सी हैं?',
    ])
      expect(name(hi)).toBe('hi');
  });

  it('keeps the detector for the rest', () => {
    expect(name('go live se pehle kya kya baaki hai yaar')).toBe('hinglish');
    expect(name('What am I allowed to do on this bot?')).toBe('en');
    expect(name('👍')).toBe('en');
  });
});
