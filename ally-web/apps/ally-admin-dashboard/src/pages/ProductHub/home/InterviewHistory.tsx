import React, { useState } from "react";

import { Link } from "react-router-dom";

import type { HubComposerTurn } from "@api/productHubFrontDoor";
import type { HubChecksRail, HubPassedCard, HubQuestionCard } from "@api/productHubInterview";

import { DecisionCard, type DecisionDraft, type DecisionOption } from "../components/DecisionCard";
import { historyCopy as h, interviewCopy as ic, needsYouCopy } from "../copy";
import { hubPath } from "../hubRoutes";
import { cardOptions, WorkedRow } from "./AnswerFirst";

/**
 * Board J (12-11): the interview's history you can follow. Each answered card leaves one row: the
 * check it settles as a small label, what the Hub proposed and what the person did with it. Sent
 * rounds fold to "Round N · M answered · See"; the latest sent round ends with one Hub line that
 * says what changed, built here from counts (no model). A question typed while a round waits gets
 * its reply right above the composer, with "Continue the interview" back to the round.
 */

// ---------------------------------------------------------------------------------------------
// One row
// ---------------------------------------------------------------------------------------------

export type RowOutcome =
  | { kind: "agreed"; proposal: string }
  | { kind: "changed"; proposal: string | null; chosen: string }
  | { kind: "own"; words: string }
  | { kind: "notSure" }
  | { kind: "skipped" }
  /** Nothing to say what was proposed: the card keeps today's look. */
  | { kind: "legacy" };

const sameAnswer = (a: string, b: string) => {
  const set = (x: string) =>
    x
      .split(";")
      .map(s => s.trim().toLowerCase())
      .filter(Boolean)
      .sort()
      .join("\u0000");
  return set(a) === set(b);
};

/** What the Hub proposed on a card: a confirm's finding, else its recommended answer(s). */
export const proposalOf = (card: HubQuestionCard): string | null => {
  if (card.format === "confirm" && card.researchNote) return card.researchNote;
  const rec = (card.options ?? []).filter(o => o.recommended).map(o => o.label);
  return rec.length ? rec.join("; ") : null;
};

/**
 * How a card ended, from what is stored: its options and recommended one, the confirm's finding,
 * the answer and how it was given (`answerVia`). An answer with no `answerVia` (given before 10q,
 * or by the composer) still reads as agreed or changed when it matches an option.
 */
export const outcomeOf = (card: HubQuestionCard): RowOutcome => {
  if (card.status === "not_sure") return { kind: "notSure" };
  if (card.status === "skipped") return { kind: "skipped" };
  if (card.status !== "answered" || !card.answer) return { kind: "legacy" };
  const answer = card.answer;
  const proposal = proposalOf(card);
  const isOption = (card.options ?? []).some(o => sameAnswer(o.label, answer));
  switch (card.answerVia) {
    case "confirm":
      return { kind: "agreed", proposal: proposal ?? answer };
    case "own_words":
      return { kind: "own", words: answer };
    case "option":
    case "mixed":
      if (proposal && sameAnswer(proposal, answer)) return { kind: "agreed", proposal };
      return { kind: "changed", proposal, chosen: answer };
    default:
      if (proposal && sameAnswer(proposal, answer)) return { kind: "agreed", proposal };
      if (proposal && isOption) return { kind: "changed", proposal, chosen: answer };
      return { kind: "legacy" };
  }
};

/** The check name, as the checks chip says it: "Why it matters". */
export const checkLabel = (card: Pick<HubQuestionCard, "checks">) =>
  card.checks
    .map(k => (k.label ? k.label.charAt(0).toUpperCase() + k.label.slice(1) : k.key))
    .join(", ");

const MARK: Record<string, { mark: string; tone: string }> = {
  agreed: { mark: "✓", tone: "text-success-400" },
  changed: { mark: "↺", tone: "text-primary-500" },
  own: { mark: "✎", tone: "text-primary-500" },
  passed: { mark: "→", tone: "text-purple-600" },
  notSure: { mark: "?", tone: "text-neutral-400" },
  skipped: { mark: "–", tone: "text-neutral-400" },
};

