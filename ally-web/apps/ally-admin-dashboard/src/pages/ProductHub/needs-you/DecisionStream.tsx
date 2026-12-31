import React, { useEffect, useRef, useState } from "react";

import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";

import { Button, Spinner } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubDecisionAnswer,
  type HubDecisionCard,
  useAnswerHubDecisionCardMutation,
  useGetHubDecisionNextQuery,
  useSkipHubDecisionCardMutation,
} from "@api/productHubDecisionCards";

import {
  AnsweredLine,
  DecisionCard,
  type DecisionDraft,
  type DecisionOption,
  firstDraft,
  useUndoableSend,
} from "../components/DecisionCard";
import { decisionFormatCopy as fc, decisionStreamCopy as c } from "../copy";
import { hubWatch } from "../hubLive";
import { DecidedList } from "./DecidedList";
import {
  answerSummary,
  type FormatState,
  FormatInput,
  formatAnswer,
  formatReady,
  hasOwnInput,
  initialFormat,
} from "./DecisionFormats";
import { useOtherWaitingCount } from "./decisionRows";
import { DecidedContext, DecisionsBar } from "./DecisionsBar";
import { TodayShort } from "./TodayShort";
import { outcomesCopy } from "../roadmap/outcomesCopy";

const sourceName = (s: string) => c.source[s] ?? c.source.other;

const optionsOf = (card: HubDecisionCard): DecisionOption[] =>
  hasOwnInput(card)
    ? []
    : card.options.map(o => ({
        key: o.key,
        label: o.label,
        description: o.consequence ?? null,
        recommended: o.key === card.recommendedKey,
        reason: o.key === card.recommendedKey ? card.recommendedReason : null,
      }));

/** A link: `https://…` opens in a new tab, `/…` stays in the dashboard. */
const SourceLink: React.FC<{ label: string; url: string }> = ({ label, url }) =>
  url.startsWith("/") ? (
    <Link to={url} className="text-typography-900 underline underline-offset-[3px]">
      {label}
    </Link>
  ) : (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="text-typography-900 underline underline-offset-[3px]"
    >
      {label}
    </a>
  );

/** 12-25: a note that looks like a bug: its words, and a button for each answer. */
const BUG_SOURCE = "hub_bug_question";
/** 12-25: "Did this solve the problem?": one of its answers, with a note if they like. */
const OUTCOME_SOURCE = "hub_outcome";
/** 12-30: "Is it live?", once a PRD's code has merged. */
const RELEASE_SOURCE = "hub_release";
/** 12-30: its answer makes a PRD better. */
const PRD_SOURCE = "hub_prd_question";

