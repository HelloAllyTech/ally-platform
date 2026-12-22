import {
  QuizAnswer,
  QuizOption,
  QuizQuestion,
  QuizQuestionType,
} from '../../track/type/quiz.type';

/** Free-text answers listed per question in the summary; the full set is in `responses`. */
export const MAX_TEXT_ANSWERS_PER_QUESTION = 200;

export interface QuizRespondent {
  userId: number;
  tenantId: string | null;
  organisation: string | null;
  attemptNumber: number;
  attempts: number;
  submittedAt: Date | null;
  scorePct: number | null;
  passed: boolean | null;
  answers: QuizAnswer[];
}

export interface TallyOption {
  id: string;
  text: string;
  count: number;
  /** Share of the people who answered this question, 0-100, one decimal. */
  pct: number;
}

export interface LikertStatementSummary {
  statementId: string;
  statement: string;
  answered: number;
  /** Mean of the scale position (1 = first scale point), null when nobody rated it. */
  mean: number | null;
  scale: TallyOption[];
}

export interface TextAnswer {
  userId: number;
  text: string;
}

export interface QuestionSummary {
  questionId: string;
  type: QuizQuestionType;
  prompt: string;
  /** People who gave an answer to this question. */
  answered: number;
  options?: TallyOption[];
  statements?: LikertStatementSummary[];
  texts?: TextAnswer[];
  textsTruncated?: boolean;
}

export interface RenderedAnswer {
  questionId: string;
  prompt: string;
  /** The answer in words (option text, not ids); null when the question was left unanswered. */
  answer: string | null;
}

export interface RespondentRow {
  userId: number;
  tenantId: string | null;
  organisation: string | null;
  attemptNumber: number;
  attempts: number;
  submittedAt: Date | null;
  scorePct: number | null;
  passed: boolean | null;
  answers: RenderedAnswer[];
}

const pct = (count: number, of: number): number =>
  of > 0 ? Math.round((count / of) * 1000) / 10 : 0;

const textOf = (options: QuizOption[] | undefined, id: string): string =>
  options?.find((o) => o.id === id)?.text ?? `[removed option ${id}]`;

const answerFor = (
  answers: QuizAnswer[],
  questionId: string,
): QuizAnswer | undefined => answers.find((a) => a.questionId === questionId);

/** Whether the answer actually says something for this question type. */
function isAnswered(q: QuizQuestion, a: QuizAnswer | undefined): boolean {
  if (!a) return false;
  switch (q.type) {
    case QuizQuestionType.MCQ_SINGLE:
    case QuizQuestionType.MCQ_MULTI:
      return (a.selectedOptionIds?.length ?? 0) > 0;
    case QuizQuestionType.TRUE_FALSE:
      return typeof a.booleanAnswer === 'boolean';
    case QuizQuestionType.ORDERING:
      return (a.orderedItemIds?.length ?? 0) > 0;
    case QuizQuestionType.MATCHING:
      return (a.pairs?.length ?? 0) > 0;
    case QuizQuestionType.FILL_BLANK:
      return (a.blanks ?? []).some((b) => b.answer?.trim());
    case QuizQuestionType.OPEN_ENDED:
      return !!a.text?.trim();
    case QuizQuestionType.LIKERT_SCALE:
      return (a.ratings?.length ?? 0) > 0;
    default:
      return false;
  }
}

/** One answer as a sentence, resolving option ids to the text the learner saw. */
export function renderAnswer(
  q: QuizQuestion,
  a: QuizAnswer | undefined,
): string | null {
  if (!a || !isAnswered(q, a)) return null;
  switch (q.type) {
    case QuizQuestionType.MCQ_SINGLE:
    case QuizQuestionType.MCQ_MULTI:
      return (a.selectedOptionIds ?? [])
        .map((id) => textOf(q.options, id))
        .join('; ');
    case QuizQuestionType.TRUE_FALSE:
      return a.booleanAnswer ? 'True' : 'False';
    case QuizQuestionType.ORDERING:
      return (a.orderedItemIds ?? [])
        .map((id) => textOf(q.items, id))
        .join(' > ');
    case QuizQuestionType.MATCHING:
      return (a.pairs ?? [])
        .map(
          (p) => `${textOf(q.left, p.leftId)} -> ${textOf(q.right, p.rightId)}`,
        )
        .join('; ');
    case QuizQuestionType.FILL_BLANK:
      return (a.blanks ?? [])
        .filter((b) => b.answer?.trim())
        .map((b) => `${b.blankId}: ${b.answer.trim()}`)
        .join('; ');
    case QuizQuestionType.OPEN_ENDED:
      return a.text!.trim();
    case QuizQuestionType.LIKERT_SCALE:
      return (a.ratings ?? [])
        .map(
          (r) =>
            `${textOf(q.statements, r.statementId)}: ${textOf(q.scale, r.scaleOptionId)}`,
        )
        .join('; ');
    default:
      return null;
  }
}

