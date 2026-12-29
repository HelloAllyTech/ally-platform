import { FC, useCallback, useRef, useState } from "react";

import { useTranslation } from "react-i18next";
import { toast } from "sonner";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import { htmlToPlainText } from "@ally-ui-mono/shared";
import { RichTextRenderer } from "@ally-ui-mono/ui-shared";
import { useSaveJournalDraftMutation, useSubmitJournalMutation } from "@api";
import { Cloud, RoundCheckmark, CrossRedBackground, TickGreenBackground } from "@assets";
import { useDebounce } from "@hooks";
import { StartJournalItemPayload, TrackItemCompletionResult } from "@types";

import { JournalVoiceInput } from "./JournalVoiceInput";

interface JournalItemPlayerProps {
  payload: StartJournalItemPayload;
  itemId: string;
  alreadyCompleted: boolean;
  onCompleted: (result: TrackItemCompletionResult) => void;
}

const AUTOSAVE_DELAY = 1000;

/**
 * Journal item: one card per prompt with a debounced draft autosave and a
 * Submit that completes the item once every required prompt is answered.
 */
export const JournalItemPlayer: FC<JournalItemPlayerProps> = ({
  payload,
  itemId,
  alreadyCompleted,
  onCompleted,
}) => {
  const { t } = useTranslation();
  const { prompts, savedResponses } = payload;

  const initial = prompts.map(
    prompt => savedResponses.find(r => r.promptId === prompt.id)?.response ?? "",
  );
  const [responses, setResponses] = useState<string[]>(initial);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [submitted, setSubmitted] = useState(alreadyCompleted);
  // OPP-0628: the prompt whose mic is recording or transcribing; one at a time.
  const [voicePromptId, setVoicePromptId] = useState<string | null>(null);
  const responsesRef = useRef(responses);
  responsesRef.current = responses;

  const [saveJournalDraft] = useSaveJournalDraftMutation();
  const [submitJournal, { isLoading: isSubmitting }] = useSubmitJournalMutation();

  const persist = useCallback(async () => {
    setSaving(true);
    try {
      await saveJournalDraft({
        itemId,
        responses: prompts.map((prompt, i) => ({
          promptId: prompt.id,
          response: responsesRef.current[i] ?? "",
        })),
      }).unwrap();
      setSaveFailed(false);
    } catch {
      setSaveFailed(true);
    } finally {
      setSaving(false);
    }
  }, [itemId, prompts, saveJournalDraft]);

  const debouncedPersist = useDebounce(persist, AUTOSAVE_DELAY);

  const updateResponse = (index: number, value: string) => {
    setResponses(prev => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    if (!submitted) debouncedPersist();
  };

  /** Spoken words go after whatever the learner already wrote. */
  const appendSpoken = (index: number, text: string) => {
    const current = responsesRef.current[index] ?? "";
    updateResponse(index, current.trim() ? `${current.trimEnd()} ${text}` : text);
  };

  const allRequiredAnswered = prompts.every(
    (prompt, i) => !prompt.required || (responses[i] ?? "").trim().length > 0,
  );

  const handleSubmit = useCallback(async () => {
    if (!allRequiredAnswered || isSubmitting || submitted) return;
    try {
      // Persist one last time
      await persist();
      const result = await submitJournal({ itemId }).unwrap();
      setSubmitted(true);
      onCompleted(result);
    } catch {
      toast.error(t("common.somethingWentWrong"));
    }
  }, [
    allRequiredAnswered,
    isSubmitting,
    submitted,
    persist,
    submitJournal,
    itemId,
    onCompleted,
    t,
  ]);

  const renderAutosave = () => {
    if (submitted) {
      return (
        <span className="inline-flex items-center gap-1 text-sm text-success-800">
          <TickGreenBackground className="h-4 w-4" />
          {t("tracks2.journal.submitted")}
        </span>
      );
    }
    if (saving) {
      return (
        <span className="inline-flex items-center gap-1 text-sm text-neutral-500">
          <Cloud />
          {t("tracks2.journal.saving")}
        </span>
      );
    }
    if (saveFailed) {
      return (
        <span className="inline-flex items-center gap-1 text-sm text-destructive-500">
          <CrossRedBackground className="h-4 w-4" />
          {t("tracks2.journal.saveFailed")}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-sm text-neutral-500">
        <RoundCheckmark className="h-4 w-4 text-ds-muted" />
        {t("tracks2.journal.saved")}
      </span>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1 touch-pan-y overflow-y-auto px-4 py-6 sm:px-6">
        <div className="mx-auto flex max-w-2xl flex-col gap-5">
          <div className="flex justify-end">{renderAutosave()}</div>
          {prompts.map((prompt, index) => (
            <div
              key={prompt.id}
              className="rounded-ds-card border border-border-light bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="mb-3 flex items-start gap-3">
                <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary-500 text-sm font-semibold text-white">
                  {index + 1}
                </span>
                <div className="flex flex-col gap-1 pt-1">
                  <div className="text-base font-medium leading-relaxed text-typography-900">
                    {prompt.promptHtml && htmlToPlainText(prompt.promptHtml).trim().length > 0 ? (
                      <RichTextRenderer content={prompt.promptHtml} />
                    ) : (
                      prompt.prompt
                    )}
                  </div>
                  {prompt.required && (
                    <span className="text-xs font-normal text-destructive-500">
                      ({t("tracks2.journal.required")})
                    </span>
                  )}
                </div>
              </div>
              {submitted ? (
                // OPP-1053: a submitted journal shows what the learner wrote as
                // text. The old greyed-out, not-allowed box read as "locked and
                // empty", so learners thought their answer was lost.
                <div
                  data-testid={`journal-answer-${prompt.id}`}
                  className="rounded-md bg-neutral-50 px-3 py-2"
                >
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-typography-500">
                    {t("tracks2.journal.yourAnswer")}
                  </p>
                  {(responses[index] ?? "").trim() ? (
                    <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-typography-900">
                      {responses[index]}
                    </p>
                  ) : (
                    <p className="text-sm italic text-typography-500">
                      {t("tracks2.journal.noAnswer")}
                    </p>
                  )}
                </div>
              ) : (
                <Textarea
                  id={`journal-response-${prompt.id}`}
                  aria-label={prompt.prompt}
                  value={responses[index] ?? ""}
                  onChange={e => updateResponse(index, e.target.value)}
                  placeholder={prompt.placeholder ?? t("tracks2.journal.placeholder")}
                  rows={4}
                />
              )}
              {!submitted && (
                <div className="mt-2 flex justify-end">
                  <JournalVoiceInput
                    itemId={itemId}
                    promptId={prompt.id}
                    disabled={voicePromptId !== null && voicePromptId !== prompt.id}
                    onBusyChange={busy =>
                      setVoicePromptId(current =>
                        busy ? prompt.id : current === prompt.id ? null : current,
                      )
                    }
                    onText={text => appendSpoken(index, text)}
                  />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="flex flex-shrink-0 items-center justify-center border-t border-border-light bg-white px-4 py-3">
        {submitted ? (
          <span className="inline-flex items-center gap-2 text-sm font-medium text-success-800">
            <TickGreenBackground className="h-4 w-4" />
            {t("tracks2.journal.submitted")}
          </span>
        ) : (
          <div className="w-full sm:w-auto max-sm:[&>button]:w-full">
            <Button
              onClick={handleSubmit}
              disabled={!allRequiredAnswered || isSubmitting || voicePromptId !== null}
            >
              {t("tracks2.journal.submit")}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
