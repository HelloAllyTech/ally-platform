import React, { useId, useState } from "react";

import {
  type AssistantGap,
  useAnswerAssistantGapMutation,
  useDeclineAssistantGapMutation,
  useDismissAssistantGapMutation,
  useGetAssistantGapsQuery,
} from "@api/assistantGaps";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import { Skeleton } from "@components/v2";

import { EA, GAPS, STATES } from "./exactAnswersGapsCopy";

import type { SectionScreenProps } from "./screenProps";
import "./GapsScreen.css";

type Notice = { tone: "ok"; text: string; undo?: string } | { tone: "error"; text: string } | null;

interface ApiFailure {
  status?: number;
  data?: { message?: string | string[] };
}

/** The server's own words for a refusal (E16 for a crisis question), else ours. */
const messageOf = (error: unknown): string => {
  const e = (error ?? {}) as ApiFailure;
  const message = e.data?.message;
  if (e.status === 400 && typeof message === "string") return message;
  return GAPS.failed;
};

/** The line under a question: how often it was asked, or that it is predicted. */
export const metaOf = (gap: AssistantGap): string =>
  [
    gap.kind === "predicted" ? GAPS.predicted : GAPS.asked(gap.count),
    gap.masked ? GAPS.masked : null,
  ]
    .filter(Boolean)
    .join(" · ");

/**
 * OX1 §4: "Questions it can't answer yet". Real questions from chats it didn't know (grouped, with
 * personal details hidden) and predicted ones. Each has Add the answer (a short form that saves an
 * exact answer and a test question, or the copilot with the question filled in), "It shouldn't
 * answer this" (a test question for a polite decline) and Dismiss with Undo. Viewers read only.
 */
