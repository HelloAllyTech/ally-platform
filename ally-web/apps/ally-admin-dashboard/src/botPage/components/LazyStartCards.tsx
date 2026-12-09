import { lazy, Suspense, type ComponentProps } from "react";

import type { StartCards as StartCardsType } from "./StartCards";

const Cards = lazy(() => import("./StartCards").then(m => ({ default: m.StartCards })));

/**
 * A new chat's start cards. Their code is its own chunk, fetched only when a chat has no
 * messages yet, so the page's first download stays within its size budget (check-bot-page-size).
 */
export function LazyStartCards(props: ComponentProps<typeof StartCardsType>) {
  return (
    <Suspense fallback={null}>
      <Cards {...props} />
    </Suspense>
  );
}
