import { useEffect, useRef, useState } from "react";

/**
 * Whole seconds since `startTime`, ticking once a second. While `isPaused` the number holds, and
 * `pausedOffsetMs` (time already spent paused) is left out so the clock matches the session's.
 */
export function useElapsedSeconds(
  startTime?: string,
  isPaused = false,
  pausedOffsetMs = 0,
): number {
  const [elapsed, setElapsed] = useState(0);
  const pausedRef = useRef(isPaused);
  const offsetRef = useRef(pausedOffsetMs);
  useEffect(() => {
    pausedRef.current = isPaused;
    offsetRef.current = pausedOffsetMs;
  });
  useEffect(() => {
    if (!startTime) return undefined;
    const interval = setInterval(() => {
      if (pausedRef.current) return;
      const seconds = Math.floor((Date.now() - Date.parse(startTime) - offsetRef.current) / 1000);
      setElapsed(Math.max(0, seconds));
    }, 1000);
    return () => clearInterval(interval);
  }, [startTime]);
  return elapsed;
}
