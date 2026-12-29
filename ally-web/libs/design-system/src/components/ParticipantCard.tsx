import { MicOff, User } from "lucide-react";

import { Image } from "./Image";
import { SpeakingBars } from "./SpeakingBars";
import { TurnIndicator, TurnState, type TurnIndicatorLabels } from "./TurnIndicator";
import { cx } from "../lib/cx";

export interface ParticipantCardProps {
  name: string;
  /** The person's picture; a silhouette stands in without one. */
  imageUrl?: string;
  speaking?: boolean;
  muted?: boolean;
  /** Shows whose turn it is, unless idle. */
  turnState?: TurnState;
  turnLabels?: TurnIndicatorLabels;
  /** Small picture-in-picture self view: the name and the turn pill stack vertically and shrink. */
  compact?: boolean;
}

/**
 * One person's tile on a call: their picture filling the tile, a ring while they speak, and their
 * name with a speaking or muted mark and the turn pill along the bottom. Fills its parent.
 */
export function ParticipantCard({
  name,
  imageUrl,
  speaking = false,
  muted = false,
  turnState,
  turnLabels,
  compact = false,
}: ParticipantCardProps) {
  const showTurn = turnState !== undefined && turnState !== TurnState.IDLE;
  const mark = muted ? (
    <MicOff aria-hidden className={cx("shrink-0", compact ? "h-3 w-3" : "h-4 w-4")} />
  ) : (
    <SpeakingBars speaking={speaking} />
  );
  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-ds-card bg-ds-immersive-bg">
      {imageUrl ? (
        <Image src={imageUrl} alt={name} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-ds-immersive-muted">
          <User aria-hidden className="h-1/3 w-1/3" />
        </div>
      )}
      <div
        className={cx(
          "absolute inset-0 flex flex-col justify-end rounded-ds-card border-transparent",
          compact ? "border-2 p-ds-1" : "border-4 p-ds-2",
          speaking && "border-ds-immersive-accent",
        )}
      >
        <div
          className={cx(
            "flex gap-ds-1",
            compact ? "flex-col items-start" : "flex-row items-center gap-ds-2",
          )}
        >
          <div
            className={cx(
              "flex w-fit max-w-full items-center rounded-ds-control bg-ds-immersive-bg text-ds-immersive-ink",
              compact ? "gap-ds-1 px-ds-1" : "gap-ds-2 p-ds-2",
            )}
          >
            {mark}
            <span
              className={cx(
                "font-medium",
                compact ? "truncate ds-type-caption" : "ds-type-body-compact",
              )}
            >
              {name}
            </span>
          </div>
          {showTurn && (
            <TurnIndicator turnState={turnState} labels={turnLabels} compact={compact} />
          )}
        </div>
      </div>
    </div>
  );
}
