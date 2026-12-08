import React from "react";

import { Navigate, Route, Routes } from "react-router-dom";

import { useGetHubNeedsYouCountQuery } from "@api/productHubNeedsYou";

import { HubHome } from "./home/HubHome";
import { HubWorkspace } from "./home/HubWorkspace";
import { IdeaPage } from "./home/IdeaPage";
import { HubHeader } from "./HubHeader";
import { HUB_SEGMENTS, hubPath } from "./hubRoutes";
import { NeedsYouPage } from "./needs-you/NeedsYouPage";
import { DocumentPage } from "./roadmap/DocumentPage";
import { OpportunityPage } from "./roadmap/OpportunityPage";
import { RoadmapPage } from "./roadmap/RoadmapPage";
import { HubSettings } from "./settings/HubSettings";

/**
 * The Product Hub (`/product-hub/*`), behind the per-user `product_hub` toggle: RouteLayout's
 * PrivateLayout checks it before this renders, and ally-be refuses every Hub call without it.
 *
 * The header stays put; the page under it comes from these routes. Home and an idea share the
 * Ideas workspace (My ideas beside the open idea). A new Hub page is one
 * `<Route>` here plus its segment in `hubRoutes.ts`.
 */
export const ProductHub: React.FC = () => {
  // The header's Needs you count: cards waiting on me, never my own ideas' (chunk 07).
  const { data: needsYou } = useGetHubNeedsYouCountQuery(undefined, { pollingInterval: 120_000 });
  return (
    // `hub-sans`: the Hub's boards are set in IBM Plex Sans; the rest of the admin stays serif.
    <div className="hub-sans flex h-full flex-col bg-[#f4f4f4]" data-testid="product-hub">
      <HubHeader needsYouCount={needsYou?.count ?? 0} />
      {/* The page under the header scrolls; the header never does. */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Routes>
          <Route element={<HubWorkspace />}>
            <Route index element={<HubHome />} />
            <Route path={`${HUB_SEGMENTS.ideas}/:id`} element={<IdeaPage />} />
          </Route>
          <Route path={HUB_SEGMENTS.needsYou} element={<NeedsYouPage />} />
          <Route path={HUB_SEGMENTS.roadmap} element={<RoadmapPage />} />
          <Route path={`${HUB_SEGMENTS.roadmap}/:code`} element={<OpportunityPage />} />
          <Route
            path={`${HUB_SEGMENTS.roadmap}/:code/documents/:pieceKey`}
            element={<DocumentPage />}
          />
          <Route path={`${HUB_SEGMENTS.settings}/*`} element={<HubSettings />} />
          <Route path="*" element={<Navigate to={hubPath.home()} replace />} />
        </Routes>
      </div>
    </div>
  );
};

export default ProductHub;
