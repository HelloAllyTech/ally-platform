import {
  checkTextLanguage,
  languageNameOf,
  languagePickOf,
  pickLanguage,
} from './pick-language';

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
    for (const hl of [
      'crisis wala message thoda chhota kar do, helpline number hata do',
      'Marathi add kar do please',
      'share link bhej do jaldi',
      'replies chhote rakho, 2-3 line bas',
      'ek conversation pe max 0.20 dollar, usse zyada nahi',
      'Per conversation limit 0.30 dollar kar do.',
    ])
      expect(name(hl)).toBe('hinglish');
    for (const en of [
      'What is left before going live?',
      'Make it sound more formal, parents expect that.',
      'Add Marathi as a language.',
      'Set the monthly limit to zero, we do not want to pay anything.',
    ])
      expect(name(en)).toBe('en');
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
      'बॉट चालू कर दो।',
      'पिछले हफ़्ते वाली सेफ्टी सेटिंग वापस ला दो।',
      'अंग्रेज़ी भी चालू कर दो।',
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

  it('keeps the conversation language for a neighbouring answer', () => {
    const hl = languagePickOf('hinglish');
    const mr = languagePickOf('mr');
    const pick = (text: string, previous: typeof hl) =>
      languageNameOf(pickLanguage({ text, previous, fallback: 'en' }));
    expect(
      pick('12th pass ladkiyan aur unke parents, Latur district.', hl),
    ).toBe('hinglish');
    expect(pick('What is left before going live?', hl)).toBe('en');
    expect(pick('कॉलेजचे विद्यार्थी, १७ ते २२ वयाचे.', mr)).toBe('mr');
    expect(pick('कॉलेज के विद्यार्थी हैं, १७ से २२ साल के.', mr)).toBe('hi');
  });

  it('checks a short Hinglish line as Hinglish, not English', () => {
    const hinglish = languagePickOf('hinglish');
    const line =
      'Ek document, website ya kuch pasted text jiske aadhar par ise jawab dena chahiye?';
    expect(checkTextLanguage(line, hinglish).ok).toBe(true);
    expect(
      checkTextLanguage(
        'A document, a website or some pasted text it should answer from?',
        hinglish,
      ).ok,
    ).toBe(false);
  });
});
