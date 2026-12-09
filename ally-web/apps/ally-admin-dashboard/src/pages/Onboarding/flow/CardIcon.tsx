import React from "react";

/**
 * Screen 1 and the landing page: a small dot-matrix mark for each starting point. Each is an
 * 8×8 grid of squares — `x` is an ink dot, `a` an accent dot, `.` a dot that is switched off (drawn
 * faintly, so the grid reads as a display). Every template has its own; a template from the
 * catalogue without one wears its group's (`iconOf`). Decorative (`aria-hidden`).
 *
 * To add one: draw eight rows of eight characters under the template's id.
 */
const GRIDS: Record<string, string[]> = {
  // ── Groups: the fallback for a template without its own icon. ──
  // A speech bubble with a heart: someone to talk to.
  support: [
    ".xxxxxx.",
    "x......x",
    "x.a..a.x",
    "x.aaaa.x",
    "x..aa..x",
    ".xxxxxx.",
    "..xx....",
    "...x....",
  ],
  // A house with a lit door: a place, a bed, a service.
  services_group: [
    "...xx...",
    "..xxxx..",
    ".xxxxxx.",
    "xxxxxxxx",
    ".x....x.",
    ".x.aa.x.",
    ".x.aa.x.",
    ".xxxxxx.",
  ],
  // Three people: your own team.
  team: [
    "........",
    "...xx...",
    "...xx...",
    ".a.xx.a.",
    "aaxxxxaa",
    "aaxxxxaa",
    "aaxxxxaa",
    "........",
  ],
  // Steps up to a small flag: a guided session with an end.
  sessions: [
    "......xa",
    "......xa",
    "......x.",
    "....xxx.",
    "....xxx.",
    "..xxxxx.",
    "..xxxxx.",
    "xxxxxxx.",
  ],
  // A page with lines: a template without a group icon of its own.
  template: [
    ".xxxxxx.",
    ".x....x.",
    ".xaaaax.",
    ".x....x.",
    ".xaaaax.",
    ".x....x.",
    ".xaa..x.",
    ".xxxxxx.",
  ],
  // A blank page with a plus: you decide everything.
  scratch: [
    ".xxxxxx.",
    ".x....x.",
    ".x.aa.x.",
    ".xaaaax.",
    ".xaaaax.",
    ".x.aa.x.",
    ".x....x.",
    ".xxxxxx.",
  ],

  // ── Templates: one each. ──
  // A phone with a signal: a line people can call at any hour.
  helpline: [
    "..xxxx..",
    ".x....x.",
    "x......x",
    "xx....xx",
    "xx....xx",
    "xx....xx",
    ".x....x.",
    "..xxaa..",
  ],
  // An armchair with a heart: a practice, a room to talk in.
  practice: [
    "..xxxx..",
    "..xaax..",
    "..xxxx..",
    "x.xxxx.x",
    "xxxxxxxx",
    "xxxxxxxx",
    ".x....x.",
    ".x....x.",
  ],
  // A map pin: help near where people live.
  mh_directory: [
    "..xxxx..",
    ".xxxxxx.",
    ".xxaaxx.",
    ".xxaaxx.",
    "..xxxx..",
    "...xx...",
    "...x....",
    ".xxxxxx.",
  ],
  // People in a circle: a group that meets.
  support_groups: [
    "...xx...",
    "...xx...",
    "........",
    "xx.aa.xx",
    "xx.aa.xx",
    "........",
    "...xx...",
    "...xx...",
  ],
  // A grown-up and a child, with a heart: families and carers.
  carers: [
    ".xx..a.a",
    ".xx..aaa",
    "xxxx..a.",
    "xxxx....",
    "xxxx.xx.",
    "xxxxxxx.",
    "xxxx.xx.",
    "xxxx.xx.",
  ],
  // A calendar with one day marked: a first appointment, and the wait.
  waitlist: [
    ".x....x.",
    "xxxxxxxx",
    "x......x",
    "x.x.x..x",
    "x......x",
    "x.x.aa.x",
    "x...aa.x",
    "xxxxxxxx",
  ],
  // Stairs and a sun: small steps up.
  ssi_small_steps: [
    ".aa.....",
    ".aa.....",
    "........",
    "......xx",
    "....xxxx",
    "..xxxxxx",
    "xxxxxxxx",
    "xxxxxxxx",
  ],
  // A hand mirror with a heart: kind words for yourself.
  ssi_be_kind: [
    ".xxxxxx.",
    "x......x",
    "x.a..a.x",
    "x.aaaa.x",
    "x..aa..x",
    ".xxxxxx.",
    "...xx...",
    "..xxxx..",
  ],
  // A child with a cloud above: a worry.
  ssi_worried_child: [
    "..aaaa..",
    ".aaaaaa.",
    "........",
    "...xx...",
    "...xx...",
    "..xxxx..",
    ".xxxxxx.",
    ".xxxxxx.",
  ],
  // A seedling: people grow and change.
  ssi_you_can_change: [
    ".....xx.",
    ".aa.xxxx",
    "aaaxxxx.",
    ".aaxxx..",
    "...x....",
    "...x....",
    "...x....",
    ".xxxxxx.",
  ],
  // A clipboard with ticks: ready for the session.
  ssi_session_prep: [
    "..xxxx..",
    ".x....x.",
    ".xa.xxx.",
    ".x....x.",
    ".xa.xxx.",
    ".x....x.",
    ".xa.xxx.",
    ".xxxxxx.",
  ],
  // A mountain with a flag at the top: rising to a challenge.
  ssi_stress_can_help: [
    "...xaa..",
    "...xa...",
    "...x....",
    "..xxx...",
    ".xxxxx..",
    ".xxxxxx.",
    "xxxxxxxx",
    "xxxxxxxx",
  ],
  // A compass: what matters points the way.
  ssi_values: [
    "..xxxx..",
    ".x....x.",
    "x....a.x",
    "x...aa.x",
    "x..aa..x",
    "x.aa...x",
    ".x....x.",
    "..xxxx..",
  ],
  // A paper plane: sending the first message.
  ssi_reaching_out: [
    "........",
    "xx......",
    "xxxx....",
    "xxxxxx..",
    "aaaaaaaa",
    "xxxxxx..",
    "xxxx....",
    "xx......",
  ],
  // A signpost: where to go, and who can apply.
  services: [
    "....x...",
    "....xxx.",
    "....xxxx",
    "....xxx.",
    "....x...",
    "..aaax..",
    ".aaaax..",
    "..aaax..",
  ],
  // A ticket with a star: what's on, and a place at it.
  workshops: [
    "........",
    "........",
    "xxxxxxxx",
    "xxxaxx.x",
    "xxaaaxxx",
    "xxxaxx.x",
    "xxxxxxxx",
    "........",
  ],
  // A heart held by a hand: giving time and money.
  supporters: [
    ".aa..aa.",
    "aaaaaaaa",
    "aaaaaaaa",
    ".aaaaaa.",
    "..aaaa..",
    "x.xxxxx.",
    "xxxxxxxx",
    ".xxxxx..",
  ],
  // Two squares that overlap: working together.
  partners: [
    "........",
    ".xxx....",
    "x...aaa.",
    "x..ax..a",
    "x..ax..a",
    ".xxx...a",
    "....aaa.",
    "........",
  ],
  // A badge on a lanyard: a new teammate.
  training: [
    ".x....x.",
    "..x..x..",
    ".xxxxxx.",
    ".x....x.",
    ".x.aa.x.",
    ".x.aa.x.",
    ".x....x.",
    ".xxxxxx.",
  ],
  // An open book with a bookmark: the handbook.
  handbook: [
    "........",
    "xxxxxxxx",
    "x..xx.ax",
    "x..xx.ax",
    "x..xx..x",
    "x..xx..x",
    "xxxxxxxx",
    "........",
  ],
  // A heart with a pulse: how the team is doing.
  wellbeing_pulse: [
    ".xx..xx.",
    "xxxxxxxx",
    "xxxxxxxx",
    "xxaxxaxx",
    ".xxxxxx.",
    "..xxxx..",
    "...xx...",
    "........",
  ],
  // A globe: the languages people speak.
  languages: [
    "..xxxx..",
    ".x.aa.x.",
    "x..aa..x",
    "xxxaaxxx",
    "x..aa..x",
    "x..aa..x",
    ".x.aa.x.",
    "..xxxx..",
  ],
  // A megaphone: news that can't wait.
  updates: [
    "......x.",
    "....xxx.",
    ".xxxxxxa",
    "xxxxxx.a",
    "xxxxxx.a",
    ".xxxxxxa",
    "..xx.x..",
    "..xx....",
  ],
};

/** True when a template has its own icon rather than its group's. */
export const hasOwnIcon = (id: string): boolean => id in GRIDS;

/** A group's icon key (the services group's differs from the Services template's). */
export const groupIcon = (group: string): string =>
  group === "services" ? "services_group" : group;

export const CardIcon: React.FC<{ id: string }> = ({ id }) => (
  <span className="ally-flow__icon" aria-hidden="true">
    <svg viewBox="0 0 8 8" width="48" height="48" focusable="false" shapeRendering="crispEdges">
      {(GRIDS[id] ?? GRIDS.scratch).flatMap((row, y) =>
        [...row].map((c, x) => (
          <rect
            key={`${x}-${y}`}
            x={x + 0.07}
            y={y + 0.07}
            width="0.86"
            height="0.86"
            rx="0.12"
            className={
              c === "a"
                ? "ally-flow__icon-accent"
                : c === "x"
                  ? "ally-flow__icon-ink"
                  : "ally-flow__icon-off"
            }
          />
        )),
      )}
    </svg>
  </span>
);
