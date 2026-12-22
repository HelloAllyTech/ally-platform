import React, { lazy, Suspense } from "react";

// The new design system's tokens and fonts load only here, and only when a screen asks for the new
// look, so nobody else downloads them. The chunk holds the CSS and nothing else.
const Styles = lazy(() => import("./v2Styles"));

/**
 * Wraps a migrated screen's new version. It brings in the design-system tokens and fonts and sets
 * the compact density the admin uses, without adding a box of its own (`contents`), so it never
 * changes a layout. Render it only when `useDesignSystemV2()` is true.
 */
export const DesignSystemV2Scope: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="contents ds-v2-scope" data-density="compact">
    <Suspense fallback={null}>
      <Styles />
    </Suspense>
    {children}
  </div>
);
