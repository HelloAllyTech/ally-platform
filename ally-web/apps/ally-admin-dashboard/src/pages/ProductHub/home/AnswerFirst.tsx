import React, { useEffect, useMemo, useRef, useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubAnswerVia,
  type HubCheckRow,
  type HubChecksRail,
  type HubInterview,
  type HubInterviewMetrics,
  type HubQuestionCard,
  useAnswerHubQuestionMutation,
  useAnswerHubRoundMutation,
  useNotQuiteHubCheckMutation,
  useNotSureHubQuestionMutation,
  useSkipHubQuestionMutation,
} from "@api/productHubInterview";

import {
  Chips,
  DecisionCard,
  type DecisionDraft,
  type DecisionOption,
  firstDraft as firstPicks,
} from "../components/DecisionCard";
import { answerFirstCopy as a, decisionCardCopy as dc } from "../copy";
import { Button } from "../HubButton";
import { ResearchLines, sourcesLookedAt } from "./ResearchLive";
import { PassPanel } from "../needs-you/PassPanels";

export { SourceChip } from "../components/DecisionCard";

/**
 * Chunk 10q, answer first: the interview proposes, the owner taps (boards: Answer first · Home,
 * Options, Confirm, Remaining, Phone). Every card is the shared decision card (board A): answers
 * to pick with the best guess already picked and marked Recommended, its reason and sources beside
 * it; a likely finding is the same card with the finding picked and the alternatives listed; free
 * text only when nothing can be proposed. Research it worked out is shown first, each line with
 * its sources and "Not quite" [BL-0052: look it up instead of asking].
 */

/** "8 of 12 settled · 1 to confirm · 3 need you". */
export const CountLine: React.FC<{ rail: HubChecksRail; className?: string }> = ({
  rail,
  className = "text-sm text-gray-700",
}) => (
  <span className={className} data-testid="checks-count">
    <strong className="font-semibold text-success-400">
      {a.settled(rail.settled, rail.total)}
    </strong>
    {rail.toConfirm > 0 && <> · {a.toConfirm(rail.toConfirm)}</>}
    {rail.needYou > 0 && (
      <>
        {" "}
        · <strong className="font-semibold text-primary-500">{a.needYou(rail.needYou)}</strong>
      </>
    )}
  </span>
);

// ---------------------------------------------------------------------------------------------
// What was looked up, and what it worked out
// ---------------------------------------------------------------------------------------------

/**
 * What the first pass read, as one line (board F §3, Proposed): "Looked at N sources · See".
 * See opens the sources (the owner's words first) and the steps it took.
 */
