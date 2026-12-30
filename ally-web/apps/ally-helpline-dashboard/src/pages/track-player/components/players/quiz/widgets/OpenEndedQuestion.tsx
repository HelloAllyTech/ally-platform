import { FC } from "react";

import { useTranslation } from "react-i18next";

import { Textarea } from "@ally-ui-mono/design-system";
import { SanitizedQuizQuestion } from "@types";

import { QuizAnswerState, wordCount } from "../quizAnswerState";

interface OpenEndedQuestionProps {
  question: SanitizedQuizQuestion;
  state: QuizAnswerState;
  onChange: (state: QuizAnswerState) => void;
}

/**
 * Open-ended question — an auto-expanding textarea with a live word count
 * against the minimum, plus an "AI graded" hint.
 */
export const OpenEndedQuestion: FC<OpenEndedQuestionProps> = ({ question, state, onChange }) => {
  const { t } = useTranslation();
  const text = state.text ?? "";
  const minWords = question.minWords ?? 0;
  const count = wordCount(text);

  return (
    <div>
      <Textarea
        autoGrow
        rows={4}
        maxRows={10}
        value={text}
        onChange={e => onChange({ text: e.target.value })}
        placeholder={t("tracks2.journal.placeholder")}
      />
      <div className="mt-2 flex items-center justify-between text-xs text-typography-600">
        <span>{t("tracks2.quiz.question.aiGraded")}</span>
        {minWords > 0 && (
          <span className={count >= minWords ? "text-success-800" : "text-typography-600"}>
            {t("tracks2.quiz.question.wordCount", { count, min: minWords })}
          </span>
        )}
      </div>
    </div>
  );
};
