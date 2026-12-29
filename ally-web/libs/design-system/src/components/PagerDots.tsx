import { useEffect, useRef } from "react";

import { cx } from "../lib/cx";
import { useReducedMotion } from "../motion/useReducedMotion";

export interface PagerDotsProps {
  /** Names the group, e.g. "Pick an example". */
  "aria-label": string;
  /** One entry per page: `label` names its button. */
  items: { key: string; label: string; "data-testid"?: string }[];
  /** Index of the current page. */
  current: number;
  onSelect: (index: number) => void;
  /** With `dwellMs`: the current bar fills over that many milliseconds, then `onElapsed` runs. */
  dwellMs?: number;
  onElapsed?: () => void;
  /** Freezes the filling bar. */
  paused?: boolean;
  /** Forwarded to the filling bar of the current page. */
  "data-fill-testid"?: string;
}

/**
 * A row of thin bars that picks a page, like story progress: the current bar fills up as its time
 * runs out, then `onElapsed` moves on. Under reduced motion the current bar is simply full.
 */
export function PagerDots({
  "aria-label": ariaLabel,
  items,
  current,
  onSelect,
  dwellMs,
  onElapsed,
  paused = false,
  "data-fill-testid": fillTestId,
}: PagerDotsProps) {
  const reduced = useReducedMotion();
  const fill = useRef<HTMLSpanElement | null>(null);
  const anim = useRef<Animation | null>(null);
  const elapsed = useRef(onElapsed);
  useEffect(() => {
    elapsed.current = onElapsed;
  });
  const timed = dwellMs !== undefined && !reduced;

  useEffect(() => {
    const node = fill.current;
    if (!node || !timed || typeof node.animate !== "function") return undefined;
    const a = node.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: dwellMs,
      easing: "linear",
      fill: "forwards",
    });
    a.onfinish = () => elapsed.current?.();
    anim.current = a;
    return () => {
      a.onfinish = null;
      a.cancel();
      anim.current = null;
    };
  }, [current, dwellMs, timed]);

  useEffect(() => {
    if (paused) anim.current?.pause();
    else anim.current?.play();
  }, [paused, current]);

  return (
    <div role="group" aria-label={ariaLabel} className="flex">
      {items.map((item, i) => (
        <button
          key={item.key}
          type="button"
          aria-label={item.label}
          aria-current={i === current}
          data-testid={item["data-testid"]}
          onClick={() => onSelect(i)}
          className={cx(
            "group relative h-6 w-[26px] cursor-pointer bg-transparent p-0",
            "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ds-accent",
          )}
        >
          <span
            aria-hidden
            className="absolute left-1 right-1 top-2.5 h-[3px] bg-ds-line-strong group-hover:bg-ds-muted"
          />
          <span
            ref={i === current ? fill : undefined}
            aria-hidden
            data-testid={i === current ? fillTestId : undefined}
            onAnimationEnd={i === current ? () => elapsed.current?.() : undefined}
            className={cx(
              "absolute left-1 right-1 top-2.5 h-[3px] origin-left bg-ds-accent",
              i === current && (timed ? "scale-x-0" : "scale-x-100"),
              i !== current && "scale-x-0",
            )}
          />
        </button>
      ))}
    </div>
  );
}
