import { lazy, Suspense } from "react";

import type { BotPageCopy } from "../copy";
import type { PublicMedia } from "../types";

const Viewer = lazy(() => import("./media").then(m => ({ default: m.MediaView })));

/**
 * MM1: a reply's file. Its viewer is its own chunk, fetched only when a reply has a file, so the
 * page's first download stays within its budget (as CP1 does for welcome media).
 */
export function LazyMediaView({ media, copy }: { media: PublicMedia; copy: BotPageCopy }) {
  return (
    <Suspense fallback={null}>
      <Viewer media={media} copy={copy} />
    </Suspense>
  );
}
