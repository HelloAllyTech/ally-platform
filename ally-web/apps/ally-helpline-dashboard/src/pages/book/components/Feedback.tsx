import { useId, useState } from "react";

import { Flag, ThumbsDown, ThumbsUp } from "lucide-react";

import { useSendBookFeedbackMutation } from "@api/handbookPublic";

import { OptionGroup } from "./OptionGroup";
import { BOOK_EVENTS, BOOK_PROPS, sendBookEvent } from "../analytics/bookAnalytics";
import { COPY } from "../copy";

import type { FeedbackKind } from "../types";

const F = COPY.feedback;
export const FEEDBACK_MAX = 500;

type ProblemKind = keyof typeof F.kinds;

/** The reader's words for a problem → the stored kind (CONTRACT: helpful|unclear|wrong|other). */
export const PROBLEM_TO_KIND: Record<ProblemKind, FeedbackKind> = {
  inaccurate: "wrong",
  confusing: "unclear",
  missing: "other",
  other: "other",
};

/**
 * "Was this clear?" (PLAN §9.12). One tap for Clear / Unclear; Report a problem
 * opens a short inline form. No login, nothing about the reader is sent.
 */
export const Feedback = ({
  slug,
  chapterId,
  revision,
}: {
  slug: string;
  chapterId: string;
  revision: number;
}) => {
  const [send, { isLoading }] = useSendBookFeedbackMutation();
  const [phase, setPhase] = useState<"idle" | "form" | "sent" | "error" | "limited">("idle");
  const [problem, setProblem] = useState<ProblemKind | null>(null);
  const [text, setText] = useState("");
  const [lastBody, setLastBody] = useState<{ kind: FeedbackKind; text?: string } | null>(null);
  const textId = useId();
  const hintId = useId();

  const submit = async (body: { kind: FeedbackKind; text?: string }) => {
    setLastBody(body);
    try {
      await send({ slug, body: { chapterId, revision, ...body } }).unwrap();
      setPhase("sent");
      // The kind only (helpful / unclear / wrong / other), never the words.
      sendBookEvent(slug, BOOK_EVENTS.BOOK_CHAPTER_FEEDBACK, {
        [BOOK_PROPS.BOOK_FEEDBACK_KIND]: body.kind,
        [BOOK_PROPS.BOOK_CHAPTER_ID]: chapterId,
      });
    } catch (e) {
      setPhase((e as { status?: number })?.status === 429 ? "limited" : "error");
    }
  };

  if (phase === "sent")
    return (
      <div className="book-feedback" role="status">
        <p className="book-feedback__thanks">{F.thanks}</p>
      </div>
    );

  return (
    <div className="book-feedback">
      {phase !== "form" && (
        <div className="book-feedback__row">
          <span className="book-feedback__q" id={`${hintId}-q`}>
            {F.question}
          </span>
          <div className="book-feedback__actions" role="group" aria-labelledby={`${hintId}-q`}>
            <button
              type="button"
              className="book-chip"
              disabled={isLoading}
              onClick={() => submit({ kind: "helpful" })}
            >
              <ThumbsUp aria-hidden="true" size={16} />
              {F.clear}
            </button>
            <button
              type="button"
              className="book-chip"
              disabled={isLoading}
              onClick={() => submit({ kind: "unclear" })}
            >
              <ThumbsDown aria-hidden="true" size={16} />
              {F.unclear}
            </button>
            <button type="button" className="book-chip" onClick={() => setPhase("form")}>
              <Flag aria-hidden="true" size={16} />
              {F.report}
            </button>
          </div>
        </div>
      )}

      {phase === "form" && (
        <form
          className="book-feedback__form"
          onSubmit={e => {
            e.preventDefault();
            if (!problem) return;
            const trimmed = text.trim();
            void submit({ kind: PROBLEM_TO_KIND[problem], ...(trimmed ? { text: trimmed } : {}) });
          }}
        >
          <OptionGroup<ProblemKind>
            label={F.reportTitle}
            value={problem}
            variant="card"
            columns={2}
            onChange={setProblem}
            options={(Object.keys(F.kinds) as ProblemKind[]).map(k => ({
              value: k,
              label: F.kinds[k],
            }))}
          />
          <label className="book-field" htmlFor={textId}>
            <span className="book-field__label">{F.textLabel}</span>
            <textarea
              id={textId}
              className="book-field__textarea"
              rows={3}
              maxLength={FEEDBACK_MAX}
              aria-describedby={hintId}
              value={text}
              onChange={e => setText(e.target.value.slice(0, FEEDBACK_MAX))}
            />
            <span id={hintId} className="book-field__hint">
              {F.textHint} · {F.remaining(FEEDBACK_MAX - text.length)}
            </span>
          </label>
          <div className="book-feedback__formactions">
            <button type="submit" className="book-button" disabled={!problem || isLoading}>
              {F.send}
            </button>
            <button type="button" className="book-textbtn" onClick={() => setPhase("idle")}>
              {F.cancel}
            </button>
          </div>
        </form>
      )}

      {(phase === "error" || phase === "limited") && (
        <p className="book-feedback__error" role="alert">
          {phase === "limited" ? F.tooMany : F.failed}{" "}
          {phase === "error" && lastBody && (
            <button type="button" className="book-textbtn" onClick={() => submit(lastBody)}>
              {F.retry}
            </button>
          )}
        </p>
      )}
    </div>
  );
};
