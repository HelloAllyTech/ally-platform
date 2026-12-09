import React, { useId, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import type { HubIdea } from "@api/productHubIdeas";
import {
  type HubInterview,
  type HubPassedCard,
  type HubQuestionCard,
  type HubStrategyConflict,
  useAnswerHubQuestionMutation,
  useGetHubInterviewQuery,
  useNotSureHubQuestionMutation,
  useSkipHubQuestionMutation,
  useStartHubInterviewMutation,
} from "@api/productHubInterview";
import {
  useAnswerHeldQuestionMutation,
  useNotSureHeldQuestionMutation,
} from "@api/productHubNeedsYou";
import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { interviewCopy as c, needsYouCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { useStartIdea } from "./IdeaParts";
import { PassPanel } from "../needs-you/PassPanels";

const p = needsYouCopy.idea;

const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
const primaryButton =
  "min-h-9 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
const secondaryButton =
  "min-h-9 border border-border-light bg-white px-4 text-sm text-typography-900 hover:bg-gray-50 disabled:opacity-50";
const agentBubble =
  "max-w-[85%] self-start whitespace-pre-wrap border border-border-light bg-white px-4 py-3 text-[15px] leading-normal text-typography-900";
const ownBubble =
  "max-w-[85%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-[15px] leading-normal text-white";

/** While a pass runs, check back every few seconds; the card appears when it's ready. */
export const POLL_MS = 4000;

/** "2 h ago" → "2 h": how long something has waited. */
const waited = (iso: string | null) => needsYouCopy.ago(iso).replace(/ ago$/, "");

/** The interview, polled while a pass runs [FP-3136]. */
export const useInterview = (ideaId: string, skip = false) => {
  const [poll, setPoll] = useState(0);
  const result = useGetHubInterviewQuery(ideaId, { pollingInterval: poll, skip });
  const working = !!result.data?.working;
  React.useEffect(() => setPoll(working ? POLL_MS : 0), [working]);
  return result;
};

/**
 * A conflict holds its check until the strategy owner decides; Not sure and Skip keep it held
 * (ally-be `CONFLICT_WAITING`, chunk 09).
 */
export const CONFLICT_WAITING: string[] = ["open", "not_filed", "not_sure", "skipped"];

/** Checks still to settle: the case's checks less those met. */
export const checksLeft = (data: HubInterview | undefined) =>
  data?.piece ? Math.max(0, data.piece.checks - data.piece.met) : 0;

/**
 * One question card (chunk 06, canvas: the current question). The quick picks are whole answers:
 * one click sends it, and its consequence says why it matters. "Something else…" opens a box for
 * the owner's own words. Not sure takes an optional note, Skip asks the next one, and Pass to…
 * sends it to someone who knows (chunk 07). In the first reply (`compact`) Skip isn't offered: not
 * answering leaves the question waiting, and nothing else is asked.
 */
export const QuestionCard: React.FC<{
  ideaId: string;
  card: HubQuestionCard & { passFirst?: boolean };
  compact?: boolean;
  /** "Pass to Priya" when someone is suggested; "Pass to…" otherwise. */
  passLabel?: string;
  /** Drawn above the question (the first reply's "One thing I can't look up"). */
  eyebrow?: React.ReactNode;
  /** Drawn under the actions (the first reply's "Not now?" line). */
  footer?: React.ReactNode;
}> = ({ ideaId, card, compact = false, passLabel = p.passTo, eyebrow, footer }) => {
  const id = useId();
  const [passing, setPassing] = useState(false);
  const [own, setOwn] = useState(!compact && card.options.length === 0);
  const [text, setText] = useState("");
  const [unsure, setUnsure] = useState(false);
  const [note, setNote] = useState("");
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [notSure, sendingNotSure] = useNotSureHubQuestionMutation();
  const [skip, skipping] = useSkipHubQuestionMutation();
  const busy = answering.isLoading || sendingNotSure.isLoading || skipping.isLoading;
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  const questionId = card.id;
  const send = (words: string) =>
    answer({ ideaId, questionId, answer: words })
      .unwrap()
      .then(() => toast.success(c.sent))
      .catch(fail);
  const settles = card.checks.map(k => k.label.toLowerCase()).join(", ");

  return (
    <article
      aria-label={c.title}
      data-testid="product-hub-question"
      className={`flex flex-col gap-3 ${
        compact
          ? ""
          : "border border-border-light border-l-4 border-l-primary-500 bg-white p-4 md:p-5"
      }`}
    >
      {eyebrow}
      <h2 className="m-0 text-[17px] font-semibold leading-snug text-typography-900">
        {card.text}
      </h2>
      {!compact && (
        <p className="m-0 text-sm text-typography-700">
          {c.whyAsking}{" "}
          {settles ? (
            <>
              {c.toSettle} <strong className="font-semibold text-typography-900">{settles}</strong>
              .{" "}
            </>
          ) : null}
          {card.why}
        </p>
      )}
      {card.passFirst && (
        <div className="flex flex-wrap items-center gap-3 border-l-4 border-[#f1c21b] bg-[#fff8e1] px-3 py-2 text-sm">
          <span className="text-typography-900">{p.passFirst}</span>
          {!passing && (
            <button type="button" className={secondaryButton} onClick={() => setPassing(true)}>
              {p.passTo}
            </button>
          )}
        </div>
      )}
      {card.researchNote && (
        <div className="border-l-4 border-primary-500 bg-[#f4f4f4] px-3 py-2 text-sm">
          <span className="font-semibold text-typography-900">{c.found}: </span>
          <span className="text-typography-900">{card.researchNote}</span>
        </div>
      )}
      {card.options.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {card.options.map(o => (
            <button
              key={o.label}
              type="button"
              disabled={busy}
              onClick={() => void send(o.label)}
              className="flex min-h-11 flex-col items-start gap-0.5 border border-border-light bg-white px-3.5 py-2.5 text-left hover:border-primary-500 hover:bg-[#edf5ff] disabled:opacity-50"
            >
              <span className="text-sm text-typography-900">{o.label}</span>
              {o.consequence && (
                <span className="text-xs text-typography-700">{o.consequence}</span>
              )}
            </button>
          ))}
        </div>
      )}
      {own && !unsure && (
        <form
          className="flex flex-col gap-2"
          onSubmit={e => {
            e.preventDefault();
            if (text.trim()) void send(text.trim());
          }}
        >
          <label htmlFor={`${id}-a`} className="sr-only">
            {c.answerLabel}
          </label>
          <textarea
            id={`${id}-a`}
            value={text}
            autoFocus={card.options.length > 0}
            onChange={e => setText(e.target.value)}
            placeholder={c.answerPlaceholder}
            rows={2}
            maxLength={4000}
            className="w-full border border-border-light border-b-primary-500 bg-white p-2 text-sm [border-bottom-width:2px]"
          />
          <div>
            <button type="submit" className={primaryButton} disabled={busy || !text.trim()}>
              {c.answer}
            </button>
          </div>
        </form>
      )}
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
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {!own && (
            <button type="button" className={linkButton} onClick={() => setOwn(true)}>
              {c.somethingElse}
            </button>
          )}
          {!card.passFirst && !passing && (
            <button type="button" className={linkButton} onClick={() => setPassing(true)}>
              {passLabel}
            </button>
          )}
          <button
            type="button"
            className={linkButton}
            disabled={busy}
            onClick={() => setUnsure(true)}
          >
            {c.notSure}
          </button>
          {!compact && (
            <>
              <button
                type="button"
                className={linkButton}
                disabled={busy}
                onClick={() => skip({ ideaId, questionId }).unwrap().catch(fail)}
              >
                {c.skip}
              </button>
              <span className="ml-auto hidden text-xs text-typography-700 sm:inline">
                {c.skipHint}
              </span>
            </>
          )}
        </div>
      )}
      {passing && <PassPanel questionId={questionId} onCancel={() => setPassing(false)} />}
      {footer}
    </article>
  );
};

