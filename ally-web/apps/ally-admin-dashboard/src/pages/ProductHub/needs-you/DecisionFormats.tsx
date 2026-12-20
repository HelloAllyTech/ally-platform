import React from "react";

import { TextInput } from "@ally-ui-mono/ui-shared";
import type { HubDecisionAnswer, HubDecisionCard } from "@api/productHubDecisionCards";

import { decisionFormatCopy as c } from "../copy";
import { Button } from "../HubButton";

import type { DecisionDraft } from "../components/DecisionCard";

/**
 * The card formats the shared option list can't draw: rank, scale and allocate. Pick one, yes/no,
 * this-or-that and pick several use the shared card's own options; these three bring an input of
 * their own, and every format ends in the same `HubDecisionAnswer` for ally-be to check.
 */
export interface FormatState {
  order: string[];
  /** Rank: they have put the options in order (the listed order is only a start). */
  touched: boolean;
  value: number | null;
  allocation: Record<string, number>;
}

export const initialFormat = (card: HubDecisionCard): FormatState => ({
  order: card.options.map(o => o.key),
  touched: false,
  value: null,
  allocation: {},
});

export const OWN_INPUT_FORMATS = ["rank", "scale", "allocate"];
export const hasOwnInput = (card: HubDecisionCard) => OWN_INPUT_FORMATS.includes(card.format);

const total = (a: Record<string, number>) => Object.values(a).reduce((n, p) => n + (p || 0), 0);

/** Whether Decide can be pressed: the answer's shape is complete (ally-be checks it again). */
export const formatReady = (card: HubDecisionCard, f: FormatState, d: DecisionDraft): boolean => {
  const note = d.own.trim().length > 0;
  switch (card.format) {
    case "rank":
      return f.touched;
    case "scale":
      return f.value !== null;
    case "allocate":
      return Math.round(total(f.allocation)) === 100;
    case "pick_several": {
      const max = card.formatConfig?.maxPicks;
      if (!d.picked.length) return card.allowFreeText && note;
      return !max || d.picked.length <= max;
    }
    default:
      return d.picked.length > 0 || (card.allowFreeText && note);
  }
};

/** The answer to send for what is on screen. */
export const formatAnswer = (
  card: HubDecisionCard,
  f: FormatState,
  d: DecisionDraft,
): HubDecisionAnswer => {
  const text = d.own.trim() || undefined;
  switch (card.format) {
    case "rank":
      return { order: f.order, text };
    case "scale":
      return { value: f.value ?? undefined, text };
    case "allocate":
      return { allocation: f.allocation, text };
    case "pick_several":
      return d.picked.length ? { optionKeys: d.picked, text } : { text };
    default:
      return d.picked.length ? { optionKey: d.picked[0], text } : { text };
  }
};

/** A decided card in words, for the "Decided" line and history. */
export const answerSummary = (card: HubDecisionCard, a: HubDecisionAnswer | null): string => {
  if (!a) return "";
  const label = (k: string) => card.options.find(o => o.key === k)?.label ?? k;
  const parts: string[] = [];
  if (a.notSure) parts.push(c.unsure);
  if (a.optionKey) parts.push(label(a.optionKey));
  if (a.optionKeys?.length) parts.push(c.picked(a.optionKeys.map(label).join("; ")));
  if (a.order?.length) parts.push(c.ranked(a.order.map(label).join(" › ")));
  if (a.value !== undefined && a.value !== null) parts.push(c.scaled(a.value));
  if (a.allocation)
    parts.push(
      c.allocated(
        Object.entries(a.allocation)
          .filter(([, p]) => Number(p) > 0)
          .map(([k, p]) => `${label(k)} ${p}`)
          .join(", "),
      ),
    );
  if (a.text) parts.push(a.text);
  return parts.join(" · ");
};

const rowClass =
  "flex items-center gap-2.5 border border-solid border-border-light bg-white px-3 py-2 text-sm";