const Row: React.FC<{
  kind: string;
  label: string;
  title?: string;
  testId?: string;
  children: React.ReactNode;
}> = ({ kind, label, title, testId = "history-row", children }) => (
  <li
    data-testid={testId}
    data-outcome={kind}
    title={title}
    className="flex items-baseline gap-2.5 border-0 border-t border-solid border-border-light py-[7px] text-sm leading-normal"
  >
    <span
      aria-hidden="true"
      className={`w-3.5 shrink-0 text-center font-semibold ${MARK[kind]?.tone ?? ""}`}
    >
      {MARK[kind]?.mark}
    </span>
    <span className="min-w-0 break-words">
      <span className="block text-xs text-typography-500">{label}</span>
      {children}
    </span>
  </li>
);

/** "2 h ago" → "2 h": how long something has waited. */
const waited = (iso: string | null) => needsYouCopy.ago(iso).replace(/ ago$/, "");

/** A card out with someone: "→ With Ankita · 2 min · their answer will show here". */
export const PassedRow: React.FC<{ card: HubPassedCard }> = ({ card }) => (
  <Row kind="passed" label={checkLabel(card)} title={card.text} testId="history-row-passed">
    {h.passedWith(card.holder.name ?? "someone", waited(card.heldSince))}{" "}
    <span className="text-typography-700">{h.answerWillShow}</span>
  </Row>
);

// ---------------------------------------------------------------------------------------------
// Rounds
// ---------------------------------------------------------------------------------------------

export const byAsked = (a: { createdAt: string }, b: { createdAt: string }) =>
  a.createdAt.localeCompare(b.createdAt);

export interface SentRound {
  runId: string;
  /** 1-based, in the order the rounds were asked. */
  n: number;
  at: string;
  piece: string | null;
  answered: HubQuestionCard[];
  out: HubPassedCard[];
}

/**
 * The interview's cards grouped by the pass that asked them (`runId`), in the order asked. The
 * round being asked (`askingRunId`) is numbered too, but isn't returned as sent. Cards without a
 * `runId` (an older ally-be) aren't grouped: the page shows them as before.
 */
export const roundsOf = (
  history: HubQuestionCard[],
  out: HubPassedCard[],
  batch: HubQuestionCard[],
): { sent: SentRound[]; asking: { runId: string; n: number } | null } => {
  const firstAt = new Map<string, string>();
  for (const c of [...history, ...out, ...batch]) {
    if (!c.runId) continue;
    const at = firstAt.get(c.runId);
    if (!at || c.createdAt < at) firstAt.set(c.runId, c.createdAt);
  }
  const order = [...firstAt.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(e => e[0]);
  const askingRunId = batch.find(b => b.runId)?.runId ?? null;
  const sent = order
    .filter(id => id !== askingRunId)
    .map(id => {
      // In the order asked (the view lists history newest first).
      const answered = history
        .filter(c => c.runId === id && c.status !== "withdrawn")
        .sort(byAsked);
      const passed = out.filter(c => c.runId === id).sort(byAsked);
      const first = [...answered, ...passed].sort((a, b) =>
        a.createdAt.localeCompare(b.createdAt),
      )[0];
      return {
        runId: id,
        n: order.indexOf(id) + 1,
        at: firstAt.get(id)!,
        piece: first?.piece ?? null,
        answered,
        out: passed,
      };
    })
    .filter(r => r.answered.length + r.out.length > 0);
  return {
    sent,
    asking: askingRunId ? { runId: askingRunId, n: order.indexOf(askingRunId) + 1 } : null,
  };
};

/**
 * The Hub's line after a sent round, from counts only: the checks the person's own words or a
 * different pick updated, how many of the round's checks are settled now, and how many are left.
 */
export const roundNote = (round: SentRound, rail: HubChecksRail | undefined): string | null => {
  if (!rail?.total) return null;
  const updated = [
    ...new Set(
      round.answered
        .filter(c => ["changed", "own"].includes(outcomeOf(c).kind))
        .map(c => checkLabel({ checks: c.checks.slice(0, 1) })),
    ),
  ].map((l, i) => (i ? l.charAt(0).toLowerCase() + l.slice(1) : l));
  const keys = new Set(round.answered.flatMap(c => c.checks.map(k => k.key)));
  const settled = rail.rows.filter(r => keys.has(r.key) && r.status === "settled").length;
  return h.noted(updated, settled, Math.max(0, rail.total - rail.settled));
};

/** One compact line from the Hub: "Hub  Noted. …". */
export const HubNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    data-testid="history-hub-line"
    className="flex items-baseline gap-2 pb-0.5 pt-1.5 text-sm text-gray-700"
  >
    <span className="font-semibold text-primary-500">{h.hub}</span>
    <span>{children}</span>
  </div>
);

