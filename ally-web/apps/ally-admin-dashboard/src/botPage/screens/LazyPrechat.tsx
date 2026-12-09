import { lazy, Suspense, type ComponentProps } from "react";

import type { Prechat as PrechatType } from "./Prechat";

const Questions = lazy(() => import("./Prechat").then(m => ({ default: m.Prechat })));

/**
 * The questions before a chat. Only pages that ask them fetch this chunk, so the page's first
 * download stays within its size budget (check-bot-page-size).
 */
export function LazyPrechat(props: ComponentProps<typeof PrechatType>) {
  return (
    <Suspense fallback={null}>
      <Questions {...props} />
    </Suspense>
  );
}
