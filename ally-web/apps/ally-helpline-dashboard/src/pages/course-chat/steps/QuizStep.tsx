import { FC, useEffect, useState } from "react";

import { useTranslation } from "react-i18next";

import { RichText } from "@ally-ui-mono/design-system";
import { htmlToPlainText } from "@ally-ui-mono/shared";
import { useRegradeQuizAttemptMutation, useSubmitQuizAttemptMutation } from "@api";
import {
  QuizAttemptResult,
  SanitizedQuiz,
  SanitizedQuizQuestion,
  TrackItemStatus,
  TrackItemType,
} from "@types";
import { clearItemProgress, loadItemProgress, saveItemProgress } from "@utils";

import { StepProps } from "./stepTypes";
import { useStartItem } from "./useStartItem";
import { QuestionMedia } from "../../track-player/components/players/QuestionMedia";
import {
  QuizAnswerState,
  initialAnswerState,
  isAnswered,
  toAnswerInput,
} from "../../track-player/components/players/quiz/quizAnswerState";
import { QuizResults } from "../../track-player/components/players/quiz/QuizResults";
import { FillBlankQuestion } from "../../track-player/components/players/quiz/widgets/FillBlankQuestion";
import { LikertScaleQuestion } from "../../track-player/components/players/quiz/widgets/LikertScaleQuestion";
import { MatchingQuestion } from "../../track-player/components/players/quiz/widgets/MatchingQuestion";
import { McqQuestion } from "../../track-player/components/players/quiz/widgets/McqQuestion";
import { OpenEndedQuestion } from "../../track-player/components/players/quiz/widgets/OpenEndedQuestion";
import { OrderingQuestion } from "../../track-player/components/players/quiz/widgets/OrderingQuestion";
import { TrueFalseQuestion } from "../../track-player/components/players/quiz/widgets/TrueFalseQuestion";
import {
  AllyBubble,
  AllyReaction,
  LearnerBubble,
  NextMove,
  StepFailed,
  StepLoading,
} from "../Bubbles";
import { serverMessage } from "../serverMessage";
import { variantFor } from "../voice";

interface SavedQuiz {
  current: number;
  answers: Record<string, QuizAnswerState>;
}

const seedAnswers = (quiz: SanitizedQuiz): Record<string, QuizAnswerState> =>
  Object.fromEntries(quiz.questions.map(q => [q.id, initialAnswerState(q)]));

/**
 * A quiz asked one question at a time, in the conversation. The questions, the answer controls,
 * the marking and the result screen are the course's own; the whole attempt is submitted once, at
 * the end, through the course's quiz route, so pass marks and attempt limits apply unchanged.
 */
