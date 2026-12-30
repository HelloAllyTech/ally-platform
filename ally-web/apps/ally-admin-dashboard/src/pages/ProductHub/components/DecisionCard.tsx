import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";

import { Button as DsButton, Input, RowButton, Textarea } from "@ally-ui-mono/design-system";

import { decisionCardCopy as dc } from "../copy";

/**
 * One shared decision card (board A, "One card for everything that waits on you"): questions,
 * confirms, "Not quite", a leader to pick, a bet to decide, a passed question, a Pieces review and
 * the PRD's new material are all options plus a way to correct them. Its parts, top to bottom:
 *
 * 1. the context line: what kind it is, what it belongs to, how long it has waited;
 * 2. the question, one sentence;
 * 3. options as rows (radio for one, checkbox for several); at most one is Recommended, with its
 *    reason and source chips, and it starts picked;
 * 4. "Something else, or correct it": one box under the options (the correction on a confirm, the
 *    reason on a decline, the only input when nothing can be proposed);
 * 5. the actions: one primary button that says what happens, then the moves that apply (moves
 *    that don't apply are left out, not greyed).
 *
 * Once answered it folds to one line in place: "✓ Answered: … · Undo" [FP-1425: immediate,
 * unambiguous feedback]. Variants are data, not designs: callers pass options and moves.
 */

/** `pass` is an action on another card (Pass to…), not something to answer: grey, no question. */
export type DecisionCardKind = "question" | "confirm" | "decision" | "review" | "pass";

export interface DecisionOption {
  /** What the option stands for; what `picked` holds. */
  key: string;
  label: string;
  description?: string | null;
  recommended?: boolean;
  reason?: string | null;
  sources?: string[];
}

export interface DecisionDraft {
  picked: string[];
  own: string;
}

export interface DecisionMove {
  label: string;
  onSelect: () => void;
  /** Pass to… and Pass on… are blue; the rest are quiet. */
  tone?: "link" | "quiet";
  disabled?: boolean;
}

/** The best guess, already picked [chunk 10q: one recommended option per card]. */
export const firstDraft = (options: DecisionOption[], multi = false): DecisionDraft => {
  const rec = options.filter(o => o.recommended).map(o => o.key);
  return { picked: multi ? rec : rec.slice(0, 1), own: "" };
};

const KIND_TONE: Record<DecisionCardKind, string> = {
  question: "bg-purple-200 text-purple-700",
  confirm: "bg-warning-50 text-warning-600",
  decision: "bg-success-50 text-success-600",
  review: "bg-primary-100 text-primary-600",
  pass: "bg-background-tertiary text-gray-700",
};

export const SourceChip: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="inline-flex items-center whitespace-nowrap border border-solid border-border-light bg-background-secondary px-1.5 text-xs leading-[18px] text-gray-700">
    {children}
  </span>
);

export const Chips: React.FC<{ chips?: string[] | null }> = ({ chips }) =>
  chips?.length ? (
    <span className="inline-flex flex-wrap gap-1 align-[1px]">
      {chips.map(x => (
        <SourceChip key={x}>{x}</SourceChip>
      ))}
    </span>
  ) : null;

/** One answer as a row: radio or checkbox, label, what it means, and Recommended with why. */
export const OptionRow: React.FC<{
  option: DecisionOption;
  multi: boolean;
  checked: boolean;
  disabled?: boolean;
  onToggle: () => void;
}> = ({ option: o, multi, checked, disabled, onToggle }) => (
  <div
    className={`border border-solid ${
      checked ? "border-ds-accent bg-ds-accent-soft" : "border-ds-line-strong bg-ds-surface"
    }`}
  >
    <RowButton
      role={multi ? "checkbox" : "radio"}
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
    >
      {multi ? (
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center ${
            checked ? "bg-primary-500" : "border border-solid border-border-dark bg-white"
          }`}
        >
          {checked && (
            <svg width="12" height="12" viewBox="0 0 12 12">
              <path
                d="M2.5 6.2l2.3 2.3 4.7-5"
                fill="none"
                stroke="currentColor"
                className="text-white"
                strokeWidth="1.8"
              />
            </svg>
          )}
        </span>
      ) : (
        <span
          aria-hidden="true"
          className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-solid ${
            checked ? "border-primary-500" : "border-border-dark"
          } bg-white`}
        >
          {checked && <span className="h-2 w-2 rounded-full bg-primary-500" />}
        </span>
      )}
      <span className="min-w-0 flex-1 break-words">
        <span className="block text-sm">{o.label}</span>
        {o.description && (
          <span className="block text-xs leading-[1.4] text-typography-700">{o.description}</span>
        )}
        {o.recommended && (
          <span className="mt-1.5 block text-xs leading-[1.45] text-gray-700">
            <span className="whitespace-nowrap bg-primary-500 px-1.5 text-xs leading-[18px] text-white">
              {dc.recommended}
            </span>
            {o.reason ? <span> {o.reason}</span> : null} <Chips chips={o.sources} />
          </span>
        )}
      </span>
    </RowButton>
  </div>
);

