import { lazy, Suspense } from "react";

import type { BotPageCopy } from "../copy";
import type { WelcomeMedia } from "../types";

const Player = lazy(() => import("./WelcomeMedia"));

/**
 * CP1: the welcome's picture or sound. Its player is its own chunk, fetched only when a page has
 * welcome media, so it stays out of every other page's download.
 */
export function WelcomeMediaView({ media, copy }: { media: WelcomeMedia; copy: BotPageCopy }) {
  return (
    <Suspense fallback={null}>
      <Player media={media} copy={copy} />
    </Suspense>
  );
}
