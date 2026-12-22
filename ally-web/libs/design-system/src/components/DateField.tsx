import { forwardRef, useMemo, useRef, useState, type InputHTMLAttributes } from "react";

import * as PopoverPrimitive from "@radix-ui/react-popover";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";

import { useField, Input } from "./Field";
import { cx } from "../lib/cx";
import { stripStyle, type NoStyle } from "../lib/types";

type NativeKind = "time" | "datetime-local";

type CalendarProps = {
  kind?: "date";
  /** Controlled value as `YYYY-MM-DD`; an empty string means no date. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  /** Earliest and latest pickable day, `YYYY-MM-DD`. */
  min?: string;
  max?: string;
  name?: string;
  disabled?: boolean;
  placeholder?: string;
  /** Language for month and weekday names. Defaults to the page language. */
  locale?: string;
  "aria-label"?: string;
};

export type DateFieldProps =
  | (NoStyle<Omit<InputHTMLAttributes<HTMLInputElement>, "type">> & { kind: NativeKind })
  | CalendarProps;

const pad = (n: number) => String(n).padStart(2, "0");
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s?: string): Date | null => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? "");
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/**
 * Date entry with a calendar popover (square, hairline, keyboard-friendly: arrows move by a day or
 * a week, Enter picks). Time and date-time entry keep the platform picker (`kind="time"`).
 * Wrap in Field for a label.
 */
export const DateField = forwardRef<HTMLInputElement, DateFieldProps>((props, ref) => {
  if (props.kind === "time" || props.kind === "datetime-local") {
    const { kind, ...rest } = props;
    return <Input ref={ref} type={kind} {...stripStyle(rest)} />;
  }
  return <CalendarDate {...(props as CalendarProps)} />;
});

