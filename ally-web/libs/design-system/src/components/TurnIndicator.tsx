import { memo } from "react";

import { cx } from "../lib/cx";

export enum TurnState {
  AI_SPEAKING = "ai_speaking",
  AI_LISTENING = "ai_listening",
  USER_TURN_TO_SPEAK = "user_turn_to_speak",
  USER_TURN_TO_LISTEN = "user_turn_to_listen",
  THINKING = "thinking",
  PAUSED = "paused",
  IDLE = "idle",
}

export interface TurnIndicatorLabels {
  speaking: string;
  listening: string;
  yourTurnToSpeak: string;
  yourTurnToListen: string;
  thinking: string;
  paused: string;
}

export interface TurnIndicatorProps {
  turnState: TurnState;
  /** The words for each state; English by default. */
  labels?: TurnIndicatorLabels;
  /** Smaller text and tighter padding that wraps inside a narrow parent, for a picture-in-picture bubble. */
  compact?: boolean;
}

const DEFAULT_LABELS: TurnIndicatorLabels = {
  speaking: "Speaking...",
  listening: "Listening...",
  yourTurnToSpeak: "Your turn to speak",
  yourTurnToListen: "Your turn to listen",
  thinking: "Thinking...",
  paused: "Paused",
};

const message = (state: TurnState, t: TurnIndicatorLabels): string => {
  switch (state) {
    case TurnState.AI_SPEAKING:
      return t.speaking;
    case TurnState.AI_LISTENING:
      return t.listening;
    case TurnState.USER_TURN_TO_SPEAK:
      return t.yourTurnToSpeak;
    case TurnState.USER_TURN_TO_LISTEN:
      return t.yourTurnToListen;
    case TurnState.THINKING:
      return t.thinking;
    case TurnState.PAUSED:
      return t.paused;
    default:
      return "";
  }
};

/** A small status pill saying whose turn it is. It shows nothing while idle. */
export const TurnIndicator = memo(({ turnState, labels, compact = false }: TurnIndicatorProps) => {
  const text = message(turnState, labels ?? DEFAULT_LABELS);
  if (!text) return null;
  const fill =
    turnState === TurnState.USER_TURN_TO_SPEAK
      ? "bg-ds-immersive-accent text-ds-immersive-on-accent"
      : turnState === TurnState.PAUSED
        ? "bg-ds-immersive-hover text-ds-immersive-ink"
        : "bg-ds-immersive-surface text-ds-immersive-ink";
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cx(
        "flex max-w-full items-center justify-center rounded-ds-control",
        compact ? "px-ds-1 py-ds-1" : "px-ds-3 py-ds-1",
        fill,
      )}
    >
      <span
        className={cx(
          "font-medium italic",
          compact ? "whitespace-normal text-center ds-type-caption" : "ds-type-body-compact",
        )}
      >
        {text}
      </span>
    </div>
  );
});