/** The card that waits on me, as the shared card, with where it stands in the queue. */
const StreamCard: React.FC<{
  card: HubDecisionCard;
  position: number;
  total: number;
  onDecide: (card: HubDecisionCard, answer: HubDecisionAnswer) => void;
}> = ({ card, position, total, onDecide }) => {
  const options = optionsOf(card);
  const [draft, setDraft] = useState<DecisionDraft>(() => firstDraft(options));
  const [format, setFormat] = useState<FormatState>(() => initialFormat(card));
  const [skip, s] = useSkipHubDecisionCardMutation();
  const own = hasOwnInput(card);
  const several = card.format === "pick_several";
  const release = card.source === RELEASE_SOURCE;
  const outcome = card.source === OUTCOME_SOURCE || release;

  const forPrd = card.source === PRD_SOURCE;

  // A new card starts clean, on its recommended option when it has one.
  const lastId = useRef(card.id);
  useEffect(() => {
    if (lastId.current === card.id) return;
    lastId.current = card.id;
    setDraft(firstDraft(optionsOf(card)));
    setFormat(initialFormat(card));
  }, [card]);

  const showBox = card.allowFreeText || own;
  const help =
    several && card.formatConfig?.maxPicks !== undefined
      ? fc.pickSeveralHelp(card.formatConfig.maxPicks)
      : several
        ? fc.pickSeveralHelp()
        : null;

  const next = () =>
    void skip(card.id)
      .unwrap()
      .then(() => toast.success(c.skipped))
      .catch(e => toast.error(hubErrorMessage(e, c.skipFailed)));

  const bar = (
    <DecisionsBar
      position={position}
      total={total}
      onNext={total > 1 ? next : undefined}
      busy={s.isLoading}
    />
  );
  const sources = (label: string) =>
    card.sources.length > 0 && (
      <p className="m-0 text-xs text-typography-700" data-testid="stream-sources">
        {label}:{" "}
        {card.sources.map((src, i) => (
          <React.Fragment key={`${src.url}-${i}`}>
            {i > 0 ? ", " : ""}
            <SourceLink label={src.label} url={src.url} />
          </React.Fragment>
        ))}
      </p>
    );
  const [first, second] = card.options;

  if (card.source === BUG_SOURCE && first && second)
    return (
      <>
        {bar}
        <DecisionCard
          kind="decision"
          kindLabel={c.bugKind}
          compact
          id={`decision-card-${card.id}`}
          testId="product-hub-stream-card"
          question={card.title}
          quote={<span className="whitespace-pre-wrap">{card.context}</span>}
          before={
            <div className="flex flex-col gap-1.5 text-xs text-typography-700">
              {card.resumeError && <p className="m-0">{card.resumeError}</p>}
              {[first, second].map(o => (
                <p key={o.key} className="m-0">
                  <strong className="font-semibold">{o.label}:</strong> {o.consequence}
                </p>
              ))}
              {sources(c.bugNotes)}
              {card.sources.length > 1 && <p className="m-0">{c.bugCovers}</p>}
            </div>
          }
          options={[]}
          box={false}
          busy={s.isLoading}
          primary={{
            label: first.label,
            onConfirm: () => onDecide(card, { optionKey: first.key }),
            ready: () => true,
          }}
          moves={[
            { label: second.label, onSelect: () => onDecide(card, { optionKey: second.key }) },
          ]}
        />
      </>
    );

  return (
    <>
      {bar}
      <DecisionCard
        kind="decision"
        kindLabel={
          release
            ? outcomesCopy.card.merged
            : outcome
              ? outcomesCopy.card.kind
              : forPrd
                ? c.prdKind
                : c.kind(sourceName(card.source))
        }
        compact
        id={`decision-card-${card.id}`}
        testId="product-hub-stream-card"
        context={card.priority === "blocking" ? c.blocking : undefined}
        question={card.title}
        hint={
          outcome || forPrd ? (
            <span className="whitespace-pre-line">
              {[card.resumeError, card.context].filter(Boolean).join("\n")}
            </span>
          ) : (
            [card.resumeError ? c.answerNotUsed : "", card.context].filter(Boolean).join("\n\n") ||
            undefined
          )
        }
        before={
          <div className="flex flex-col gap-2.5">
            {sources(outcome ? outcomesCopy.card.about : forPrd ? c.prdAbout : c.sources)}
            {help && <p className="m-0 text-xs text-typography-700">{help}</p>}
            {own && <FormatInput card={card} state={format} onChange={setFormat} />}
          </div>
        }
        options={options}
        multi={several}
        draft={draft}
        onDraft={setDraft}
        box={showBox ? (own || outcome ? c.note : c.box) : false}
        boxMultiline={own}
        busy={s.isLoading}
        primary={{
          label: forPrd ? c.prdAnswer : c.confirm,
          onConfirm: d => onDecide(card, formatAnswer(card, format, d)),
          ready: d => (outcome ? d.picked.length > 0 : formatReady(card, format, d)),
        }}
        moves={[
          card.allowNotSure && {
            label: fc.notSure,
            onSelect: () => onDecide(card, { notSure: true, text: draft.own.trim() || undefined }),
          },
        ]}
      />
    </>
  );
};

const DECIDED_PARAM = "decided";

interface Held {
  title: string;
  summary: string;
}

