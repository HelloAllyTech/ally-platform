import React, { Suspense, lazy, useCallback, useState } from "react";

import { Navigate, Route, Routes } from "react-router-dom";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetHubNeedsYouCountQuery } from "@api/productHubNeedsYou";

import { BugPage, BugReportPage, BugsHome } from "./bugs/BugsPages";
import { HubHome } from "./home/HubHome";
import { IdeaPage } from "./home/IdeaPage";
import { HubHeader } from "./HubHeader";
import { useHubListeners, hubWatch } from "./hubLive";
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
import { UpdatePage, UpdatesHome } from "./updates/UpdatesPages";

// The Product Manual (chunk 10j): markdown, the chat and the map come with it, so it loads on demand
// (the old route is lazy for the same reason).
const HubManualPage = lazy(() =>
  import("./manual/HubManualPage").then(module => ({ default: module.HubManualPage })),
);

const manualPage = (
  <Suspense
    fallback={
      <div className="p-6">
        <InlineLoading />
      </div>
    }
  >
    <HubManualPage />
  </Suspense>
);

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
  // Hub reads refetch when the tab comes back into focus, while the Hub is on screen.
  useHubListeners();
  const { data: needsYou } = useGetHubNeedsYouCountQuery(undefined, hubWatch(true, 120_000));
  const count = needsYou?.count ?? 0;
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  return (
    // `hub-sans`: the Hub's boards are set in IBM Plex Sans; the rest of the admin stays serif.
    <div
      className="hub-sans relative flex h-full flex-col overflow-hidden bg-[#f4f4f4]"
      data-testid="product-hub"
    >
      <HubHeader needsYouCount={count} onMenu={() => setMenu(true)} />
      <div className="flex min-h-0 flex-1">
        <div
          className="relative hidden min-h-0 w-[300px] shrink-0 md:flex"
          data-testid="hub-panel-column"
        >
          <HubPanel needsYouCount={count} />
        </div>
        <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto" data-testid="hub-page">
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
            <Route path={HUB_SEGMENTS.bugs} element={<BugsHome />} />
            <Route path={`${HUB_SEGMENTS.bugs}/report/:reportId`} element={<BugReportPage />} />
            <Route path={`${HUB_SEGMENTS.bugs}/:id`} element={<BugPage />} />
            {/* One route for the front page and every page, so the chat stays as you move. */}
            <Route path={`${HUB_SEGMENTS.manual}/*`} element={manualPage} />
            <Route path={HUB_SEGMENTS.updates} element={<UpdatesHome />} />
            <Route path={`${HUB_SEGMENTS.updates}/:id`} element={<UpdatePage />} />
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
