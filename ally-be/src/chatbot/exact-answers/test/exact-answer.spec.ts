import {
  answerFor,
  exactAnswerLanguage,
  ExactAnswer,
  ExactAnswersInvalid,
  factsDiffer,
  factsOf,
  matchStep,
  newWords,
  normalise,
  parseExactAnswers,
} from '../exact-answer';

const items: ExactAnswer[] = parseExactAnswers([
  {
    id: 'sat',
    question: 'What are your Saturday timings?',
    wordings: [
      'Are you open on Saturday?',
      'शनिवार को खुले हैं?',
      'Saturday ko kitne baje tak khule ho?',
    ],
    answers: {
      en: "We're open on Saturdays from 10 am to 2 pm.",
      hi: 'शनिवार को हम सुबह 10 से दोपहर 2 बजे तक खुले हैं।',
      'hi-latn': 'Saturday ko hum 10 baje se 2 baje tak khule hain.',
    },
  },
  {
    id: 'fee',
    question: 'How much is a counselling session?',
    wordings: [
      'What are your fees?',
      'फ़ीस कितनी है?',
      'session ki fees kitni hai',
    ],
    answers: { en: 'A counselling session is Rs 1,200 for 50 minutes.' },
  },
  {
    id: 'online',
    question: 'Do you offer online sessions?',
    wordings: ['Can I do therapy online?', 'Video call pe session milega?'],
    answers: { en: 'Yes. Sessions are in person or online by video.' },
  },
  {
    id: 'kulkarni',
    question: 'Does Dr Kulkarni see patients on Monday?',
    wordings: [],
    answers: { en: 'Dr Kulkarni sees patients on Mondays from 11 am.' },
  },
  {
    id: 'off',
    question: 'Can I pay by UPI?',
    wordings: [],
    answers: { en: 'Yes, by UPI.' },
    on: false,
  },
]);

const kind = (message: string) => matchStep(message, items).kind;
const id = (message: string) => {
  const step = matchStep(message, items);
  return step.kind === 'none' ? null : step.item.id;
};