// ---------------------------------------------------------------------------------------------
// 12-15 (owner): what happened, replayed in the chat's own components, frozen
// ---------------------------------------------------------------------------------------------

/** The options a stored answer picked, as the card's draft (own words show in the reply). */
export const answeredDraft = (card: HubQuestionCard, options: DecisionOption[]): DecisionDraft => {
  if (card.status !== "answered" || !card.answer) return { picked: [], own: "" };
  const norm = (s: string) => s.trim().toLowerCase();
  // A confirm's finding can hold a ";": the whole answer first.
  const whole = options.find(o => norm(o.label) === norm(card.answer!));
  if (whole) return { picked: [whole.key], own: "" };
  const parts = card.answer.split(";").map(norm).filter(Boolean);
  return { picked: options.filter(o => parts.includes(norm(o.label))).map(o => o.key), own: "" };
};

/** What was answered, as the reply bubble under the frozen card. */
const AnsweredBubble: React.FC<{ card: HubQuestionCard }> = ({ card }) => {
  const o = outcomeOf(card);
  const who = card.answeredBy?.name;
  let body: React.ReactNode;
  switch (o.kind) {
    case "agreed":
      body = <>{`\u2713 ${h.agreed}`}</>;
      break;
    case "changed":
      body = (
        <>
          {h.chose} <strong className="font-semibold">{o.chosen}</strong>
        </>
      );
      break;
    case "own":
      body = (
        <>
          {h.ownWords} {`\u201c${o.words}\u201d`}
        </>
      );
      break;
    case "notSure":
      body = h.notSureShort;
      break;
    case "skipped":
      body = h.skipped;
      break;
    default:
      body = card.answer ?? (ic.status as Record<string, string>)[card.status] ?? card.status;
  }
  return (
    <div
      data-testid="frozen-answer"
      data-outcome={o.kind}
      className="max-w-[75%] self-end whitespace-pre-wrap break-words bg-primary-500 px-3 py-[7px] text-sm leading-[1.45] text-white"
    >
      <span className={who ? "mb-0.5 block text-xs text-white/80" : "sr-only"}>
        {who ? h.answeredByName(who) : `${h.you}:`}
      </span>
      {body}
    </div>
  );
};

/**
 * An answered card, drawn as the card that asked it: the same question, options and research
 * note, with what was picked still picked and nothing to press, then the answer as a reply.
 */
export const FrozenQuestion: React.FC<{ card: HubQuestionCard }> = ({ card }) => {
  const options = cardOptions(card);
  const draft = answeredDraft(card, options);
  const confirm = card.format === "confirm";
  const settles = card.checks.map(k => k.label.toLowerCase()).join(", ");
  return (
    <div className="flex w-full flex-col gap-1.5" data-testid="frozen-question">
      <div className="w-full max-w-[85%] self-start">
        <DecisionCard
          kind={confirm ? "confirm" : "question"}
          testId="frozen-card"
          ariaLabel={card.text}
          context={
            settles ? (
              <>
                {ic.toSettle}{" "}
                <strong className="font-semibold text-typography-900">{settles}</strong>
              </>
            ) : null
          }
          question={<span className="whitespace-pre-wrap">{card.text}</span>}
          hint={
            card.why ? (
              <>
                {ic.whyAsking} {card.why}
              </>
            ) : null
          }
          before={
            card.researchNote && !confirm ? (
              <div className="border-l-4 border-primary-500 bg-background-secondary px-3 py-2 text-sm">
                <span className="font-semibold text-typography-900">{ic.found}: </span>
                <span className="text-typography-900">{card.researchNote}</span>
              </div>
            ) : null
          }
          options={options}
          multi={!!card.multi && !confirm}
          draft={draft}
          onDraft={() => undefined}
          box={false}
          busy
        />
      </div>
      <AnsweredBubble card={card} />
    </div>
  );
};

