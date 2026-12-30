import { FC, useEffect, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, RichText, Textarea } from "@ally-ui-mono/design-system";
import { htmlToPlainText } from "@ally-ui-mono/shared";
import { useSaveJournalDraftMutation, useSubmitJournalMutation } from "@api";
import { TrackItemStatus, TrackItemType } from "@types";

import { StepProps } from "./stepTypes";
import { useStartItem } from "./useStartItem";
import { AllyBubble, LearnerBubble, NextMove, StepFailed, StepLoading } from "../Bubbles";
import { serverMessage } from "../serverMessage";
import { variantFor } from "../voice";

/**
 * A written reflection as a conversation: Ally asks each prompt, the learner replies. Every reply
 * is saved as the journal's draft, and the last one hands the journal in, through the course's own
 * journal routes, so what the learner wrote is the same journal the step-by-step course shows.
 */
export const JournalStep: FC<StepProps> = ({ item, onNext, hasNext, askedAt }) => {
  const { t } = useTranslation();
  const { payload, failed, start } = useStartItem(item.id, true);
  const [saveJournalDraft, { isLoading: isSaving }] = useSaveJournalDraftMutation();
  const [submitJournal, { isLoading: isSubmitting }] = useSubmitJournalMutation();
  const wasDone = item.status === TrackItemStatus.COMPLETED;

  const [responses, setResponses] = useState<string[]>([]);
  /** How many prompts the learner has replied to. */
  const [replied, setReplied] = useState(0);
  const [draft, setDraft] = useState("");
  const [submitted, setSubmitted] = useState(wasDone);
  const [problem, setProblem] = useState<string | null>(null);

  const journal = payload?.type === TrackItemType.JOURNAL ? payload : null;
  useEffect(() => {
    if (!journal) return;
    const saved = journal.prompts.map(
      prompt => journal.savedResponses.find(r => r.promptId === prompt.id)?.response ?? "",
    );
    setResponses(saved);
    // Pick up after the last prompt already answered in an earlier visit.
    const firstEmpty = saved.findIndex(text => !text.trim());
    const done = wasDone ? saved.length : firstEmpty === -1 ? saved.length : firstEmpty;
    setReplied(done);
    setDraft(saved[done] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journal]);

  if (failed) return <StepFailed onRetry={() => void start()} />;
  if (!journal) return <StepLoading />;

  const prompts = journal.prompts;
  const current = prompts[replied];
  const allReplied = replied >= prompts.length;

  const save = async (next: string[]) => {
    await saveJournalDraft({
      itemId: item.id,
      responses: prompts.map((prompt, i) => ({ promptId: prompt.id, response: next[i] ?? "" })),
    }).unwrap();
  };

  const reply = async (text: string) => {
    setProblem(null);
    const next = [...responses];
    next[replied] = text;
    try {
      await save(next);
      setResponses(next);
      setReplied(replied + 1);
      setDraft(next[replied + 1] ?? "");
    } catch (error) {
      setProblem(serverMessage(error) ?? t("courseChat.sendFailed"));
    }
  };

  const handIn = async () => {
    setProblem(null);
    try {
      await submitJournal({ itemId: item.id }).unwrap();
      setSubmitted(true);
    } catch (error) {
      setProblem(serverMessage(error) ?? t("courseChat.sendFailed"));
    }
  };

  return (
    <>
      {prompts.slice(0, Math.min(prompts.length, replied + 1)).map((prompt, index) => (
        <div key={prompt.id} className="flex flex-col gap-3">
          <AllyBubble testId={`journal-prompt-${index}`}>
            {prompt.promptHtml && htmlToPlainText(prompt.promptHtml).trim().length > 0 ? (
              <RichText content={prompt.promptHtml} variant="prompt" />
            ) : (
              <p>{prompt.prompt}</p>
            )}
            {!prompt.required && (
              <p className="mt-1 text-xs text-typography-700">{t("courseChat.journal.optional")}</p>
            )}
          </AllyBubble>
          {index < replied && (
            <LearnerBubble>
              {responses[index]?.trim() ? responses[index] : t("courseChat.journal.skipped")}
            </LearnerBubble>
          )}
        </div>
      ))}

      {!allReplied && current && (
        <div className="flex flex-col gap-2 rounded-2xl border border-border-light bg-white p-3">
          <Textarea
            value={draft}
            onChange={event => setDraft(event.target.value)}
            placeholder={current.placeholder ?? t("courseChat.journal.placeholder")}
            rows={4}
            aria-label={current.prompt}
            data-testid="journal-reply"
          />
          <div className="flex items-center justify-end gap-2">
            {problem && <p className="mr-auto text-xs text-error-700">{problem}</p>}
            {!current.required && (
              <Button variant="ghost" onClick={() => void reply("")} disabled={isSaving}>
                {t("courseChat.journal.skip")}
              </Button>
            )}
            <Button
              onClick={() => void reply(draft.trim())}
              disabled={isSaving || draft.trim().length === 0}
            >
              {t("courseChat.journal.reply")}
            </Button>
          </div>
        </div>
      )}

      {submitted && (
        <AllyBubble testId="journal-done">
          <p>{t(`courseChat.react.journal${variantFor(item.id, 3)}`)}</p>
        </AllyBubble>
      )}

      {askedAt(0, true)}

      {allReplied && !submitted && (
        <NextMove
          label={t("courseChat.journal.handIn")}
          onClick={() => void handIn()}
          disabled={isSubmitting}
          hint={problem}
          testId="journal-hand-in"
        />
      )}
      {submitted && hasNext && (
        <NextMove label={t("courseChat.carryOn")} onClick={onNext} testId="carry-on" />
      )}
    </>
  );
};
