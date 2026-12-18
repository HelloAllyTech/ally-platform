import React, { useEffect, useRef, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubDecisionCard,
  useAnswerHubDecisionCardMutation,
  useGetHubDecisionHistoryQuery,
  useGetHubDecisionNextQuery,
  useReopenHubDecisionCardMutation,
  useSkipHubDecisionCardMutation,
} from "@api/productHubDecisionCards";

import {
  AnsweredLine,
  DecisionCard,
  type DecisionDraft,
  type DecisionOption,
  firstDraft,
  UNDO_MS,
} from "../components/DecisionCard";
import { decisionStreamCopy as c } from "../copy";
import { hubWatch } from "../hubLive";
import { linkButton } from "./PassPanels";

const sourceName = (s: string) => c.source[s] ?? c.source.other;

const optionsOf = (card: HubDecisionCard): DecisionOption[] =>
  card.options.map(o => ({
    key: o.key,
    label: o.label,
    description: o.consequence,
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

/** The card that waits on me, as the shared card, with where it stands in the queue. */
const StreamCard: React.FC<{
  card: HubDecisionCard;
  position: number;
  total: number;
  onDecided: (card: HubDecisionCard, summary: string) => void;
}> = ({ card, position, total, onDecided }) => {
  const options = optionsOf(card);
  const [draft, setDraft] = useState<DecisionDraft>(() => firstDraft(options));
  const [answer, a] = useAnswerHubDecisionCardMutation();
  const [skip, s] = useSkipHubDecisionCardMutation();

  // A new card starts on its recommended option.
  const lastId = useRef(card.id);
  useEffect(() => {
    if (lastId.current === card.id) return;
    lastId.current = card.id;
    setDraft(firstDraft(optionsOf(card)));
  }, [card]);

  const decide = (d: DecisionDraft) => {
    const optionKey = d.picked[0];
    const text = d.own.trim() || undefined;
    const summary = [options.find(o => o.key === optionKey)?.label, text]
      .filter(Boolean)
      .join(" · ");
    void answer({ id: card.id, optionKey, text })
      .unwrap()
      .then(() => onDecided(card, summary))
      .catch(e => toast.error(hubErrorMessage(e, c.failed)));
  };

  return (
    <DecisionCard
      kind="decision"
      compact
      id={`decision-card-${card.id}`}
      testId="product-hub-stream-card"
      context={
        <>
          {c.position(position, total, sourceName(card.source))}
          {card.priority === "blocking" ? ` · ${c.blocking}` : ""}
        </>
      }
      question={card.title}
      hint={card.context || undefined}
      before={
        <p className="m-0 text-xs text-typography-700" data-testid="stream-sources">
          {c.sources}:{" "}
          {card.sources.map((src, i) => (
            <React.Fragment key={`${src.url}-${i}`}>
              {i > 0 ? ", " : ""}
              <SourceLink label={src.label} url={src.url} />
            </React.Fragment>
          ))}
        </p>
      }
      options={options}
      draft={draft}
      onDraft={setDraft}
      box={card.allowFreeText ? c.box : false}
      busy={a.isLoading || s.isLoading}
      primary={{
        label: c.confirm,
        onConfirm: decide,
        ready: d => d.picked.length > 0 || (card.allowFreeText && d.own.trim().length > 0),
      }}
      moves={[
        {
          label: c.skip,
          onSelect: () =>
            void skip(card.id)
              .unwrap()
              .then(() => toast.success(c.skipped))
              .catch(e => toast.error(hubErrorMessage(e, c.skipFailed))),
        },
      ]}
    />
  );
};

/** What I decided lately, each with Reopen. */
const History: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { data } = useGetHubDecisionHistoryQuery(undefined, { skip: !open });
  const [reopen] = useReopenHubDecisionCardMutation();
  return (
    <section data-testid="stream-history" className="flex flex-col gap-2">
      <button type="button" className={`${linkButton} self-start`} onClick={() => setOpen(o => !o)}>
        {open ? c.historyHide : c.historyTitle}
      </button>
      {open &&
        (data?.length ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {data.map(h => (
              <li key={h.id} className="flex items-baseline gap-2.5 text-sm">
                <span className="min-w-0 flex-1 break-words text-typography-900">
                  {h.title} ·{" "}
                  {h.options.find(o => o.key === h.answer?.optionKey)?.label ?? h.answer?.text}
                </span>
                <button
                  type="button"
                  className={linkButton}
                  onClick={() =>
                    void reopen(h.id)
                      .unwrap()
                      .then(() => toast.success(c.reopened))
                      .catch(e => toast.error(hubErrorMessage(e, c.undoFailed)))
                  }
                >
                  {c.reopen}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-typography-700">{c.historyEmpty}</p>
        ))}
    </section>
  );
};

/**
 * Decisions' one-card view: the card an agent needs a decision on, one at a time, with "Card 1 of
 * N", the recommendation picked, Decide and Later. Deciding sends at once; Undo (for a moment)
 * reopens the card. `whenEmpty` is what shows when no card waits.
 */
export const DecisionStream: React.FC<{ whenEmpty: React.ReactNode }> = ({ whenEmpty }) => {
  const { data, isLoading, isError, refetch } = useGetHubDecisionNextQuery(
    undefined,
    hubWatch(true, 60_000),
  );
  const [reopen] = useReopenHubDecisionCardMutation();
  const [done, setDone] = useState<{ id: string; summary: string; title: string } | null>(null);

  // The Undo line lasts a moment, then goes.
  useEffect(() => {
    if (!done) return undefined;
    const t = window.setTimeout(() => setDone(null), UNDO_MS);
    return () => window.clearTimeout(t);
  }, [done]);

  if (isLoading)
    return (
      <div role="status" className="flex items-center gap-2 p-6 text-sm text-typography-700">
        <InlineLoading />
        <span>{c.loading}</span>
      </div>
    );
  if (isError || !data)
    return (
      <div className="flex flex-wrap items-center gap-3 p-6 text-sm">
        <span className="text-typography-900">{c.loadFailed}</span>
        <button type="button" className={linkButton} onClick={() => refetch()}>
          {c.retry}
        </button>
      </div>
    );

  const undo = done && (
    <AnsweredLine
      text={done.summary}
      title={done.title}
      label={c.decided}
      onUndo={() =>
        void reopen(done.id)
          .unwrap()
          .then(() => {
            setDone(null);
            toast.success(c.reopened);
          })
          .catch(e => toast.error(hubErrorMessage(e, c.undoFailed)))
      }
    />
  );

  if (!data.card)
    return (
      <div data-testid="product-hub-stream-empty" className="flex flex-col">
        {undo && <div className="px-4 pt-4 md:px-6">{undo}</div>}
        {whenEmpty}
        <div className="px-4 pb-6 md:px-6">
          <History />
        </div>
      </div>
    );

  return (
    <div
      data-testid="product-hub-stream"
      className="flex flex-col gap-3.5 px-4 pb-6 pt-4 md:px-6 md:pt-5"
    >
      {undo}
      <StreamCard
        key={data.card.id}
        card={data.card}
        position={data.position}
        total={data.total}
        onDecided={(card, summary) => setDone({ id: card.id, summary, title: card.title })}
      />
      <History />
    </div>
  );
};
