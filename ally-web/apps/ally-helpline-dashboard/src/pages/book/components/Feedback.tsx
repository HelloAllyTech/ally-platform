import { useId, useState } from "react";

import { Flag, ThumbsDown, ThumbsUp } from "lucide-react";

import { Button, Field, Textarea } from "@ally-ui-mono/design-system";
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
            <Button
              variant="secondary"
              size="sm"
              icon={<ThumbsUp aria-hidden="true" size={16} />}
              disabled={isLoading}
              onClick={() => submit({ kind: "helpful" })}
            >
              {F.clear}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<ThumbsDown aria-hidden="true" size={16} />}
              disabled={isLoading}
              onClick={() => submit({ kind: "unclear" })}
            >
              {F.unclear}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<Flag aria-hidden="true" size={16} />}
              onClick={() => setPhase("form")}
            >
              {F.report}
            </Button>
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
          <Field
            label={F.textLabel}
            hint={`${F.textHint} · ${F.remaining(FEEDBACK_MAX - text.length)}`}
          >
            <Textarea
              rows={3}
              maxLength={FEEDBACK_MAX}
              value={text}
              onChange={e => setText(e.target.value.slice(0, FEEDBACK_MAX))}
            />
          </Field>
          <div className="book-feedback__formactions">
            <Button type="submit" disabled={!problem || isLoading}>
              {F.send}
            </Button>
            <Button variant="link" size="sm" onClick={() => setPhase("idle")}>
              {F.cancel}
            </Button>
          </div>
        </form>
      )}

      {(phase === "error" || phase === "limited") && (
        <p className="book-feedback__error" role="alert">
          {phase === "limited" ? F.tooMany : F.failed}{" "}
          {phase === "error" && lastBody && (
            <Button variant="link" size="sm" onClick={() => submit(lastBody)}>
              {F.retry}
            </Button>
          )}
        </p>
      )}
    </div>
  );
};
