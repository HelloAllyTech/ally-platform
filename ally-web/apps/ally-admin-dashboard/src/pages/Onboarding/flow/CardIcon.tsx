import React from "react";

/**
 * Screen 1: a small line illustration for each starting point, in the Claude design language:
 * a soft accent disc, ink strokes with round ends, one accent detail. Decorative (`aria-hidden`).
 */
const PATHS: Record<string, React.ReactNode> = {
  // A speech bubble with a heart: someone to talk to.
  support: (
    <>
      <path d="M10 14.5a4.5 4.5 0 0 1 4.5-4.5h19a4.5 4.5 0 0 1 4.5 4.5v12a4.5 4.5 0 0 1-4.5 4.5H22l-7 6v-6h-0.5A4.5 4.5 0 0 1 10 26.5z" />
      <path
        className="ally-flow__icon-accent"
        d="M24 26.5s-6-3.6-6-7.6a3.4 3.4 0 0 1 6-2.1 3.4 3.4 0 0 1 6 2.1c0 4-6 7.6-6 7.6z"
      />
    </>
  ),
  // A house with a lit door: a place, a bed, a service.
  services: (
    <>
      <path d="M8 22.5 24 9l16 13.5" />
      <path d="M12 20v18.5h24V20" />
      <path className="ally-flow__icon-accent" d="M20.5 38.5V28a3.5 3.5 0 0 1 7 0v10.5" />
    </>
  ),
  // A heart held by a hand: giving time and money.
  supporters: (
    <>
      <path
        className="ally-flow__icon-accent"
        d="M24 24s-9-5.4-9-11.4a5 5 0 0 1 9-3 5 5 0 0 1 9 3C33 18.6 24 24 24 24z"
      />
      <path d="M7 33.5h6.5v7H7z" />
      <path d="M13.5 35.5 20 33.5h9a2.8 2.8 0 0 1 0 5.6h-8.5" />
      <path d="M29 37.5 39.5 31a2.6 2.6 0 0 1 3 4.2L30 41.5l-10 1-6.5-2" />
    </>
  ),
  // Three people: your own team.
  team: (
    <>
      <circle cx="24" cy="17" r="5.5" />
      <path d="M13.5 38c0-5.8 4.7-10.5 10.5-10.5S34.5 32.2 34.5 38" />
      <circle className="ally-flow__icon-accent" cx="10.5" cy="22.5" r="3.5" />
      <circle className="ally-flow__icon-accent" cx="37.5" cy="22.5" r="3.5" />
    </>
  ),
  // SS1 S12: steps up to a small flag, a guided session with an end.
  sessions: (
    <>
      <path d="M9 37h10v-8h10v-8h10" />
      <path className="ally-flow__icon-accent" d="M34 21V10l6 3-6 3" />
    </>
  ),
  // A page with lines: a template without a group icon of its own.
  template: (
    <>
      <path d="M6 3.5h8l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 19V5A1.5 1.5 0 0 1 6 3.5z" />
      <path d="M13.5 3.5V8H18" />
      <path d="M8.5 12.5h7M8.5 15.5h5" />
    </>
  ),
  // A blank page with a spark: you decide everything.
  scratch: (
    <>
      <path d="M13 8h16l8 8v24H13z" />
      <path d="M29 8v8h8" />
      <path className="ally-flow__icon-accent" d="M24 22v10M19 27h10" />
    </>
  ),
};

export const CardIcon: React.FC<{ id: string }> = ({ id }) => (
  <span className="ally-flow__icon" aria-hidden="true">
    <svg viewBox="0 0 48 48" width="48" height="48" focusable="false">
      <circle cx="24" cy="24" r="23" className="ally-flow__icon-disc" />
      <g
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {PATHS[id] ?? PATHS.scratch}
      </g>
    </svg>
  </span>
);
