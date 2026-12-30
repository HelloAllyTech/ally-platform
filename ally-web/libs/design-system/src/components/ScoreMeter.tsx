import { cx } from "../lib/cx";

const STEPS = [
  { level: "Very Low", fill: "bg-ds-immersive-score-very-low" },
  { level: "Low", fill: "bg-ds-immersive-score-low" },
  { level: "Neutral", fill: "bg-ds-immersive-score-neutral" },
  { level: "Good", fill: "bg-ds-immersive-score-good" },
  { level: "Very Good", fill: "bg-ds-immersive-score-very-good" },
] as const;

export interface ScoreMeterProps {
  /** From -100 (very low) to 100 (very good); values outside are held at the ends. */
  score?: number;
  /** The caption above the bar. */
  label?: string;
}

/**
 * A five-step bar from "very low" to "very good" with a marker that glides to the current score.
 * It is drawn for an immersive (always dark) room such as the call screen.
 */
export function ScoreMeter({ score = 0, label = "Points" }: ScoreMeterProps) {
  const clamped = Math.max(-100, Math.min(100, score));
  const leftPercent = (clamped + 100) / 2;
  return (
    <div data-testid="score-meter" className="flex flex-col items-center justify-center gap-ds-2">
      <div
        data-testid="score-meter-label"
        className="ds-type-caption font-medium text-ds-immersive-muted"
      >
        {label}
      </div>
      <div data-testid="score-meter-bar" className="relative flex items-center gap-ds-1">
        {STEPS.map(({ level, fill }) => (
          <div
            key={level}
            data-testid={`score-meter-level-${level}`}
            className={cx("h-1 w-10 rounded-ds-full sm:w-16", fill)}
          />
        ))}
        <div
          data-testid="score-meter-indicator"
          role="img"
          aria-label={`${label}: ${Math.round(clamped)}`}
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-ds-full border-[6px] border-ds-immersive-score-neutral bg-ds-immersive-ink transition-[left] duration-ds-slow ease-ds-standard motion-reduce:transition-none"
          style={{ left: `${leftPercent}%` }}
        />
      </div>
    </div>
  );
}