describe('exact answers (OX1 §3)', () => {
  describe('certain only for the same text as the question or an approved wording', () => {
    it.each([
      ['What are your Saturday timings?', 'sat'],
      ['hi, are you open on saturday??', 'sat'],
      ['शनिवार को खुले हैं', 'sat'],
      ['Saturday ko kitne baje tak khule ho', 'sat'],
      ['What are your fees, please', 'fee'],
      ['फ़ीस कितनी है?', 'fee'],
      ['Namaste! session ki fees kitni hai', 'fee'],
    ])('%s → certain %s', (message, expected) => {
      const step = matchStep(message, items);
      expect(step.kind).toBe('certain');
      expect(id(message)).toBe(expected);
    });

    it('never treats a close but different message as certain (high similarity alone)', () => {
      expect(kind('What are your Saturday timings for kids?')).not.toBe(
        'certain',
      );
      expect(kind('Are you open on Saturday evening?')).not.toBe('certain');
      expect(kind('Do you offer group sessions?')).not.toBe('certain');
    });

    it('ignores an answer that is switched off', () => {
      expect(kind('Can I pay by UPI?')).toBe('none');
    });
  });

  describe('the facts check: day, price, date and person swaps never match', () => {
    it.each([
      // day swaps
      ['What are your Sunday timings?'],
      ['Are you open on Sunday?'],
      ['रविवार को खुले हैं?'],
      ['Sunday ko kitne baje tak khule ho?'],
      ['Itwar ko khule ho?'],
      ['Are you open tomorrow?'],
      ['आज खुले हैं?'],
      // date swaps
      ['Are you open on 26 January?'],
      ['Are you open on Saturday 15 August?'],
      // price swaps
      ['Is a counselling session 500 rupees?'],
      ['How much is a counselling session of 90 minutes?'],
      ['session ki fees 800 hai kya'],
      ['फ़ीस 1500 है?'],
      // person swaps
      ['Does Dr Joshi see patients on Monday?'],
      ['Does Dr Kulkarni see patients on Tuesday?'],
      ['Kya Dr Mehta Monday ko dekhte hain?'],
    ])('%s → no match', (message) => {
      expect(kind(message)).toBe('none');
    });

    it('lets the same facts through', () => {
      expect(
        factsDiffer('Does Dr Kulkarni see patients on Monday?', items[3]),
      ).toBe(false);
      expect(factsDiffer('Are you open on Saturday?', items[0])).toBe(false);
    });

    it('reads a plural day as the day, and a sentence’s first word is not a name', () => {
      expect([...factsOf('We open on Saturdays.').days]).toEqual(['sat']);
      expect(factsDiffer('Are you open on Saturdays?', items[0])).toBe(false);
      expect(kind('Are you open on Sundays?')).toBe('none');
      expect([...factsOf('Hello. Call Dr Kulkarni.').names]).toEqual([
        'dr',
        'kulkarni',
      ]);
    });
  });

  describe('borderline goes to the model check; the rest is none', () => {
    it('sends a close message with agreeing facts to the model check', () => {
      expect(kind('Are you guys open on Saturday?')).toBe('borderline');
      expect(id('Are you guys open on Saturday?')).toBe('sat');
    });

    it('never sends a message with a detail the question lacks (P5 swap evals)', () => {
      expect(kind('Do you offer group sessions?')).toBe('none');
      expect(kind('Are you open on Saturday evening?')).toBe('none');
      expect(kind('Do you offer online yoga classes?')).toBe('none');
      expect(newWords('Do you offer online yoga classes?', items[2])).toEqual([
        'yoga',
        'classes',
      ]);
      // Everyday words and plurals are not details.
      expect(
        newWords('Are you guys open on Saturdays please?', items[0]),
      ).toEqual([]);
    });

    it('never matches a long message describing a situation', () => {
      expect(
        kind(
          'I have been feeling very low for weeks and my family does not understand, I wanted to know if you are open on Saturday because I cannot come on weekdays',
        ),
      ).toBe('none');
    });

    it('is none for unrelated messages', () => {
      expect(kind('Where is your clinic?')).toBe('none');
      expect(kind('ok')).toBe('none');
    });
  });

  describe('language: the visitor’s language if saved, else English unchanged', () => {
    it('picks the saved language', () => {
      expect(answerFor(items[0], 'hi')).toEqual({
        text: 'शनिवार को हम सुबह 10 से दोपहर 2 बजे तक खुले हैं।',
        language: 'hi',
      });
      expect(answerFor(items[0], 'hi-latn').language).toBe('hi-latn');
    });

    it('reads Roman Hindi as Hinglish, only to choose the answer (checkpoint answer 4)', () => {
      expect(
        exactAnswerLanguage('Saturday ko kitne baje tak khule ho?', 'en'),
      ).toBe('hi-latn');
      expect(exactAnswerLanguage('Are you open on Saturday?', 'en')).toBe('en');
      // One Hindi-looking word is not enough.
      expect(
        exactAnswerLanguage('Is the session at ko-working space?', 'en'),
      ).toBe('en');
      // Devanagari and other detected languages are left alone.
      expect(exactAnswerLanguage('शनिवार को खुले हैं?', 'hi')).toBe('hi');
      expect(exactAnswerLanguage('kya aap khule ho', 'hi-latn')).toBe(
        'hi-latn',
      );
    });

    it('falls back to the English answer, never a translation', () => {
      expect(answerFor(items[1], 'hi')).toEqual({
        text: 'A counselling session is Rs 1,200 for 50 minutes.',
        language: 'en',
      });
      expect(answerFor(items[1], 'ta').language).toBe('en');
    });
  });

  describe('parsing', () => {
    it('normalises digits, punctuation, greetings and "please"', () => {
      expect(normalise('  Hello!! फ़ीस  कितनी है? please ')).toBe(
        'फ़ीस कितनी है',
      );
      expect(normalise('Open ०९:३० ?')).toBe('open 09 30');
    });

    it('refuses a missing English answer or a duplicate question', () => {
      expect(() =>
        parseExactAnswers([{ question: 'Q?', answers: { hi: 'x' } }]),
      ).toThrow(ExactAnswersInvalid);
      expect(() =>
        parseExactAnswers([
          { question: 'Fees?', answers: { en: 'a' } },
          { question: 'fees', answers: { en: 'b' } },
        ]),
      ).toThrow(/already an exact answer/);
    });

    it('drops a wording that repeats the question and unknown languages', () => {
      const [item] = parseExactAnswers([
        {
          question: 'Fees?',
          wordings: ['fees', 'Cost?', 'Cost?'],
          answers: { en: 'a', ta: 'x' },
        },
      ]);
      expect(item.wordings).toEqual(['Cost?']);
      expect(Object.keys(item.answers)).toEqual(['en']);
    });
  });
});
