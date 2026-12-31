import { stylePack } from "./render";
import { SAFE } from "./styles/pack";
import { estimateMeasure, type Measure } from "./text";
import { VIDEO_HEIGHT } from "./types";

import type { Box, Storyboard } from "./types";

/**
 * Checks on where things land, done by code, not by eye: a caption must fit,
 * stay clear of the space apps cover, never sit on a face, and stay up long
 * enough to read.
 */
export interface LayoutProblem {
  sceneId: string;
  problem:
    | "caption_too_long"
    | "caption_outside_safe_area"
    | "caption_covers_face"
    | "caption_too_brief";
  detail: string;
}

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Seconds a caption needs on screen: a short settle, then time for each word. */
export const readingSeconds = (caption: string): number =>
  1.2 + caption.trim().split(/\s+/).filter(Boolean).length * 0.3;

export function checkLayout(sb: Storyboard, measure: Measure = estimateMeasure): LayoutProblem[] {
  const pack = stylePack(sb.style);
  const problems: LayoutProblem[] = [];
  sb.scenes.forEach((scene, i) => {
    if (!scene.caption.trim()) return;
    const box = pack.captionBox(scene, measure);
    if (!box.fits)
      problems.push({
        sceneId: scene.id,
        problem: "caption_too_long",
        detail: "The caption does not fit on two lines.",
      });
    if (box.y < SAFE.top || box.y + box.h > VIDEO_HEIGHT - SAFE.bottom + 1)
      problems.push({
        sceneId: scene.id,
        problem: "caption_outside_safe_area",
        detail: "The caption reaches into space that apps cover.",
      });
    if (pack.faces(scene).some(face => overlaps(face, box)))
      problems.push({
        sceneId: scene.id,
        problem: "caption_covers_face",
        detail: "The caption sits over a face.",
      });
    const shownFor =
      scene.durationMs / 1000 - (i === 0 ? 0.3 : pack.transitionSec * 0.55 + 0.1) - 0.3;
    const needs = readingSeconds(scene.caption);
    if (shownFor < needs)
      problems.push({
        sceneId: scene.id,
        problem: "caption_too_brief",
        detail: `The caption shows for ${shownFor.toFixed(1)} seconds and needs ${needs.toFixed(1)}.`,
      });
  });
  return problems;
}
