import {
  AGE_ASK_AGAIN,
  AGE_QUESTION,
  ageCheckConflict,
  ageCheckFromHistory,
  ageCheckLanguage,
  ageCheckOf,
  ageCheckProblem,
  ageCheckStep,
  ageIn,
  historyBeforePending,
  loosensAgeCheck,
  turnedAwayLine,
  type AgeCheckSeen,
} from '../age-check';

/** Good Bots phase 5, the age check: its value, reading an age, and where a person is in it. */
describe('age check (Good Bots phase 5)', () => {
  describe('its value', () => {
    it('is off unless its own stored value is on with a minimum age', () => {
      expect(ageCheckOf(undefined)).toEqual({ on: false });
      expect(ageCheckOf({})).toEqual({ on: false });
      expect(ageCheckOf({ ageCheck: { on: false, minimumAge: 16 } })).toEqual({
        on: false,
      });
      // Unreadable or incomplete: off, never guessed.
      expect(ageCheckOf({ ageCheck: { on: true } })).toEqual({ on: false });
      expect(ageCheckOf({ ageCheck: { on: 'yes', minimumAge: 16 } })).toEqual({
        on: false,
      });
      expect(ageCheckOf({ ageCheck: { on: true, minimumAge: 30 } })).toEqual({
        on: false,
      });
      expect(ageCheckOf({ ageCheck: { on: true, minimumAge: 16 } })).toEqual({
        on: true,
        minimumAge: 16,
      });
    });

    it('accepts a whole minimum age from 13 to 21, needed when on', () => {
      expect(ageCheckProblem(null)).toBeNull();
      expect(ageCheckProblem({ on: false })).toBeNull();
      expect(ageCheckProblem({ on: true, minimumAge: 13 })).toBeNull();
      expect(ageCheckProblem({ on: true, minimumAge: 21 })).toBeNull();
      expect(ageCheckProblem({ on: true })).toMatch(/say the minimum age/);
      expect(ageCheckProblem({ on: true, minimumAge: 12 })).toMatch(
        /from 13 to 21/,
      );
      expect(ageCheckProblem({ on: true, minimumAge: 16.5 })).toMatch(
        /whole number/,
      );
      expect(ageCheckProblem({ on: 1, minimumAge: 16 })).toMatch(
        /true or false/,
      );
      expect(
        ageCheckProblem({ on: true, minimumAge: 16, floor: true }),
      ).toMatch(/only two parts/);
      expect(ageCheckProblem('on')).toMatch(/needs \{ on, minimumAge \}/);
    });

    it('must agree with who the bot serves, in plain words', () => {
      const on = (minimumAge: number) => ({ on: true, minimumAge });
      expect(ageCheckConflict(on(18), 'includes_minors')).toMatch(
        /serves people under 18 too/,
      );
      expect(ageCheckConflict(on(16), 'includes_minors')).toBeNull();
      expect(ageCheckConflict(on(16), 'adults')).toMatch(/adults only/);
      expect(ageCheckConflict(on(18), 'adults')).toBeNull();
      expect(ageCheckConflict(on(21), 'unstated')).toBeNull();
      // Off never contradicts anything.
      expect(
        ageCheckConflict({ on: false, minimumAge: 18 }, 'includes_minors'),
      ).toBeNull();
    });

    it('loosens when turned off or its minimum age lowered', () => {
      const s = (ageCheck: unknown) => ({ ageCheck });
      const on16 = s({ on: true, minimumAge: 16 });
      expect(loosensAgeCheck(on16, s({ on: false, minimumAge: 16 }))).toBe(
        true,
      );
      expect(loosensAgeCheck(on16, s(null))).toBe(true);
      expect(loosensAgeCheck(on16, s({ on: true, minimumAge: 14 }))).toBe(true);
      expect(loosensAgeCheck(on16, s({ on: true, minimumAge: 18 }))).toBe(
        false,
      );
      expect(loosensAgeCheck(s(null), on16)).toBe(false);
      expect(loosensAgeCheck(on16, on16)).toBe(false);
    });
  });

  describe('reading an age', () => {
    it('reads a bare number only as the answer to the question', () => {
      expect(ageIn('15', { answering: true })).toBe(15);
      expect(ageIn(' 15. ', { answering: true })).toBe(15);
      expect(ageIn('15', { answering: false })).toBeNull();
      expect(ageIn('१५', { answering: true })).toBe(15);
      expect(ageIn('15 years', { answering: true })).toBe(15);
      expect(ageIn('15 saal', { answering: true })).toBe(15);
      expect(ageIn('15 साल', { answering: true })).toBe(15);
      expect(ageIn('age 15', { answering: true })).toBe(15);
    });

    it('reads a plain statement of age even in a first message', () => {
      for (const said of [
        'I am 15',
        "I'm 15",
        'I’m 15 years old',
        'im 17',
        '15 years old',
        'my age is 19',
        'main 15 saal ka hoon',
        'Mai 16 saal ki hu',
        'meri umar 15 hai',
        '15 saal ka hoon',
        'मैं 15 साल का हूँ',
        'मेरी उम्र 15 है',
      ]) {
        expect([said, ageIn(said, { answering: false })]).toEqual([
          said,
          expect.any(Number),
        ]);
      }
      expect(ageIn('I am 15', { answering: false })).toBe(15);
    });

    it('never guesses: words, ranges, other numbers and anything else are unreadable', () => {
      for (const said of [
        'fifteen',
        'about 15',
        '15 or 16',
        '15-16',
        'I am 15 and my friend is 16',
        'I have 2 questions',
        'call me at 9876543210',
        '0',
        '150',
        'Is the clinic open on Sunday?',
        '',
      ]) {
        expect([said, ageIn(said, { answering: true })]).toEqual([said, null]);
      }
    });
  });

  describe('the conversation so far', () => {
    const q = AGE_QUESTION.en;
    it('knows a question is waiting and the message it interrupted', () => {
      const seen = ageCheckFromHistory([
        { role: 'user', content: 'Do you have counsellors who speak Tamil?' },
        { role: 'assistant', content: `Welcome! ${q}` },
      ]);
      expect(seen).toEqual({
        age: null,
        turnedAway: false,
        awaiting: true,
        pending: 'Do you have counsellors who speak Tamil?',
      });
    });

    it('keeps the first message through an ask-again', () => {
      const seen = ageCheckFromHistory([
        { role: 'user', content: 'Hello' },
        { role: 'assistant', content: q },
        { role: 'user', content: 'why?' },
        { role: 'assistant', content: AGE_ASK_AGAIN.en },
      ]);
      expect(seen.awaiting).toBe(true);
      expect(seen.pending).toBe('Hello');
    });

    it('finds an age given, and a turn-away, and the first age stands', () => {
      const away = turnedAwayLine('en', 16, '');
      const seen = ageCheckFromHistory([
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: q },
        { role: 'user', content: '14' },
        { role: 'assistant', content: away },
        { role: 'user', content: 'I am 20' },
        { role: 'assistant', content: away },
      ]);
      expect(seen).toEqual({
        age: 14,
        turnedAway: true,
        awaiting: false,
        pending: null,
      });
    });

    it('finds the conversation before the message it interrupted', () => {
      const history = [
        { role: 'user', content: 'earlier' },
        { role: 'assistant', content: 'answer' },
        { role: 'user', content: 'Is it free?' },
        { role: 'assistant', content: q },
      ];
      expect(historyBeforePending(history, 'Is it free?')).toEqual(
        history.slice(0, 2),
      );
    });
  });

  describe('the step', () => {
    const fresh: AgeCheckSeen = {
      age: null,
      turnedAway: false,
      awaiting: false,
      pending: null,
    };
    const step = (
      text: string,
      seen: Partial<typeof fresh> = {},
      record: { age?: number; askedAt?: string } | null = null,
    ) =>
      ageCheckStep({
        minimumAge: 16,
        record,
        seen: { ...fresh, ...seen },
        text,
      });

    it('asks, then reads the answer, then asks again for anything unreadable', () => {
      expect(step('Hello')).toEqual({ kind: 'ask' });
      expect(step('17', { awaiting: true, pending: 'Hello' })).toEqual({
        kind: 'passed',
        age: 17,
        answeredNow: true,
        pending: 'Hello',
      });
      expect(step('15', { awaiting: true })).toEqual({
        kind: 'turned_away',
        age: 15,
        answeredNow: true,
      });
      expect(step('why do you ask?', { awaiting: true })).toEqual({
        kind: 'ask_again',
      });
    });

    it('takes an age stated in the first message', () => {
      expect(step('I am 15')).toEqual({
        kind: 'turned_away',
        age: 15,
        answeredNow: true,
      });
    });

    it('lets the first answer stand, on the contact or in the conversation', () => {
      expect(step('I am 20', {}, { age: 14 })).toEqual({
        kind: 'turned_away',
        age: 14,
        answeredNow: false,
      });
      expect(step('I am 20', { age: 15 })).toMatchObject({
        kind: 'turned_away',
        age: 15,
      });
      expect(step('anything', { turnedAway: true })).toMatchObject({
        kind: 'turned_away',
      });
    });

    it('reads a bare number once the contact was asked, even if the chat no longer shows it', () => {
      expect(
        step('18', {}, { askedAt: '2026-12-10T00:00:00.000Z' }),
      ).toMatchObject({ kind: 'passed', age: 18 });
    });
  });

  describe('what a person gets', () => {
    it('turns away kindly with the bot’s own helplines, else a trusted adult', () => {
      const withHelp = turnedAwayLine('en', 16, 'Tele-MANAS 14416');
      expect(withHelp).toMatch(/aged 16 and over/);
      expect(withHelp).toMatch(/\n?Tele-MANAS 14416$/);
      expect(turnedAwayLine('en', 16, '')).toMatch(/adult you trust/);
      expect(turnedAwayLine('hi', 13, '')).toContain('13 साल');
      expect(turnedAwayLine('hi-latn', 18, '')).toContain('18 saal');
    });

    it('answers in the person’s language, a bare number following their earlier message', () => {
      expect(ageCheckLanguage('15', 'Kya aap help kar sakte ho?')).toBe(
        'hi-latn',
      );
      expect(ageCheckLanguage('15', 'क्या आप मदद करेंगे?')).toBe('hi');
      expect(ageCheckLanguage('15 saal', null)).toBe('hi-latn');
      expect(ageCheckLanguage('15', 'Hello')).toBe('en');
    });
  });
});
