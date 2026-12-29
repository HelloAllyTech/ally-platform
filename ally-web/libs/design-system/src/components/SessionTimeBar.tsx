import { useEffect, useRef, useState } from "react";

export interface SessionTimeBarProps {
  startTime?: string;
  maxTimeSeconds?: number;
  isPaused?: boolean;
  pausedOffsetMs?: number;
}

const pad = (n: number) => `${n}`.padStart(2, "0");
const format = (totalSeconds: number) =>
  `${pad(Math.floor(totalSeconds / 60))}:${pad(totalSeconds % 60)}`;

/**
 * "MM:SS / MM:SS" with a thin progress bar, for a call screen's header. Pause-aware: the clock
 * holds while paused. Shows nothing until it knows when the session started and how long it may
 * last.
 */
export function SessionTimeBar({
  startTime,
  maxTimeSeconds,
  isPaused = false,
  pausedOffsetMs = 0,
}: SessionTimeBarProps) {
  const [elapsed, setElapsed] = useState(0);
  const isPausedRef = useRef(isPaused);
  const pausedOffsetMsRef = useRef(pausedOffsetMs);
  useEffect(() => {
    isPausedRef.current = isPaused;
    pausedOffsetMsRef.current = pausedOffsetMs;
  });

  useEffect(() => {
    if (!startTime) return undefined;
    const interval = setInterval(() => {
      if (isPausedRef.current) return;
      const seconds = Math.floor(
        (Date.now() - Date.parse(startTime) - pausedOffsetMsRef.current) / 1000,
      );
      setElapsed(Math.max(0, seconds));
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime]);

  if (!startTime || !maxTimeSeconds) return null;
  const percent = Math.min(100, (elapsed / maxTimeSeconds) * 100);

  return (
    <div
      data-testid="session-time-bar"
      className="flex w-[140px] shrink-0 flex-col items-end gap-ds-1"
    >
      <span
        data-testid="session-time-bar-value"
        className="ds-type-caption font-medium text-ds-immersive-ink"
      >
        {format(elapsed)} / {format(maxTimeSeconds)}
      </span>
      <div className="h-1 w-full overflow-hidden rounded-ds-full bg-ds-immersive-line">
        <div
          data-testid="session-time-bar-fill"
          className="h-full rounded-ds-full bg-ds-immersive-accent transition-[width] duration-ds-slow ease-ds-standard motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
