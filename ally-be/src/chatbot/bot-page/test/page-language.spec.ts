import { isHelplinePack, pageLanguageOf } from '../bot-page-public.service';

const bot = (languages: string[]) => ({
  settings: {},
  persona: { defaultLanguage: languages[0], languages },
});

describe('pageLanguageOf (UX2 §8: sign-in in the assistant language)', () => {
  it('keeps an explicit choice', () => {
    expect(pageLanguageOf('en', bot(['hi']))).toBe('en');
    expect(pageLanguageOf('hi', bot(['en']))).toBe('hi');
  });

  it('uses Hindi for a Hindi-first assistant', () => {
    expect(pageLanguageOf('auto', bot(['hi', 'en']))).toBe('hi');
    expect(pageLanguageOf('auto', bot(['hi-Latn']))).toBe('hi');
  });

  it('uses Hindi when the assistant speaks Hindi but not English', () => {
    expect(pageLanguageOf('auto', bot(['mr', 'hi']))).toBe('hi');
  });

  it('leaves the browser to decide otherwise', () => {
    expect(pageLanguageOf('auto', bot(['en', 'hi']))).toBe('auto');
    expect(pageLanguageOf('auto', bot(['en']))).toBe('auto');
    expect(pageLanguageOf('auto', bot(['ta']))).toBe('auto');
  });
});

describe('isHelplinePack (UX2 stop 2: who keeps the full crisis block)', () => {
  it('is a helpline only on the Mental health pack', () => {
    expect(isHelplinePack('mental_health')).toBe(true);
    expect(isHelplinePack('standard')).toBe(false);
    expect(isHelplinePack('medical')).toBe(false);
    expect(isHelplinePack(null)).toBe(false);
  });
});
