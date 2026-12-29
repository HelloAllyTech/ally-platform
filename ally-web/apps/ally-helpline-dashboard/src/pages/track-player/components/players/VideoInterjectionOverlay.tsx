import { FC, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { htmlToPlainText } from "@ally-ui-mono/shared";
import { RichTextRenderer } from "@ally-ui-mono/ui-shared";
import { useSubmitInterjectionAnswerMutation } from "@api";
import { SubmitInterjectionAnswerResponse, VideoInterjection } from "@types";

import { QuestionMedia } from "./QuestionMedia";
import {
  initialAnswerState,
  isAnswered,
  QuizAnswerState,
  toAnswerInput,
} from "./quiz/quizAnswerState";
import { FillBlankQuestion } from "./quiz/widgets/FillBlankQuestion";
import { MatchingQuestion } from "./quiz/widgets/MatchingQuestion";
import { McqQuestion } from "./quiz/widgets/McqQuestion";
import { OrderingQuestion } from "./quiz/widgets/OrderingQuestion";
import { TrueFalseQuestion } from "./quiz/widgets/TrueFalseQuestion";

interface VideoInterjectionOverlayProps {
  itemId: string;
  interjection: VideoInterjection;
  /** Resume playback and mark this interjection answered — called from the "Continue" button. */
  onContinue: () => void;
  /** The course's reading language — the True/False answer labels follow it. */
  languageCode?: string | null;
}

/**
 * Hard-pause overlay shown when the video player crosses an interjection's
 * timestamp. Blocks the video (absolutely positioned over it by the caller)
 * until the learner submits an answer; once graded, shows a correct/
 * incorrect banner and a Continue button that hands control back to
 * `VideoItemPlayer` to resume playback. `open_ended` questions never reach
 * here — they are excluded from interjection authoring since LLM grading
 * doesn't fit a synchronous hard-pause.
 */
export const VideoInterjectionOverlay: FC<VideoInterjectionOverlayProps> = ({
  itemId,
  interjection,
  onContinue,
  languageCode,
}) => {
  const { t } = useTranslation();
  const { question } = interjection;
  const [answerState, setAnswerState] = useState<QuizAnswerState>(() =>
    initialAnswerState(question),
  );
  const [result, setResult] = useState<SubmitInterjectionAnswerResponse | null>(null);
  const [submitInterjectionAnswer, { isLoading }] = useSubmitInterjectionAnswerMutation();

  const answered = isAnswered(question, answerState);

  const handleSubmit = async () => {
    if (isLoading) return;
    try {
      const response = await submitInterjectionAnswer({
        itemId,
        interjectionId: interjection.id,
        answer: toAnswerInput(question, answerState),
      }).unwrap();
      setResult(response);
    } catch {
      toast.error(t("common.somethingWentWrong"));
    }
  };

  const renderWidget = () => {
    switch (question.type) {
      case "mcq_single":
      case "mcq_multi":
        return <McqQuestion question={question} state={answerState} onChange={setAnswerState} />;
      case "true_false":
        return (
          <TrueFalseQuestion
            state={answerState}
            languageCode={languageCode}
            onChange={setAnswerState}
          />
        );
      case "ordering":
        return (
          <OrderingQuestion question={question} state={answerState} onChange={setAnswerState} />
        );
      case "matching":
        return (
          <MatchingQuestion question={question} state={answerState} onChange={setAnswerState} />
        );
      case "fill_blank":
        return (
          <FillBlankQuestion question={question} state={answerState} onChange={setAnswerState} />
        );
      default:
        return null;
    }
  };

  return (
    <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md touch-pan-y overflow-y-auto rounded-ds-card bg-ds-surface p-5 shadow-ds-float max-h-full">
        <p className="mb-3 text-xs font-medium uppercase tracking-wide text-typography-600">
          {t("tracks2.video.interjection.title")}
        </p>
        <div className="mb-4 text-lg font-semibold text-typography-900">
          {question.promptHtml && htmlToPlainText(question.promptHtml).trim().length > 0 ? (
            <RichTextRenderer
              content={question.promptHtml}
              className="!text-lg !font-semibold !text-typography-900"
            />
          ) : (
            question.prompt
          )}
        </div>
        <QuestionMedia media={question.media} />

        {renderWidget()}

        {result ? (
          <div className="mt-4 flex flex-col gap-3">
            <div
              className={`rounded-ds-control px-4 py-2 text-sm font-medium ${
                result.correct === true
                  ? "bg-success-50 text-success-800"
                  : result.correct === false
                    ? "bg-destructive-50 text-destructive-500"
                    : "bg-warning-50 text-warning-800"
              }`}
            >
              {result.correct === null
                ? t("tracks2.video.interjection.pending")
                : result.correct
                  ? t("tracks2.video.interjection.correct")
                  : t("tracks2.video.interjection.incorrect")}
            </div>
            <Button onClick={onContinue}>{t("tracks2.video.interjection.continue")}</Button>
          </div>
        ) : (
          <div className="mt-4 flex w-full flex-col [&>button]:w-full">
            <Button onClick={handleSubmit} disabled={!answered || isLoading}>
              {t("tracks2.video.interjection.submit")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
