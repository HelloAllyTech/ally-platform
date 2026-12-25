import { FC } from "react";

import { cn } from "@utils";

import { StreakState } from "./streakState";

const RING_SIZE = 52;
const RING_STROKE = 5;
const RING_RADIUS = 21;
const RING_CENTER = RING_SIZE / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Per-state stroke. AT_RISK is the only one that shifts hue — a streak about to
 * break is the one thing on this bar worth noticing. JUST_LOST stays neutral on
 * purpose: a lost streak is a prompt to start again, not a punishment, so no
 * red and no strikethrough.
 *
 * At-risk uses the design system warning tokens (SVG gradient stops take CSS variables).
 */

const STROKE_BY_STATE: Record<StreakState, { from: string; to: string; track: string }> = {
  [StreakState.SECURED]: {
    from: "var(--ds-accent)",
    to: "var(--ds-accent)",
    track: "var(--ds-accent-soft)",
  },
  [StreakState.AT_RISK]: {
    from: "var(--ds-warning)",
    to: "var(--ds-warning)",
    track: "var(--ds-warning-bg)",
  },
  [StreakState.JUST_LOST]: {
    from: "var(--ds-muted)",
    to: "var(--ds-line-strong)",
    track: "var(--ds-sunken)",
  },
  [StreakState.NEVER_STARTED]: {
    from: "var(--ds-muted)",
    to: "var(--ds-line-strong)",
    track: "var(--ds-sunken)",
  },
};

export interface StreakRingProps {
  /** Days in the current streak — the number at the centre. */
  currentStreak: number;
  /** 0..1 fill fraction. */
  progress: number;
  state: StreakState;
  /** Full sentence describing the ring for assistive tech. */
  ariaLabel: string;
  className?: string;
}

/**
 * The streak ring. Both the arc and the centre glyph are in DAYS — the ring
 * fills toward the next milestone (or the personal best), and the number inside
 * is the current streak. Keeping one unit is the point: the previous version put
 * minutes in the ring next to a day count, which read as one number
 * contradicting the other.
 *
 * Deliberately bespoke rather than reusing CircularProgress (which hardcodes a
 * "current/total" label and takes hex colours) or CustomCircularProgress (fixed
 * 20px, and a role="progressbar" with no aria-valuenow, which is worse for
 * screen readers than no role at all).
 */
const StreakRing: FC<StreakRingProps> = ({
  currentStreak,
  progress,
  state,
  ariaLabel,
  className,
}) => {
  const stroke = STROKE_BY_STATE[state];
  const gradientId = `practiceStreakRing-${state}`;
  const safeProgress = Number.isFinite(progress) ? Math.min(Math.max(progress, 0), 1) : 0;

  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: RING_SIZE, height: RING_SIZE }}
      role="img"
      aria-label={ariaLabel}
    >
      <svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={stroke.from} />
            <stop offset="100%" stopColor={stroke.to} />
          </linearGradient>
        </defs>
        <circle
          cx={RING_CENTER}
          cy={RING_CENTER}
          r={RING_RADIUS}
          fill="none"
          stroke={stroke.track}
          strokeWidth={RING_STROKE}
        />
        <circle
          cx={RING_CENTER}
          cy={RING_CENTER}
          r={RING_RADIUS}
          fill="none"
          stroke={`url(#${gradientId})`}
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - safeProgress)}
          transform={`rotate(-90 ${RING_CENTER} ${RING_CENTER})`}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center ds-type-h4 leading-none tabular-nums text-ds-ink">
        {currentStreak}
      </span>
    </div>
  );
};

export default StreakRing;