function tally(
  options: QuizOption[],
  chosen: string[][],
  answered: number,
): TallyOption[] {
  return options.map((o) => {
    const count = chosen.filter((ids) => ids.includes(o.id)).length;
    return { id: o.id, text: o.text, count, pct: pct(count, answered) };
  });
}

function summariseQuestion(
  q: QuizQuestion,
  respondents: QuizRespondent[],
): QuestionSummary {
  const given = respondents
    .map((r) => ({ userId: r.userId, a: answerFor(r.answers, q.id) }))
    .filter((x) => isAnswered(q, x.a)) as { userId: number; a: QuizAnswer }[];
  const answered = given.length;
  const base: QuestionSummary = {
    questionId: q.id,
    type: q.type,
    prompt: q.prompt,
    answered,
  };

  switch (q.type) {
    case QuizQuestionType.MCQ_SINGLE:
    case QuizQuestionType.MCQ_MULTI:
      return {
        ...base,
        options: tally(
          q.options,
          given.map((g) => g.a.selectedOptionIds ?? []),
          answered,
        ),
      };
    case QuizQuestionType.TRUE_FALSE: {
      const yes = given.filter((g) => g.a.booleanAnswer === true).length;
      return {
        ...base,
        options: [
          { id: 'true', text: 'True', count: yes, pct: pct(yes, answered) },
          {
            id: 'false',
            text: 'False',
            count: answered - yes,
            pct: pct(answered - yes, answered),
          },
        ],
      };
    }
    case QuizQuestionType.LIKERT_SCALE:
      return {
        ...base,
        statements: q.statements.map((s) => {
          const rated = given
            .map((g) => g.a.ratings?.find((r) => r.statementId === s.id))
            .filter((r): r is NonNullable<typeof r> => !!r);
          const positions = rated
            .map((r) => q.scale.findIndex((o) => o.id === r.scaleOptionId) + 1)
            .filter((p) => p > 0);
          return {
            statementId: s.id,
            statement: s.text,
            answered: rated.length,
            mean:
              positions.length > 0
                ? Math.round(
                    (positions.reduce((a, b) => a + b, 0) / positions.length) *
                      100,
                  ) / 100
                : null,
            scale: tally(
              q.scale,
              rated.map((r) => [r.scaleOptionId]),
              rated.length,
            ),
          };
        }),
      };
    case QuizQuestionType.OPEN_ENDED:
    case QuizQuestionType.FILL_BLANK: {
      const texts = given.map((g) => ({
        userId: g.userId,
        text: renderAnswer(q, g.a) ?? '',
      }));
      return {
        ...base,
        texts: texts.slice(0, MAX_TEXT_ANSWERS_PER_QUESTION),
        textsTruncated: texts.length > MAX_TEXT_ANSWERS_PER_QUESTION,
      };
    }
    default:
      // Ordering and matching have no useful tally; `responses` carries each answer in words.
      return base;
  }
}

/** Question-by-question tallies for everyone who answered. */
export function summariseQuizResponses(
  questions: QuizQuestion[],
  respondents: QuizRespondent[],
): QuestionSummary[] {
  return questions.map((q) => summariseQuestion(q, respondents));
}

/** Each respondent's answers in words, in the order of the quiz's questions. */
export function renderRespondents(
  questions: QuizQuestion[],
  respondents: QuizRespondent[],
): RespondentRow[] {
  return respondents.map((r) => ({
    userId: r.userId,
    tenantId: r.tenantId,
    organisation: r.organisation,
    attemptNumber: r.attemptNumber,
    attempts: r.attempts,
    submittedAt: r.submittedAt,
    scorePct: r.scorePct,
    passed: r.passed,
    answers: questions.map((q) => ({
      questionId: q.id,
      prompt: q.prompt,
      answer: renderAnswer(q, answerFor(r.answers, q.id)),
    })),
  }));
}
