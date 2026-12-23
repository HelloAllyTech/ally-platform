/**
 * A hard deadline for shutting down (FX21 TA-21).
 *
 * `app.enableShutdownHooks()` runs every module's destroy hooks, closes the
 * HTTP server and then re-sends the signal so the process ends. If any of those
 * steps never finishes (a hook waiting on a slow job, a connection that never
 * closes), the old process keeps running: its schedules and queue pollers carry
 * on beside the new backend that has just started. This timer ends the process
 * anyway once the deadline passes.
 *
 * Kept free of Nest so it can be tested on its own.
 */

export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;

/** Reads `SHUTDOWN_TIMEOUT_MS`; anything missing, non-numeric or not positive gives the 10 s default. */
export function resolveShutdownTimeoutMs(raw: string | undefined): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : DEFAULT_SHUTDOWN_TIMEOUT_MS;
}

/** The slice of `process` the backstop needs, so tests can pass a fake. */
export interface BackstopProcess {
  once(signal: NodeJS.Signals, listener: () => void): unknown;
  removeListener(signal: NodeJS.Signals, listener: () => void): unknown;
  exit(code: number): void;
}

export interface ShutdownBackstopOptions {
  timeoutMs?: number;
  signals?: NodeJS.Signals[];
  proc?: BackstopProcess;
  log?: (message: string) => void;
  setTimer?: (fn: () => void, ms: number) => { unref?: () => unknown };
}

/**
 * On the first SIGTERM or SIGINT, starts a timer that exits the process with
 * code 1 if it is still alive after `timeoutMs`.
 *
 * The listeners are `once` and every one is removed on the first signal. That
 * matters: Nest ends the process by re-sending the signal to itself after
 * removing its own listener, and a signal with any listener left attached is
 * caught instead of ending the process. The timer is unref'd, so it never keeps
 * an otherwise finished process alive.
 *
 * Returns a function that removes the listeners (for tests).
 */
export function installShutdownBackstop(
  options: ShutdownBackstopOptions = {},
): () => void {
  const timeoutMs = options.timeoutMs ?? DEFAULT_SHUTDOWN_TIMEOUT_MS;
  const signals = options.signals ?? ['SIGTERM', 'SIGINT'];
  const proc = options.proc ?? process;
  const log = options.log ?? ((message: string) => console.error(message));
  const setTimer = options.setTimer ?? setTimeout;

  const listeners = new Map<NodeJS.Signals, () => void>();
  const removeAll = () => {
    for (const [signal, listener] of listeners) {
      proc.removeListener(signal, listener);
    }
    listeners.clear();
  };

  for (const signal of signals) {
    const listener = () => {
      removeAll();
      const timer = setTimer(() => {
        log(
          `Shutdown did not finish within ${timeoutMs} ms of ${signal}; exiting now.`,
        );
        proc.exit(1);
      }, timeoutMs);
      if (typeof timer === 'object') timer.unref?.();
    };
    listeners.set(signal, listener);
    proc.once(signal, listener);
  }

  return removeAll;
}
