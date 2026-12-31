import React, { useEffect, useRef } from "react";

import { createPlayer, type Storyboard } from "@ally-ui-mono/storypot-player";

import { ensurePlayerFonts } from "./fonts";
import { useResolvedStoryboard } from "./useResolvedStoryboard";

/** The moment in a scene when everything has arrived and nothing is leaving yet. */
export function sceneMoment(storyboard: Storyboard, sceneIndex: number): number {
  const before = storyboard.scenes
    .slice(0, sceneIndex)
    .reduce((sum, scene) => sum + scene.durationMs, 0);
  return (before + (storyboard.scenes[sceneIndex]?.durationMs ?? 0) * 0.6) / 1000;
}

/**
 * One still picture of a storyboard, drawn by the same player that makes the final video, so
 * what is seen here is what the video shows. `label` is read out in place of the picture.
 */
export const SceneFrame: React.FC<{
  storyboard: Storyboard;
  sceneIndex: number;
  label: string;
}> = ({ storyboard, sceneIndex, label }) => {
  const ref = useRef<HTMLDivElement>(null);
  const resolved = useResolvedStoryboard(storyboard);

  useEffect(() => {
    const el = ref.current;
    if (!el || !resolved) return undefined;
    let off = false;
    ensurePlayerFonts();
    createPlayer(el, resolved)
      .then(player => {
        if (!off) player.seek(sceneMoment(resolved, sceneIndex));
      })
      .catch(() => {
        // A half-typed scene may not draw; the last good picture stays until it does.
      });
    return () => {
      off = true;
    };
  }, [resolved, sceneIndex]);

  return (
    <div
      ref={ref}
      role="img"
      aria-label={label}
      className="aspect-[9/16] w-full overflow-hidden rounded-ds-control border border-ds-line bg-ds-sunken"
    />
  );
};