/** One earlier card in the conversation: the question, then how it was answered. */
const Exchange: React.FC<{ card: HubQuestionCard }> = ({ card }) => {
  if (card.status === "withdrawn")
    return (
      <div className={`${agentBubble} text-typography-700`}>
        <s>{card.text}</s> <span className="text-xs">· {c.status.withdrawn}</span>
      </div>
    );
  const by = card.answeredBy?.name;
  return (
    <>
      <div className={agentBubble}>{card.text}</div>
      {card.status === "answered" && card.answer ? (
        <div className={ownBubble}>
          <span className={by ? "mb-1 block text-xs text-white/80" : "sr-only"}>
            {by ? c.answeredBy(by) : `${c.you}:`}
          </span>
          {card.answer}
        </div>
      ) : (
        <div className="self-end text-sm text-typography-700">
          {c.status[card.status] ?? card.status}
          {card.answer ? ` · ${card.answer}` : ""}
          {by ? ` · ${p.answeredBy(by)}` : ""}
        </div>
      )}
    </>
  );
};

/** A card out with someone else (chunk 07), in its place in the conversation. */
const OutWithSomeone: React.FC<{ card: HubPassedCard }> = ({ card }) => (
  <div
    data-testid="product-hub-passed"
    className="flex max-w-[85%] flex-wrap items-baseline gap-x-3 self-start border border-dashed border-[#a8a8a8] bg-white px-4 py-2.5 text-sm"
  >
    <span className="text-typography-900">{card.text}</span>
    <span className="text-typography-700">
      {c.passedTo(card.holder.name ?? "someone", waited(card.heldSince))}
    </span>
  </div>
);

