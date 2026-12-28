import { closerLanguageOf } from '../detect-language';

describe('closerLanguageOf', () => {
  it('names the language of a lone closer', () => {
    expect(closerLanguageOf('bas')).toBe('hinglish');
    expect(closerLanguageOf('Theek hai.')).toBe('hinglish');
    expect(closerLanguageOf('ठीक है')).toBe('hi');
    expect(closerLanguageOf('ठीक आहे!')).toBe('mr');
  });

  it('says nothing about anything else', () => {
    expect(closerLanguageOf('ok')).toBeNull();
    expect(closerLanguageOf('bas, greeting badal do')).toBeNull();
  });
});
