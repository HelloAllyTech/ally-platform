import {
  QuizAnswer,
  QuizQuestion,
  QuizQuestionType,
} from '../../../track/type/quiz.type';
import {
  MAX_TEXT_ANSWERS_PER_QUESTION,
  QuizRespondent,
  renderAnswer,
  renderRespondents,
  summariseQuizResponses,
} from '../quiz-responses.util';

const opt = (id: string, text: string) => ({ id, text });

const rating: QuizQuestion = {
  id: 'q-rate',
  type: QuizQuestionType.LIKERT_SCALE,
  prompt: 'How much do you agree?',
  statements: [
    opt('s1', 'The course was useful'),
    opt('s2', 'It was too long'),
  ],
  scale: [opt('a', 'Disagree'), opt('b', 'Neutral'), opt('c', 'Agree')],
};
const choice: QuizQuestion = {
  id: 'q-choice',
  type: QuizQuestionType.MCQ_SINGLE,
  prompt: 'Would you recommend it?',
  options: [opt('y', 'Yes'), opt('n', 'No'), opt('m', 'Maybe')],
  correctOptionIds: ['y'],
};
const multi: QuizQuestion = {
  id: 'q-multi',
  type: QuizQuestionType.MCQ_MULTI,
  prompt: 'What helped?',
  options: [opt('r', 'Roleplays'), opt('v', 'Videos'), opt('g', 'Games')],
  correctOptionIds: [],
};
const open: QuizQuestion = {
  id: 'q-open',
  type: QuizQuestionType.OPEN_ENDED,
  prompt: 'Anything else?',
  rubric: { guidance: 'n/a', maxScore: 0 },
};
const trueFalse: QuizQuestion = {
  id: 'q-tf',
  type: QuizQuestionType.TRUE_FALSE,
  prompt: 'I would take another course',
  correctAnswer: true,
};

const person = (userId: number, answers: QuizAnswer[]): QuizRespondent => ({
  userId,
  tenantId: 't1',
  organisation: 'Org',
  attemptNumber: 1,
  attempts: 1,
  submittedAt: new Date('2026-12-10T10:00:00Z'),
  scorePct: null,
  passed: null,
  answers,
});

