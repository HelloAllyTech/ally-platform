"use client";

import { FC } from "react";

import { Focus, Mic, MicOff, Pause, Play, Square } from "lucide-react";

import { CallControls } from "../CallControls";
import { Spinner } from "../Loading";
import { SimulationControlsProps } from "./types";

export const SimulationControls: FC<SimulationControlsProps> = ({
  isMuted,
  isFocusMode,
  isEndingSession,
  showFocusButton,
  isPaused = false,
  onEndSessionClick,
  onMuteClick,
  onFocusButtonClick,
  onPauseClick,
  showMuteButton = true,
  translations,
}) => (
  <CallControls
    testId="simulation-controls"
    controls={[
      {
        id: "mute",
        label: isMuted ? (translations?.unmute ?? "Unmute") : (translations?.mute ?? "Mute"),
        icon: isMuted ? <MicOff /> : <Mic />,
        pressed: isMuted,
        // Pause is a superset of mute: disable the mic toggle while paused.
        disabled: isEndingSession || isPaused,
        show: showMuteButton,
        onClick: onMuteClick,
        testId: "simulation-controls-mute-button",
      },
      {
        id: "focus",
        label: isFocusMode
          ? (translations?.focused ?? "Focused")
          : (translations?.focus ?? "Focus"),
        icon: <Focus />,
        pressed: isFocusMode,
        disabled: isEndingSession || isPaused,
        show: showFocusButton,
        onClick: onFocusButtonClick,
        testId: "simulation-controls-focus-button",
      },
      {
        id: "pause",
        label: isPaused ? (translations?.resume ?? "Resume") : (translations?.pause ?? "Pause"),
        icon: isPaused ? <Play /> : <Pause />,
        pressed: isPaused,
        disabled: isEndingSession,
        show: Boolean(onPauseClick),
        onClick: onPauseClick ?? (() => {}),
        testId: "simulation-controls-pause-button",
      },
      {
        id: "end",
        label: translations?.endSession ?? "End session",
        icon: isEndingSession ? <Spinner size="sm" label="Ending session" /> : <Square />,
        tone: "danger",
        disabled: isEndingSession,
        onClick: onEndSessionClick,
        testId: "simulation-controls-end-session-button",
      },
    ]}
  />
);
