/**
 * The Bug Hunter pipeline rail's motion, in the shape framer-motion wants.
 *
 * ## Why this file exists
 *
 * The design system publishes its motion as CSS variables (`--ds-motion-*`, `--ds-ease-*` in
 * `libs/design-system/src/generated/tokens.css`), which framer-motion cannot read: it takes seconds
 * and four bezier control points. So the rail's numbers are written here once, each named for what
 * it moves, and a test (`__tests__/pipelineMotion.test.ts`) reads `tokens.css` and fails if any of
 * them drifts from the token it stands for. The rail used to take its numbers from an IBM the legacy system
 * package that is gone; it now moves at the same speeds as the rest of the system.
 *
 * ## Which token each transition uses
 *
 * Small, frequent, functional motion (a node recolouring, a row changing place) takes the short
 * durations and the standard curve; something arriving takes the decelerating "liquid" curve so it
 * settles; the longest travel (the rail's fill sweeping to a new stage) takes `slow`. Duration
 * tracks distance: a 20px node is `fast`, a row moving the height of another row is `base`, a bar
 * sweeping the width of a rail is `slow`.
 *
 * ## Reduced motion
 *
 * `stillness` is the same shape with a zero duration, so a caller can swap it in behind
 * `useReducedMotion()` without branching on the animation itself. Every transition here is one or
 * the other, never a half-speed compromise.
 *
 * Lives in this folder rather than in `@utils` because several suites on this page mock those
 * barrels wholesale, and an import that resolves to a mock without this export would take the whole
 * tab down.
 */

/** Seconds: `--ds-motion-fast` (140ms), `-base` (220ms), `-slow` (360ms). */
export const PIPELINE_DURATION = {
  fast: 0.14,
  base: 0.22,
  slow: 0.36,
} as const;

/** Control points: `--ds-ease-standard` and `--ds-ease-liquid`. */
export const PIPELINE_EASE = {
  standard: [0.4, 0, 0.2, 1],
  liquid: [0.2, 0.8, 0.2, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** Reduced-motion stand-in: the end state, arrived at instantly. */
export const stillness = { duration: 0 } as const;

/**
 * The transitions this feature animates with, each named for what it is *for* rather than for its
 * token, so a call site reads as a claim about the change being made.
 */
export const PIPELINE_MOTION = {
  /** A pipeline node changing state: the smallest thing that moves here. */
  advance: { duration: PIPELINE_DURATION.fast, ease: PIPELINE_EASE.standard },

  /** A row changing place in the board because its bug advanced a stage. */
  reorder: { duration: PIPELINE_DURATION.base, ease: PIPELINE_EASE.standard },

  /** A row arriving. It decelerates into place. */
  enter: { duration: PIPELINE_DURATION.base, ease: PIPELINE_EASE.liquid },

  /** A row leaving: quicker than its entrance, since it has stopped being worth the reader's time. */
  exit: { duration: PIPELINE_DURATION.fast, ease: PIPELINE_EASE.standard },

  /** The rail's coloured fill sweeping to a new stage: the longest distance anything travels. */
  railFill: { duration: PIPELINE_DURATION.slow, ease: PIPELINE_EASE.standard },

  /**
   * The looping "still working" motions: the pulse ring on the current node and the pulse travelling
   * toward the next one. An ambient loop is meant to be noticed, so it is also the only motion here
   * that does not come from a token duration: it is a slow breath (1.4s), not a state change.
   */
  ambient: { duration: 1.4, ease: PIPELINE_EASE.standard, repeat: Infinity },
} as const;
