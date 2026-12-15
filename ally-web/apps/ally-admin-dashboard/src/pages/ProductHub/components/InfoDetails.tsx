import React, { useEffect, useId, useRef, useState } from "react";

import { TooltipIcon } from "@assets";

/**
 * 12-14: background a reader rarely needs (what the Hub searched, the sources it looked at) behind
 * an ⓘ. Hovering shows it; clicking pins it open until a click elsewhere or Escape.
 */
export const InfoDetails: React.FC<{
  label: string;
  items: string[];
  testId?: string;
  align?: "left" | "right";
}> = ({ label, items, testId, align = "left" }) => {
  const [hover, setHover] = useState(false);
  const [pinned, setPinned] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  const id = useId();
  const open = hover || pinned;

  useEffect(() => {
    if (!pinned) return undefined;
    const away = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setPinned(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setPinned(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [pinned]);

  if (!items.length) return null;
  return (
    <span
      ref={box}
      className="relative inline-flex items-center"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      data-testid={testId}
    >
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={id}
        title={label}
        onClick={() => setPinned(v => !v)}
        className="inline-flex cursor-pointer items-center border-0 bg-transparent p-0.5 text-typography-500 hover:text-typography-900"
      >
        <TooltipIcon />
      </button>
      {open && (
        <span
          id={id}
          role="dialog"
          aria-label={label}
          className={`absolute top-full z-20 mt-1 flex w-[320px] max-w-[80vw] flex-col gap-1.5 border border-solid border-border-light bg-white px-3.5 py-3 font-sans shadow-md ${
            align === "right" ? "right-0" : "left-0"
          }`}
        >
          <span className="text-xs font-semibold text-typography-900">{label}</span>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-xs text-typography-700">
            {items.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </span>
      )}
    </span>
  );
};
