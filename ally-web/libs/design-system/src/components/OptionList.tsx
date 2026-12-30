import { useEffect, useId, useRef, useState } from "react";

import { OptionCard } from "./OptionCard";
import { isTypingTarget, optionKey } from "../lib/keys";

export interface OptionListItem {
  id: string;
  label: string;
  hint?: string;
  disabled?: boolean;
}

/** How long a picked option shows its tick before the screen moves on. */
export const AUTO_ADVANCE_MS = 380;

export interface OptionListProps {
  options: OptionListItem[];
  /** Called a moment after the pick (see `AUTO_ADVANCE_MS`), so the tick is seen first. */
  onChoose: (option: OptionListItem) => void;
  selected?: string | null;
  disabled?: boolean;
  /** Names the group for screen readers. */
  label: string;
  /** Announced to screen readers, e.g. "Press A, B or C to choose" (see `keysHintFor`). */
  keysHint?: string;
  /** Turn letter keys off, e.g. while another list on the screen owns them. */
  letterKeys?: boolean;
}

/**
 * Lettered single-choice options. Picking one (click, or its letter key) shows a tick, then calls
 * `onChoose`. Arrow keys move between options, Enter or Space picks the focused one, and letter keys
 * work while the list is on screen unless focus is in a text field.
 */
export function OptionList({
  options,
  onChoose,
  selected = null,
  disabled = false,
  label,
  keysHint,
  letterKeys = true,
}: OptionListProps) {
  const hintId = useId();
  const [picked, setPicked] = useState<string | null>(selected);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const choose = useRef<(option: OptionListItem) => void>(() => undefined);
  const root = useRef<HTMLDivElement>(null);

  // A new `selected` from the parent replaces the local pick.
  const [shown, setShown] = useState(selected);
  if (shown !== selected) {
    setShown(selected);
    setPicked(selected);
  }
  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    choose.current = option => {
      if (disabled || option.disabled || timer.current) return;
      setPicked(option.id);
      timer.current = setTimeout(() => {
        timer.current = undefined;
        onChoose(option);
      }, AUTO_ADVANCE_MS);
    };
  });

  useEffect(() => {
    if (!letterKeys || disabled) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key.length !== 1) return;
      const target = event.target as HTMLElement | null;
      if (isTypingTarget(target) && !root.current?.contains(target)) return;
      const index = event.key.toUpperCase().charCodeAt(0) - 65;
      const option = options[index];
      if (index >= 0 && option) {
        event.preventDefault();
        refs.current[index]?.focus();
        choose.current(option);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [options, letterKeys, disabled]);

  const move = (from: number, by: number) => {
    const n = options.length;
    for (let step = 1; step <= n; step += 1) {
      const next = (from + by * step + n) % n;
      if (!options[next].disabled) {
        refs.current[next]?.focus();
        return;
      }
    }
  };

  const tabStop = picked ?? options.find(o => !o.disabled)?.id;

  return (
    <div
      ref={root}
      role="radiogroup"
      aria-label={label}
      aria-describedby={keysHint ? hintId : undefined}
      className="flex flex-col gap-ds-3"
    >
      {keysHint && (
        <span id={hintId} className="sr-only">
          {keysHint}
        </span>
      )}
      {options.map((option, index) => (
        <OptionCard
          key={option.id}
          ref={el => {
            refs.current[index] = el;
          }}
          keyed
          data-ds="option-row"
          role="radio"
          aria-checked={picked === option.id}
          aria-pressed={undefined}
          tabIndex={tabStop === option.id ? 0 : -1}
          disabled={disabled || option.disabled}
          onClick={() => choose.current(option)}
          onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowRight") {
              event.preventDefault();
              move(index, 1);
            } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
              event.preventDefault();
              move(index, -1);
            } else if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              choose.current(option);
            }
          }}
          selected={picked === option.id}
        >
          <kbd
            data-ds="option-key"
            className="ds-type-code hidden h-6 min-w-6 items-center justify-center border border-ds-line-strong bg-ds-surface px-ds-1 text-ds-ink-2 sm:inline-flex"
          >
            {optionKey(index)}
          </kbd>
          <span className="flex min-w-0 flex-col">
            <span className="ds-type-body">{option.label}</span>
            {option.hint && (
              <span className="ds-type-body-compact text-ds-muted">{option.hint}</span>
            )}
          </span>
          {picked === option.id && (
            <span aria-hidden className="text-ds-accent-text">
              ✓
            </span>
          )}
        </OptionCard>
      ))}
    </div>
  );
}
