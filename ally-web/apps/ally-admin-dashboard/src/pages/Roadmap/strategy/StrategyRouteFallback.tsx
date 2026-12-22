import React from "react";

import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";

/** What shows while the Strategy tab's chunk loads: a quiet outline of the page. */
export const StrategyRouteFallback: React.FC = () => (
  <div className="mx-auto w-full max-w-6xl px-4 py-6 md:px-6" aria-busy="true">
    <SkeletonText heading width="30%" />
    <SkeletonText width="60%" />
    <div className="mt-6">
      <SkeletonText paragraph lineCount={8} />
    </div>
  </div>
);