export const GapsScreen: React.FC<SectionScreenProps> = ({ chatbotId, canEdit, onAskCopilot }) => {
  const gaps = useGetAssistantGapsQuery(chatbotId);
  const [answer, answerState] = useAnswerAssistantGapMutation();
  const [decline, declineState] = useDeclineAssistantGapMutation();
  const [dismiss, dismissState] = useDismissAssistantGapMutation();
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [notice, setNotice] = useState<Notice>(null);
  const titleId = useId();
  const busy = answerState.isLoading || declineState.isLoading || dismissState.isLoading;

  const run = async (work: () => Promise<Notice>) => {
    try {
      setNotice(await work());
    } catch (error) {
      setNotice({ tone: "error", text: messageOf(error) });
    }
  };

  const saveAnswer = (gap: AssistantGap) =>
    run(async () => {
      const out = await answer({ chatbotId, gapId: gap.id, text: text.trim() }).unwrap();
      setOpen(null);
      setText("");
      return { tone: "ok", text: GAPS.answered(out.remaining) };
    });

  const shouldNotAnswer = (gap: AssistantGap) =>
    run(async () => {
      await decline({ chatbotId, gapId: gap.id }).unwrap();
      return { tone: "ok", text: GAPS.declined };
    });

  const dismissGap = (gap: AssistantGap) =>
    run(async () => {
      await dismiss({ chatbotId, gapId: gap.id }).unwrap();
      return { tone: "ok", text: GAPS.dismissed, undo: gap.id };
    });

  const undo = (gapId: string) =>
    run(async () => {
      await dismiss({ chatbotId, gapId, undo: true }).unwrap();
      return null;
    });

  if (gaps.isLoading) {
    return (
      <section className="ally-gaps" aria-busy="true" aria-label={STATES.loading}>
        <Skeleton />
      </section>
    );
  }
  if (!gaps.data) {
    return (
      <section className="ally-gaps" role="alert">
        <p className="ally-error">{STATES.loadFailed}</p>
        <Button variant={ButtonVariant.TERTIARY} size="sm" onClick={() => void gaps.refetch()}>
          {STATES.tryAgain}
        </Button>
      </section>
    );
  }

  const list = gaps.data.gaps;

  return (
    <section className="ally-gaps" aria-labelledby={titleId} data-testid="gaps">
      <h2 id={titleId} className="ally-gaps__title">
        {GAPS.title}
      </h2>
      <p className="ally-gaps__intro">{GAPS.intro}</p>
      {!canEdit && <p className="ally-gaps__note">{STATES.viewOnly}</p>}

      {notice && (
        <p
          className={`ally-gaps__notice ally-gaps__notice--${notice.tone}`}
          role={notice.tone === "error" ? "alert" : "status"}
        >
          {notice.text}
          {notice.tone === "ok" && notice.undo && (
            <Button
              variant={ButtonVariant.TEXT}
              size="sm"
              className="ally-gaps__undo"
              disabled={busy}
              onClick={() => void undo(notice.undo as string)}
            >
              {GAPS.undo}
            </Button>
          )}
        </p>
      )}

      {list.length === 0 ? (
        <p className="ally-gaps__empty">{GAPS.empty}</p>
      ) : (
        <ul className="ally-gaps__list">
          {list.map(gap => (
            <li key={gap.id} className={`ally-gaps__item ally-gaps__item--${gap.kind}`}>
              <div className="ally-gaps__q">{gap.question}</div>
              <div className="ally-gaps__meta">{metaOf(gap)}</div>
              {canEdit && open !== gap.id && (
                <div className="ally-gaps__actions">
                  <Button
                    variant={ButtonVariant.TERTIARY}
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setOpen(gap.id);
                      setText("");
                    }}
                  >
                    {GAPS.addAnswer}
                  </Button>
                  <Button
                    variant={ButtonVariant.TEXT}
                    size="sm"
                    disabled={busy}
                    onClick={() => void shouldNotAnswer(gap)}
                  >
                    {GAPS.shouldNotAnswer}
                  </Button>
                  <Button
                    variant={ButtonVariant.TEXT}
                    size="sm"
                    disabled={busy}
                    onClick={() => void dismissGap(gap)}
                  >
                    {GAPS.dismiss}
                  </Button>
                </div>
              )}
              {canEdit && open === gap.id && (
                <AnswerForm
                  gap={gap}
                  text={text}
                  setText={setText}
                  busy={busy}
                  onSave={() => void saveAnswer(gap)}
                  onCancel={() => setOpen(null)}
                  onAskCopilot={
                    onAskCopilot
                      ? () => onAskCopilot(GAPS.whatShouldItSay(gap.question))
                      : undefined
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

const AnswerForm: React.FC<{
  gap: AssistantGap;
  text: string;
  setText: (text: string) => void;
  busy: boolean;
  onSave: () => void;
  onCancel: () => void;
  onAskCopilot?: () => void;
}> = ({ gap, text, setText, busy, onSave, onCancel, onAskCopilot }) => {
  const id = useId();
  return (
    <form
      className="ally-gaps__form"
      onSubmit={event => {
        event.preventDefault();
        if (text.trim()) onSave();
      }}
    >
      <label className="ally-gaps__label" htmlFor={id}>
        {GAPS.whatShouldItSay(gap.question)}
      </label>
      <textarea
        id={id}
        className="ally-gaps__text"
        rows={3}
        maxLength={2000}
        value={text}
        // The form opens on the person's own click, so taking focus here is expected.
        autoFocus
        onChange={event => setText(event.target.value)}
      />
      <div className="ally-gaps__form-actions">
        <Button
          variant={ButtonVariant.PRIMARY}
          size="sm"
          type="submit"
          disabled={busy || !text.trim()}
        >
          {GAPS.saveAsExact}
        </Button>
        {onAskCopilot && (
          <Button type="button" variant={ButtonVariant.TEXT} size="sm" onClick={onAskCopilot}>
            {GAPS.askCopilot}
          </Button>
        )}
        <Button type="button" variant={ButtonVariant.TERTIARY} size="sm" onClick={onCancel}>
          {EA.cancel}
        </Button>
      </div>
    </form>
  );
};
