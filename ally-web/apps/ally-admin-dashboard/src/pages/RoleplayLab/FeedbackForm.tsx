import React, { useState } from "react";

import { useAddRoleplayLabFeedbackMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextArea } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { feedbackPayload } from "./labRuns";

const RATINGS = [1, 2, 3, 4, 5];

/**
 * Feedback on one run: a 1–5 rating, what worked, what should change. Any one is enough. Saved
 * feedback is never edited; "Add more feedback" appends another piece.
 */
export const FeedbackForm: React.FC<{ runRef: string; title?: string }> = ({ runRef, title }) => {
  const t = en.roleplayLab;
  const [addFeedback, { isLoading }] = useAddRoleplayLabFeedbackMutation();
  const [rating, setRating] = useState<number | null>(null);
  const [whatWorked, setWhatWorked] = useState("");
  const [whatToChange, setWhatToChange] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const onSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = feedbackPayload({ rating, whatWorked, whatToChange });
    if (!body) {
      setError(t.feedbackNeedsSomething);
      return;
    }
    try {
      await addFeedback({ ref: runRef, ...body }).unwrap();
      setSaved(true);
      setError(null);
    } catch {
      setError(t.feedbackFailed);
    }
  };

  const startAgain = () => {
    setRating(null);
    setWhatWorked("");
    setWhatToChange("");
    setSaved(false);
  };

  if (saved) {
    return (
      <div
        role="status"
        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-green-200 bg-green-50 px-4 py-3"
      >
        <p className="text-sm text-green-800">{t.feedbackSaved(runRef)}</p>
        <Button kind="tertiary" size="sm" onClick={startAgain}>
          {t.addMoreFeedback}
        </Button>
      </div>
    );
  }

  const ratingId = `lab-rating-${runRef}`;
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-border-light p-4"
      aria-label={title ?? t.feedbackTitle}
      onSubmit={event => void onSubmit(event)}
    >
      <div>
        <h2 className="text-base text-typography-900 font-secondary">{title ?? t.feedbackTitle}</h2>
        <p className="text-xs text-typography-500">{t.feedbackHelp}</p>
      </div>
      <div>
        <p id={ratingId} className="text-xs text-typography-700 pb-1">
          {t.rating} <span className="text-typography-500">({t.ratingHint})</span>
        </p>
        <div role="radiogroup" aria-labelledby={ratingId} className="flex gap-1">
          {RATINGS.map(n => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={t.ratingOption(n)}
              onClick={() => {
                setRating(rating === n ? null : n);
                setError(null);
              }}
              className={
                rating === n
                  ? "h-9 w-9 cursor-pointer rounded border border-primary-600 bg-primary-600 text-sm text-white"
                  : "h-9 w-9 cursor-pointer rounded border border-border-light bg-white text-sm text-typography-900 hover:bg-gray-50"
              }
            >
              {n}
            </button>
          ))}
        </div>
      </div>
      <TextArea
        id={`lab-worked-${runRef}`}
        labelText={t.whatWorked}
        placeholder={t.whatWorkedPlaceholder}
        rows={2}
        maxLength={4000}
        value={whatWorked}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => {
          setWhatWorked(event.target.value);
          setError(null);
        }}
      />
      <TextArea
        id={`lab-change-${runRef}`}
        labelText={t.whatToChange}
        placeholder={t.whatToChangePlaceholder}
        rows={3}
        maxLength={4000}
        value={whatToChange}
        onChange={(event: React.ChangeEvent<HTMLTextAreaElement>) => {
          setWhatToChange(event.target.value);
          setError(null);
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-destructive-700">
          {error}
        </p>
      )}
      <div>
        <Button kind="primary" size="md" type="submit" disabled={isLoading}>
          {isLoading ? t.savingFeedback : t.saveFeedback}
        </Button>
      </div>
    </form>
  );
};
