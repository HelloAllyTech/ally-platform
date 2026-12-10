import React, { useEffect, useId, useMemo, useRef, useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubAnswerVia,
  type HubCardOption,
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

import { answerFirstCopy as a, needsYouCopy } from "../copy";
import { PassPanel } from "../needs-you/PassPanels";

/**
 * Chunk 10q, answer first: the interview proposes, the owner taps (boards: Answer first · Home,
 * Options, Confirm, Remaining, Phone). Every card carries answers to pick with the best guess
 * already picked and marked Recommended, its reason and sources beside it; a likely finding comes
 * as a confirm card; free text only when nothing can be proposed. Research it worked out is shown
 * first, each line with its sources and "Not quite" [BL-0052: look it up instead of asking].
 */

const linkButton =
  "border-0 bg-transparent p-0 text-[13px] text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
const quietLink =
  "border-0 bg-transparent p-0 text-[13px] text-typography-700 underline-offset-2 hover:underline disabled:opacity-50";
const primaryButton =
  "border-0 bg-primary-500 px-4 py-[9px] text-sm text-white hover:bg-primary-600 disabled:opacity-50";
const secondaryButton =
  "border border-solid border-[#c6c6c6] bg-white px-3.5 py-2 text-sm text-typography-900 hover:bg-[#f4f4f4] disabled:opacity-50";

export const SourceChip: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center whitespace-nowrap border border-solid border-[#e0e0e0] bg-[#f4f4f4] px-1.5 text-xs leading-[18px] text-[#393939]">
    {children}
  </span>
);

const Chips: React.FC<{ chips?: string[] }> = ({ chips }) =>
  chips?.length ? (
    <span className="inline-flex flex-wrap gap-1 align-[1px]">
      {chips.map(x => (
        <SourceChip key={x}>{x}</SourceChip>
      ))}
    </span>
  ) : null;

/** "8 of 12 settled · 1 to confirm · 3 need you". */
export const CountLine: React.FC<{ rail: HubChecksRail; className?: string }> = ({
  rail,
  className = "text-[13px] text-[#393939]",
}) => (
  <span className={className} data-testid="checks-count">
    <strong className="font-semibold text-[#24a148]">{a.settled(rail.settled, rail.total)}</strong>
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

/** "Researched before asking anything": the sources the first pass read, then its steps. */
export const ResearchStrip: React.FC<{ data: HubInterview }> = ({ data }) => {
  const [open, setOpen] = useState(false);
  const labels = useMemo(
    () => [...new Set(data.research.map(r => r.sourceLabel).filter(Boolean))].slice(0, 5),
    [data.research],
  );
  if (!data.research.length) return null;
  return (
    <div
      data-testid="research-strip"
      className="flex flex-col gap-2 border-0 border-t border-solid border-[#e0e0e0] bg-[#fafafa] px-4 py-2.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 text-[13px] text-[#393939]">
        <span className="text-xs font-semibold text-typography-700">{a.researched}</span>
        {[a.readWords, ...labels].map(l => (
          <span key={l} className="whitespace-nowrap">
            <span aria-hidden="true" className="text-[#24a148]">
              ✓
            </span>{" "}
            {l}
          </span>
        ))}
        <button
          type="button"
          className={`${linkButton} ml-auto text-xs`}
          aria-expanded={open}
          onClick={() => setOpen(v => !v)}
        >
          {open ? a.hideSteps : a.showSteps}
        </button>
      </div>
      {open && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13px] text-typography-900">
          {data.research.map((r, i) => (
            <li key={i}>
              {r.text} <span className="text-xs text-typography-700">· {r.sourceLabel}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** One worked-out check: ✓ label, the words it rests on, its sources, Not quite. */
const WorkedRow: React.FC<{ ideaId: string; row: HubCheckRow }> = ({ ideaId, row }) => {
  const [notQuite, sending] = useNotQuiteHubCheckMutation();
  return (
    <li className="flex items-start gap-2.5 border-0 border-t border-solid border-[#f0f0f0] py-[7px]">
      <span aria-hidden="true" className="w-3.5 shrink-0 font-semibold text-[#24a148]">
        ✓
      </span>
      <span className="min-w-0 flex-1 text-sm leading-[1.45] text-typography-900">
        <strong className="font-semibold">{sentence(row.label)}</strong>
        {row.also ? <span className="text-typography-700"> ({row.also})</span> : null}
        {row.quote ? ` ${row.quote}` : ""} <Chips chips={row.chips} />
      </span>
      {row.canReopen && (
        <button
          type="button"
          className={`${quietLink} shrink-0 whitespace-nowrap text-xs`}
          disabled={sending.isLoading}
          onClick={() =>
            notQuite({ ideaId, ideaPieceId: row.pieceId, criterionKey: row.key })
              .unwrap()
              .then(() => toast.success(a.sentBack))
              .catch(e => toast.error(hubErrorMessage(e, a.notQuiteFailed)))
          }
        >
          {a.notQuite}
        </button>
      )}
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
        <button
          type="button"
          className={`${quietLink} md:hidden`}
          aria-expanded={seeAll}
          onClick={() => setSeeAll(v => !v)}
        >
          {seeAll ? a.seeLess : a.seeChecks}
        </button>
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
  settled: <span className="text-[#24a148]">✓</span>,
  needs_you: <span className="text-primary-500">●</span>,
  confirm: <span className="text-[#8e6a00]">◐</span>,
  partly: <span className="text-[#8e6a00]">◐</span>,
  open: <span className="text-[#8d8d8d]">○</span>,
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
      className={`self-start border border-solid border-[#e0e0e0] bg-white px-[18px] py-3.5 ${className}`}
    >
      <div className="text-base font-semibold text-typography-900">
        {a.checks} · {a.settled(rail.settled, rail.total)}
      </div>
      <div className="mb-1 mt-0.5 text-[13px] text-typography-700">{a.askedOnce}</div>
      {pieces.map(piece => (
        <React.Fragment key={piece}>
          <div className="mb-0.5 mt-2.5 text-xs font-semibold text-typography-700">{piece}</div>
          {rail.rows
            .filter(r => r.piece === piece)
            .map(r => (
              <div
                key={`${r.pieceId}:${r.key}`}
                className="flex gap-2 py-[3px] text-[13px] leading-[1.4] text-typography-900"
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
export interface CardDraft {
  picked: string[];
  own: string;
  /** Confirm cards: the corrected sentence, when "Correct it" was used. */
  correcting: boolean;
}

export const isConfirm = (card: HubQuestionCard) => card.format === "confirm";
const hasOptions = (card: HubQuestionCard) => !isConfirm(card) && card.options.length > 0;

/** The best guess, already picked [chunk 10q: one recommended option per card]. */
export const firstDraft = (card: HubQuestionCard): CardDraft => ({
  picked: card.options.filter(o => o.recommended).map(o => o.label),
  own: "",
  correcting: false,
});

/**
 * What one card sends, and how it was given: a confirm as proposed, the picked options (one tap),
 * own words, or both (mixed). Null: nothing to send yet.
 */
export const answerOf = (
  card: HubQuestionCard,
  d: CardDraft,
): { answer: string; via: HubAnswerVia } | null => {
  const own = d.own.trim();
  if (isConfirm(card)) {
    if (d.correcting) return own ? { answer: own, via: "own_words" } : null;
    return card.researchNote ? { answer: card.researchNote, via: "confirm" } : null;
  }
  if (d.picked.length && own) return { answer: [...d.picked, own].join("; "), via: "mixed" };
  if (d.picked.length) return { answer: d.picked.join("; "), via: "option" };
  return own ? { answer: own, via: "own_words" } : null;
};

const OptionRow: React.FC<{
  option: HubCardOption;
  multi: boolean;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}> = ({ option: o, multi, checked, disabled, onToggle }) => (
  <button
    type="button"
    role={multi ? "checkbox" : "radio"}
    aria-checked={checked}
    disabled={disabled}
    onClick={onToggle}
    className={`flex w-full cursor-pointer items-start gap-2.5 border border-solid px-3 py-[9px] text-left text-typography-900 disabled:cursor-default ${
      checked ? "border-primary-500 bg-[#edf5ff]" : "border-[#c6c6c6] bg-white hover:bg-[#f4f4f4]"
    }`}
  >
    {multi ? (
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center ${
          checked ? "bg-primary-500" : "border border-solid border-[#8d8d8d] bg-white"
        }`}
      >
        {checked && (
          <svg width="12" height="12" viewBox="0 0 12 12">
            <path d="M2.5 6.2l2.3 2.3 4.7-5" fill="none" stroke="#fff" strokeWidth="1.8" />
          </svg>
        )}
      </span>
    ) : (
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-solid ${
          checked ? "border-primary-500" : "border-[#8d8d8d]"
        } bg-white`}
      >
        {checked && <span className="h-2 w-2 rounded-full bg-primary-500" />}
      </span>
    )}
    <span className="min-w-0 flex-1">
      <span className="block text-sm">{o.label}</span>
      {(o.description || o.consequence) && (
        <span className="block text-xs leading-[1.4] text-typography-700">
          {o.description ?? o.consequence}
        </span>
      )}
      {o.recommended && (
        <span className="mt-1.5 block text-xs leading-[1.45] text-[#393939]">
          <span className="whitespace-nowrap bg-primary-500 px-1.5 text-xs leading-[18px] text-white">
            {a.recommended}
          </span>
          {o.reason ? <span> {o.reason}</span> : null} <Chips chips={o.sources} />
        </span>
      )}
    </span>
  </button>
);

/** Pass to… · Not sure · Skip, for one card (kept from chunks 06–07). */
const CardMoves: React.FC<{
  ideaId: string;
  card: HubQuestionCard;
  busy?: boolean;
  onPass: () => void;
}> = ({ ideaId, card, busy, onPass }) => {
  const [notSure, ns] = useNotSureHubQuestionMutation();
  const [skip, sk] = useSkipHubQuestionMutation();
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, a.failed));
  const off = busy || ns.isLoading || sk.isLoading;
  return (
    <>
      <button type="button" className={linkButton} disabled={off} onClick={onPass}>
        {needsYouCopy.idea.passTo}
      </button>
      <button
        type="button"
        className={quietLink}
        disabled={off}
        onClick={() => notSure({ ideaId, questionId: card.id }).unwrap().catch(fail)}
      >
        {a.notSure}
      </button>
      <button
        type="button"
        className={quietLink}
        disabled={off}
        onClick={() => skip({ ideaId, questionId: card.id }).unwrap().catch(fail)}
      >
        {a.skip}
      </button>
    </>
  );
};

const settlesLine = (card: HubQuestionCard) =>
  card.checks.map(k => sentence(k.label).replace(/\.$/, "")).join(", ");

/**
 * One card's body: a confirm card states what was found with its sources ("Yes, that's right" /
 * "Correct it"); an option card lists its answers with the best guess picked and a box for own
 * words; the fallback asks for own words and says why nothing could be proposed.
 */
export const CardBody: React.FC<{
  card: HubQuestionCard;
  draft: CardDraft;
  onDraft: (d: CardDraft) => void;
  busy?: boolean;
  /** One at a time: "Yes, that's right" sends at once. */
  onConfirm?: () => void;
}> = ({ card, draft, onDraft, busy, onConfirm }) => {
  const id = useId();
  if (isConfirm(card))
    return (
      <div className="flex flex-col gap-2.5" data-testid="confirm-card">
        <div className="text-sm text-[#393939]">{a.iThink}</div>
        {draft.correcting ? (
          <>
            <label htmlFor={`${id}-fix`} className="text-xs text-typography-700">
              {a.correctHint}
            </label>
            <textarea
              id={`${id}-fix`}
              rows={3}
              maxLength={4000}
              value={draft.own}
              onChange={e => onDraft({ ...draft, own: e.target.value })}
              className="w-full border border-solid border-primary-500 bg-white p-2 font-[inherit] text-[15px] leading-normal"
            />
            {/* Board: Confirm card, after Correct it. Other answers from the same option set. */}
            {(card.options?.length ?? 0) > 0 && (
              <div
                className="flex flex-wrap items-center gap-1.5 text-xs text-typography-700"
                data-testid="quick-fixes"
              >
                <span>{a.quickFixes}</span>
                {card.options.map(o => (
                  <button
                    key={o.label}
                    type="button"
                    className="cursor-pointer border border-solid border-[#c6c6c6] bg-[#f4f4f4] px-2 py-0.5 text-xs text-typography-900 hover:border-primary-500"
                    aria-pressed={draft.own === o.label}
                    title={o.description}
                    onClick={() => onDraft({ ...draft, own: o.label })}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="border-0 border-l-4 border-solid border-primary-500 bg-white px-3.5 py-2.5 text-[15px] leading-normal text-typography-900">
            {card.researchNote}
          </div>
        )}
        {!draft.correcting && (card.sources?.length ?? 0) > 0 && (
          <div className="text-xs text-typography-700">
            {a.source} <Chips chips={card.sources} />
          </div>
        )}
        {!draft.correcting && !onConfirm && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primaryButton}
              disabled={busy}
              aria-pressed={!onConfirm}
              onClick={() => (onConfirm ? onConfirm() : onDraft({ ...draft, correcting: false }))}
            >
              {a.yesRight}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={busy}
              onClick={() =>
                onDraft({ ...draft, correcting: true, own: draft.own || card.researchNote || "" })
              }
            >
              {a.correctIt}
            </button>
          </div>
        )}
      </div>
    );
  const multi = !!card.multi;
  return (
    <div className="flex flex-col gap-2.5">
      {hasOptions(card) ? (
        <>
          <div className="text-xs text-typography-700">{multi ? a.pickAll : a.pickOne}</div>
          <div
            role={multi ? "group" : "radiogroup"}
            aria-label={card.text}
            className="flex flex-col gap-1.5"
          >
            {card.options.map(o => {
              const checked = draft.picked.includes(o.label);
              return (
                <OptionRow
                  key={o.label}
                  option={o}
                  multi={multi}
                  checked={checked}
                  disabled={busy}
                  onToggle={() =>
                    onDraft({
                      ...draft,
                      picked: multi
                        ? checked
                          ? draft.picked.filter(x => x !== o.label)
                          : [...draft.picked, o.label]
                        : checked
                          ? []
                          : [o.label],
                    })
                  }
                />
              );
            })}
          </div>
          <div className="flex items-center gap-1.5 border border-dashed border-[#8d8d8d] bg-white py-0.5 pl-2.5 pr-0.5">
            <label htmlFor={`${id}-own`} className="sr-only">
              {a.ownAnswer}
            </label>
            <input
              id={`${id}-own`}
              value={draft.own}
              maxLength={4000}
              disabled={busy}
              placeholder={a.ownPlaceholder}
              onChange={e => onDraft({ ...draft, own: e.target.value })}
              className="min-w-0 flex-1 border-0 bg-transparent py-2 font-[inherit] text-sm outline-none"
            />
          </div>
        </>
      ) : (
        <>
          {card.noOptionsReason && (
            <div className="text-xs text-typography-700" data-testid="no-options-reason">
              {a.freeText} · {card.noOptionsReason}
            </div>
          )}
          <label htmlFor={`${id}-free`} className="sr-only">
            {a.ownAnswer}
          </label>
          <textarea
            id={`${id}-free`}
            rows={3}
            maxLength={4000}
            value={draft.own}
            disabled={busy}
            placeholder={a.freePlaceholder}
            onChange={e => onDraft({ ...draft, own: e.target.value })}
            className="w-full border border-solid border-[#c6c6c6] bg-white p-2 font-[inherit] text-[15px] leading-normal"
          />
        </>
      )}
    </div>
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

/**
 * The round, one card at a time (Home, and "Answer one at a time"): "Question 1 of 3 · settles …",
 * the card, "Confirm N answers", Pass to… · Not sure · Skip, and what's left of the round. Each
 * answer is kept at once; the next pass starts when the whole round is answered.
 */
export const RoundOneByOne: React.FC<{ ideaId: string; batch: HubQuestionCard[] }> = ({
  ideaId,
  batch,
}) => {
  const card = batch[0];
  const { total, left } = useRoundSize(batch);
  const [draft, setDraft] = useState<CardDraft>(() => firstDraft(card));
  const [passing, setPassing] = useState(false);
  const shownAt = useRef(Date.now());
  const [answer, answering] = useAnswerHubQuestionMutation();
  useEffect(() => {
    setDraft(firstDraft(card));
    setPassing(false);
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
  const count = draft.picked.length + (draft.own.trim() ? 1 : 0);
  const confirm = isConfirm(card);

  return (
    <div
      data-testid="product-hub-question"
      className="flex flex-col gap-2.5 border-0 border-t border-solid border-[#e0e0e0] bg-[#f6f9ff] px-4 py-3.5"
    >
      <div className="text-xs font-semibold text-[#0043ce]">
        {confirm ? a.toConfirmHead : a.questionOf(total - left + 1, total)} ·{" "}
        {a.settles(settlesLine(card))}
      </div>
      {!confirm && (
        <div className="text-base font-medium leading-[1.4] text-typography-900">{card.text}</div>
      )}
      <CardBody
        card={card}
        draft={draft}
        onDraft={setDraft}
        busy={answering.isLoading}
        onConfirm={() => send({ ...draft, correcting: false })}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
        {/* A confirm card's two answers sit on the row with Pass to… (board: Confirm card). */}
        {confirm && !draft.correcting && (
          <>
            <button
              type="button"
              className={primaryButton}
              disabled={answering.isLoading}
              onClick={() => send({ ...draft, correcting: false })}
            >
              {a.yesRight}
            </button>
            <button
              type="button"
              className={secondaryButton}
              disabled={answering.isLoading}
              onClick={() =>
                setDraft({ ...draft, correcting: true, own: draft.own || card.researchNote || "" })
              }
            >
              {a.correctIt}
            </button>
          </>
        )}
        {(!confirm || draft.correcting) && (
          <button
            type="button"
            className={primaryButton}
            disabled={answering.isLoading || !answerOf(card, draft)}
            onClick={() => send(draft)}
          >
            {confirm ? a.saveCorrection : a.confirmN(Math.max(count, 1))}
          </button>
        )}
        {confirm && draft.correcting && (
          <button
            type="button"
            className={quietLink}
            onClick={() => setDraft({ ...draft, correcting: false })}
          >
            {a.cancel}
          </button>
        )}
        <CardMoves
          ideaId={ideaId}
          card={card}
          busy={answering.isLoading}
          onPass={() => setPassing(true)}
        />
        <span className="flex-1" />
        {(more > 0 || confirms > 0) && (
          <span className="text-typography-700">{a.thenMore(more, confirms)}</span>
        )}
      </div>
      {passing && <PassPanel questionId={card.id} onCancel={() => setPassing(false)} />}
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
  onOneByOne: () => void;
}> = ({ ideaId, batch, rail, onOneByOne }) => {
  const [drafts, setDrafts] = useState<Record<string, CardDraft>>({});
  const [passing, setPassing] = useState<string | null>(null);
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
      aria-label={a.roundTitle(questions)}
      data-testid="round-all"
      className="flex flex-col gap-3"
    >
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-lg font-semibold text-typography-900">{a.roundTitle(questions)}</h2>
        {rail && <CountLine rail={rail} />}
        <p className="m-0 text-[13px] text-typography-700">{a.roundHint(questions)}</p>
      </div>
      {batch.map((card, i) => (
        <article
          key={card.id}
          aria-label={card.text}
          className="flex flex-col gap-2.5 border border-solid border-[#e0e0e0] bg-white px-4 py-3.5"
        >
          <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px]">
            <span className="text-xs font-semibold text-[#0043ce]">
              {isConfirm(card) ? a.toConfirmHead : a.nOf(i + 1, questions)}
            </span>
            <span className="text-xs text-typography-700">{a.settles(settlesLine(card))}</span>
            <span className="flex-1" />
            <CardMoves
              ideaId={ideaId}
              card={card}
              busy={sending.isLoading}
              onPass={() => setPassing(card.id)}
            />
          </div>
          {!isConfirm(card) && (
            <div className="text-base font-medium leading-[1.4] text-typography-900">
              {card.text}
            </div>
          )}
          <CardBody
            card={card}
            draft={draftOf(card)}
            onDraft={d => setDrafts(m => ({ ...m, [card.id]: d }))}
            busy={sending.isLoading}
          />
          {passing === card.id && (
            <PassPanel questionId={card.id} onCancel={() => setPassing(null)} />
          )}
        </article>
      ))}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-solid border-[#e0e0e0] bg-white px-4 py-3 text-[13px]">
        <span className="text-typography-900">
          <strong className="font-semibold">{a.ready(ready.length, batch.length)}</strong>
          {allRecommended && <span className="text-typography-700"> · {a.allRecommended}</span>}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-3">
          <button type="button" className={secondaryButton} onClick={onOneByOne}>
            {a.oneAtATime}
          </button>
          <button
            type="button"
            className={`${primaryButton} whitespace-nowrap`}
            disabled={!ready.length || sending.isLoading}
            onClick={send}
          >
            {a.sendN(ready.length)}
          </button>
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