/**
 * A conflict with the strategy (chunk 09), in its place in the conversation: the interview asked
 * the strategy owner instead of arguing it, and says what came back.
 */
const ConflictLine: React.FC<{ conflict: HubStrategyConflict }> = ({ conflict: k }) => {
  const owner = k.strategyOwner ?? c.strategyOwner;
  const statement = k.statement.length > 120 ? `${k.statement.slice(0, 117)}…` : k.statement;
  if (k.status === "answered")
    return (
      <div
        data-testid="product-hub-conflict"
        className="flex max-w-[85%] flex-col gap-1 self-start border border-border-light bg-white px-4 py-2.5 text-sm"
      >
        <span className="text-typography-700">“{statement}”</span>
        <span className="text-typography-900">
          <strong className="font-semibold">{c.conflictAnswered(owner)}</strong> {k.answer}
        </span>
      </div>
    );
  const line =
    k.status === "open"
      ? c.conflictAsked(owner, statement, waited(k.createdAt))
      : k.status === "not_filed"
        ? c.conflictNotFiled(statement)
        : k.status === "withdrawn"
          ? c.conflictWithdrawn
          : c.conflictUndecided(owner);
  return (
    <div
      data-testid="product-hub-conflict"
      className="flex max-w-[85%] items-baseline gap-2 self-start border border-dashed border-[#a8a8a8] bg-white px-4 py-2.5 text-sm text-typography-700"
    >
      {line}
    </div>
  );
};

/** Where the conversation moves to another piece (chunk 09). */
const PieceDivider: React.FC<{ name: string }> = ({ name }) => (
  <div
    role="separator"
    aria-label={c.pieceDivider(name)}
    className="flex items-center gap-3 text-xs font-semibold text-typography-700"
  >
    <span className="h-px flex-1 bg-border-light" />
    {c.pieceDivider(name)}
    <span className="h-px flex-1 bg-border-light" />
  </div>
);

/** A card that came back: the owner answers it here, or passes it to someone else. */
const SentBack: React.FC<{ card: HubPassedCard }> = ({ card }) => {
  const id = useId();
  const [text, setText] = useState("");
  const [passing, setPassing] = useState(false);
  const [answer, answering] = useAnswerHeldQuestionMutation();
  const [notSure, sendingNotSure] = useNotSureHeldQuestionMutation();
  const busy = answering.isLoading || sendingNotSure.isLoading;
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  return (
    <div
      data-testid="product-hub-sent-back"
      className="flex flex-col gap-2 border border-[#f1c21b] bg-[#fff8e1] p-3"
    >
      <span className="text-xs font-semibold text-typography-700">{p.sentBack}</span>
      <p className="m-0 text-sm font-semibold text-typography-900">{card.text}</p>
      <label htmlFor={`${id}-a`} className="sr-only">
        {p.answerHere}
      </label>
      <textarea
        id={`${id}-a`}
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={c.answerPlaceholder}
        rows={2}
        maxLength={4000}
        className="w-full border border-border-light bg-white p-2 text-sm"
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={primaryButton}
          disabled={busy || !text.trim()}
          onClick={() =>
            answer({ questionId: card.id, answer: text.trim() })
              .unwrap()
              .then(() => toast.success(c.sent))
              .catch(fail)
          }
        >
          {p.answerHere}
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled={busy}
          onClick={() => notSure({ questionId: card.id }).unwrap().catch(fail)}
        >
          {c.notSure}
        </button>
        {!passing && (
          <button type="button" className={linkButton} onClick={() => setPassing(true)}>
            {p.passAgain}
          </button>
        )}
      </div>
      {passing && <PassPanel questionId={card.id} onCancel={() => setPassing(false)} />}
    </div>
  );
};