/** The card once answered: "✓ Answered: … · Undo", in place. */
export const AnsweredLine: React.FC<{
  text: React.ReactNode;
  /** The question, on hover. */
  title?: string;
  onUndo?: () => void;
  label?: string;
}> = ({ text, title, onUndo, label = dc.answered }) => (
  <div
    data-testid="decision-answered"
    title={title}
    className="flex flex-wrap items-baseline gap-2.5 border border-solid border-border-light bg-white px-4 py-2.5 text-sm"
  >
    <span aria-hidden="true" className="font-semibold text-success-400">
      ✓
    </span>
    <span className="text-typography-700">{label}</span>
    <span className="min-w-0 flex-1 break-words text-typography-900">{text}</span>
    {onUndo && (
      <DsButton variant="ghost" size="sm" onClick={onUndo}>
        {dc.undo}
      </DsButton>
    )}
  </div>
);

/**
 * 12-24: Decisions labels each card itself: what it passes here stands in place of the card's own
 * "Decision" chip (`true`: the page says what it is, so the card shows no chip).
 */
export const CardLabelled = createContext<React.ReactNode>(false);

export interface DecisionCardProps {
  kind: DecisionCardKind;
  /** What the item is, in place of the kind's own word. */
  kindLabel?: string;
  /** The context line after the kind: what it belongs to, who passed it, what it settles. */
  context?: React.ReactNode;
  /** How long it has waited ("2 h"). */
  age?: string | null;
  question?: React.ReactNode;
  /** A small line under the question (why, or what picking means). */
  hint?: React.ReactNode;
  /** Someone's words: a passer's note, an owner's reason (purple edge). */
  quote?: React.ReactNode;
  /** Anything to read before the options (what research found, a preview). */
  before?: React.ReactNode;
  options: DecisionOption[];
  multi?: boolean;
  /** Controlled draft; without it the card keeps its own, starting on the Recommended option. */
  draft?: DecisionDraft;
  onDraft?: (d: DecisionDraft) => void;
  /** The box's label and placeholder; `false` leaves it out. */
  box?: string | false;
  /** The box is the only input (nothing to propose): a textarea. */
  boxMultiline?: boolean;
  /** Under the box and before the actions (a people list, a note). */
  after?: React.ReactNode;
  /** The primary button: its words follow the draft. Omitted on a round that sends together. */
  primary?: {
    label: string | ((d: DecisionDraft) => string);
    onConfirm: (d: DecisionDraft) => void;
    /** Default: something picked or typed. */
    ready?: (d: DecisionDraft) => boolean;
  };
  moves?: (DecisionMove | null | false | undefined)[];
  /** At the far end of the actions row ("Then 2 more"). */
  trailing?: React.ReactNode;
  busy?: boolean;
  /** Opened from a link: a blue left edge. */
  highlight?: boolean;
  /** Needs you, Home and the right column: 15px question, tighter rows. */
  compact?: boolean;
  id?: string;
  testId?: string;
  ariaLabel?: string;
  className?: string;
}

const kindOf = (k: DecisionCardKind) => dc.kind[k];

