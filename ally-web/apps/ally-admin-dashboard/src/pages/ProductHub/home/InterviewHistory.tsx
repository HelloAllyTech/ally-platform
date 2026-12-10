import React, { useState } from "react";

import { Link } from "react-router-dom";

import type { HubComposerTurn } from "@api/productHubFrontDoor";
import type { HubChecksRail, HubPassedCard, HubQuestionCard } from "@api/productHubInterview";

import { historyCopy as h, needsYouCopy } from "../copy";
import { hubPath } from "../hubRoutes";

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
  agreed: { mark: "✓", tone: "text-[#24a148]" },
  changed: { mark: "↺", tone: "text-primary-500" },
  own: { mark: "✎", tone: "text-primary-500" },
  passed: { mark: "→", tone: "text-[#8a3ffc]" },
  notSure: { mark: "?", tone: "text-[#8d8d8d]" },
  skipped: { mark: "–", tone: "text-[#8d8d8d]" },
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
    className="flex items-baseline gap-2.5 border-0 border-t border-solid border-[#f0f0f0] py-[7px] text-sm leading-normal"
  >
    <span
      aria-hidden="true"
      className={`w-3.5 shrink-0 text-center font-semibold ${MARK[kind]?.tone ?? ""}`}
    >
      {MARK[kind]?.mark}
    </span>
    <span className="min-w-0 break-words">
      <span className="block text-xs text-[#6f6f6f]">{label}</span>
      {children}
    </span>
  </li>
);

/** One answered card as a row; null when it has nothing to show beyond today's bubbles. */
export const HistoryRow: React.FC<{ card: HubQuestionCard }> = ({ card }) => {
  const o = outcomeOf(card);
  const label = checkLabel(card);
  const by = card.answeredBy?.name ? (
    <span className="text-typography-700"> {h.answeredBy(card.answeredBy.name)}</span>
  ) : null;
  switch (o.kind) {
    case "agreed":
      return (
        <Row kind="agreed" label={label} title={card.text}>
          <em>{o.proposal}</em>{" "}
          <span className="whitespace-nowrap text-[#0e6027]">{h.youAgreed}</span>
          {by}
        </Row>
      );
    case "changed":
      return (
        <Row kind="changed" label={label} title={card.text}>
          {o.proposal && (
            <>
              <span className="text-typography-700">{h.proposed}</span>{" "}
              <em className="text-typography-700 line-through decoration-[#a8a8a8]">
                {o.proposal}
              </em>{" "}
              {"→ "}
            </>
          )}
          <strong className="font-semibold">{h.youChose}</strong> {o.chosen}
          {by}
        </Row>
      );
    case "own":
      return (
        <Row kind="own" label={label} title={card.text}>
          <strong className="font-semibold">{h.inYourWords}</strong> {`“${o.words}”`}
          {by}
        </Row>
      );
    case "notSure":
      return (
        <Row kind="notSure" label={label} title={card.text}>
          <span className="text-[#6f6f6f]">{h.notSure}</span>
        </Row>
      );
    case "skipped":
      return (
        <Row kind="skipped" label={label} title={card.text}>
          <span className="text-[#6f6f6f]">{h.skipped}</span>
        </Row>
      );
    default:
      return (
        <Row kind="legacy" label={label} title={card.text}>
          {card.answer ?? card.text}
          {by}
        </Row>
      );
  }
};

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

/** A sent round: "Round N · M answered · See", or its rows (and the Hub line) when open. */
export const SentRoundBlock: React.FC<{
  round: SentRound;
  note: string | null;
  defaultOpen?: boolean;
}> = ({ round, note, defaultOpen = false }) => {
  const [open, setOpen] = useState(defaultOpen);
  const count = round.answered.length + round.out.length;
  return (
    <section
      aria-label={h.round(round.n)}
      data-testid="history-round"
      className="flex flex-col border border-solid border-[#e0e0e0] bg-white px-3.5 py-2.5"
    >
      <div className="flex items-baseline gap-2.5">
        <strong className="text-[13px] font-semibold text-typography-900">
          {h.round(round.n)}
        </strong>
        <span className="text-[13px] text-typography-700">{h.answered(count)}</span>
        <span className="flex-1" />
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
          className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-primary-500 underline-offset-2 hover:underline"
        >
          {open ? h.hide : h.see}
        </button>
      </div>
      {open && (
        <>
          <ul className="m-0 mt-1 list-none p-0">
            {round.answered.map(c => (
              <HistoryRow key={c.id} card={c} />
            ))}
            {round.out.map(c => (
              <PassedRow key={c.id} card={c} />
            ))}
          </ul>
          {note && <HubNote>{note}</HubNote>}
        </>
      )}
    </section>
  );
};

/** One compact line from the Hub: "Hub  Noted. …". */
export const HubNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div
    data-testid="history-hub-line"
    className="flex items-baseline gap-2 pb-0.5 pt-1.5 text-[13px] text-[#393939]"
  >
    <span className="font-semibold text-primary-500">{h.hub}</span>
    <span>{children}</span>
  </div>
);

// ---------------------------------------------------------------------------------------------
// Asked something mid-interview
// ---------------------------------------------------------------------------------------------

/** A question the person typed while a round waited, folded: "You asked: … · See reply". */
export const AskedLine: React.FC<{ turn: HubComposerTurn }> = ({ turn }) => {
  const [open, setOpen] = useState(false);
  return (
    <div data-testid="asked-line" className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2 px-0.5 text-[13px] text-typography-700">
        <span aria-hidden="true">?</span>
        <span className="min-w-0 flex-1 break-words">
          {h.youAsked} {turn.words}
        </span>
        {turn.reply && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(v => !v)}
            className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-primary-500 underline-offset-2 hover:underline"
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
    className="flex items-baseline gap-2 whitespace-pre-wrap border border-solid border-[#e0e0e0] bg-white px-3 py-2 text-sm leading-normal text-typography-900"
  >
    <span className="text-[13px] font-semibold text-primary-500">{h.hub}</span>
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
    className="flex flex-col gap-1.5 border-0 border-t border-dashed border-[#c6c6c6] pt-2.5"
  >
    {turns.map(t => (
      <React.Fragment key={t.id}>
        <div className="max-w-[75%] self-end whitespace-pre-wrap break-words bg-[#e0e0e0] px-3 py-[7px] text-sm leading-[1.45] text-typography-900">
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
