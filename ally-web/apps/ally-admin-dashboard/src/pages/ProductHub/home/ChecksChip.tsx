import React, { useEffect, useId, useRef, useState } from "react";

import type { HubChecksRail } from "@api/productHubInterview";

import { answerFirstCopy, shellCopy } from "../copy";
import { ChecksRail } from "./AnswerFirst";

/**
 * The checks as a chip by the title (board F §3): "9 of 12 settled ▾" opens the same list the
 * checks rail beside the chat showed, so the conversation keeps the width. Escape or a click
 * outside closes it.
 */
export const ChecksChip: React.FC<{ rail: HubChecksRail; className?: string }> = ({
  rail,
  className = "",
}) => {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapRef} className={`relative inline-flex shrink-0 ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={shellCopy.checks.chipLabel(rail.settled, rail.total)}
        onClick={() => setOpen(v => !v)}
        data-testid="checks-chip"
        className="cursor-pointer whitespace-nowrap border-0 bg-success-50 px-2 py-[3px] text-sm font-normal leading-normal text-success-600 hover:bg-success-100"
      >
        {answerFirstCopy.settled(rail.settled, rail.total)}{" "}
        <span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div
          id={id}
          className="absolute left-0 top-full z-30 mt-1 max-h-[60vh] w-[320px] max-w-[calc(100vw-2rem)] overflow-y-auto shadow-[0_2px_6px_rgba(0,0,0,0.12)]"
        >
          <ChecksRail rail={rail} className="w-full border-border-medium" />
        </div>
      )}
    </div>
  );
};