export const QuizStep: FC<StepProps> = ({ item, languageCode, onNext, hasNext, askedAt }) => {
  const { t } = useTranslation();
  const { payload, failed, start } = useStartItem(item.id, true);
  const [submitQuizAttempt, { isLoading: isSubmitting }] = useSubmitQuizAttemptMutation();
  const [regradeQuizAttempt, { isLoading: isRegrading }] = useRegradeQuizAttemptMutation();

  const [quiz, setQuiz] = useState<SanitizedQuiz | null>(null);
  const [attemptsUsed, setAttemptsUsed] = useState(0);
  const [answers, setAnswers] = useState<Record<string, QuizAnswerState>>({});
  /** How many questions the learner has answered and moved past. */
  const [confirmed, setConfirmed] = useState(0);
  const [result, setResult] = useState<QuizAttemptResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [retaking, setRetaking] = useState(false);

  const quizPayload = payload?.type === TrackItemType.QUIZ ? payload : null;
  useEffect(() => {
    if (!quizPayload) return;
    setQuiz(quizPayload.quiz);
    setAttemptsUsed(quizPayload.attemptsUsed);
    // Answers given before a reload or a lost connection come back (the quiz player keeps them
    // in the same place), as long as they are for the questions being asked now.
    const saved = loadItemProgress<SavedQuiz>("quiz", item.id);
    const ids = new Set(quizPayload.quiz.questions.map(q => q.id));
    const usable =
      !!saved?.answers &&
      Object.keys(saved.answers).length === ids.size &&
      Object.keys(saved.answers).every(id => ids.has(id));
    setAnswers(usable ? saved.answers : seedAnswers(quizPayload.quiz));
    setConfirmed(
      usable ? Math.min(Math.max(0, saved.current), quizPayload.quiz.questions.length - 1) : 0,
    );
    setResult(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quizPayload]);

  useEffect(() => {
    if (!quiz || result || Object.keys(answers).length === 0) return;
    saveItemProgress("quiz", item.id, { current: confirmed, answers });
  }, [quiz, result, answers, confirmed, item.id]);

  if (failed) return <StepFailed onRetry={() => void start()} />;
  if (!quizPayload || !quiz) return <StepLoading />;

  const wasDone = item.status === TrackItemStatus.COMPLETED;
  const questions = quiz.questions;
  const maxAttempts = quizPayload.maxAttempts;
  const attemptsLeft = maxAttempts === null ? Infinity : maxAttempts - attemptsUsed;

  // A passed quiz, opened again: say so, and offer another go only if the learner asks.
  if (wasDone && !result && !retaking) {
    return (
      <>
        <AllyBubble testId="quiz-done">
          <p>
            {item.score != null
              ? t("courseChat.quiz.alreadyPassedScore", { score: Math.round(item.score) })
              : t("courseChat.quiz.alreadyPassed")}
          </p>
        </AllyBubble>
        {askedAt(0, true)}
        {hasNext && <NextMove label={t("courseChat.carryOn")} onClick={onNext} testId="carry-on" />}
      </>
    );
  }

  if (attemptsLeft <= 0 && !result) {
    return (
      <>
        <AllyBubble testId="quiz-no-attempts">
          <p>{t("courseChat.quiz.noAttemptsLeft")}</p>
        </AllyBubble>
        {askedAt(0, true)}
      </>
    );
  }

  const setAnswer = (questionId: string, state: QuizAnswerState) =>
    setAnswers(prev => ({ ...prev, [questionId]: state }));

  const submit = async () => {
    setProblem(null);
    try {
      const attempt = await submitQuizAttempt({
        itemId: item.id,
        answers: questions.map(q => toAnswerInput(q, answers[q.id] ?? {})),
      }).unwrap();
      // Marked on the server: the kept answers are spent.
      clearItemProgress("quiz", item.id);
      setResult(attempt);
      setAttemptsUsed(attempt.attemptsUsed);
    } catch (error) {
      setProblem(serverMessage(error) ?? t("courseChat.sendFailed"));
    }
  };

  const regrade = async () => {
    if (!result) return;
    try {
      setResult(
        await regradeQuizAttempt({ itemId: item.id, attemptId: result.attemptId }).unwrap(),
      );
    } catch (error) {
      setProblem(serverMessage(error) ?? t("courseChat.sendFailed"));
    }
  };

  const retry = async () => {
    setRetaking(true);
    // A fresh start reshuffles the questions, exactly as the step-by-step quiz does.
    await start();
  };

  const widgetFor = (question: SanitizedQuizQuestion, locked: boolean) => {
    const state = answers[question.id] ?? {};
    const onChange = (s: QuizAnswerState) => {
      if (!locked) setAnswer(question.id, s);
    };
    switch (question.type) {
      case "mcq_single":
      case "mcq_multi":
        return <McqQuestion question={question} state={state} onChange={onChange} />;
      case "true_false":
        return <TrueFalseQuestion state={state} languageCode={languageCode} onChange={onChange} />;
      case "ordering":
        return <OrderingQuestion question={question} state={state} onChange={onChange} />;
      case "matching":
        return <MatchingQuestion question={question} state={state} onChange={onChange} />;
      case "fill_blank":
        return <FillBlankQuestion question={question} state={state} onChange={onChange} />;
      case "open_ended":
        return <OpenEndedQuestion question={question} state={state} onChange={onChange} />;
      case "likert_scale":
        return <LikertScaleQuestion question={question} state={state} onChange={onChange} />;
      default:
        return null;
    }
  };

  const shownCount = result ? questions.length : Math.min(questions.length, confirmed + 1);
  const current = questions[confirmed];
  const isLast = confirmed === questions.length - 1;

  return (
    <>
      <AllyBubble testId="quiz-intro">
        <p>
          {t("courseChat.quiz.intro", { count: questions.length })}{" "}
          {quiz.totalPoints > 0 &&
            t("courseChat.quiz.passMark", { score: quiz.settings.passScore })}{" "}
          {maxAttempts !== null &&
            t("courseChat.quiz.attempts", { used: attemptsUsed, max: maxAttempts })}
        </p>
      </AllyBubble>

      {questions.slice(0, shownCount).map((question, index) => {
        const locked = Boolean(result) || index < confirmed;
        return (
          <div key={question.id} className="flex flex-col gap-3">
            <AllyBubble wide testId={`quiz-question-${index}`}>
              <p className="mb-1 text-xs font-medium text-typography-700">
                {t("tracks2.quiz.question.progress", {
                  current: index + 1,
                  total: questions.length,
                })}
              </p>
              <div className="mb-3 font-semibold">
                {question.promptHtml && htmlToPlainText(question.promptHtml).trim().length > 0 ? (
                  <RichText content={question.promptHtml} variant="prompt" />
                ) : (
                  question.prompt
                )}
              </div>
              <QuestionMedia media={question.media} />
              {/* An answered question stays as it was answered, and can no longer be changed. */}
              <div
                className={locked ? "pointer-events-none opacity-80" : undefined}
                aria-disabled={locked}
              >
                {widgetFor(question, locked)}
              </div>
            </AllyBubble>
            {locked && !result && <LearnerBubble>{t("courseChat.quiz.answered")}</LearnerBubble>}
          </div>
        );
      })}

      {/* Ally's own word on how it went, before the marked answers. Nothing is said about a quiz
          with no score (a survey) or one whose feedback is hidden. */}
      {result && !result.feedbackHidden && result.scorePct != null && result.passed && (
        <AllyReaction testId="reaction">
          {t(`courseChat.react.quizPassed${variantFor(item.id, 3)}`, {
            score: Math.round(result.scorePct),
          })}
        </AllyReaction>
      )}
      {result &&
        !result.feedbackHidden &&
        result.scorePct != null &&
        !result.passed &&
        attemptsLeft > 0 && (
          <AllyReaction testId="reaction">
            {t("courseChat.react.quizRetry", {
              score: Math.round(result.scorePct),
              pass: result.passScore,
            })}
          </AllyReaction>
        )}

      {result && (
        <AllyBubble wide testId="quiz-result">
          <QuizResults
            result={result}
            questions={questions}
            answers={answers}
            isRegrading={isRegrading}
            canRetry={attemptsLeft > 0}
            onRegrade={() => void regrade()}
            onRetry={() => void retry()}
            onNext={onNext}
          />
        </AllyBubble>
      )}

      {askedAt(0, true)}

      {!result && current && (
        <NextMove
          label={isLast ? t("courseChat.quiz.submit") : t("courseChat.quiz.nextQuestion")}
          onClick={() => (isLast ? void submit() : setConfirmed(confirmed + 1))}
          disabled={!isAnswered(current, answers[current.id] ?? {}) || isSubmitting}
          hint={problem}
          testId="quiz-next"
        />
      )}
    </>
  );
};
