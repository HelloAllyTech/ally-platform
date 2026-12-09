import React, { useCallback, useState } from "react";

import { Navigate, Route, Routes } from "react-router-dom";

import { useGetHubNeedsYouCountQuery } from "@api/productHubNeedsYou";

import { HubHome } from "./home/HubHome";
import { IdeaPage } from "./home/IdeaPage";
import { HubHeader } from "./HubHeader";
import { HubDrawer, HubPanel } from "./HubPanel";
import { HUB_SEGMENTS, hubPath } from "./hubRoutes";
import {
  EditInterviewNotePage,
  InterviewNotePage,
  InterviewsHome,
  NewInterviewNotePage,
} from "./interviews/InterviewsPages";
import { NeedsYouPage } from "./needs-you/NeedsYouPage";
import { DocumentPage } from "./roadmap/DocumentPage";
import { OpportunityPage } from "./roadmap/OpportunityPage";
import { RoadmapPage } from "./roadmap/RoadmapPage";
import { HubSettings } from "./settings/HubSettings";

/**
 * The Product Hub (`/product-hub/*`), behind the per-user `product_hub` toggle: RouteLayout's
 * PrivateLayout checks it before this renders, and ally-be refuses every Hub call without it.
 *
 * The top bar and the left panel stay put (canvas: HubNav, IdeasPane); the page beside the panel
 * comes from these routes and scrolls on its own. On a phone the panel is a drawer behind the top
 * bar's menu button. A new Hub page is one `<Route>` here plus its segment in `hubRoutes.ts`.
 */
export const ProductHub: React.FC = () => {
  // Needs you's count: cards waiting on me, never my own ideas' (chunk 07).
  const { data: needsYou } = useGetHubNeedsYouCountQuery(undefined, { pollingInterval: 120_000 });
  const count = needsYou?.count ?? 0;
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  return (
    // `hub-sans`: the Hub's boards are set in IBM Plex Sans; the rest of the admin stays serif.
    <div className="hub-sans flex h-full flex-col bg-[#f4f4f4]" data-testid="product-hub">
      <HubHeader needsYouCount={count} onMenu={() => setMenu(true)} />
      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[300px] shrink-0 md:flex">
          <HubPanel needsYouCount={count} />
        </div>
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto" data-testid="hub-page">
          <Routes>
            <Route index element={<HubHome />} />
            <Route path={`${HUB_SEGMENTS.ideas}/:id`} element={<IdeaPage />} />
            <Route path={HUB_SEGMENTS.needsYou} element={<NeedsYouPage />} />
            <Route path={HUB_SEGMENTS.interviews} element={<InterviewsHome />} />
            <Route path={`${HUB_SEGMENTS.interviews}/new`} element={<NewInterviewNotePage />} />
            <Route path={`${HUB_SEGMENTS.interviews}/:id`} element={<InterviewNotePage />} />
            <Route
              path={`${HUB_SEGMENTS.interviews}/:id/edit`}
              element={<EditInterviewNotePage />}
            />
            <Route path={HUB_SEGMENTS.roadmap} element={<RoadmapPage />} />
            <Route path={`${HUB_SEGMENTS.roadmap}/:code`} element={<OpportunityPage />} />
            <Route path={`${HUB_SEGMENTS.roadmap}/:code/prd`} element={<DocumentPage />} />
            <Route
              path={`${HUB_SEGMENTS.roadmap}/:code/documents/:pieceKey`}
              element={<DocumentPage />}
            />
            <Route path={`${HUB_SEGMENTS.settings}/*`} element={<HubSettings />} />
            <Route path="*" element={<Navigate to={hubPath.home()} replace />} />
          </Routes>
        </div>
      </div>
      {menu && <HubDrawer needsYouCount={count} onClose={closeMenu} />}
    </div>
  );
};

export default ProductHub;
