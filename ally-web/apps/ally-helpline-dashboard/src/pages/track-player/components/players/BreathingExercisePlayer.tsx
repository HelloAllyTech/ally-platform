import { FC, useEffect, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button } from "@src/design-system-v2/adapters/Button";
import { BreathingExerciseConfig } from "@types";

type Phase = "inhale" | "holdIn" | "exhale" | "holdOut";

const NEXT: Record<Phase, Phase> = {
  inhale: "holdIn",
  holdIn: "exhale",
  exhale: "holdOut",
  holdOut: "inhale",
};

/** Where the dot ends each phase, as a corner of the square (x, y in %). */
const PHASE_END: Record<Phase, [number, number]> = {
  inhale: [100, 0],
  holdIn: [100, 100],
  exhale: [0, 100],
  holdOut: [0, 0],
};

type Run = { phase: Phase; cycle: number } | "done" | null;

interface BreathingExercisePlayerProps {
  config: BreathingExerciseConfig;
  intro: string | null;
}

/**
 * The `BREATHING_EXERCISE` game on the web, as the app plays it: a title and
 * intro with Start, then the author's four phases — a dot travelling one edge
 * of a square per phase, the phase's own words above it — for the set number
 * of cycles. Nothing is scored and nothing gates: the item was completed when
 * it opened, like every game. Until this existed the web told learners the
 * activity was "mobile-only" (OPP-1046, Allen pilot).
 */
export const BreathingExercisePlayer: FC<BreathingExercisePlayerProps> = ({ config, intro }) => {
  const { t } = useTranslation();
  const [run, setRun] = useState<Run>(null);
  // The dot is drawn at the top-left corner for one frame before its first
  // move, so the first inhale glides there instead of jumping.
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (run === null || run === "done" || armed) return undefined;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setArmed(true)));
    return () => cancelAnimationFrame(frame);
  }, [run, armed]);

  const secondsFor = (phase: Phase) => Math.max(0, Number(config[phase]) || 0);
  const textFor = (phase: Phase) => config[`${phase}Text`];

  useEffect(() => {
    if (run === null || run === "done") return undefined;
    const timer = setTimeout(
      () => {
        const nextCycle = run.phase === "holdOut" ? run.cycle + 1 : run.cycle;
        setRun(nextCycle > config.cycles ? "done" : { phase: NEXT[run.phase], cycle: nextCycle });
      },
      secondsFor(run.phase) * 1000,
    );
    return () => clearTimeout(timer);
    // secondsFor reads only `config`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, config]);

  const start = () => {
    setArmed(false);
    setRun({ phase: "inhale", cycle: 1 });
  };

  if (run === null || run === "done") {
    const finished = run === "done";
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center"
        data-testid="breathing-intro"
      >
        <p className="text-lg font-medium text-typography-900">{t("tracks2.breathing.title")}</p>
        <p className="max-w-[48ch] text-typography-700">
          {finished ? t("tracks2.breathing.done") : intro || t("tracks2.breathing.defaultIntro")}
        </p>
        <div className="mt-3">
          <Button kind="primary" size="md" onClick={start}>
            {finished ? t("tracks2.breathing.again") : t("tracks2.breathing.start")}
          </Button>
        </div>
      </div>
    );
  }

  const [x, y] = armed ? PHASE_END[run.phase] : [0, 0];
  return (
    <div
      className="flex h-full flex-col items-center justify-center gap-8 px-6 text-center"
      data-testid="breathing-running"
    >
      <p className="text-2xl font-medium text-typography-900" aria-live="polite">
        {textFor(run.phase)}
      </p>
      <div className="relative aspect-square w-4/5 max-w-72 border-2 border-primary-200">
        <span
          data-testid="breathing-dot"
          className="absolute h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary-500 ease-linear motion-reduce:transition-none"
          style={{
            left: `${x}%`,
            top: `${y}%`,
            transitionProperty: "left, top",
            transitionDuration: `${secondsFor(run.phase)}s`,
          }}
        />
      </div>
      <p className="text-sm text-typography-600">
        {t("tracks2.breathing.cycleProgress", { current: run.cycle, total: config.cycles })}
      </p>
    </div>
  );
};
