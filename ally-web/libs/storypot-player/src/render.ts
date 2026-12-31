import { hashString } from "./math";
import { blocksPack } from "./styles/blocks";
import { paperPack } from "./styles/paper";
import { estimateMeasure, type Measure } from "./text";
import { VIDEO_HEIGHT, VIDEO_WIDTH } from "./types";

import type { Frame, StylePack } from "./styles/pack";
import type { Scene, Storyboard, StyleId } from "./types";

// Each pack has its own palette type; the renderer only passes it back to the same pack.

const PACKS: Record<StyleId, StylePack<any>> = { paper: paperPack, blocks: blocksPack };

export const stylePack = (style: StyleId) => PACKS[style];

export interface Timeline {
  /** When each scene starts, in seconds. */
  starts: number[];
  totalSec: number;
}

export function timeline(sb: Storyboard): Timeline {
  const starts: number[] = [];
  let at = 0;
  for (const scene of sb.scenes) {
    starts.push(at);
    at += scene.durationMs / 1000;
  }
  return { starts, totalSec: at };
}

export function sceneIndexAt(tl: Timeline, tSec: number): number {
  let index = 0;
  for (let i = 0; i < tl.starts.length; i++) if (tSec >= tl.starts[i]) index = i;
  return index;
}

/**
 * The whole picture at one moment, as SVG text. The same storyboard and the
 * same time always give the same picture, which is why the preview in the
 * browser and the final video match.
 */
export function renderFrame(
  sb: Storyboard,
  tSec: number,
  measure: Measure = estimateMeasure,
): string {
  const pack = PACKS[sb.style];
  const pal = pack.palette(sb);
  const tl = timeline(sb);
  const t = Math.min(Math.max(0, tSec), Math.max(0, tl.totalSec - 1e-4));
  const index = sceneIndexAt(tl, t);
  const local = t - tl.starts[index];
  const last = sb.scenes.length - 1;
  let ids = 0;
  const uid = (prefix: string) => `sp-${prefix}-${ids++}`;
  // A scene's own action starts a little into the scene change, once it can be seen.
  const lead = (i: number) => (i === 0 ? 0 : pack.transitionSec * 0.55);
  const frame = (i: number, sinceStart: number): Frame => {
    const scene: Scene = sb.scenes[i];
    const dur = scene.durationMs / 1000;
    return {
      t: sinceStart - lead(i),
      dur,
      end: dur - lead(i),
      lang: sb.language,
      measure,
      seed: hashString(scene.id) % 9973,
      uid,
      isFirst: i === 0,
      isLast: i === last,
    };
  };

  const cur = frame(index, local);
  let picture = pack.scene(sb.scenes[index], cur, pal);
  if (index > 0 && local < pack.transitionSec) {
    const prevDur = sb.scenes[index - 1].durationMs / 1000;
    const prev = frame(index - 1, prevDur + local);
    picture = pack.transition(
      pack.scene(sb.scenes[index - 1], prev, pal),
      picture,
      local / pack.transitionSec,
      cur,
      pal,
    );
  }
  const caption = pack.caption(sb.scenes[index], cur, pal);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VIDEO_WIDTH} ${VIDEO_HEIGHT}" width="100%" height="100%" style="display:block">${pack.defs(pal)}${picture}${caption}</svg>`;
}
