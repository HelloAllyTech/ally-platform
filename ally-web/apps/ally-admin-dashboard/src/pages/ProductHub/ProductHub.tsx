import React from "react";

import { Navigate, Route, Routes } from "react-router-dom";

import { HubHome } from "./home/HubHome";
import { HubWorkspace } from "./home/HubWorkspace";
import { IdeaPage } from "./home/IdeaPage";
import { HubHeader } from "./HubHeader";
import { HubNeedsYouPage, HubRoadmapPage } from "./HubPages";
import { HUB_SEGMENTS, hubPath } from "./hubRoutes";
import { HubSettings } from "./settings/HubSettings";

/**
 * The Product Hub (`/product-hub/*`), behind the per-user `product_hub` toggle: RouteLayout's
 * PrivateLayout checks it before this renders, and ally-be refuses every Hub call without it.
 *
 * The header stays put; the page under it comes from these routes. Home and an idea share the
 * Ideas workspace (My ideas beside the open idea). A new Hub page is one
 * `<Route>` here plus its segment in `hubRoutes.ts`.
 */
export const ProductHub: React.FC = () => (
  <div className="flex h-full flex-col bg-gray-50" data-testid="product-hub">
    <HubHeader />
    {/* The page under the header scrolls; the header never does. */}
    <div className="min-h-0 flex-1 overflow-y-auto">
      <Routes>
        <Route element={<HubWorkspace />}>
          <Route index element={<HubHome />} />
          <Route path={`${HUB_SEGMENTS.ideas}/:id`} element={<IdeaPage />} />
        </Route>
        <Route path={HUB_SEGMENTS.needsYou} element={<HubNeedsYouPage />} />
        <Route path={HUB_SEGMENTS.roadmap} element={<HubRoadmapPage />} />
        <Route path={`${HUB_SEGMENTS.settings}/*`} element={<HubSettings />} />
        <Route path="*" element={<Navigate to={hubPath.home()} replace />} />
      </Routes>
    </div>
  </div>
);

export default ProductHub;
