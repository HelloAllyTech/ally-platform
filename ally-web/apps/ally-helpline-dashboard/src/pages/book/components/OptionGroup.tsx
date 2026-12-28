import { type CSSProperties, type KeyboardEvent, type ReactNode, useId, useRef } from "react";

import { Button } from "@ally-ui-mono/design-system";

export type Option<T extends string | number> = {
  value: T;
  label: ReactNode;
  hint?: ReactNode;
  /** Applied to the option itself — e.g. a font option rendered in its own face. */
  style?: CSSProperties;
  attrs?: Record<string, string>;
};

/**
 * An accessible single-choice group built from buttons (role="radio"), so each
 * option can look like what it does — a swatch, a typeface — which a native
 * radio or <select> can't. Arrow keys move and select, as in a native radio
 * group; only the selected option is in the Tab order.
 */
export const OptionGroup = <T extends string | number>({
  label,
  value,
  options,
  onChange,
  columns,
  variant = "pill",
}: {
  label: string;
  value: T | null;
  options: Option<T>[];
  onChange: (value: T) => void;
  columns?: number;
  variant?: "pill" | "card";
}) => {
  const labelId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    options.findIndex(o => o.value === value),
  );

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const delta =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    let next = -1;
    if (delta) next = (i + delta + options.length) % options.length;
    if (e.key === "Home") next = 0;
    if (e.key === "End") next = options.length - 1;
    if (next < 0) return;
    e.preventDefault();
    e.stopPropagation();
    onChange(options[next].value);
    refs.current[next]?.focus();
  };

  return (
    <div className="book-options">
      <div id={labelId} className="book-options__label">
        {label}
      </div>
      <div
        role="radiogroup"
        aria-labelledby={labelId}
        className={`book-options__list book-options__list--${variant}`}
        style={columns ? ({ "--book-option-cols": columns } as CSSProperties) : undefined}
      >
        {options.map((o, i) => {
          const checked = o.value === value;
          return (
            <Button
              key={String(o.value)}
              ref={el => {
                refs.current[i] = el;
              }}
              variant={checked ? "primary" : "secondary"}
              size="sm"
              role="radio"
              aria-checked={checked}
              tabIndex={i === selectedIndex ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={e => onKeyDown(e, i)}
              {...o.attrs}
            >
              <span className="flex flex-col items-center">
                <span className="book-option__label" style={o.style}>
                  {o.label}
                </span>
                {o.hint && <span className="book-option__hint">{o.hint}</span>}
              </span>
            </Button>
          );
        })}
      </div>
    </div>
  );
};
