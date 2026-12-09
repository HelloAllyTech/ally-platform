import React from "react";

/** A heart `w` wide, centred on (x, y): the support icon's heart, at any size. */
const heart = (x: number, y: number, w: number) => {
  const n = (v: number) => +v.toFixed(2);
  const h = w / 2;
  const r = n(h * 0.57);
  return [
    `M${x} ${n(y + h * 0.75)}`,
    `s-${h} -${n(h * 0.6)} -${h} -${n(h * 1.27)}`,
    `a${r} ${r} 0 0 1 ${h} -${n(h * 0.35)}`,
    `${r} ${r} 0 0 1 ${h} ${n(h * 0.35)}`,
    `c0 ${n(h * 0.67)} -${h} ${n(h * 1.27)} -${h} ${n(h * 1.27)}z`,
  ].join(" ");
};

/**
 * Screen 1 and the landing page: a small line illustration for each starting point, in the Claude
 * design language: a soft accent disc, ink strokes with round ends, one accent detail. Every
 * template has its own; a template from the catalogue without one wears its group's (`iconOf`).
 * Decorative (`aria-hidden`).
 */
const PATHS: Record<string, React.ReactNode> = {
  // ── Groups: the fallback for a template without its own icon. ──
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
  services_group: (
    <>
      <path d="M8 22.5 24 9l16 13.5" />
      <path d="M12 20v18.5h24V20" />
      <path className="ally-flow__icon-accent" d="M20.5 38.5V28a3.5 3.5 0 0 1 7 0v10.5" />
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
      <path d="M15 9.5h13l6 6v22a1.5 1.5 0 0 1-1.5 1.5h-17a1.5 1.5 0 0 1-1.5-1.5V11A1.5 1.5 0 0 1 15 9.5z" />
      <path d="M28 9.5v6h6" />
      <path className="ally-flow__icon-accent" d="M18.5 23h11M18.5 28h11M18.5 33h7" />
    </>
  ),
  // A blank page with a plus: you decide everything.
  scratch: (
    <>
      <path d="M13 8h16l8 8v24H13z" />
      <path d="M29 8v8h8" />
      <path className="ally-flow__icon-accent" d="M24 22v10M19 27h10" />
    </>
  ),

  // ── Templates: one each. ──
  // A phone with a signal: a line people can call at any hour.
  helpline: (
    <>
      <path d="M15 12.5h5l2.5 6-3.2 2.2a14 14 0 0 0 8 8l2.2-3.2 6 2.5v5a2.5 2.5 0 0 1-2.7 2.5C21.5 34.3 13.7 26.5 12.5 15.2A2.5 2.5 0 0 1 15 12.5z" />
      <path
        className="ally-flow__icon-accent"
        d="M27 11a9.5 9.5 0 0 1 9.5 9.5M27 16a4.5 4.5 0 0 1 4.5 4.5"
      />
    </>
  ),
  // An armchair with a heart: a practice, a room to talk in.
  practice: (
    <>
      <path d="M14 24.5V18a4 4 0 0 1 4-4h12a4 4 0 0 1 4 4v6.5" />
      <path d="M11 26a3 3 0 0 1 6 0v3h14v-3a3 3 0 0 1 6 0v8H11z" />
      <path d="M14 34v3.5M34 34v3.5" />
      <path className="ally-flow__icon-accent" d={heart(24, 19, 7)} />
    </>
  ),
  // A map pin: help near where people live.
  mh_directory: (
    <>
      <path d="M24 33.5s-8.5-7.8-8.5-14a8.5 8.5 0 0 1 17 0c0 6.2-8.5 14-8.5 14z" />
      <path d="M16 34c-3 .7-5 1.8-5 3 0 2.2 5.8 4 13 4s13-1.8 13-4c0-1.2-2-2.3-5-3" />
      <circle className="ally-flow__icon-accent" cx="24" cy="19.5" r="3.2" />
    </>
  ),
  // People in a circle: a group that meets.
  support_groups: (
    <>
      <circle cx="24" cy="12" r="3.2" />
      <circle cx="12" cy="24" r="3.2" />
      <circle cx="36" cy="24" r="3.2" />
      <circle cx="24" cy="36" r="3.2" />
      <circle className="ally-flow__icon-accent" cx="24" cy="24" r="5.5" />
    </>
  ),
  // A grown-up and a child, with a heart: families and carers.
  carers: (
    <>
      <circle cx="18" cy="17" r="4" />
      <path d="M11 38v-6.5a7 7 0 0 1 14 0V38" />
      <circle cx="31.5" cy="24" r="3" />
      <path d="M26.5 38v-3.5a5 5 0 0 1 10 0V38" />
      <path className="ally-flow__icon-accent" d={heart(31.5, 13, 7)} />
    </>
  ),
  // A calendar with a clock: a first appointment, and the wait.
  waitlist: (
    <>
      <path d="M34 22v-6.5a1.5 1.5 0 0 0-1.5-1.5h-20a1.5 1.5 0 0 0-1.5 1.5v18a1.5 1.5 0 0 0 1.5 1.5H22" />
      <path d="M11 20h23M16.5 11v5M28.5 11v5" />
      <circle className="ally-flow__icon-accent" cx="31.5" cy="31" r="7" />
      <path className="ally-flow__icon-accent" d="M31.5 27.5V31l2.5 2" />
    </>
  ),
  // Stairs and a sun: small steps up.
  ssi_small_steps: (
    <>
      <path d="M9 37h8v-6h8v-6h8v-6h6" />
      <path d="M9 37h30" />
      <circle className="ally-flow__icon-accent" cx="16" cy="16" r="4" />
    </>
  ),
  // A hand mirror with a heart: kind words for yourself.
  ssi_be_kind: (
    <>
      <circle cx="24" cy="19" r="9.5" />
      <path d="M24 28.5V37M20.5 39.5h7" />
      <path className="ally-flow__icon-accent" d={heart(24, 18, 8)} />
    </>
  ),
  // A child with a cloud above: a worry.
  ssi_worried_child: (
    <>
      <circle cx="24" cy="25" r="4.5" />
      <path d="M15.5 39.5v-2a8.5 8.5 0 0 1 17 0v2" />
      <path
        className="ally-flow__icon-accent"
        d="M18.5 17h11a3 3 0 0 0 .3-6 4.3 4.3 0 0 0-8.2-1.2 3.6 3.6 0 0 0-3.1 7.2z"
      />
    </>
  ),
  // A seedling: people grow and change.
  ssi_you_can_change: (
    <>
      <path d="M24 38V22M15 38h18" />
      <path d="M24 29c-6 0-9.5-3.5-9.5-8.5 6 0 9.5 3.5 9.5 8.5z" />
      <path
        className="ally-flow__icon-accent"
        d="M24 24.5c0-5.8 3.5-9.5 9.5-9.5 0 5.8-3.5 9.5-9.5 9.5z"
      />
    </>
  ),
  // A clipboard with ticks: ready for the session.
  ssi_session_prep: (
    <>
      <path d="M19 12h-3.5a1.5 1.5 0 0 0-1.5 1.5v24a1.5 1.5 0 0 0 1.5 1.5h17a1.5 1.5 0 0 0 1.5-1.5v-24a1.5 1.5 0 0 0-1.5-1.5H29" />
      <path d="M20 9.5h8v5h-8zM24.5 22h6M24.5 28.5h6M24.5 35h4" />
      <path className="ally-flow__icon-accent" d="M18 22l1.5 1.5 2.5-3M18 28.5l1.5 1.5 2.5-3" />
    </>
  ),
  // A mountain with a flag at the top: rising to a challenge.
  ssi_stress_can_help: (
    <>
      <path d="M7.5 37.5 19 20l5.5 8 4-5.5 11 15z" />
      <path className="ally-flow__icon-accent" d="M19 20v-9.5l7 3-7 3" />
    </>
  ),
  // A compass: what matters points the way.
  ssi_values: (
    <>
      <circle cx="24" cy="24" r="13.5" />
      <path d="M24 10.5v3M24 34.5v3M10.5 24h3M34.5 24h3" />
      <path className="ally-flow__icon-accent" d="m29.5 18.5-3 7.5-7.5 3 3-7.5z" />
    </>
  ),
  // A paper plane: sending the first message.
  ssi_reaching_out: (
    <>
      <path d="M38.5 9.5 9.5 21.5l11 4.5 4.5 11z" />
      <path d="M38.5 9.5 20.5 26" />
      <path className="ally-flow__icon-accent" d="M17.5 32.5c-2.2 1.8-5 2.4-8 1.8" />
    </>
  ),
  // A signpost: where to go, and who can apply.
  services: (
    <>
      <path d="M24 9.5v29M19 38.5h10" />
      <path d="M24 13h11l3 3.5-3 3.5H24" />
      <path className="ally-flow__icon-accent" d="M24 23.5H13l-3 3.5 3 3.5h11" />
    </>
  ),
  // A ticket with a star: what's on, and a place at it.
  workshops: (
    <>
      <path d="M10 16.5h28v4.5a3 3 0 0 0 0 6v4.5H10V27a3 3 0 0 0 0-6z" />
      <path d="M31 18.5v2M31 23v2M31 27.5v2" />
      <path
        className="ally-flow__icon-accent"
        d="m20.5 19.5 1.4 2.8 3.1.5-2.2 2.2.5 3.1-2.8-1.5-2.8 1.5.5-3.1-2.2-2.2 3.1-.5z"
      />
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
  // Two rings that overlap: working together.
  partners: (
    <>
      <circle cx="19" cy="24" r="8.5" />
      <circle className="ally-flow__icon-accent" cx="29" cy="24" r="8.5" />
    </>
  ),
  // A badge on a lanyard: a new teammate.
  training: (
    <>
      <path d="M19 9.5l5 6 5-6" />
      <path d="M15.5 15.5h17a1.5 1.5 0 0 1 1.5 1.5v20a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 14 37V17a1.5 1.5 0 0 1 1.5-1.5z" />
      <path d="M19.5 31h9M21.5 34.5h5" />
      <circle className="ally-flow__icon-accent" cx="24" cy="24" r="3.5" />
    </>
  ),
  // An open book with a bookmark: the handbook.
  handbook: (
    <>
      <path d="M24 15c-3-2-7.5-3-13-3v23c5.5 0 10 1 13 3 3-2 7.5-3 13-3V12c-5.5 0-10 1-13 3z" />
      <path d="M24 15v23" />
      <path className="ally-flow__icon-accent" d="M30 12.6V20l2-1.5 2 1.5v-7.6" />
    </>
  ),
  // A heart with a pulse: how the team is doing.
  wellbeing_pulse: (
    <>
      <path d="M24 37s-12.5-7.5-12.5-16a6.5 6.5 0 0 1 12.5-3.4A6.5 6.5 0 0 1 36.5 21c0 8.5-12.5 16-12.5 16z" />
      <path className="ally-flow__icon-accent" d="M14.5 25h5l2-4 3 7 2.5-5 1.5 2h5" />
    </>
  ),
  // A globe: the languages people speak.
  languages: (
    <>
      <circle cx="24" cy="24" r="13.5" />
      <path d="M10.5 24h27" />
      <path
        className="ally-flow__icon-accent"
        d="M24 10.5c-4 4-5.5 8.7-5.5 13.5s1.5 9.5 5.5 13.5c4-4 5.5-8.7 5.5-13.5S28 14.5 24 10.5z"
      />
    </>
  ),
  // A megaphone: news that can't wait.
  updates: (
    <>
      <path d="M11 20.5h6l12-7v21l-12-7h-6z" />
      <path d="M14.5 27.5l2 7h3.5l-1.5-7" />
      <path
        className="ally-flow__icon-accent"
        d="M33 19.5a6 6 0 0 1 0 9M36.5 16a11 11 0 0 1 0 16"
      />
    </>
  ),
};

/** True when a template has its own icon rather than its group's. */
export const hasOwnIcon = (id: string): boolean => id in PATHS;

/** A group's icon key (the services group's differs from the Services template's). */
export const groupIcon = (group: string): string =>
  group === "services" ? "services_group" : group;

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
