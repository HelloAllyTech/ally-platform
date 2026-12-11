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
import { HubPanelEdge } from "./HubPanelEdge";
import { HubRail } from "./HubRail";
import { HUB_SEGMENTS, hubPath } from "./hubRoutes";
import { HubUpdateToast } from "./HubUpdatesBell";
import {
  EditInterviewNotePage,
  InterviewNotePage,
  InterviewsHome,
  NewInterviewNotePage,
} from "./interviews/InterviewsPages";
import { NeedsYouPage } from "./needs-you/NeedsYouPage";
import { DocumentPage } from "./roadmap/DocumentPage";
import { OpportunityPage } from "./roadmap/OpportunityPage";
import { RoadmapBoard } from "./roadmap/RoadmapBoard";
import { HubSettings } from "./settings/HubSettings";
import { usePanelOpen, usePanelWidth } from "./shellPrefs";
import { ToolColumn } from "./ToolColumn";
import { UpdatePage, UpdatesHome } from "./updates/UpdatesPages";
import { useHubSignedIn } from "./useHubSignedIn";

// The Product Manual (chunk 10j): markdown, the chat and the map come with it, so it loads on demand
// (the old route is lazy for the same reason).
const HubManualPage = lazy(() =>
  import("./manual/HubManualPage").then(module => ({ default: module.HubManualPage })),
);

// Strategy (11 Dec): the old Strategy page's views (question cards, the document, markdown) load on
// demand, as the old route's do.
const HubStrategyPage = lazy(() =>
  import("./strategy/HubStrategyPage").then(module => ({ default: module.HubStrategyPage })),
);

const strategyPage = (
  <Suspense
    fallback={
      <div className="p-6">
        <InlineLoading />
      </div>
    }
  >
    <HubStrategyPage />
  </Suspense>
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
 * The page top and the left panel stay put (canvas: IdeasPane); the page beside the panel comes
 * from these routes and scrolls on its own. Board K (11 Dec): the page top is the admin's own
 * (breadcrumb, Serif title, search and Tools on the title row), not a bar of the Hub's, and the
 * middle is white like other admin pages. On a phone the panel is a drawer behind the title row's
 * Menu button. A new Hub page is one `<Route>` here plus its segment in `hubRoutes.ts`.
 *
 * Board E (10 Dec): on desktop "‹" collapses the panel to a 56px rail of icons and ☰ opens it
 * again, pushing the page aside (nothing is covered); the choice is kept per person, and the panel
 * starts open for someone who never chose (board K). The rail's Roadmap icon opens the panel straight to the Roadmap list. Board F §2: a
 * toast when something moves on your ideas while you're here.
 */
export const ProductHub: React.FC = () => {
  // Needs you's count: cards waiting on me, never my own ideas' (chunk 07).
  // Hub reads refetch when the tab comes back into focus, while the Hub is on screen.
  useHubListeners();
  const { data: needsYou } = useGetHubNeedsYouCountQuery(undefined, hubWatch(true, 120_000));
  const count = needsYou?.count ?? 0;
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const { userId } = useHubSignedIn();
  const [open, setOpen] = usePanelOpen(userId);
  // Board H §2: the open panel's width is the person's own (260–480px); the rail stays 56px.
  const [width, setWidth] = usePanelWidth(userId);
  return (
    // `hub-sans`: the Hub's body text is IBM Plex Sans; its titles are Serif like the rest of the
    // admin (board K, "Serif titles only": `font-serif` on the page title and the greeting).
    <div
      className="hub-sans relative flex h-full flex-col overflow-hidden bg-white"
      data-testid="product-hub"
    >
      <HubHeader needsYouCount={count} onMenu={() => setMenu(true)} />
      <div className="flex min-h-0 flex-1">
        <div
          className={`relative z-20 hidden min-h-0 shrink-0 md:flex ${open ? "" : "w-14"}`}
          style={open ? { width } : undefined}
          data-testid="hub-panel-column"
        >
          {open ? (
            <HubPanel needsYouCount={count} needs={needsYou} onCollapse={() => setOpen(false)} />
          ) : (
            <HubRail needsYouCount={count} onOpen={() => setOpen(true)} />
          )}
          {open && <HubPanelEdge width={width} onWidth={setWidth} />}
        </div>
        <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto" data-testid="hub-page">
          <Routes>
            <Route index element={<HubHome />} />
            <Route path={`${HUB_SEGMENTS.ideas}/:id`} element={<IdeaPage />} />
            <Route path={HUB_SEGMENTS.needsYou} element={<NeedsYouPage />} />
            {/* Revamp R1: the panel is the same everywhere, so each tool's list sits beside it. */}
            <Route element={<ToolColumn tool="interviews" />}>
              <Route path={HUB_SEGMENTS.interviews} element={<InterviewsHome />} />
              <Route path={`${HUB_SEGMENTS.interviews}/new`} element={<NewInterviewNotePage />} />
              <Route path={`${HUB_SEGMENTS.interviews}/:id`} element={<InterviewNotePage />} />
              <Route
                path={`${HUB_SEGMENTS.interviews}/:id/edit`}
                element={<EditInterviewNotePage />}
              />
            </Route>
            <Route element={<ToolColumn tool="bugs" />}>
              <Route path={HUB_SEGMENTS.bugs} element={<BugsHome />} />
              <Route path={`${HUB_SEGMENTS.bugs}/report/:reportId`} element={<BugReportPage />} />
              <Route path={`${HUB_SEGMENTS.bugs}/:id`} element={<BugPage />} />
            </Route>
            {/* One route for the front page and every page, so the chat stays as you move. */}
            <Route element={<ToolColumn tool="manual" />}>
              <Route path={`${HUB_SEGMENTS.manual}/*`} element={manualPage} />
            </Route>
            <Route element={<ToolColumn tool="strategy" />}>
              <Route path={HUB_SEGMENTS.strategy} element={strategyPage} />
            </Route>
            <Route element={<ToolColumn tool="updates" />}>
              <Route path={HUB_SEGMENTS.updates} element={<UpdatesHome />} />
              <Route path={`${HUB_SEGMENTS.updates}/:id`} element={<UpdatePage />} />
            </Route>
            {/* Until the Roadmap board (revamp R4) replaces it, the Roadmap keeps its list. */}
            {/* The Roadmap board (revamp R4a) has the page to itself; an Opportunity keeps its list. */}
            <Route path={HUB_SEGMENTS.roadmap} element={<RoadmapBoard />} />
            <Route element={<ToolColumn tool="roadmap" />}>
              <Route path={`${HUB_SEGMENTS.roadmap}/:code`} element={<OpportunityPage />} />
              <Route path={`${HUB_SEGMENTS.roadmap}/:code/prd`} element={<DocumentPage />} />
              <Route
                path={`${HUB_SEGMENTS.roadmap}/:code/documents/:pieceKey`}
                element={<DocumentPage />}
              />
            </Route>
            <Route path={`${HUB_SEGMENTS.settings}/*`} element={<HubSettings />} />
            <Route path="*" element={<Navigate to={hubPath.home()} replace />} />
          </Routes>
        </div>
      </div>
      {menu && <HubDrawer needsYouCount={count} onClose={closeMenu} />}
      <HubUpdateToast />
    </div>
  );
};

export default ProductHub;