/** Checks asked twice that still wait for someone who knows: each can be passed (chunk 07). */
const Stuck: React.FC<{ checks: NonNullable<HubInterview["stuck"]> }> = ({ checks }) => {
  const [open, setOpen] = useState<string | null>(null);
  if (!checks.length) return null;
  return (
    <div data-testid="product-hub-stuck" className="flex flex-col gap-2 bg-white p-3">
      <h3 className="m-0 text-xs font-semibold text-typography-700">{p.stuck}</h3>
      <p className="m-0 text-sm text-typography-700">{p.stuckWhat}</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0 text-sm">
        {checks.map(k => (
          <li key={k.key} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline gap-3">
              <span className="font-semibold text-typography-900">{k.label}</span>
              <span className="min-w-0 flex-1 text-typography-700">{k.text}</span>
              {open !== k.key && (
                <button type="button" className={linkButton} onClick={() => setOpen(k.key)}>
                  {p.passTo}
                </button>
              )}
            </div>
            {open === k.key && (
              <PassPanel questionId={k.questionId} onCancel={() => setOpen(null)} />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

/** What research found without asking, each with its source. */
const Lookups: React.FC<{ data: HubInterview }> = ({ data }) => {
  const found = data.research.filter(r => r.outcome === "answered");
  if (!found.length) return null;
  return (
    <ul data-testid="product-hub-lookups" className="m-0 flex list-none flex-col gap-1.5 p-0">
      {found.map((r, i) => (
        <li
          key={i}
          className="flex max-w-[85%] items-start gap-2 self-start text-sm text-typography-700"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden
            className="mt-0.5 shrink-0"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <span>
            {c.lookedUp} {r.text} <span className="text-xs">· {r.sourceLabel}</span>
          </span>
        </li>
      ))}
    </ul>
  );
};

/**
 * The end of the thread once the idea is an Opportunity: where it is on the Roadmap, who acts next
 * (the viewer choosing its leader, someone else choosing, or who leads it) and one way through.
 */
const OpportunityClosing: React.FC<{ code: string }> = ({ code }) => {
  const { data: o } = useGetHubOpportunityQuery(code);
  const l = o?.leader;
  const who = !l
    ? null
    : l.current
      ? c.ledBy(l.current.name ?? "Someone")
      : l.canChoose && !l.asBackup
        ? c.youChooseLeader
        : l.decider.name
          ? c.theyChooseLeader(l.decider.name)
          : c.someoneChoosesLeader;
  return (
    <section
      data-testid="idea-opportunity-closing"
      aria-label={c.allLocked}
      className="flex flex-col gap-2 border border-l-4 border-solid border-[#a7f0ba] border-l-[#24a148] bg-white px-[18px] py-4"
    >
      <p className="m-0 text-xs font-semibold text-[#0e6027]">{c.allLocked}</p>
      <p className="m-0 text-[18px] font-medium text-typography-900">
        {c.nowOpportunity} <strong className="font-semibold">{code}</strong>
      </p>
      {who && <p className="m-0 text-sm text-typography-700">{who}</p>}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <Link
          to={hubPath.opportunity(code)}
          className="flex min-h-10 items-center bg-primary-500 px-4 text-sm text-white no-underline hover:bg-primary-600"
        >
          {c.openOpportunity(code)}
        </Link>
        <span className="text-[13px] text-typography-700">{c.rowNowOpens}</span>
      </div>
    </section>
  );
};

/** What happens after the conversation's last turn: the card, a pass running, or why it stopped. */
const Next: React.FC<{ data: HubInterview; opportunityCode?: string | null }> = ({
  data,
  opportunityCode,
}) => {
  const [start, starting] = useStartHubInterviewMutation();
  // A needed section still to lock (an Opportunity has one only when someone added it).
  const toCome = (data.pieces ?? []).filter(p => p.needed === true && p.state !== "locked");
  if (
    data.ideaState === "opportunity" &&
    opportunityCode &&
    !data.current &&
    !data.working &&
    toCome.length === 0
  )
    return <OpportunityClosing code={opportunityCode} />;
  if (data.piece?.state === "locked") {
    const next = toCome.find(p => p.id !== data.piece?.id)?.name;
    return (
      <p className="m-0 bg-[#defbe6] px-4 py-3 text-sm text-[#0e6027]">
        {next ? c.lockedNext(data.piece.name, next) : c.locked(data.piece.name)}
      </p>
    );
  }
  if (data.current) return <QuestionCard ideaId={data.ideaId} card={data.current} />;
  // Every open check of this piece is out with the strategy owner: nothing to start again.
  const waitingOn = (data.conflicts ?? []).find(
    k =>
      k.piece === data.piece?.name &&
      CONFLICT_WAITING.includes(k.status) &&
      k.status !== "not_filed",
  );
  if (!data.working && waitingOn)
    return (
      <p className="m-0 text-sm text-typography-700">
        {c.waitingOnStrategy(waitingOn.strategyOwner ?? c.strategyOwner)}
      </p>
    );
  // The product owner is deciding whether it's worth doing outside the strategy bets.
  const deciding = (data.betDecisions ?? []).find(
    k => k.piece === data.piece?.name && k.status === "open",
  );
  if (!data.working && deciding)
    return (
      <p className="m-0 text-sm text-typography-700">
        {c.waitingOnStrategy(deciding.decider ?? c.productOwner)}
      </p>
    );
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

/** An idea that asks nothing yet (Not started, or no type): say so, and how to begin. */
const NotUnderWay: React.FC<{ data: HubInterview; idea?: HubIdea }> = ({ data, idea }) => {
  const { start, starting } = useStartIdea();
  if (data.waitingFor === "type")
    return <p className="m-0 text-sm text-typography-700">{c.needsType}</p>;
  if (data.ideaState !== "not_started") return null;
  return (
    // The one thing to do on an idea nobody is asking about: a real button, in its own card.
    <div
      data-testid="idea-not-started"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 border border-solid border-border-light border-l-[3px] border-l-primary-500 bg-white px-4 py-3"
    >
      <div className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <p className="m-0 text-sm text-typography-900">{c.notStarted}</p>
        <p className="m-0 text-xs text-typography-700">{c.lookIntoItHint}</p>
      </div>
      <button
        type="button"
        className={`${primaryButton} shrink-0`}
        disabled={starting}
        onClick={() => void start({ id: idea?.id ?? data.ideaId })}
      >
        {c.lookIntoIt}
      </button>
    </div>
  );
};

/**
 * The idea page's interview as one conversation (canvas: Ideas · interview open): the words the
 * owner sent, what was looked up without asking, then each question and its answer in order, the
 * cards out with someone where they were asked, and the one waiting card last. Sent-back cards and
 * checks asked twice keep chunk 07's ways to answer or pass them.
 */
export const IdeaInterview: React.FC<{
  ideaId: string;
  idea?: HubIdea;
  /** Its Opportunity's code, while it is one: the thread ends with a card that links to it. */
  opportunityCode?: string | null;
}> = ({ ideaId, idea, opportunityCode }) => {
  const { data, isLoading } = useInterview(ideaId);
  if (isLoading) return <InlineLoading />;
  // An older ally-be has no interview route (404): the page shows the idea without it.
  if (!data) return null;

  const locked = data.piece?.state === "locked";
  const out = (data.passed ?? []).filter(k => !k.sentBack);
  const back = locked ? [] : (data.passed ?? []).filter(k => k.sentBack);
  const sorted = [
    ...data.history.map(card => ({
      at: card.createdAt,
      piece: card.piece ?? null,
      key: card.id,
      el: <Exchange key={card.id} card={card} />,
    })),
    ...out.map(card => ({
      at: card.createdAt,
      piece: card.piece ?? null,
      key: card.id,
      el: <OutWithSomeone key={card.id} card={card} />,
    })),
    ...(data.conflicts ?? []).map(k => ({
      at: k.createdAt,
      piece: k.piece,
      key: k.id,
      el: <ConflictLine key={k.id} conflict={k} />,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // A divider where the conversation moves to another piece; none while it's all one piece.
  const turns: { key: string; el: React.ReactNode }[] = [];
  let shown: string | null = sorted[0]?.piece ?? null;
  for (const t of sorted) {
    if (t.piece && shown && t.piece !== shown)
      turns.push({ key: `div-${t.key}`, el: <PieceDivider key={`div-${t.key}`} name={t.piece} /> });
    if (t.piece) shown = t.piece;
    turns.push(t);
  }
  const current = data.current?.piece ?? (data.current ? data.piece?.name : null);
  if (current && shown && current !== shown)
    turns.push({ key: "div-current", el: <PieceDivider key="div-current" name={current} /> });
  const underWay = !data.waitingFor;

  return (
    <section
      aria-label={c.conversation}
      data-testid="product-hub-interview"
      className="flex min-w-0 flex-col gap-3"
    >
      {idea && (
        <>
          <div className="self-center text-xs text-typography-700">
            {c.sentIdea(idea.createdAt)}
          </div>
          <div className={ownBubble}>
            <span className="sr-only">{c.you}: </span>
            {idea.words}
          </div>
        </>
      )}
      <Lookups data={data} />
      {turns.map(t => t.el)}
      {back.map(k => (
        <SentBack key={k.id} card={k} />
      ))}
      {underWay ? (
        <>
          <Stuck checks={locked ? [] : (data.stuck ?? [])} />
          <Next data={data} opportunityCode={opportunityCode} />
        </>
      ) : (
        <NotUnderWay data={data} idea={idea} />
      )}
    </section>
  );
};