/**
 * Decisions' one-card view: the card an agent needs a decision on, one at a time, with "Card 1 of
 * N" and the card's own format. Deciding folds the card to "Decided: … · Undo" and shows the next one;
 * the answer is sent when the Undo moment ends (or when I leave), so an agent that acts once is
 * never told early. `whenEmpty` is what shows when no card waits. "Decided" puts what I decided in
 * place of the card (`DecidedList`).
 */
export const DecisionStream: React.FC<{ whenEmpty: React.ReactNode }> = ({ whenEmpty }) => {
  // Cards decided this visit: waiting out their Undo, or sent. The server leaves them out of "next".
  const [held, setHeld] = useState<Record<string, Held>>({});
  const [sent, setSent] = useState<string[]>([]);
  const exclude = [...Object.keys(held), ...sent].slice(-20);
  const { data, isLoading, isError, refetch } = useGetHubDecisionNextQuery(
    { exclude },
    hubWatch(true, 60_000),
  );
  const [answer] = useAnswerHubDecisionCardMutation();
  const { schedule, undo } = useUndoableSend();
  // "Card 1 of N" counts everything that waits on me, not only the cards agents posted.
  const others = useOtherWaitingCount();
  // The Decided list has its own address, so the browser's Back leaves it too.
  const [params, setParams] = useSearchParams();
  const decided = params.get(DECIDED_PARAM) === "1";
  const showDecided = (on: boolean) =>
    setParams(p => {
      const next = new URLSearchParams(p);
      if (on) next.set(DECIDED_PARAM, "1");
      else next.delete(DECIDED_PARAM);
      return next;
    });

  const unhold = (id: string) =>
    setHeld(h => {
      const n = { ...h };
      delete n[id];
      return n;
    });

  const decide = (card: HubDecisionCard, a: HubDecisionAnswer) => {
    setHeld(h => ({ ...h, [card.id]: { title: card.title, summary: answerSummary(card, a) } }));
    schedule(card.id, async () => {
      try {
        await answer({ id: card.id, ...a }).unwrap();
        setSent(s => [...s, card.id]);
        unhold(card.id);
      } catch (e) {
        unhold(card.id);
        toast.error(hubErrorMessage(e, c.failed));
      }
    });
  };

  if (isLoading)
    return (
      <div className="p-6 text-sm text-typography-700">
        <Spinner label={c.loading} showLabel />
      </div>
    );
  if (isError || !data)
    return (
      <div className="flex flex-wrap items-center gap-3 p-6 text-sm">
        <span className="text-typography-900">{c.loadFailed}</span>
        <Button variant="ghost" size="sm" onClick={() => refetch()}>
          {c.retry}
        </Button>
      </div>
    );

  const lines = Object.entries(held).map(([id, h]) => (
    <AnsweredLine
      key={id}
      text={h.summary}
      title={h.title}
      label={c.decided}
      onUndo={() => {
        undo(id);
        unhold(id);
      }}
    />
  ));
  const reopened = (id: string) => setSent(s => s.filter(x => x !== id));

  const body = !data.card ? (
    <div
      data-testid="product-hub-stream-empty"
      className="flex min-h-full flex-col bg-background-secondary"
    >
      {lines.length > 0 && <div className="flex flex-col gap-2 px-4 pt-4 md:px-6">{lines}</div>}
      {whenEmpty}
    </div>
  ) : (
    <div
      data-testid="product-hub-stream"
      className="mx-auto flex min-h-full w-full max-w-[1240px] flex-col gap-3.5 px-4 pb-6 pt-4 md:px-6 md:pt-5"
    >
      {lines}
      <StreamCard
        key={data.card.id}
        card={data.card}
        position={data.position}
        total={data.total + others}
        onDecide={decide}
      />
      <TodayShort only="questions" />
    </div>
  );

  return (
    <DecidedContext.Provider value={() => showDecided(true)}>
      {/* Kept as it is under the Decided list, so Back returns to the same card. */}
      <div hidden={decided} className={decided ? "" : "contents"}>
        {body}
      </div>
      {decided && (
        <DecidedList
          waiting={(data.card ? data.total : 0) + others}
          onBack={() => showDecided(false)}
          onReopened={reopened}
        />
      )}
    </DecidedContext.Provider>
  );
};