function CalendarDate({
  value,
  defaultValue = "",
  onValueChange,
  min,
  max,
  name,
  disabled,
  placeholder = "Pick a date",
  locale,
  "aria-label": ariaLabel,
}: CalendarProps) {
  const f = useField();
  const [inner, setInner] = useState(defaultValue);
  const current = value ?? inner;
  const selected = fromIso(current);
  const minD = fromIso(min);
  const maxD = fromIso(max);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<Date>(() => selected ?? new Date());
  const [focusDay, setFocusDay] = useState<Date>(() => selected ?? new Date());
  const gridRef = useRef<HTMLDivElement>(null);

  const fmt = useMemo(() => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }), [locale]);
  const monthFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }),
    [locale],
  );
  const dayFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale, {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }),
    [locale],
  );
  const weekdays = useMemo(() => {
    const wf = new Intl.DateTimeFormat(locale, { weekday: "short" });
    // 2023-01-01 is a Sunday.
    return Array.from({ length: 7 }, (_, i) => wf.format(new Date(2023, 0, 1 + i)));
  }, [locale]);

  const disabledDay = (d: Date) => (minD ? d < minD : false) || (maxD ? d > maxD : false);
  const commit = (d: Date | null) => {
    const v = d ? toIso(d) : "";
    if (value === undefined) setInner(v);
    onValueChange?.(v);
    setOpen(false);
  };

  const first = new Date(view.getFullYear(), view.getMonth(), 1);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(first, i - first.getDay()));
  const today = new Date();

  const moveFocus = (d: Date) => {
    setFocusDay(d);
    setView(new Date(d.getFullYear(), d.getMonth(), 1));
    requestAnimationFrame(() =>
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${toIso(d)}"]`)?.focus(),
    );
  };
  const onKey = (e: React.KeyboardEvent) => {
    const step: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
    };
    if (e.key in step) {
      e.preventDefault();
      moveFocus(addDays(focusDay, step[e.key]));
    } else if (e.key === "PageUp" || e.key === "PageDown") {
      e.preventDefault();
      const n = e.key === "PageUp" ? -1 : 1;
      moveFocus(new Date(focusDay.getFullYear(), focusDay.getMonth() + n, focusDay.getDate()));
    }
  };
  const shiftMonth = (n: number) => setView(new Date(view.getFullYear(), view.getMonth() + n, 1));

  return (
    <PopoverPrimitive.Root
      open={open}
      onOpenChange={o => {
        setOpen(o);
        if (o) {
          const start = selected ?? new Date();
          setView(new Date(start.getFullYear(), start.getMonth(), 1));
          setFocusDay(start);
        }
      }}
    >
      {name && <input type="hidden" name={name} value={current} />}
      <PopoverPrimitive.Trigger
        id={f?.id}
        disabled={disabled}
        aria-label={ariaLabel}
        aria-describedby={f?.describedBy}
        aria-invalid={f?.invalid || undefined}
        className={cx(
          "flex h-ds-control w-full items-center justify-between gap-ds-2 rounded-ds-control border bg-ds-surface px-ds-3 text-left ds-type-body-compact",
          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
          "disabled:cursor-not-allowed disabled:opacity-60",
          f?.invalid ? "border-ds-danger" : "border-ds-line-strong hover:border-ds-muted",
          selected ? "text-ds-ink" : "text-ds-muted",
        )}
      >
        <span>{selected ? fmt.format(selected) : placeholder}</span>
        <CalendarDays aria-hidden className="h-4 w-4 shrink-0 text-ds-muted" />
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          sideOffset={4}
          align="start"
          onOpenAutoFocus={e => {
            e.preventDefault();
            moveFocus(focusDay);
          }}
          className="z-50 w-72 rounded-ds-control border border-ds-line bg-ds-surface p-ds-3 text-ds-ink shadow-ds-float"
        >
          <div className="mb-ds-2 flex items-center justify-between">
            <button
              type="button"
              aria-label="Previous month"
              onClick={() => shiftMonth(-1)}
              className="inline-flex h-8 w-8 items-center justify-center text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
            >
              <ChevronLeft aria-hidden className="h-4 w-4" />
            </button>
            <div aria-live="polite" className="ds-type-label">
              {monthFmt.format(view)}
            </div>
            <button
              type="button"
              aria-label="Next month"
              onClick={() => shiftMonth(1)}
              className="inline-flex h-8 w-8 items-center justify-center text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
            >
              <ChevronRight aria-hidden className="h-4 w-4" />
            </button>
          </div>
          <div role="grid" aria-label={monthFmt.format(view)} ref={gridRef} onKeyDown={onKey}>
            <div role="row" className="grid grid-cols-7">
              {weekdays.map(w => (
                <div
                  key={w}
                  role="columnheader"
                  className="ds-type-caption py-ds-1 text-center text-ds-muted"
                >
                  {w}
                </div>
              ))}
            </div>
            {Array.from({ length: 6 }, (_, r) => (
              <div key={r} role="row" className="grid grid-cols-7">
                {cells.slice(r * 7, r * 7 + 7).map(d => {
                  const iso = toIso(d);
                  const inMonth = d.getMonth() === view.getMonth();
                  const isSel = selected ? iso === toIso(selected) : false;
                  const isToday = iso === toIso(today);
                  return (
                    <div key={iso} role="gridcell" aria-selected={isSel}>
                      <button
                        type="button"
                        data-day={iso}
                        aria-label={dayFmt.format(d)}
                        aria-current={isToday ? "date" : undefined}
                        disabled={disabledDay(d)}
                        tabIndex={iso === toIso(focusDay) ? 0 : -1}
                        onClick={() => commit(d)}
                        className={cx(
                          "h-8 w-full ds-type-body-compact",
                          "focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent",
                          "disabled:cursor-not-allowed disabled:opacity-40",
                          isSel
                            ? "bg-ds-accent text-ds-on-accent"
                            : cx(
                                "hover:bg-ds-accent-soft",
                                inMonth ? "text-ds-ink" : "text-ds-muted",
                                isToday && "border border-ds-line-strong",
                              ),
                        )}
                      >
                        {d.getDate()}
                      </button>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-ds-2 flex justify-between border-t border-ds-line pt-ds-2">
            <button
              type="button"
              onClick={() => !disabledDay(today) && commit(today)}
              className="ds-type-caption text-ds-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => commit(null)}
              className="ds-type-caption text-ds-muted hover:text-ds-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ds-accent"
            >
              Clear
            </button>
          </div>
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