describe('quiz responses util', () => {
  describe('renderAnswer', () => {
    it('turns option ids into the text the learner saw', () => {
      expect(
        renderAnswer(choice, {
          questionId: 'q-choice',
          selectedOptionIds: ['m'],
        }),
      ).toBe('Maybe');
      expect(
        renderAnswer(multi, {
          questionId: 'q-multi',
          selectedOptionIds: ['r', 'g'],
        }),
      ).toBe('Roleplays; Games');
    });

    it('says so when an option was removed after the learner answered', () => {
      expect(
        renderAnswer(choice, {
          questionId: 'q-choice',
          selectedOptionIds: ['zz'],
        }),
      ).toBe('[removed option zz]');
    });

    it('renders ratings, booleans and text; blank or missing is null', () => {
      expect(
        renderAnswer(rating, {
          questionId: 'q-rate',
          ratings: [
            { statementId: 's1', scaleOptionId: 'c' },
            { statementId: 's2', scaleOptionId: 'a' },
          ],
        }),
      ).toBe('The course was useful: Agree; It was too long: Disagree');
      expect(
        renderAnswer(trueFalse, { questionId: 'q-tf', booleanAnswer: false }),
      ).toBe('False');
      expect(
        renderAnswer(open, { questionId: 'q-open', text: '  Great  ' }),
      ).toBe('Great');
      expect(
        renderAnswer(open, { questionId: 'q-open', text: '   ' }),
      ).toBeNull();
      expect(renderAnswer(choice, undefined)).toBeNull();
      expect(
        renderAnswer(choice, { questionId: 'q-choice', selectedOptionIds: [] }),
      ).toBeNull();
    });
  });

  describe('summariseQuizResponses', () => {
    const everyone = [
      person(1, [
        { questionId: 'q-choice', selectedOptionIds: ['y'] },
        {
          questionId: 'q-rate',
          ratings: [
            { statementId: 's1', scaleOptionId: 'c' },
            { statementId: 's2', scaleOptionId: 'b' },
          ],
        },
        { questionId: 'q-open', text: 'Loved the roleplays' },
        { questionId: 'q-multi', selectedOptionIds: ['r', 'v'] },
        { questionId: 'q-tf', booleanAnswer: true },
      ]),
      person(2, [
        { questionId: 'q-choice', selectedOptionIds: ['y'] },
        {
          questionId: 'q-rate',
          ratings: [{ statementId: 's1', scaleOptionId: 'b' }],
        },
        { questionId: 'q-open', text: '' },
        { questionId: 'q-multi', selectedOptionIds: ['r'] },
        { questionId: 'q-tf', booleanAnswer: false },
      ]),
      person(3, [{ questionId: 'q-choice', selectedOptionIds: ['n'] }]),
    ];
    const questions = [choice, rating, open, multi, trueFalse];
    const summary = summariseQuizResponses(questions, everyone);
    const by = (id: string) => summary.find((q) => q.questionId === id)!;

    it('counts each option against the people who answered', () => {
      expect(by('q-choice').answered).toBe(3);
      expect(by('q-choice').options).toEqual([
        { id: 'y', text: 'Yes', count: 2, pct: 66.7 },
        { id: 'n', text: 'No', count: 1, pct: 33.3 },
        { id: 'm', text: 'Maybe', count: 0, pct: 0 },
      ]);
      expect(by('q-multi').answered).toBe(2);
      expect(
        by('q-multi').options?.map((o) => [o.text, o.count, o.pct]),
      ).toEqual([
        ['Roleplays', 2, 100],
        ['Videos', 1, 50],
        ['Games', 0, 0],
      ]);
      expect(by('q-tf').options?.map((o) => [o.text, o.count])).toEqual([
        ['True', 1],
        ['False', 1],
      ]);
    });

    it('gives a rating scale its spread and mean per statement', () => {
      const s = by('q-rate').statements!;
      expect(by('q-rate').answered).toBe(2);
      expect(s[0]).toMatchObject({ statementId: 's1', answered: 2, mean: 2.5 });
      expect(s[0].scale.map((o) => o.count)).toEqual([0, 1, 1]);
      expect(s[1]).toMatchObject({ statementId: 's2', answered: 1, mean: 2 });
    });

    it('lists written answers, skipping blank ones', () => {
      expect(by('q-open').answered).toBe(1);
      expect(by('q-open').texts).toEqual([
        { userId: 1, text: 'Loved the roleplays' },
      ]);
      expect(by('q-open').textsTruncated).toBe(false);
    });

    it('caps the written answers it lists and says so', () => {
      const many = Array.from(
        { length: MAX_TEXT_ANSWERS_PER_QUESTION + 5 },
        (_, i) => person(i + 1, [{ questionId: 'q-open', text: `t${i}` }]),
      );
      const [s] = summariseQuizResponses([open], many);
      expect(s.answered).toBe(MAX_TEXT_ANSWERS_PER_QUESTION + 5);
      expect(s.texts).toHaveLength(MAX_TEXT_ANSWERS_PER_QUESTION);
      expect(s.textsTruncated).toBe(true);
    });

    it('copes with nobody having answered', () => {
      const [s] = summariseQuizResponses([choice], []);
      expect(s.answered).toBe(0);
      expect(s.options?.every((o) => o.count === 0 && o.pct === 0)).toBe(true);
    });
  });

  describe('renderRespondents', () => {
    it('keeps the quiz question order and leaves unanswered ones null', () => {
      const [row] = renderRespondents(
        [choice, open],
        [person(9, [{ questionId: 'q-choice', selectedOptionIds: ['n'] }])],
      );
      expect(row).toMatchObject({
        userId: 9,
        organisation: 'Org',
        attempts: 1,
      });
      expect(row.answers).toEqual([
        {
          questionId: 'q-choice',
          prompt: 'Would you recommend it?',
          answer: 'No',
        },
        { questionId: 'q-open', prompt: 'Anything else?', answer: null },
      ]);
    });
  });
});