/** Rank: the options as a list, each with Move up and Move down. */
const Rank: React.FC<{
  card: HubDecisionCard;
  state: FormatState;
  onChange: (s: FormatState) => void;
}> = ({ card, state, onChange }) => {
  const label = (k: string) => card.options.find(o => o.key === k)?.label ?? k;
  const move = (i: number, by: -1 | 1) => {
    const order = [...state.order];
    const j = i + by;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    onChange({ ...state, order, touched: true });
  };
  return (
    <div className="flex flex-col gap-2" data-testid="decision-rank">
      <p className="m-0 text-xs text-typography-700">{c.rankHelp}</p>
      <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
        {state.order.map((k, i) => (
          <li key={k} className={rowClass}>
            <span className="w-5 shrink-0 text-typography-700">{i + 1}.</span>
            <span className="min-w-0 flex-1 break-words text-typography-900">{label(k)}</span>
            <Button
              kind="ghost"
              size="sm"
              aria-label={c.moveUp(label(k))}
              disabled={i === 0}
              onClick={() => move(i, -1)}
            >
              ↑
            </Button>
            <Button
              kind="ghost"
              size="sm"
              aria-label={c.moveDown(label(k))}
              disabled={i === state.order.length - 1}
              onClick={() => move(i, 1)}
            >
              ↓
            </Button>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** Scale: one button per value, the two ends named. */
const Scale: React.FC<{
  card: HubDecisionCard;
  state: FormatState;
  onChange: (s: FormatState) => void;
}> = ({ card, state, onChange }) => {
  const { min = 1, max = 5, minLabel, maxLabel } = card.formatConfig ?? {};
  const values = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div className="flex flex-col gap-2" data-testid="decision-scale">
      <p className="m-0 text-xs text-typography-700">{c.scaleHelp}</p>
      <div className="flex flex-wrap items-center gap-2" role="radiogroup">
        {values.map(v => (
          <Button
            key={v}
            kind={state.value === v ? "primary" : "tertiary"}
            size="sm"
            role="radio"
            aria-checked={state.value === v}
            onClick={() => onChange({ ...state, value: v })}
          >
            {v}
          </Button>
        ))}
      </div>
      {(minLabel || maxLabel) && (
        <p className="m-0 flex justify-between text-xs text-typography-700">
          <span>{minLabel ? `${min} = ${minLabel}` : ""}</span>
          <span>{maxLabel ? `${max} = ${maxLabel}` : ""}</span>
        </p>
      )}
    </div>
  );
};

/** Allocate: points for each option, adding up to 100. */
const Allocate: React.FC<{
  card: HubDecisionCard;
  state: FormatState;
  onChange: (s: FormatState) => void;
}> = ({ card, state, onChange }) => {
  const sum = Math.round(total(state.allocation));
  return (
    <div className="flex flex-col gap-2" data-testid="decision-allocate">
      <p className="m-0 text-xs text-typography-700">{c.allocateHelp}</p>
      <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
        {card.options.map(o => (
          <li key={o.key} className={rowClass}>
            <span className="min-w-0 flex-1 break-words text-typography-900">{o.label}</span>
            <div className="w-24">
              <TextInput
                id={`decision-allocate-${card.id}-${o.key}`}
                type="number"
                size="sm"
                min={0}
                max={100}
                inputMode="numeric"
                labelText={c.points(o.label)}
                hideLabel
                value={state.allocation[o.key] ?? ""}
                onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                  const n = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0)));
                  onChange({ ...state, allocation: { ...state.allocation, [o.key]: n } });
                }}
              />
            </div>
          </li>
        ))}
      </ul>
      <p
        data-testid="decision-allocate-total"
        className={`m-0 text-xs ${sum === 100 ? "text-success-600" : "text-typography-700"}`}
      >
        {c.allocateTotal(sum)}
      </p>
    </div>
  );
};

/** The input for rank, scale and allocate cards; nothing for the formats the shared card draws. */
export const FormatInput: React.FC<{
  card: HubDecisionCard;
  state: FormatState;
  onChange: (s: FormatState) => void;
}> = ({ card, state, onChange }) => {
  if (card.format === "rank") return <Rank card={card} state={state} onChange={onChange} />;
  if (card.format === "scale") return <Scale card={card} state={state} onChange={onChange} />;
  if (card.format === "allocate") return <Allocate card={card} state={state} onChange={onChange} />;
  return null;
};
