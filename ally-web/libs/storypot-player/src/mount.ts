import { FONT_FILES } from "./fonts/manifest";
import { renderFrame, timeline } from "./render";
import { canvasMeasure, type Measure } from "./text";

import type { Storyboard } from "./types";

export interface StorypotPlayer {
  durationSec: number;
  measure: Measure;
  /** Draw the picture for this moment. */
  seek(tSec: number): void;
  /** Resolves once every image in the current picture is ready to be captured. */
  settle(): Promise<void>;
}

function allText(sb: Storyboard): string {
  return JSON.stringify(sb) + " 0123456789 \u201C\u201D";
}

/**
 * Puts a storyboard on a page. The fonts must already be declared on the page
 * (see `fontFaceCss`); this waits for them, so text is measured and drawn with
 * the real fonts from the first picture on.
 */
export async function createPlayer(el: HTMLElement, sb: Storyboard): Promise<StorypotPlayer> {
  const text = allText(sb);
  const seen = new Set<string>();
  const loads: Promise<unknown>[] = [];
  for (const f of FONT_FILES) {
    const key = `${f.weight} 48px "${f.family}"`;
    if (seen.has(key)) continue;
    seen.add(key);
    loads.push(document.fonts.load(key, text));
  }
  await Promise.all(loads);
  await document.fonts.ready;

  // Every picture is loaded before the first frame and kept here for as long as the player
  // lives, so the browser has it in memory and draws it in the same frame it is asked for.
  const kept: HTMLImageElement[] = [];
  await Promise.all(
    sb.scenes.map(scene => {
      if (scene.type !== "image") return Promise.resolve();
      return new Promise<void>(resolve => {
        const img = new Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = scene.src;
        kept.push(img);
      });
    }),
  );

  const measure = canvasMeasure();
  const tl = timeline(sb);
  return {
    durationSec: tl.totalSec,
    measure,
    seek(tSec: number) {
      el.innerHTML = renderFrame(sb, tSec, measure);
    },
    async settle() {
      // Pictures were loaded up front and are held in `kept`, so there is nothing to wait
      // for. (Waiting on the browser here, with decode() or a frame callback, never returns
      // on a page that is not in front, and the worker draws on several pages at once.)
      await Promise.resolve();
    },
  };
}
