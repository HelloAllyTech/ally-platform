import { FC } from "react";

import { Input } from "@ally-ui-mono/design-system";
import { SanitizedQuizQuestion } from "@types";

import { QuizAnswerState } from "../quizAnswerState";
import { splitFillBlankTemplate } from "../quizHelpers";

interface FillBlankQuestionProps {
  question: SanitizedQuizQuestion;
  state: QuizAnswerState;
  onChange: (state: QuizAnswerState) => void;
}

/**
 * Fill-in-the-blank question — renders the template with inline inputs at
 * each `{{blankId}}` token (split by the pure template helper).
 */
export const FillBlankQuestion: FC<FillBlankQuestionProps> = ({ question, state, onChange }) => {
  const segments = splitFillBlankTemplate(question.template ?? "");
  const blanks = state.blanks ?? {};

  const setBlank = (blankId: string, value: string) =>
    onChange({ blanks: { ...blanks, [blankId]: value } });

  return (
    <p className="text-lg leading-loose text-typography-900">
      {segments.map((segment, i) =>
        segment.kind === "text" ? (
          <span key={i}>{segment.value}</span>
        ) : (
          <span key={i} className="mx-1 inline-block w-48 max-w-full align-middle">
            <Input
              type="text"
              value={blanks[segment.blankId] ?? ""}
              onChange={e => setBlank(segment.blankId, e.target.value)}
              aria-label={`blank ${segment.blankId}`}
            />
          </span>
        ),
      )}
    </p>
  );
};
