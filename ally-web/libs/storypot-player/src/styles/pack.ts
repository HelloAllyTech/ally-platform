import type { Measure } from "../text";
import type { Box, Language, Scene, Storyboard } from "../types";

/** What a scene needs to draw one moment of itself. */
export interface Frame {
  /** Seconds since the scene's own action began. Can be below 0 or past `dur`. */
  t: number;
  /** The scene's length in seconds. */
  dur: number;
  /** The value of `t` at which the next scene starts to come in. */
  end: number;
  lang: Language;
  measure: Measure;
  /** A number that differs per scene, for repeatable variety. */
  seed: number;
  /** A fresh id for a clip path in this picture. */
  uid: (prefix: string) => string;
  isFirst: boolean;
  isLast: boolean;
}

/**
 * A style is a whole way of drawing: its own characters, shapes, movement
 * and scene changes. Colours are the smallest part of it.
 */
export interface StylePack<P> {
  transitionSec: number;
  palette(sb: Storyboard): P;
  defs(pal: P): string;
  scene(scene: Scene, f: Frame, pal: P): string;
  /** The caption layer. `t` is seconds since the caption may first show. */
  caption(scene: Scene, f: Frame, pal: P): string;
  captionBox(scene: Scene, measure: Measure): Box & { fits: boolean; lines: number };
  /** Where faces sit once the scene has settled. */
  faces(scene: Scene): Box[];
  /** Blend the outgoing picture `a` into the incoming `b`; `p` runs 0 to 1. */
  transition(a: string, b: string, p: number, f: Frame, pal: P): string;
}

export const W = 1080;
export const H = 1920;
/**
 * Space that apps cover with their own buttons and text when a vertical video
 * plays full screen. Captions and faces stay out of it.
 */
export const SAFE = { top: 250, bottom: 384, side: 110 };
export const CAPTION_BOTTOM = H - SAFE.bottom;

const HEX = /^#[0-9a-fA-F]{6}$/;
export const pickColor = (given: string | undefined, fallback: string): string =>
  given && HEX.test(given) ? given : fallback;

/** The two day labels before `day`, for the calendar to flip through. */
export function daysBefore(day: string): string[] {
  const weeks = [
    ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"],
    ["रवि", "सोम", "मंगल", "बुध", "गुरु", "शुक्र", "शनि"],
  ];
  for (const week of weeks) {
    const i = week.indexOf(day.trim().toUpperCase());
    const j = i >= 0 ? i : week.indexOf(day.trim());
    if (j >= 0) return [week[(j + 5) % 7], week[(j + 6) % 7]];
  }
  return [];
}

/** Whole numbers count up on screen; anything else is shown as given. */
export function countUp(value: string, progress: number): string {
  if (!/^\d{2,7}$/.test(value)) return value;
  const target = parseInt(value, 10);
  return String(Math.round(target * progress));
}