/** Cards a replayed round shows before "Show N earlier questions". */
export const REPLAY_SHOWN = 3;

/**
 * A sent round, replayed: its cards as they were asked (frozen, answers picked), anything out with
 * someone, then the Hub's line. A long round shows its last REPLAY_SHOWN cards until opened.
 */
export const RoundReplay: React.FC<{ round: SentRound; note: string | null }> = ({
  round,
  note,
}) => {
  const [all, setAll] = useState(false);
  const items: ({ kind: "card"; card: HubQuestionCard } | { kind: "out"; card: HubPassedCard })[] =
    [
      ...round.answered.map(card => ({ kind: "card" as const, card })),
      ...round.out.map(card => ({ kind: "out" as const, card })),
    ].sort((a, b) => a.card.createdAt.localeCompare(b.card.createdAt));
  const hidden = all ? 0 : Math.max(0, items.length - REPLAY_SHOWN);
  return (
    <section
      aria-label={h.round(round.n)}
      data-testid="history-round"
      className="flex flex-col gap-3"
    >
      <div className="flex items-center gap-3 text-xs font-semibold text-typography-500">
        <span className="h-px flex-1 bg-border-light" aria-hidden="true" />
        {h.roundLine(round.n, items.length)}
        <span className="h-px flex-1 bg-border-light" aria-hidden="true" />
      </div>
      {hidden > 0 && (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="cursor-pointer self-start border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline"
        >
          {h.showEarlier(hidden)}
        </button>
      )}
      {items.slice(hidden).map(it =>
        it.kind === "card" ? (
          <FrozenQuestion key={it.card.id} card={it.card} />
        ) : (
          <ul key={it.card.id} className="m-0 list-none p-0 [&>li]:border-t-0">
            <PassedRow card={it.card} />
          </ul>
        ),
      )}
      {note && <HubNote>{note}</HubNote>}
    </section>
  );
};

/**
 * The Hub's message with what it settled by research alone (checks no answered card settled),
 * open in the chat rather than behind "What I worked out (N)". Each row keeps Not quite.
 */
export const WorkedOutMessage: React.FC<{
  ideaId: string;
  rail: HubChecksRail | undefined;
  answered: HubQuestionCard[];
}> = ({ ideaId, rail, answered }) => {
  const byPerson = new Set(
    answered.filter(c => c.status === "answered").flatMap(c => c.checks.map(k => k.key)),
  );
  const rows = (rail?.rows ?? []).filter(r => r.status === "settled" && !byPerson.has(r.key));
  if (!rows.length) return null;
  return (
    <div
      data-testid="worked-out-message"
      className="flex w-full max-w-[85%] flex-col self-start border border-solid border-border-light bg-white px-4 py-3"
    >
      <div className="text-sm text-typography-900">
        <span className="mr-2 font-semibold text-primary-500">{h.hub}</span>
        {h.workedOutIntro(rows.length)}
      </div>
      <ul className="m-0 mt-1 list-none p-0">
        {rows.map(r => (
          <WorkedRow key={`${r.pieceId}:${r.key}`} ideaId={ideaId} row={r} />
        ))}
      </ul>
    </div>
  );
};

// ---------------------------------------------------------------------------------------------
// Asked something mid-interview
// ---------------------------------------------------------------------------------------------

