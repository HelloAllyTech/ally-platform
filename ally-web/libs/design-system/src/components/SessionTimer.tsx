import { useEffect, useRef, useState } from "react";

// The agent authoritatively ends the session at the limit; this client auto-end is only a
// fallback if the agent failed to, so it fires a bit past the limit.
const CLIENT_AUTO_END_GRACE_SECONDS = 15;

export interface SessionTimerProps {
  /** When the session began (an ISO timestamp). The timer waits until it is known. */
  startTime: string;
  /** Seconds the session may last. */
  timeLimit?: number;
  /** Seconds before the limit at which `onWarning` fires, once. */
  warningSeconds?: number;
  onTimeLimit?: () => void;
  onWarning?: () => void;
  /** While paused the shown time holds and the pause does not count toward the limit. */
  isPaused?: boolean;
  /** Milliseconds already spent paused. */
  pausedOffsetMs?: number;
  /** The caption before the time. */
  label?: string;
}

const pad = (n: number) => `${n}`.padStart(2, "0");
const format = (totalSeconds: number) => {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return hours > 0
    ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
};

/** Elapsed session time ("MM:SS"), with a warning and a time-limit callback. */
export function SessionTimer({
  startTime,
  timeLimit = 1200,
  warningSeconds = 30,
  onTimeLimit,
  onWarning,
  isPaused = false,
  pausedOffsetMs = 0,
  label = "Session Duration:",
}: SessionTimerProps) {
  const [elapsed, setElapsed] = useState(0);
  const onTimeLimitRef = useRef(onTimeLimit);
  const onWarningRef = useRef(onWarning);
  const isPausedRef = useRef(isPaused);
  const pausedOffsetMsRef = useRef(pausedOffsetMs);
  const hasWarnedRef = useRef(false);
  useEffect(() => {
    onTimeLimitRef.current = onTimeLimit;
    onWarningRef.current = onWarning;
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
      setElapsed(seconds);
      if (timeLimit - seconds <= warningSeconds && !hasWarnedRef.current) {
        onWarningRef.current?.();
        hasWarnedRef.current = true;
      }
      if (seconds >= timeLimit + CLIENT_AUTO_END_GRACE_SECONDS) {
        onTimeLimitRef.current?.();
        clearInterval(interval);
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime, timeLimit, warningSeconds]);

  return (
    <div
      data-testid="session-timer"
      className="flex items-center gap-ds-1 text-ds-immersive-ink sm:gap-ds-2"
    >
      <span
        data-testid="session-timer-label"
        className="hidden whitespace-nowrap ds-type-body-compact sm:block"
      >
        {label}
      </span>
      <span data-testid="session-timer-value" className="ds-type-body-compact tabular-nums">
        {format(elapsed)}
      </span>
    </div>
  );
}
