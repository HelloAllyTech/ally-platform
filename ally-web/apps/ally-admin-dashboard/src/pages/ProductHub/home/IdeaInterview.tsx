import React, { useId, useState } from "react";

import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubInterview,
  type HubQuestionCard,
  useAnswerHubQuestionMutation,
  useGetHubInterviewQuery,
  useNotSureHubQuestionMutation,
  useSkipHubQuestionMutation,
  useStartHubInterviewMutation,
} from "@api/productHubInterview";

import { interviewCopy as c } from "../copy";

const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
const primaryButton =
  "min-h-9 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
const secondaryButton =
  "min-h-9 border border-border-light bg-white px-4 text-sm text-typography-900 hover:bg-gray-50 disabled:opacity-50";

/** While a pass runs, check back every few seconds; the card appears when it's ready. */
const POLL_MS = 4000;

/**
 * The Idea agent's interview on the idea page (chunk 06): the one question waiting, why it's
 * asked and what research already found, with Answer, Not sure and Skip. Nothing shows until the
 * interview has started (imported ideas ask nothing until their owner starts them), and nothing is
 * asked once the Opportunity case locks.
 */
export const IdeaInterview: React.FC<{ ideaId: string }> = ({ ideaId }) => {
  const [poll, setPoll] = useState(0);
  const { data, isLoading } = useGetHubInterviewQuery(ideaId, { pollingInterval: poll });
  const working = !!data?.working;
  React.useEffect(() => setPoll(working ? POLL_MS : 0), [working]);

  if (isLoading) return null;
  if (!data || data.waitingFor) return null;
  return (
    <section
      data-testid="product-hub-interview"
      className="flex flex-col gap-3 border border-border-light bg-white p-4 md:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="m-0 text-base font-semibold text-typography-900">{c.title}</h2>
        {data.piece && (
          <span className="text-xs text-typography-700">
            {c.progress(data.piece.met, data.piece.checks)}
          </span>
        )}
      </div>
      <Body data={data} />
      <Research data={data} />
      <Earlier cards={data.history} />
    </section>
  );
};

const Body: React.FC<{ data: HubInterview }> = ({ data }) => {
  const [start, starting] = useStartHubInterviewMutation();
  if (data.piece?.state === "locked")
    return <p className="m-0 text-sm text-typography-900">{c.locked(data.piece.name)}</p>;
  if (data.current) return <QuestionCard ideaId={data.ideaId} card={data.current} />;
  if (data.working)
    return (
      <div role="status" className="flex items-center gap-2 text-sm text-typography-700">
        <InlineLoading />
        <span>{c.working}</span>
      </div>
    );
  const stopped =
    data.lastRun?.status === "failed"
      ? c.stoppedFailed
      : data.lastRun?.status === "budget_spent"
        ? c.stoppedBudget
        : c.nothingYet;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p className="m-0 text-sm text-typography-900">{stopped}</p>
      <button
        type="button"
        className={secondaryButton}
        disabled={starting.isLoading}
        onClick={() =>
          start(data.ideaId)
            .unwrap()
            .catch(e => toast.error(hubErrorMessage(e, c.failed)))
        }
      >
        {c.startAgain}
      </button>
    </div>
  );
};

const QuestionCard: React.FC<{ ideaId: string; card: HubQuestionCard }> = ({ ideaId, card }) => {
  const id = useId();
  const [text, setText] = useState("");
  const [unsure, setUnsure] = useState(false);
  const [note, setNote] = useState("");
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [notSure, sendingNotSure] = useNotSureHubQuestionMutation();
  const [skip, skipping] = useSkipHubQuestionMutation();
  const busy = answering.isLoading || sendingNotSure.isLoading || skipping.isLoading;
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  const questionId = card.id;

  return (
    <div className="flex flex-col gap-3" data-testid="product-hub-question">
      <p className="m-0 text-[15px] font-semibold leading-snug text-typography-900">{card.text}</p>
      {card.researchNote && (
        <div className="border-l-4 border-primary-500 bg-gray-50 px-3 py-2 text-sm">
          <span className="font-semibold text-typography-900">{c.found}: </span>
          <span className="text-typography-900">{card.researchNote}</span>
        </div>
      )}
      <p className="m-0 text-sm text-typography-700">
        <span className="font-semibold">{c.why}: </span>
        {card.why}
      </p>
      {card.options.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-xs text-typography-700">{c.quickPicks}</span>
          <div className="flex flex-wrap gap-2">
            {card.options.map(o => (
              <button
                key={o.label}
                type="button"
                className={secondaryButton}
                onClick={() => setText(o.label)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <label htmlFor={`${id}-a`} className="text-sm font-semibold text-typography-900">
        {c.answerLabel}
      </label>
      <textarea
        id={`${id}-a`}
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={c.answerPlaceholder}
        rows={3}
        maxLength={4000}
        className="w-full border border-border-light p-2 text-sm"
      />
      {unsure ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`${id}-n`} className="text-sm text-typography-900">
            {c.notSureNote}
          </label>
          <textarea
            id={`${id}-n`}
            value={note}
            onChange={e => setNote(e.target.value)}
            rows={2}
            maxLength={4000}
            className="w-full border border-border-light p-2 text-sm"
          />
          <div className="flex gap-3">
            <button
              type="button"
              className={primaryButton}
              disabled={busy}
              onClick={() =>
                notSure({ ideaId, questionId, note: note.trim() || undefined })
                  .unwrap()
                  .catch(fail)
              }
            >
              {c.notSureSend}
            </button>
            <button type="button" className={linkButton} onClick={() => setUnsure(false)}>
              {c.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            className={primaryButton}
            disabled={busy || !text.trim()}
            onClick={() =>
              answer({ ideaId, questionId, answer: text.trim() })
                .unwrap()
                .then(() => toast.success(c.sent))
                .catch(fail)
            }
          >
            {c.answer}
          </button>
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={() => setUnsure(true)}
          >
            {c.notSure}
          </button>
          <button
            type="button"
            className={linkButton}
            disabled={busy}
            onClick={() => skip({ ideaId, questionId }).unwrap().catch(fail)}
          >
            {c.skip}
          </button>
        </div>
      )}
    </div>
  );
};

const Research: React.FC<{ data: HubInterview }> = ({ data }) => {
  const found = data.research.filter(r => r.outcome === "answered");
  if (!found.length) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-typography-900">{c.researchTitle}</summary>
      <ul className="mt-2 flex list-none flex-col gap-2 p-0">
        {found.map((r, i) => (
          <li key={i}>
            <span className="font-semibold">{r.check}: </span>
            {r.text} <span className="text-typography-700">({r.sourceLabel})</span>
          </li>
        ))}
      </ul>
    </details>
  );
};

const Earlier: React.FC<{ cards: HubQuestionCard[] }> = ({ cards }) => {
  if (!cards.length) return null;
  return (
    <details className="text-sm">
      <summary className="cursor-pointer text-typography-900">{c.earlier(cards.length)}</summary>
      <ul className="mt-2 flex list-none flex-col gap-2 p-0">
        {cards.map(q => (
          <li key={q.id} className="flex flex-col">
            <span className="text-typography-900">{q.text}</span>
            <span className="text-typography-700">
              {c.status[q.status] ?? q.status}
              {q.answer ? ` · ${q.answer}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
};
