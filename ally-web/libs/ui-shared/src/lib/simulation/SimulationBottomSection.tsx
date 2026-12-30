"use client";

import { FC } from "react";

import { ShieldCheck } from "lucide-react";

import { SessionTimer } from "@ally-ui-mono/design-system";

import { SimulationControls } from "./SimulationControls";
import { BottomSectionProps } from "./types";
import { MAX_SESSION_MINUTES, WARNING_THRESHOLD } from "./waveformConstants";

export const BottomSection: FC<BottomSectionProps> = ({
  onTimeLimitWarning,
  onEndSimulation,
  onMuteSimulation,
  isMuted,
  isFocusMode,
  isEndingSession,
  showFocusButton,
  startTime,
  onFocusButtonClick,
  timeLimit,
  isPaused,
  pausedOffsetMs,
  onPauseClick,
  showMuteButton = true,
  translations,
}) => {
  return (
    <div data-testid="simulation-bottom-section" className="w-full flex items-center gap-ds-2">
      {/* The visible session timer now lives in the page header (SessionTimeBar).
          SessionTimer stays mounted here — invisibly — because it (not just
          displays time but) owns the onWarning/onTimeLimit side effects: the
          "ending soon" dialog trigger and the client-side auto-end fallback. */}
      <div className="flex-1 min-w-0">
        <div className="sr-only">
          <SessionTimer
            onWarning={onTimeLimitWarning}
            onTimeLimit={onEndSimulation}
            startTime={startTime?.toString()}
            timeLimit={timeLimit ?? MAX_SESSION_MINUTES}
            warningSeconds={WARNING_THRESHOLD}
            isPaused={isPaused}
            pausedOffsetMs={pausedOffsetMs}
            label={translations?.sessionDuration}
          />
        </div>
      </div>
      <SimulationControls
        isMuted={isMuted}
        isFocusMode={isFocusMode}
        isEndingSession={isEndingSession}
        showFocusButton={showFocusButton}
        isPaused={isPaused}
        onEndSessionClick={onEndSimulation}
        onMuteClick={onMuteSimulation}
        onFocusButtonClick={onFocusButtonClick}
        onPauseClick={onPauseClick}
        showMuteButton={showMuteButton}
        translations={translations}
      />
      <div
        data-testid="simulation-bottom-section-data-safe"
        className="hidden sm:flex flex-1 items-center justify-end gap-2"
      >
        <ShieldCheck aria-hidden className="h-4 w-4 text-ds-immersive-ink" />
        <span className="ds-type-caption whitespace-nowrap text-ds-immersive-ink">
          {translations?.dataSafe ?? "Your data is safe"}
        </span>
      </div>
    </div>
  );
};
