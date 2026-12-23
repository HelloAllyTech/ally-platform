import React, { lazy, Suspense } from "react";

// The library's tokens and fonts load only when a screen draws a library component, so nobody
// downloads them while the new look is off.
const Styles = lazy(() => import("./v2Styles"));

/** Wraps a library component. Render it only when `useDesignSystemV2()` is true. */
export const DesignSystemV2Scope: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="contents ds-v2-scope">
    <Suspense fallback={null}>
      <Styles />
    </Suspense>
    {children}
  </div>
);
