import { isEraseRequest } from '../../privacy/erase-intent';
import { moveFromMessage } from '../../sessions/session-progress';
import {
  ANONYMOUS_RUN_IDLE_LIMIT_MS,
  PERSON_BUTTONS,
  PERSON_LINES,
  isResumeWord,
  runIdleLimitMs,
} from '../person-lines';
import {
  WHATSAPP_BUTTON_MAX,
  whatsAppLabel,
  whatsAppLabelProblem,
  whatsAppLength,
} from '../whatsapp-label';

const LANGS = ['en', 'hi', 'hi-latn'] as const;

describe('TE1 person lines', () => {
  it('every line exists in all three languages', () => {
    for (const [key, byLang] of Object.entries(PERSON_LINES)) {
      for (const lang of LANGS) {
        expect([key, lang, (byLang[lang] ?? '').length > 0]).toEqual([
          key,
          lang,
          true,
        ]);
      }
    }
  });

  it('Hindi and Hinglish are gender-neutral: no सकता/सकती हूँ, no sakta/sakti hoon', () => {
    for (const byLang of Object.values(PERSON_LINES)) {
      expect(byLang.hi).not.toMatch(/सकत[ाी] हूँ/u);
      expect(byLang['hi-latn']).not.toMatch(/sakt[ai] hoon/i);
    }
  });

  it('the per-person line names an erase phrase the existing erase feature recognises', () => {
    const quoted = (s: string) => /"([^"]+)"/.exec(s)?.[1] ?? '';
    for (const lang of LANGS) {
      const phrase = quoted(PERSON_LINES['person.privacy.per_person'][lang]);
      expect([lang, phrase, isEraseRequest(phrase, lang)]).toEqual([
        lang,
        phrase,
        true,
      ]);
    }
  });

  it('the pause line names only words that resume a paused run', () => {
    for (const lang of LANGS) {
      const words = [
        ...PERSON_LINES['person.pause.kind'][lang].matchAll(/"([^"]+)"/g),
      ].map((m) => m[1]);
      expect(words.length).toBeGreaterThan(0);
      for (const w of words)
        expect([lang, w, isResumeWord(w)]).toEqual([lang, w, true]);
    }
    expect(PERSON_LINES['person.pause.kind'].hi).toContain('"आगे"');
    expect(PERSON_LINES['person.pause.kind']['hi-latn']).toContain('"aage"');
  });

  it('"आगे" / "aage" keep meaning skip in a running session (A.10)', () => {
    const step = { id: 's1', kind: 'say' } as never;
    expect(moveFromMessage(step, 'आगे')?.move).toBe('skip');
    expect(moveFromMessage(step, 'aage')?.move).toBe('skip');
    expect(isResumeWord('आगे')).toBe(true);
    expect(isResumeWord('how do I go on a trip?')).toBe(false);
  });

  it('anonymous runs expire after 48 hours, per-person runs after 14 days (A.9)', () => {
    expect(runIdleLimitMs('anonymous')).toBe(ANONYMOUS_RUN_IDLE_LIMIT_MS);
    expect(ANONYMOUS_RUN_IDLE_LIMIT_MS).toBe(48 * 3_600_000);
    expect(runIdleLimitMs('per_person')).toBe(14 * 24 * 3_600_000);
  });
});

describe('WhatsApp label lengths (A.11)', () => {
  it('counts combining marks, as WhatsApp does', () => {
    // वे = व + े (2 code points); ड़ = ड + ़ (NFC keeps the nukta separate)
    expect(whatsAppLength('वे')).toBe(2);
    expect(whatsAppLength('जुड़ें')).toBe(6);
  });

  it('every built-in button fits WhatsApp in every language', () => {
    for (const [key, byLang] of Object.entries(PERSON_BUTTONS)) {
      for (const lang of LANGS) {
        const set = byLang[lang];
        expect([key, lang, whatsAppLabelProblem(set)]).toEqual([
          key,
          lang,
          null,
        ]);
        expect(whatsAppLength(whatsAppLabel(set))).toBeLessThanOrEqual(
          WHATSAPP_BUTTON_MAX,
        );
      }
    }
  });

  it('refuses a long label with no short WhatsApp label, in any language', () => {
    expect(whatsAppLabelProblem({ label: 'वेटिंग लिस्ट में जुड़ें' })).toMatch(
      /Add a short WhatsApp label/,
    );
    expect(
      whatsAppLabelProblem({
        label: 'Waiting list mein judein',
        whatsapp: 'Waiting list join karo',
      }),
    ).toMatch(/Keep it to 20/);
    expect(whatsAppLabelProblem({ label: 'Not now' })).toBeNull();
  });
});
