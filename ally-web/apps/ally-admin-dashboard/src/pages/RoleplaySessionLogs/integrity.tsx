import React, { FC } from "react";

import type { IntegrityFlag, IntegrityReview } from "@types";

/**
 * What each flag says, strongest first. "No signs found" rather than "no AI used": the check
 * reads the transcript, and a learner who rephrases an AI's advice leaves little in it.
 */
export const INTEGRITY_FLAGS: Record<
  IntegrityFlag,
  { label: string; meaning: string; style: string }
> = {
  ai_confirmed: {
    label: "AI use confirmed",
    meaning: "The learner's side contains words only an AI would say. Read the quote, then decide.",
    style: "bg-red-50 text-support-error",
  },
  ai_likely: {
    label: "AI use likely",
    meaning: "Two AI reads agree. Read the lines or listen to the recording before acting.",
    style: "bg-warning-100 text-typography-900",
  },
  outside_help: {
    label: "Outside help likely",
    meaning: "Another person seems to have helped with the answers. This is not a sign of AI.",
    style: "bg-primary-100 text-primary-700",
  },
  worth_listening: {
    label: "Worth a listen",
    meaning: "Only one signal. Check it if the session matters, for example before a certificate.",
    style: "bg-neutral-100 text-typography-900",
  },
  no_signs: {
    label: "No signs found",
    meaning: "Nothing in the transcript suggested help. This does not prove there was none.",
    style: "bg-success-50 text-success-700",
  },
  not_checked: {
    label: "Not checked",
    meaning: "Too little was said to judge, or the check did not complete.",
    style: "bg-neutral-100 text-typography-600",
  },
};

export const IntegrityBadge: FC<{ flag: IntegrityFlag | null | undefined }> = ({ flag }) => {
  const info = flag ? INTEGRITY_FLAGS[flag] : null;
  if (!info) return <span>—</span>;
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full px-[8px] py-[2px] text-xs font-medium ${info.style}`}
      title={info.meaning}
    >
      {info.label}
    </span>
  );
};

/** The session page's account of the flag: what it means, why, and the lines behind it. */
export const IntegrityPanel: FC<{ review: IntegrityReview | null | undefined }> = ({ review }) => {
  const info = review?.flag ? INTEGRITY_FLAGS[review.flag] : null;
  return (
    <section className="mt-6" data-testid="integrity-review">
      <h2 className="text-lg font-secondary text-typography-900 mb-2">Integrity check</h2>
      <div className="rounded border border-border-light bg-white p-4">
        {!review || !info ? (
          <p className="text-sm text-typography-700">
            {review
              ? "This session is waiting to be checked."
              : "This session has not been checked."}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <div>
              <IntegrityBadge flag={review.flag} />
            </div>
            <p className="text-sm text-typography-900">{info.meaning}</p>
            {review.reason && <p className="text-sm text-typography-700">{review.reason}</p>}
            {review.evidence.map(item => (
              <blockquote
                key={item.line}
                className="border-l-2 border-border-light pl-2 text-xs text-typography-600"
              >
                <span className="text-typography-500">Line {item.line} · Learner: </span>“
                {item.text}”
              </blockquote>
            ))}
            <p className="text-xs text-typography-500">
              For review only: no score or certificate depends on it, and the learner does not see
              it.
            </p>
          </div>
        )}
      </div>
    </section>
  );
};
