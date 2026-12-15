import React from "react";

import type { HubComposerKind } from "@api/productHubFrontDoor";

import { captureCopy as c } from "./captureCopy";

export const CAPTURE_KINDS: HubComposerKind[] = ["note", "opportunity", "question", "bug"];

/** Line icons in the Hub's stroke style (hubIcons.tsx). */
const Line: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <svg
    width={16}
    height={16}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={1.6}
    aria-hidden
  >
    {children}
  </svg>
);

const ICONS: Record<HubComposerKind, React.ReactNode> = {
  note: (
    <Line>
      <path d="M6 3h9l4 4v14H6z" />
      <path d="M9 11h7M9 15h7" />
    </Line>
  ),
  opportunity: (
    <Line>
      <path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z" />
    </Line>
  ),
  question: (
    <Line>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5V14M12 17h.01" />
    </Line>
  ),
  bug: (
    <Line>
      <rect x="8" y="7" width="8" height="12" rx="4" />
      <path d="M9 4l1.5 3M15 4l-1.5 3M4 11h4M16 11h4M4 17h4M16 17h4" />
    </Line>
  ),
};

/**
 * Home's capture control (12-15, owner; canvas "Product Hub · design" › Home & capture): Note ·
 * Opportunity · Question · Bug. The person picks the kind, so no classifier guesses it, and each
 * kind does something different [FP-1361]: a note is saved, an Opportunity is interviewed, a
 * question answered, a bug filed to Bug Hunter. A radio group: arrow keys move the choice.
 */
export const CaptureKinds: React.FC<{
  value: HubComposerKind;
  onChange: (kind: HubComposerKind) => void;
  disabled?: boolean;
}> = ({ value, onChange, disabled }) => {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const move = (from: number, step: number) => {
    const next = (from + step + CAPTURE_KINDS.length) % CAPTURE_KINDS.length;
    onChange(CAPTURE_KINDS[next]);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={c.label}
      data-testid="capture-kinds"
      className="flex max-w-full self-center overflow-x-auto border border-solid border-gray-500 bg-white"
    >
      {CAPTURE_KINDS.map((kind, i) => {
        const on = kind === value;
        return (
          <button
            key={kind}
            ref={el => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            disabled={disabled}
            data-kind={kind}
            onClick={() => onChange(kind)}
            onKeyDown={e => {
              if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                e.preventDefault();
                move(i, -1);
              }
            }}
            className={`flex h-10 shrink-0 cursor-pointer items-center gap-2 border-0 px-4 text-sm disabled:cursor-not-allowed md:px-5 ${
              i > 0 ? "border-l border-solid border-gray-500" : ""
            } ${on ? "bg-gray-900 text-white" : "bg-white text-typography-900 hover:bg-gray-100"}`}
          >
            {ICONS[kind]}
            {c.kinds[kind]}
          </button>
        );
      })}
    </div>
  );
};