export const DecisionCard: React.FC<DecisionCardProps> = ({
  kind,
  kindLabel,
  context,
  age,
  question,
  hint,
  quote,
  before,
  options,
  multi = false,
  draft: controlled,
  onDraft,
  box = dc.somethingElse,
  boxMultiline = false,
  after,
  primary,
  moves,
  trailing,
  busy,
  highlight,
  compact,
  id,
  testId = "decision-card",
  ariaLabel,
  className = "",
}) => {
  const uid = useId();
  const labelled = useContext(CardLabelled);
  const [own, setOwn] = useState<DecisionDraft>(() => firstDraft(options, multi));
  const draft = controlled ?? own;
  const setDraft = (d: DecisionDraft) => (onDraft ? onDraft(d) : setOwn(d));
  // An uncontrolled card whose options arrive later (people loading) starts on the new Recommended.
  const optionKeys = options.map(o => o.key).join("\u0000");
  const seeded = useRef(optionKeys);
  useEffect(() => {
    if (controlled || seeded.current === optionKeys) return;
    seeded.current = optionKeys;
    setOwn(d =>
      d.picked.some(k => options.some(o => o.key === k))
        ? d
        : { ...firstDraft(options, multi), own: d.own },
    );
  }, [optionKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  const label =
    ariaLabel ?? `${kindOf(kind)}${typeof question === "string" ? `: ${question}` : ""}`.trim();
  const ready = primary?.ready ?? (d => d.picked.length > 0 || d.own.trim().length > 0);
  const toggle = (key: string) => {
    const on = draft.picked.includes(key);
    // One answer is a radio: clicking the picked one keeps it (prod 12-11: a click on a confirm
    // card's preselected answer cleared it, and Confirm went off with nothing sent).
    if (!multi && on) return;
    setDraft({
      ...draft,
      picked: multi ? (on ? draft.picked.filter(x => x !== key) : [...draft.picked, key]) : [key],
    });
  };
  const shownMoves = (moves ?? []).filter((m): m is DecisionMove => !!m);

  return (
    <article
      id={id}
      aria-label={label}
      data-testid={testId}
      className={`flex flex-col border border-solid border-border-light ${
        kind === "pass" ? "border-l-[3px] border-l-border-dark bg-background-secondary" : "bg-white"
      } ${
        compact ? "gap-2 px-3.5 py-3" : "gap-2.5 px-4 py-3.5"
      } ${highlight ? "border-l-[3px] border-l-primary-500" : ""} ${className}`}
    >
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        {labelled || (
          <span
            className={`whitespace-nowrap px-1.5 py-px text-xs font-semibold ${KIND_TONE[kind]}`}
            data-testid="decision-kind"
          >
            {kindLabel ?? kindOf(kind)}
          </span>
        )}
        {context && (
          <span className="min-w-0 flex-1 break-words text-sm text-typography-700">{context}</span>
        )}
        {age && (
          <span className="ml-auto whitespace-nowrap text-xs text-typography-500">{age}</span>
        )}
      </div>
      {question && (
        <div
          className={`break-words font-medium leading-[1.4] text-typography-900 ${
            compact ? "text-md" : "text-base"
          }`}
          data-testid="decision-question"
        >
          {question}
        </div>
      )}
      {quote && (
        <div className="break-words border-0 border-l-[3px] border-solid border-purple-600 bg-background-secondary px-2.5 py-1.5 text-sm text-gray-700">
          {quote}
        </div>
      )}
      {hint && <div className="text-xs leading-[1.45] text-typography-700">{hint}</div>}
      {before}
      {options.length > 0 && (
        <div
          role={multi ? "group" : "radiogroup"}
          aria-label={typeof question === "string" ? question : kindOf(kind)}
          className="flex flex-col gap-1.5"
        >
          {options.map(o => (
            <OptionRow
              key={o.key}
              option={o}
              multi={multi}
              checked={draft.picked.includes(o.key)}
              disabled={busy}
              onToggle={() => toggle(o.key)}
            />
          ))}
        </div>
      )}
      {box !== false &&
        (boxMultiline ? (
          <>
            <label htmlFor={`${uid}-box`} className="sr-only">
              {box}
            </label>
            <Textarea
              id={`${uid}-box`}
              rows={3}
              maxLength={4000}
              value={draft.own}
              disabled={busy}
              placeholder={box}
              onChange={e => setDraft({ ...draft, own: e.target.value })}
            />
          </>
        ) : (
          <div className="flex items-center gap-1.5 border border-dashed border-border-dark bg-white py-0.5 pl-2.5 pr-0.5">
            <label htmlFor={`${uid}-box`} className="sr-only">
              {box}
            </label>
            <span className="min-w-0 flex-1">
              <Input
                id={`${uid}-box`}
                value={draft.own}
                maxLength={4000}
                disabled={busy}
                placeholder={box}
                onChange={e => setDraft({ ...draft, own: e.target.value })}
                onKeyDown={e => {
                  if (e.key === "Enter" && primary && ready(draft) && !busy) {
                    e.preventDefault();
                    primary.onConfirm(draft);
                  }
                }}
              />
            </span>
          </div>
        ))}
      {after}
      {(primary || shownMoves.length > 0 || trailing) && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {primary && (
            <DsButton
              variant="primary"
              size="sm"
              disabled={busy || !ready(draft)}
              onClick={() => primary.onConfirm(draft)}
            >
              {typeof primary.label === "function" ? primary.label(draft) : primary.label}
            </DsButton>
          )}
          {shownMoves.map(m => (
            <DsButton
              key={m.label}
              variant={m.tone === "link" ? "link" : "ghost"}
              size="sm"
              disabled={busy || m.disabled}
              onClick={m.onSelect}
            >
              {m.label}
            </DsButton>
          ))}
          {trailing && (
            <>
              <span className="flex-1" />
              <span className="text-sm text-typography-700">{trailing}</span>
            </>
          )}
        </div>
      )}
    </article>
  );
};

/** What one card says once answered: the picked labels and own words. */
export const draftSummary = (options: DecisionOption[], d: DecisionDraft): string =>
  [...d.picked.map(k => options.find(o => o.key === k)?.label ?? k), d.own.trim() || null]
    .filter(Boolean)
    .join(" · ");

/** The answer a free-text API takes: picked labels, then own words. */
export const draftAnswer = (options: DecisionOption[], d: DecisionDraft): string =>
  [...d.picked.map(k => options.find(o => o.key === k)?.label ?? k), d.own.trim() || null]
    .filter(Boolean)
    .join("; ");

/** How long an answered card can be undone before it is sent (board B: "Undo"). */
export const UNDO_MS = 8000;

interface Pending {
  run: () => Promise<unknown>;
  timer: number;
}

/**
 * Answers that wait a moment before they are sent, so "Undo" on the folded line can take them
 * back. Leaving the page, or closing the tab, sends whatever is still waiting; a send that fails brings the card back
 * with the error [BL-0062: roll back on failure and say why].
 */
export const useUndoableSend = (ms = UNDO_MS) => {
  const pending = useRef(new Map<string, Pending>());
  const [waiting, setWaiting] = useState<Set<string>>(new Set());
  const drop = useCallback((key: string) => {
    pending.current.delete(key);
    setWaiting(s => {
      if (!s.has(key)) return s;
      const n = new Set(s);
      n.delete(key);
      return n;
    });
  }, []);
  const fire = useCallback(
    (key: string) => {
      const p = pending.current.get(key);
      if (!p) return;
      window.clearTimeout(p.timer);
      drop(key);
      void p.run();
    },
    [drop],
  );
  const schedule = useCallback(
    (key: string, run: () => Promise<unknown>) => {
      const old = pending.current.get(key);
      if (old) window.clearTimeout(old.timer);
      const timer = window.setTimeout(() => fire(key), ms);
      pending.current.set(key, { run, timer });
      setWaiting(s => new Set(s).add(key));
    },
    [fire, ms],
  );
  const undo = useCallback(
    (key: string) => {
      const p = pending.current.get(key);
      if (p) window.clearTimeout(p.timer);
      drop(key);
    },
    [drop],
  );
  useEffect(() => {
    const map = pending.current;
    const sendAll = () => [...map.keys()].forEach(fire);
    // 12-30: a tab closed or reloaded inside the wait lost the answer without a word. A phone
    // only says the page is hidden; elsewhere the browser's own question gives the send its time.
    const onHidden = () => {
      if (document.visibilityState === "hidden") sendAll();
    };
    const onClose = (e: BeforeUnloadEvent) => {
      if (!map.size) return;
      sendAll();
      e.preventDefault();
    };
    document.addEventListener("visibilitychange", onHidden);
    window.addEventListener("beforeunload", onClose);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      window.removeEventListener("beforeunload", onClose);
      sendAll();
    };
  }, [fire]);
  return { schedule, undo, waiting };
};
