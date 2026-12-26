import React from "react";

import { Skeleton } from "@ally-ui-mono/design-system";

/** What shows while the Strategy tab's chunk loads: a quiet outline of the page. */
export const StrategyRouteFallback: React.FC = () => (
  <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6" aria-busy="true">
    <div className="w-1/3">
      <Skeleton />
    </div>
    <div className="w-3/5">
      <Skeleton />
    </div>
    <div className="mt-6">
      <Skeleton lines={8} />
    </div>
  </div>
);
