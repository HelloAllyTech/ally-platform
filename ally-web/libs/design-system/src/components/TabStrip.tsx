import { useRef, type KeyboardEvent, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { useScrollFade } from "../lib/useScrollFade";

export interface TabStripItem {
  value: string;
  label: ReactNode;
  disabled?: boolean;
  /** The id of the panel this tab controls, which the screen renders elsewhere. */
  "aria-controls"?: string;
  /** A count or Tag shown after the label. */
  badge?: ReactNode;
}
export interface TabStripProps {
  items: TabStripItem[];
  value: string;
  onValueChange: (value: string) => void;
  /** Names the tablist for assistive technology. */
  label: string;
  variant?: "underline" | "pill";
  size?: "sm" | "md";
  /** Makes each tab's id `${idPrefix}-${value}`, so a panel can point back with aria-labelledby. */
  idPrefix?: string;
}

/**
 * Tab buttons without bundled panels, for screens whose panels live elsewhere (link them with
 * `aria-controls`). Arrow keys, Home and End move focus and select the tab, wrapping at the ends;
 * only the selected tab is in the tab order. Use `Tabs` when the panels can live inside it.
 */
export function TabStrip({
  items,
  value,
  onValueChange,
  label,
  variant = "underline",
  size = "md",
  idPrefix,
}: TabStripProps) {
  const refs = useRef(new Map<string, HTMLButtonElement>());
  const fade = useScrollFade<HTMLDivElement>();
  const pill = variant === "pill";
  const enabled = items.filter(i => !i.disabled);
  const stopValue = items.some(i => i.value === value && !i.disabled) ? value : enabled[0]?.value;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!enabled.length) return;
    const from = enabled.findIndex(i => refs.current.get(i.value) === document.activeElement);
    const at = from === -1 ? enabled.findIndex(i => i.value === value) : from;
    let next: number;
    if (e.key === "ArrowRight") next = (at + 1) % enabled.length;
    else if (e.key === "ArrowLeft") next = (at - 1 + enabled.length) % enabled.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = enabled.length - 1;
    else return;
    e.preventDefault();
    const target = enabled[next];
    refs.current.get(target.value)?.focus();
    if (target.value !== value) onValueChange(target.value);
  };

  return (
    <div
      ref={fade.ref}
      onScroll={fade.onScroll}
      style={fade.style}
      role="tablist"
      data-pill={pill || undefined}
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cx("flex overflow-x-auto", pill ? "gap-ds-1" : "gap-ds-5 border-b border-ds-line")}
    >
      {items.map(t => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            ref={node => {
              if (node) refs.current.set(t.value, node);
              else refs.current.delete(t.value);
            }}
            type="button"
            role="tab"
            data-pill={pill || undefined}
            id={idPrefix ? `${idPrefix}-${t.value}` : undefined}
            aria-selected={selected}
            aria-controls={t["aria-controls"]}
            tabIndex={t.value === stopValue ? 0 : -1}
            disabled={t.disabled}
            onClick={() => onValueChange(t.value)}
            className={cx(
              "inline-flex shrink-0 items-center gap-ds-2 whitespace-nowrap text-ds-muted max-md:min-h-ds-control transition-[color,background-color,box-shadow] duration-ds-base ease-ds-liquid disabled:cursor-not-allowed disabled:opacity-50",
              "hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent",
              size === "sm" ? "ds-type-caption" : "ds-type-label",
              pill
                ? cx(
                    "rounded-ds-full",
                    size === "sm" ? "px-ds-2 py-ds-1" : "px-ds-3 py-ds-1",
                    selected ? "bg-ds-accent-soft text-ds-ink" : "hover:bg-ds-sunken",
                  )
                : cx(
                    "-mb-px border-b-2",
                    size === "sm" ? "pb-ds-1" : "pb-ds-2",
                    selected ? "border-ds-accent text-ds-ink" : "border-transparent",
                  ),
            )}
          >
            {t.label}
            {t.badge}
          </button>
        );
      })}
    </div>
  );
}
