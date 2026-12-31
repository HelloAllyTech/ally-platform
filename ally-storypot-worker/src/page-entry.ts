/**
 * Runs inside headless Chrome. It is the same player the browser preview
 * uses; the worker only tells it which moment to draw.
 */
import {
  checkLayout,
  createPlayer,
  type LayoutProblem,
  type Storyboard,
  type StorypotPlayer,
} from "../../ally-web/libs/storypot-player/src";

let player: StorypotPlayer | undefined;

const api = {
  async load(sb: Storyboard): Promise<{ durationSec: number; problems: LayoutProblem[] }> {
    const stage = document.getElementById("stage");
    if (!stage) throw new Error("No stage on the page");
    player = await createPlayer(stage, sb);
    return { durationSec: player.durationSec, problems: checkLayout(sb, player.measure) };
  },
  async seek(tSec: number): Promise<void> {
    if (!player) throw new Error("Storyboard not loaded");
    player.seek(tSec);
    await player.settle();
  },
};

export type StorypotPageApi = typeof api;
(window as unknown as { __storypot: StorypotPageApi }).__storypot = api;