/** A question the person typed while a round waited, folded: "You asked: … · See reply". */
export const AskedLine: React.FC<{ turn: HubComposerTurn }> = ({ turn }) => {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="asked-line" className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2 px-0.5 text-sm text-typography-700">
        <span aria-hidden="true">?</span>
        <span className="min-w-0 flex-1 break-words">
          {h.youAsked} {turn.words}
        </span>
        {turn.reply && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
            className="cursor-pointer border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline"
          >
            {open ? h.hideReply : h.seeReply}
          </button>
        )}
      </div>
      {open && <HubReplyBlock text={turn.reply} />}
    </div>
  );
};

const HubReplyBlock: React.FC<{ text: string }> = ({ text }) => (
  <div
    data-testid="mid-reply"
    className="flex items-baseline gap-2 whitespace-pre-wrap border border-solid border-border-light bg-white px-3 py-2 text-sm leading-normal text-typography-900"
  >
    <span className="text-sm font-semibold text-primary-500">{h.hub}</span>
    <span className="min-w-0 break-words">{text}</span>
  </div>
);

/**
 * Questions typed while the round waits, right above the composer: each as a small bubble with
 * the Hub's reply, then one way back. On the idea page that is "Continue the interview · N answers
 * waiting" (it scrolls to the round); on Home, "Continue on <idea> ›" opens the idea at its round.
 */
export const AskedMidRound: React.FC<{
  turns: HubComposerTurn[];
  waiting: number;
  onContinue?: () => void;
  /** Home: the idea to open at its round. */
  idea?: { id: string; title: string; round: number | null };
}> = ({ turns, waiting, onContinue, idea }) => (
  <section
    data-testid="asked-mid-round"
    aria-live="polite"
    className="flex flex-col gap-1.5 border-0 border-t border-dashed border-border-medium pt-2.5"
  >
    {turns.map(t => (
      <React.Fragment key={t.id}>
        <div className="max-w-[75%] self-end whitespace-pre-wrap break-words bg-background-tertiary px-3 py-[7px] text-sm leading-[1.45] text-typography-900">
          <span className="sr-only">{h.you}: </span>
          {t.words}
        </div>
        {t.reply && <HubReplyBlock text={t.reply} />}
      </React.Fragment>
    ))}
    {idea ? (
      <>
        <Link
          to={`${hubPath.idea(idea.id)}#round`}
          data-testid="continue-on-idea"
          className="max-w-full self-start truncate bg-primary-500 px-4 py-[9px] text-sm text-white no-underline hover:bg-primary-600 md:max-w-[560px]"
        >
          {h.continueOn(idea.title)}
        </Link>
        <div className="text-xs text-typography-700">{h.roundWaits(idea.round, waiting)}</div>
      </>
    ) : (
      onContinue && (
        <button
          type="button"
          data-testid="continue-interview"
          onClick={onContinue}
          className="cursor-pointer self-start border-0 bg-primary-500 px-4 py-[9px] text-sm text-white hover:bg-primary-600"
        >
          <span className="md:hidden">{h.continueShort(waiting)}</span>
          <span className="hidden md:inline">{h.continueInterview(waiting)}</span>{" "}
          <span aria-hidden="true">{"↑"}</span>
        </button>
      )
    )}
  </section>
);

/**
 * Bring the round into view and focus where to go on: its first card not ready to send, else its
 * Send button. Cards mark themselves `data-round-card` with `data-ready`; Send is `data-round-send`.
 */
export const focusRound = (root: HTMLElement | null) => {
  if (!root) return;
  const cards = [...root.querySelectorAll<HTMLElement>("[data-round-card]")];
  const target =
    cards.find(c => c.dataset.ready !== "true") ??
    root.querySelector<HTMLElement>("[data-round-send]") ??
    cards[0] ??
    root;
  target.scrollIntoView?.({ block: "center", behavior: "smooth" });
  const field =
    target.dataset.roundCard !== undefined
      ? (target.querySelector<HTMLElement>("input, textarea") ?? target)
      : target;
  field.focus({ preventScroll: true });
};
