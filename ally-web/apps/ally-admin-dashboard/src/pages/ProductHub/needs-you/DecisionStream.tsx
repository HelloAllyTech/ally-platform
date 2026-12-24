import React, { useEffect, useRef, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubDecisionAnswer,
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
  useUndoableSend,
} from "../components/DecisionCard";
import { decisionFormatCopy as fc, decisionStreamCopy as c } from "../copy";
import { Button } from "../HubButton";
import { hubWatch } from "../hubLive";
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
import { InlineLoading } from "../HubControls";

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

  return (
    <DecisionCard
      kind="decision"
      kindLabel={c.kind(sourceName(card.source))}
      compact
      id={`decision-card-${card.id}`}
      testId="product-hub-stream-card"
      context={
        <>
          {c.position(position, total)}
          {card.priority === "blocking" ? ` · ${c.blocking}` : ""}
        </>
      }
      question={card.title}
      hint={
        [card.resumeError ? c.answerNotUsed : "", card.context].filter(Boolean).join("\n\n") ||
        undefined
      }
      before={
        <div className="flex flex-col gap-2.5">
          <p className="m-0 text-xs text-typography-700" data-testid="stream-sources">
            {c.sources}:{" "}
            {card.sources.map((src, i) => (
              <React.Fragment key={`${src.url}-${i}`}>
                {i > 0 ? ", " : ""}
                <SourceLink label={src.label} url={src.url} />
              </React.Fragment>
            ))}
          </p>
          {help && <p className="m-0 text-xs text-typography-700">{help}</p>}
          {own && <FormatInput card={card} state={format} onChange={setFormat} />}
        </div>
      }
      options={options}
      multi={several}
      draft={draft}
      onDraft={setDraft}
      box={showBox ? (own ? c.note : c.box) : false}
      boxMultiline={own}
      busy={s.isLoading}
      primary={{
        label: c.confirm,
        onConfirm: d => onDecide(card, formatAnswer(card, format, d)),
        ready: d => formatReady(card, format, d),
      }}
      moves={[
        card.allowNotSure && {
          label: fc.notSure,
          onSelect: () => onDecide(card, { notSure: true, text: draft.own.trim() || undefined }),
        },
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

/** What I decided lately, each with Reopen when its agent can take it back. */
const History: React.FC<{ onReopened: (id: string) => void }> = ({ onReopened }) => {
  const [open, setOpen] = useState(false);
  const { data } = useGetHubDecisionHistoryQuery(undefined, { skip: !open });
  const [reopen] = useReopenHubDecisionCardMutation();
  return (
    <section data-testid="stream-history" className="flex flex-col gap-2">
      <div className="self-start">
        <Button kind="ghost" size="sm" onClick={() => setOpen(o => !o)}>
          {open ? c.historyHide : c.historyTitle}
        </Button>
      </div>
      {open &&
        (data?.length ? (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {data.map(h => (
              <li key={h.id} className="flex items-baseline gap-2.5 text-sm">
                <span className="min-w-0 flex-1 break-words text-typography-900">
                  {h.title} · {answerSummary(h, h.answer)}
                </span>
                {h.canReopen ? (
                  <Button
                    kind="ghost"
                    size="sm"
                    onClick={() =>
                      void reopen(h.id)
                        .unwrap()
                        .then(() => {
                          onReopened(h.id);
                          toast.success(c.reopened);
                        })
                        .catch(e => toast.error(hubErrorMessage(e, c.undoFailed)))
                    }
                  >
                    {c.reopen}
                  </Button>
                ) : (
                  <span className="text-xs text-typography-700">{fc.reopenGone}</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-typography-700">{c.historyEmpty}</p>
        ))}
    </section>
  );
};

interface Held {
  title: string;
  summary: string;
}

/**
 * Decisions' one-card view: the card an agent needs a decision on, one at a time, with "Card 1 of
 * N" and the card's own format. Deciding folds the card to "Decided: … · Undo" and shows the next one;
 * the answer is sent when the Undo moment ends (or when I leave), so an agent that acts once is
 * never told early. `whenEmpty` is what shows when no card waits.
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
      <div role="status" className="flex items-center gap-2 p-6 text-sm text-typography-700">
        <InlineLoading />
        <span>{c.loading}</span>
      </div>
    );
  if (isError || !data)
    return (
      <div className="flex flex-wrap items-center gap-3 p-6 text-sm">
        <span className="text-typography-900">{c.loadFailed}</span>
        <Button kind="ghost" size="sm" onClick={() => refetch()}>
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

  if (!data.card)
    return (
      <div
        data-testid="product-hub-stream-empty"
        className="flex min-h-full flex-col bg-background-secondary"
      >
        {lines.length > 0 && <div className="flex flex-col gap-2 px-4 pt-4 md:px-6">{lines}</div>}
        {whenEmpty}
        <div className="px-4 pb-6 md:px-6">
          <History onReopened={reopened} />
        </div>
      </div>
    );

  return (
    <div
      data-testid="product-hub-stream"
      className="flex min-h-full flex-col gap-3.5 px-4 pb-6 pt-4 md:px-6 md:pt-5"
    >
      {lines}
      <StreamCard
        key={data.card.id}
        card={data.card}
        position={data.position}
        total={data.total + others}
        onDecide={decide}
      />
      <History onReopened={reopened} />
    </div>
  );
};
