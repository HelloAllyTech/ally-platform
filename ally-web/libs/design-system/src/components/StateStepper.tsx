import { cx } from "../lib/cx";
import { useElapsedSeconds } from "../lib/useElapsedSeconds";

export interface StateStepperState {
  id: string;
  name: string;
}

export interface StateStepperProps {
  states: StateStepperState[];
  /** Index of the state the person is in now; earlier ones read as done, later ones as ahead. */
  currentIndex: number;
  startTime?: string;
  maxTimeSeconds?: number;
  isPaused?: boolean;
  pausedOffsetMs?: number;
  /** Leaves out the title row and the time bar and shows only the steps. */
  hideTimeBar?: boolean;
  title?: string;
}

const pad = (n: number) => `${n}`.padStart(2, "0");
const format = (total: number) => `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;

/** The session's progress: an optional time bar, then every stage in a vertical list with the current one lit. */
export function StateStepper({
  states,
  currentIndex,
  startTime,
  maxTimeSeconds,
  isPaused = false,
  pausedOffsetMs = 0,
  hideTimeBar = false,
  title = "Session Progress",
}: StateStepperProps) {
  const elapsed = useElapsedSeconds(startTime, isPaused, pausedOffsetMs);
  const showTime = !hideTimeBar && Boolean(startTime) && Boolean(maxTimeSeconds);
  const percent = maxTimeSeconds ? Math.min(100, (elapsed / maxTimeSeconds) * 100) : 0;

  return (
    <div
      data-testid="state-stepper"
      className="w-full rounded-ds-card bg-ds-immersive-bg p-ds-4 pb-ds-5"
    >
      {showTime && (
        <>
          <div className="mb-ds-3 flex items-center justify-between">
            <span
              data-testid="state-stepper-title"
              className="ds-type-label uppercase tracking-wide text-ds-immersive-ink"
            >
              {title}
            </span>
            <span
              data-testid="state-stepper-timer"
              className="ds-type-caption font-medium text-ds-immersive-accent"
            >
              {format(elapsed)} / {format(maxTimeSeconds ?? 0)}
            </span>
          </div>
          <div
            className={cx(
              "h-1.5 w-full overflow-hidden rounded-ds-full bg-ds-immersive-line",
              states.length > 0 && "mb-ds-6",
            )}
          >
            <div
              data-testid="state-stepper-time-bar"
              className="h-full rounded-ds-full bg-ds-immersive-accent transition-[width] duration-ds-slow ease-ds-standard motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </div>
        </>
      )}
      {states.length > 0 && (
        <ol className="flex flex-col">
          {states.map((state, index) => {
            const active = index === currentIndex;
            const done = index < currentIndex;
            const last = index === states.length - 1;
            return (
              <li
                key={state.id}
                data-testid={`state-stepper-state-${state.id}`}
                aria-current={active ? "step" : undefined}
                className="relative flex items-center gap-ds-3 pb-ds-3 last:pb-0"
              >
                {!last && (
                  <span
                    aria-hidden
                    className={cx(
                      "absolute -bottom-3 left-[6px] top-1/2 w-0.5",
                      done ? "bg-ds-immersive-live" : "bg-ds-immersive-line",
                    )}
                  />
                )}
                <span className="relative z-10 flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                  <span
                    data-testid={`state-stepper-dot-${state.id}`}
                    className={cx(
                      "rounded-ds-full transition-all duration-ds-base motion-reduce:transition-none",
                      active
                        ? "h-3.5 w-3.5 bg-ds-immersive-live ring-4 ring-ds-immersive-line"
                        : "h-2.5 w-2.5",
                      done && "bg-ds-immersive-live",
                      !active && !done && "bg-ds-immersive-line",
                    )}
                  />
                </span>
                <span
                  className={cx(
                    "ds-type-caption",
                    active
                      ? "font-semibold text-ds-immersive-live"
                      : done
                        ? "font-medium text-ds-immersive-muted"
                        : "font-medium text-ds-immersive-muted opacity-60",
                  )}
                >
                  {state.name}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