export const ResearchStrip: React.FC<{
  data: HubInterview;
  /** Only a run's steps (the idea page, where findings already show as their own lines). */
  stepsOnly?: boolean;
}> = ({ data, stepsOnly = false }) => {
  const [open, setOpen] = useState(false);
  const labels = useMemo(
    () => [...new Set(data.research.map(r => r.sourceLabel).filter(Boolean))],
    [data.research],
  );
  // Board I: a finished run's steps are the trail: the live box folds into this line.
  const steps = data.researchSteps;
  const trail = !data.working && steps && !steps.running && steps.lines.length ? steps.lines : null;
  if (data.working && steps) return null;
  if (!trail && (stepsOnly || !data.research.length)) return null;
  const sources = [a.readWords, ...labels];
  const count = trail ? sourcesLookedAt(trail) : sources.length;
  return (
    <div
      data-testid="research-strip"
      className="flex flex-col gap-2 border-0 border-t border-solid border-border-light bg-background-secondary px-4 py-2"
    >
      <div className="flex items-baseline gap-2 text-sm text-gray-700">
        <span aria-hidden="true" className="text-success-400">
          ✓
        </span>
        <span data-testid="research-count">{dc.research.lookedAt(count)}</span>
        <span aria-hidden="true">·</span>
        <Button kind="ghost" size="sm" aria-expanded={open} onClick={() => setOpen(v => !v)}>
          {open ? dc.research.hide : dc.research.see}
        </Button>
      </div>
      {open && trail && <ResearchLines lines={trail} />}
      {open && !trail && (
        <>
          <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-gray-700">
            {sources.map(l => (
              <span key={l} className="whitespace-nowrap">
                <span aria-hidden="true" className="text-success-400">
                  ✓
                </span>{" "}
                {l}
              </span>
            ))}
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-typography-900">
            {data.research.map((r, i) => (
              <li key={i}>
                {r.text} <span className="text-xs text-typography-700">· {r.sourceLabel}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

const KEEP = "keep";
const AGAIN = "again";

/**
 * "Not quite" on a worked-out line opens the shared card in confirm form (board A): the settled
 * sentence picked, "ask me again" beside it, and a box to say what's wrong. Sending it back
 * reopens the check; words in the box answer the question that check comes back as.
 */
const NotQuiteCard: React.FC<{ ideaId: string; row: HubCheckRow; onClose: () => void }> = ({
  ideaId,
  row,
  onClose,
}) => {
  const [notQuite, sending] = useNotQuiteHubCheckMutation();
  const [answer, answering] = useAnswerHubQuestionMutation();
  // "Not quite" was the click, so asking again is what's picked; the box says what's wrong.
  const [draft, setDraft] = useState<DecisionDraft>({ picked: [AGAIN], own: "" });
  const options: DecisionOption[] = [
    {
      key: KEEP,
      label: row.quote ? `${sentence(row.label)} ${row.quote}` : sentence(row.label),
      description: dc.notQuite.keepWhat,
      sources: row.chips,
    },
    { key: AGAIN, label: dc.notQuite.askAgain, description: dc.notQuite.askAgainWhat },
  ];
  const send = async (d: DecisionDraft) => {
    const words = d.own.trim();
    if (d.picked[0] === KEEP && !words) {
      onClose();
      return;
    }
    try {
      const view = await notQuite({ ideaId, ideaPieceId: row.pieceId, criterionKey: row.key })
        .unwrap()
        .catch(e => {
          toast.error(hubErrorMessage(e, a.notQuiteFailed));
          return null;
        });
      if (!view) return;
      // What's wrong, in the owner's words, answers the check's new question when one is asked.
      const next = words
        ? [...(view.batch ?? []), ...(view.current ? [view.current] : [])].find(q =>
            q.checks.some(k => k.key === row.key),
          )
        : undefined;
      if (next) await answer({ ideaId, questionId: next.id, answer: words, via: "own_words" });
      toast.success(a.sentBack);
      onClose();
    } catch (e) {
      toast.error(hubErrorMessage(e, a.failed));
    }
  };
  return (
    <DecisionCard
      kind="confirm"
      compact
      testId="not-quite-card"
      className="mb-2 mt-1"
      context={dc.notQuite.context(row.piece)}
      question={dc.notQuite.question}
      hint={dc.notQuite.hint}
      options={options}
      draft={draft}
      onDraft={setDraft}
      box={dc.notQuite.box}
      busy={sending.isLoading || answering.isLoading}
      primary={{
        label: dc.confirm,
        ready: d => d.picked.length > 0 || !!d.own.trim(),
        onConfirm: d => void send(d),
      }}
      moves={[{ label: dc.skip, onSelect: onClose }]}
    />
  );
};

/** One worked-out check: ✓ label, the words it rests on, its sources, Not quite. */
export const WorkedRow: React.FC<{ ideaId: string; row: HubCheckRow }> = ({ ideaId, row }) => {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-col border-0 border-t border-solid border-border-light">
      <div className="flex items-start gap-2.5 py-[7px]">
        <span aria-hidden="true" className="w-3.5 shrink-0 font-semibold text-success-400">
          ✓
        </span>
        <span className="min-w-0 flex-1 text-sm leading-[1.45] text-typography-900">
          <strong className="font-semibold">{sentence(row.label)}</strong>
          {row.also ? <span className="text-typography-700"> ({row.also})</span> : null}
          {row.quote ? ` ${row.quote}` : ""} <Chips chips={row.chips} />
        </span>
        {row.canReopen && (
          <Button
            kind="ghost"
            size="sm"
            className="shrink-0 whitespace-nowrap"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
          >
            {a.notQuite}
          </Button>
        )}
      </div>
      {open && <NotQuiteCard ideaId={ideaId} row={row} onClose={() => setOpen(false)} />}
    </li>
  );
};

const sentence = (label: string) => {
  const s = label.charAt(0).toUpperCase() + label.slice(1);
  return /[.?!]$/.test(s) ? s : `${s}.`;
};

/** "Here's what I worked out": every settled check, so the owner reads before being asked. */
export const WorkedOut: React.FC<{ ideaId: string; rail: HubChecksRail }> = ({ ideaId, rail }) => {
  const settled = rail.rows.filter(r => r.status === "settled");
  // Phone (board: Phone): the rail is hidden, so "See ›" opens it here.
  const [seeAll, setSeeAll] = useState(false);
  if (!rail.total) return null;
  return (
    <div data-testid="worked-out" className="flex flex-col gap-1.5 px-4 pb-2.5 pt-3.5">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-base font-semibold text-typography-900">{a.workedOut}</span>
        <CountLine rail={rail} />
        <Button kind="ghost" size="sm" aria-expanded={seeAll} onClick={() => setSeeAll(v => !v)}>
          {seeAll ? a.seeLess : a.seeChecks}
        </Button>
        <span className="flex-1" />
        {settled.some(r => r.canReopen) && (
          <span className="text-xs text-typography-700">{a.notQuiteHint}</span>
        )}
      </div>
      {seeAll && <ChecksRail rail={rail} className="w-full md:hidden" />}
      {settled.length > 0 && (
        <ul className="m-0 list-none p-0">
          {settled.map(r => (
            <WorkedRow key={`${r.pieceId}:${r.key}`} ideaId={ideaId} row={r} />
          ))}
        </ul>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------------------------
// The checks rail
// ---------------------------------------------------------------------------------------------

const RAIL_ICON: Record<HubCheckRow["status"], React.ReactNode> = {
  settled: <span className="text-success-400">✓</span>,
  needs_you: <span className="text-primary-500">●</span>,
  confirm: <span className="text-warning-500">◐</span>,
  partly: <span className="text-warning-500">◐</span>,
  open: <span className="text-neutral-400">○</span>,
};

/** "Checks · N of M settled", each check once, grouped by the piece that needs it. */
export const ChecksRail: React.FC<{ rail: HubChecksRail; className?: string }> = ({
  rail,
  className = "",
}) => {
  const pieces = [...new Set(rail.rows.map(r => r.piece))];
  return (
    <aside
      aria-label={a.checks}
      data-testid="checks-rail"
      className={`self-start border border-solid border-border-light bg-white px-[18px] py-3.5 ${className}`}
    >
      <div className="text-base font-semibold text-typography-900">
        {a.checks} · {a.settled(rail.settled, rail.total)}
      </div>
      <div className="mb-1 mt-0.5 text-sm text-typography-700">{a.askedOnce}</div>
      {pieces.map(piece => (
        <React.Fragment key={piece}>
          <div className="mb-0.5 mt-2.5 text-xs font-semibold text-typography-700">{piece}</div>
          {rail.rows
            .filter(r => r.piece === piece)
            .map(r => (
              <div
                key={`${r.pieceId}:${r.key}`}
                className="flex gap-2 py-[3px] text-sm leading-[1.4] text-typography-900"
              >
                <span aria-hidden="true" className="w-3.5 shrink-0">
                  {RAIL_ICON[r.status]}
                </span>
                <span>
                  {sentence(r.label).replace(/\.$/, "")}
                  {r.also ? ` · ${r.also}` : ""}
                  {r.status === "needs_you" || r.status === "confirm" ? (
                    <>
                      {" "}
                      · <em>{r.status === "needs_you" ? a.needsYouRow : a.confirmRow}</em>
                    </>
                  ) : r.status === "partly" ? (
                    <>
                      {" "}
                      · <em>{a.partlyRow}</em>
                    </>
                  ) : null}
                </span>
              </div>
            ))}
        </React.Fragment>
      ))}
    </aside>
  );
};

// ---------------------------------------------------------------------------------------------
// The cards
// ---------------------------------------------------------------------------------------------

/** The owner's answer to one card, as it stands on screen. */
export type CardDraft = DecisionDraft;

export const isConfirm = (card: HubQuestionCard) => card.format === "confirm";

/** The confirm card's finding, as its picked option. */
const FOUND = "\u0000found";

/**
 * A card's answers as the shared card's options. A confirm is the same card (board A): the
 * finding picked and Recommended with its sources, then up to three alternatives.
 */
export const cardOptions = (card: HubQuestionCard): DecisionOption[] => {
  const alt = (card.options ?? []).map(o => ({
    key: o.label,
    label: o.label,
    description: o.description ?? o.consequence ?? null,
    recommended: isConfirm(card) ? false : !!o.recommended,
    reason: o.reason ?? null,
    sources: o.sources,
  }));
  if (!isConfirm(card)) return alt;
  // A confirm always starts on its answer (prod 12-11): with no finding of its own (a check asked
  // again), the recommended alternative, else the first, is the answer picked.
  if (!card.researchNote) {
    const rec = Math.max(
      0,
      (card.options ?? []).findIndex(o => o.recommended),
    );
    return alt.map((o, i) => ({ ...o, recommended: i === rec }));
  }
  return [
    {
      key: FOUND,
      label: card.researchNote,
      recommended: true,
      sources: card.sources,
    },
    ...alt.filter(o => o.label !== card.researchNote).slice(0, 3),
  ];
};

/** A source that is the person's own words, not something the Hub found or worked out. */
const OWN_WORDS = (chip: string) => chip === "Your idea" || chip.startsWith("Your words");

/**
 * What a card starts with. 12-23 (owner): an answer is picked for the person only when it rests on
 * their own words alone. Anything the Hub found or guessed is still Recommended, but they pick it,
 * so one tap on Confirm never settles something nobody said.
 */
export const firstDraft = (card: HubQuestionCard): CardDraft =>
  firstPicks(
    cardOptions(card).map(o => ({
      ...o,
      recommended: !!o.recommended && !!o.sources?.length && o.sources.every(OWN_WORDS),
    })),
    !!card.multi && !isConfirm(card),
  );

/**
 * What one card sends, and how it was given: a confirm as proposed, the picked options (one tap),
 * own words, or both (mixed). On a confirm the box is the correction, so it replaces the pick.
 * Null: nothing to send yet.
 */
export const answerOf = (
  card: HubQuestionCard,
  d: Pick<CardDraft, "picked" | "own">,
): { answer: string; via: HubAnswerVia } | null => {
  const own = d.own.trim();
  if (isConfirm(card)) {
    if (own) return { answer: own, via: "own_words" };
    if (d.picked[0] === FOUND && card.researchNote)
      return { answer: card.researchNote, via: "confirm" };
    return d.picked[0] ? { answer: d.picked[0], via: "option" } : null;
  }
  const picked = d.picked.filter(k => k !== FOUND);
  if (picked.length && own) return { answer: [...picked, own].join("; "), via: "mixed" };
  if (picked.length) return { answer: picked.join("; "), via: "option" };
  return own ? { answer: own, via: "own_words" } : null;
};

const settlesLine = (card: HubQuestionCard) =>
  card.checks.map(k => sentence(k.label).replace(/\.$/, "")).join(", ");

/** The hint under the question: how to pick, what a confirm means, or why it can't propose. */
const cardHint = (card: HubQuestionCard): React.ReactNode => {
  if (isConfirm(card)) return dc.confirmHint;
  if (!card.options.length)
    return card.noOptionsReason ? (
      <span data-testid="no-options-reason">
        {dc.freeText} · {card.noOptionsReason}
      </span>
    ) : null;
  const picked = firstDraft(card).picked.length > 0;
  if (card.multi) return picked ? a.pickAll : a.pickAllNone;
  return picked ? a.pickOne : a.pickOneNone;
};

/** The primary button's words: Confirm on a confirm, Send for own words, else the count. */
const primaryLabel = (card: HubQuestionCard) => (d: CardDraft) => {
  if (isConfirm(card)) return dc.confirm;
  if (!card.options.length) return dc.confirm;
  return dc.confirmN(Math.max(d.picked.length + (d.own.trim() ? 1 : 0), 1));
};

/** Pass to… · Not sure · Skip, for one card (kept from chunks 06–07). Not sure sends the box. */
const useCardMoves = (ideaId: string, card: HubQuestionCard, onPass: () => void) => {
  const [notSure, ns] = useNotSureHubQuestionMutation();
  const [skip, sk] = useSkipHubQuestionMutation();
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, a.failed));
  const off = ns.isLoading || sk.isLoading;
  return (own: string) => [
    { label: dc.passTo, tone: "link" as const, onSelect: onPass, disabled: off },
    {
      label: dc.notSure,
      disabled: off,
      onSelect: () =>
        void notSure({ ideaId, questionId: card.id, note: own.trim() || undefined })
          .unwrap()
          .catch(fail),
    },
    {
      label: dc.skip,
      disabled: off,
      onSelect: () => void skip({ ideaId, questionId: card.id }).unwrap().catch(fail),
    },
  ];
};

/**
 * What research found after the card was asked (12-23): offered beside the answer, never put in it.
 * Adding it goes after whatever the person has written.
 */
export const FoundSince: React.FC<{
  found: NonNullable<HubQuestionCard["found"]>;
  own: string;
  onOwn: (own: string) => void;
}> = ({ found, own, onOwn }) => {
  const added = own.includes(found.text);
  return (
    <div
      role="status"
      data-testid="found-since"
      className="flex flex-col items-start gap-1 border border-solid border-border-light bg-background-secondary px-3 py-2 text-sm text-typography-900"
    >
      <span className="text-xs text-typography-700">{a.foundSince}</span>
      <span className="max-w-full break-words">{found.text}</span>
      <span className="max-w-full break-words text-xs text-typography-700">
        {found.sourceLabel}
      </span>
      {!added && (
        <Button
          kind="ghost"
          size="sm"
          onClick={() => onOwn([own.trim(), found.text].filter(Boolean).join(" "))}
        >
          {a.useFound}
        </Button>
      )}
    </div>
  );
};

/** One card of a round as the shared card (board A). */
const RoundCard: React.FC<{
  ideaId: string;
  card: HubQuestionCard;
  context: string;
  draft: CardDraft;
  onDraft: (d: CardDraft) => void;
  busy?: boolean;
  onSend?: (d: CardDraft) => void;
  trailing?: React.ReactNode;
}> = ({ ideaId, card, context, draft, onDraft, busy, onSend, trailing }) => {
  const [passing, setPassing] = useState(false);
  useEffect(() => setPassing(false), [card.id]);
  const moves = useCardMoves(ideaId, card, () => setPassing(true));
  const confirm = isConfirm(card);
  const options = cardOptions(card);
  return (
    <DecisionCard
      key={card.id}
      kind={confirm ? "confirm" : "question"}
      testId={confirm ? "confirm-card" : "question-card"}
      context={context}
      question={card.text}
      hint={cardHint(card)}
      options={options}
      multi={!!card.multi && !confirm}
      draft={draft}
      onDraft={onDraft}
      box={options.length ? (confirm ? dc.correctIt : dc.somethingElse) : dc.freePlaceholder}
      boxMultiline={!options.length}
      busy={busy}
      after={
        <>
          {card.found && (
            <FoundSince
              found={card.found}
              own={draft.own}
              onOwn={own => onDraft({ ...draft, own })}
            />
          )}
          {passing && <PassPanel questionId={card.id} onCancel={() => setPassing(false)} />}
        </>
      }
      primary={
        onSend
          ? {
              label: primaryLabel(card),
              ready: d => !!answerOf(card, d),
              onConfirm: onSend,
            }
          : undefined
      }
      moves={moves(draft.own)}
      trailing={trailing}
    />
  );
};

/**
 * Questions seen in this round (confirm cards are counted apart, as "1 to confirm"), so
 * "Question 2 of 3" holds while answered cards leave the batch.
 */
const useRoundSize = (batch: HubQuestionCard[]) => {
  const seen = useRef<string[]>([]);
  const ids = batch.filter(b => !isConfirm(b)).map(b => b.id);
  if (ids.length && !ids.some(i => seen.current.includes(i))) seen.current = [];
  for (const i of ids) if (!seen.current.includes(i)) seen.current.push(i);
  return { total: seen.current.length, left: ids.length };
};

/** Research carries on behind the question (12-23): said quietly, so nobody waits for it. */
export const StillLooking: React.FC = () => (
  <p role="status" data-testid="still-looking" className="m-0 text-sm text-typography-700">
    {a.stillLooking}
  </p>
);

/**
 * The round, one card at a time (Home, and "Answer one at a time"): "Question 1 of 3 · settles …",
 * the card, "Confirm N answers", Pass to… · Not sure · Skip, and what's left of the round. Each
 * answer is kept at once; the next pass starts when the whole round is answered.
 */
export const RoundOneByOne: React.FC<{
  ideaId: string;
  batch: HubQuestionCard[];
  looking?: boolean;
}> = ({ ideaId, batch, looking = false }) => {
  const card = batch[0];
  const { total, left } = useRoundSize(batch);
  const [draft, setDraft] = useState<CardDraft>(() => firstDraft(card));
  const shownAt = useRef(Date.now());
  const [answer, answering] = useAnswerHubQuestionMutation();
  useEffect(() => {
    setDraft(firstDraft(card));
    shownAt.current = Date.now();
  }, [card.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = (d: CardDraft) => {
    const out = answerOf(card, d);
    if (!out) return;
    void answer({ ideaId, questionId: card.id, ...out, ms: Date.now() - shownAt.current })
      .unwrap()
      .catch(e => toast.error(hubErrorMessage(e, a.failed)));
  };
  const rest = batch.slice(1);
  const more = rest.filter(x => !isConfirm(x)).length;
  const confirms = rest.filter(isConfirm).length;
  const confirm = isConfirm(card);

  return (
    <div
      data-testid="product-hub-question"
      data-round-card=""
      data-ready={answerOf(card, draft) ? "true" : "false"}
      tabIndex={-1}
      className="flex flex-col gap-2.5 border-0 border-t border-solid border-border-light bg-primary-50 px-4 py-3.5 outline-none"
    >
      <RoundCard
        ideaId={ideaId}
        card={card}
        context={
          confirm
            ? a.settles(settlesLine(card))
            : `${a.questionOf(total - left + 1, total)} · ${a.settles(settlesLine(card))}`
        }
        draft={draft}
        onDraft={setDraft}
        busy={answering.isLoading}
        onSend={send}
        trailing={more > 0 || confirms > 0 ? a.thenMore(more, confirms) : null}
      />
      {looking && <StillLooking />}
    </div>
  );
};

/**
 * The round on one screen (idea page; board: Remaining questions): "N questions left · answer them
 * in one go", every card numbered with its own Pass to… · Not sure · Skip, the best guesses already
 * picked, then "Send N answers" (one pass grades them all) or "Answer one at a time".
 */
export const RoundAllAtOnce: React.FC<{
  ideaId: string;
  batch: HubQuestionCard[];
  rail?: HubChecksRail;
  looking?: boolean;
  onOneByOne: () => void;
}> = ({ ideaId, batch, rail, looking = false, onOneByOne }) => {
  const [drafts, setDrafts] = useState<Record<string, CardDraft>>({});
  const shownAt = useRef(Date.now());
  const [sendRound, sending] = useAnswerHubRoundMutation();
  const draftOf = (c: HubQuestionCard) => drafts[c.id] ?? firstDraft(c);
  // The board counts questions; confirm cards are counted apart and come after them.
  const questions = batch.filter(c => !isConfirm(c)).length;
  const ready = batch
    .map(c => ({ c, out: answerOf(c, draftOf(c)) }))
    .filter((x): x is { c: HubQuestionCard; out: NonNullable<typeof x.out> } => !!x.out);
  const allRecommended =
    ready.length === batch.length &&
    ready.every(x => x.out.via !== "own_words" && x.out.via !== "mixed" && !drafts[x.c.id]);
  const send = () => {
    const ms = Math.round((Date.now() - shownAt.current) / Math.max(ready.length, 1));
    void sendRound({
      ideaId,
      answers: ready.map(x => ({ questionId: x.c.id, ...x.out, ms })),
    })
      .unwrap()
      .catch(e => toast.error(hubErrorMessage(e, a.failed)));
  };
  return (
    <section
      aria-label={a.roundTitle(questions, batch.length - questions)}
      data-testid="round-all"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-lg font-semibold text-typography-900">
          {a.roundTitle(questions, batch.length - questions)}
        </h2>
        {rail && <CountLine rail={rail} />}
        <p className="m-0 text-sm text-typography-700">{a.roundHint(batch.length)}</p>
        {looking && <StillLooking />}
      </div>
      {batch.map((card, i) => (
        // Board J: "Continue the interview" focuses the first card not ready, else Send.
        <div
          key={card.id}
          data-round-card=""
          data-ready={answerOf(card, draftOf(card)) ? "true" : "false"}
          tabIndex={-1}
          className="outline-none"
        >
          <RoundCard
            ideaId={ideaId}
            card={card}
            context={`${isConfirm(card) ? a.toConfirmHead : a.nOf(i + 1, questions)} · ${a.settles(settlesLine(card))}`}
            draft={draftOf(card)}
            onDraft={d => setDrafts(m => ({ ...m, [card.id]: d }))}
            busy={sending.isLoading}
          />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-solid border-border-light bg-white px-4 py-3 text-sm">
        <span className="text-typography-900">
          <strong className="font-semibold">{a.ready(ready.length, batch.length)}</strong>
          {allRecommended && <span className="text-typography-700"> · {a.allRecommended}</span>}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-3">
          <Button kind="tertiary" size="sm" onClick={onOneByOne}>
            {a.oneAtATime}
          </Button>
          <Button
            kind="primary"
            size="sm"
            className="whitespace-nowrap"
            data-round-send=""
            disabled={!ready.length || sending.isLoading}
            onClick={send}
          >
            {a.sendN(ready.length)}
          </Button>
        </span>
      </div>
    </section>
  );
};

/** The interview's measure for this idea (Details). */
export const InterviewMeasure: React.FC<{ metrics?: HubInterviewMetrics }> = ({ metrics: m }) => {
  if (!m || !m.questionsAsked) return null;
  const pct = (x: number | null) => (x == null ? "–" : `${Math.round(x * 100)}%`);
  return (
    <div
      data-testid="interview-measure"
      className="flex flex-col gap-2 border border-solid border-border-light bg-white p-4"
    >
      <h2 className="m-0 text-sm font-semibold text-typography-900">{a.measure}</h2>
      <dl className="m-0 grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-sm">
        <dt className="text-typography-700">{a.mAsked}</dt>
        <dd className="m-0 text-right text-typography-900">{m.questionsAsked}</dd>
        <dt className="text-typography-700">{a.mTap}</dt>
        <dd className="m-0 text-right text-typography-900">{pct(m.oneTapShare)}</dd>
        <dt className="text-typography-700">{a.mResearch}</dt>
        <dd className="m-0 text-right text-typography-900">{m.settledByResearch}</dd>
        <dt className="text-typography-700">{a.mTime}</dt>
        <dd className="m-0 text-right text-typography-900">{a.minutes(m.answeringMs)}</dd>
      </dl>
    </div>
  );
};
