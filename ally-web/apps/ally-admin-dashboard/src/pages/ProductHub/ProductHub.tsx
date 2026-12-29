import React, { Suspense, lazy, useCallback, useState } from "react";

import { Navigate, Route, Routes } from "react-router-dom";

import { Spinner } from "@ally-ui-mono/design-system";
import { useGetHubNeedsYouCountQuery } from "@api/productHubNeedsYou";
import { DesignSystemV2Scope } from "@components/design-system-v2/DesignSystemV2Scope";

import { BugPage, BugReportPage, BugsHome } from "./bugs/BugsPages";
import { HubHome } from "./home/HubHome";
import { IdeaPage } from "./home/IdeaPage";
import { NotePage } from "./home/NotePage";
import { QuestionChatPage } from "./home/QuestionChatPage";
import { HubHeader } from "./HubHeader";
import { useHubListeners, hubWatch } from "./hubLive";
import { HubDrawer } from "./HubPanel";
import { HUB_SEGMENTS, hubPath } from "./hubRoutes";
import { HubTabs } from "./HubTabs";
import { HubUpdateToast } from "./HubUpdateToast";
import {
  EditInterviewNotePage,
  InterviewNotePage,
  InterviewsHome,
  NewInterviewNotePage,
} from "./interviews/InterviewsPages";
import { DecisionStream } from "./needs-you/DecisionStream";
import { FocusMode } from "./needs-you/FocusMode";
import { GeneratedDraftPage } from "./needs-you/GeneratedDraftPage";
import { LeaderDecisionPage } from "./needs-you/LeaderDecisionPage";
import { NeedsYouPage } from "./needs-you/NeedsYouPage";
import { OwnerDecisionPage } from "./needs-you/OwnerDecisionPage";
import { useDecisionsTotal } from "./needs-you/useDecisionsTotal";
import { RecentChatsRail } from "./RecentChats";
import { DocumentPage } from "./roadmap/DocumentPage";
import { OpportunityPage } from "./roadmap/OpportunityPage";
import { RoadmapBoard } from "./roadmap/RoadmapBoard";
import { HubSettings } from "./settings/HubSettings";
import { SettingsFrame } from "./settings/SettingsTabs";
import { DecisionsWithShelf } from "./shelf/Shelf";
import { ToolColumn } from "./ToolColumn";
import { UpdatePage, UpdatesHome } from "./updates/UpdatesPages";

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

// The PM Agent (12-20): the old Suggested tab's page, loaded on demand like the Strategy page.
const HubPmAgentPage = lazy(() =>
  import("./pm-agent/HubPmAgentPage").then(module => ({ default: module.HubPmAgentPage })),
);

const pmAgentPage = (
  <Suspense
    fallback={
      <div className="p-6">
        <Spinner label="Loading" />
      </div>
    }
  >
    <HubPmAgentPage />
  </Suspense>
);

const strategyPage = (
  <Suspense
    fallback={
      <div className="p-6">
        <Spinner label="Loading" />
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
        <Spinner label="Loading" />
      </div>
    }
  >
    <HubManualPage />
  </Suspense>
);

/**
 * On a phone every control is 44px tall (styles.css). A button's label then sits in the middle, the
 * wide space it leaves on its right on a desktop goes, so two or three fit on a row, and a switcher
 * grows with its tabs. Here, so the tools shown inside the Hub get it too.
 */
const PHONE_CONTROLS = [
  "max-md:[&_.cds--btn]:!items-center max-md:[&_.cds--btn]:!py-0",
  "max-md:[&_.cds--btn:not(:has(svg))]:!pr-4",
  "max-md:[&_.cds--content-switcher]:!h-auto",
].join(" ");

/**
 * The Product Hub (`/product-hub/*`), behind the per-user `product_hub` toggle: RouteLayout's
 * PrivateLayout checks it before this renders, and ally-be refuses every Hub call without it.
 *
 * The page top and its tab bar stay put (12-15, owner: canvas "Product Hub · design"): the admin's
 * own trail, then the Hub's sections as tabs (`HubTabs`: Home · Notes · Roadmap · Needs you · Bugs,
 * Settings at the right). The tools (Manual, Strategy, Interviews, Updates) are Settings tabs. The page under them comes
 * from these routes and scrolls on its own; Recent chats is a rail on its right that folds to a
 * thin strip (`RecentChatsRail`, the choice kept per person). On a phone (12-18) one app bar
 * replaces the trail and the tabs: its Menu opens the sections and Recent chats as a drawer. A new Hub page is one
 * `<Route>` here plus its segment in `hubRoutes.ts`. Board F §2: a toast when something moves on
 * your ideas while you're here.
 */
export const ProductHub: React.FC = () => {
  // Needs you's count: cards waiting on me, never my own ideas' (chunk 07).
  // Hub reads refetch when the tab comes back into focus, while the Hub is on screen.
  useHubListeners();
  const { data: needsYou } = useGetHubNeedsYouCountQuery(undefined, hubWatch(true, 120_000));
  // 12-22: the badge counts as Decisions and Home do (one shared count).
  const count = useDecisionsTotal(needsYou?.count ?? 0);
  const [menu, setMenu] = useState(false);
  const closeMenu = useCallback(() => setMenu(false), []);
  const page = (
    // `hub-sans` only sets the phone type scale now (styles.css); the Hub is IBM Plex Serif like
    // the rest of the admin, so it inherits the app's serif and sets no family of its own.
    <div
      className={`hub-sans ${PHONE_CONTROLS} relative flex h-full flex-col overflow-hidden bg-ds-paper font-ds-serif text-ds-ink`}
      data-testid="product-hub"
    >
      <div className="contents" data-focus-hide>
        <HubHeader needsYouCount={count} onMenu={() => setMenu(true)} />
        <HubTabs needsYouCount={count} needs={needsYou} />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto" data-testid="hub-page">
          <Routes>
            <Route index element={<HubHome />} />
            <Route path={`${HUB_SEGMENTS.ideas}/:id`} element={<IdeaPage />} />
            <Route path={`${HUB_SEGMENTS.chats}/:id`} element={<QuestionChatPage />} />
            {/* 12-22: the notes feed is under Home's box; one note opens read-only. */}
            <Route path={HUB_SEGMENTS.notes} element={<Navigate to={hubPath.home()} replace />} />
            <Route path={`${HUB_SEGMENTS.notes}/:id`} element={<NotePage />} />
            {/* Every Decisions page, so full screen stays on between them. */}
            <Route element={<FocusMode />}>
              <Route
                path={HUB_SEGMENTS.needsYou}
                element={
                  <DecisionsWithShelf>
                    <DecisionStream whenEmpty={<NeedsYouPage />} />
                  </DecisionsWithShelf>
                }
              />
              {/* 12-15 (HP11): a product owner's decision, under Decisions. */}
              <Route path={`${HUB_SEGMENTS.needsYou}/decide/:id`} element={<OwnerDecisionPage />} />
              <Route
                path={`${HUB_SEGMENTS.needsYou}/leader/:code`}
                element={<LeaderDecisionPage />}
              />
              <Route
                path={`${HUB_SEGMENTS.needsYou}/drafts/:id`}
                element={<GeneratedDraftPage />}
              />
            </Route>
            <Route element={<ToolColumn tool="bugs" />}>
              <Route path={HUB_SEGMENTS.bugs} element={<BugsHome />} />
              <Route path={`${HUB_SEGMENTS.bugs}/report/:reportId`} element={<BugReportPage />} />
              <Route path={`${HUB_SEGMENTS.bugs}/:id`} element={<BugPage />} />
            </Route>
            {/* 12-15: the tools are Settings tabs; each keeps its address and its list beside it. */}
            <Route element={<SettingsFrame />}>
              <Route element={<ToolColumn tool="interviews" />}>
                <Route path={HUB_SEGMENTS.interviews} element={<InterviewsHome />} />
                <Route path={`${HUB_SEGMENTS.interviews}/new`} element={<NewInterviewNotePage />} />
                <Route path={`${HUB_SEGMENTS.interviews}/:id`} element={<InterviewNotePage />} />
                <Route
                  path={`${HUB_SEGMENTS.interviews}/:id/edit`}
                  element={<EditInterviewNotePage />}
                />
              </Route>
              {/* One route for the front page and every page, so the chat stays as you move. */}
              <Route element={<ToolColumn tool="manual" />}>
                <Route path={`${HUB_SEGMENTS.manual}/*`} element={manualPage} />
              </Route>
              <Route element={<ToolColumn tool="strategy" />}>
                <Route path={HUB_SEGMENTS.strategy} element={strategyPage} />
              </Route>
              <Route element={<ToolColumn tool="pmAgent" />}>
                <Route path={HUB_SEGMENTS.pmAgent} element={pmAgentPage} />
              </Route>
              <Route element={<ToolColumn tool="updates" />}>
                <Route path={HUB_SEGMENTS.updates} element={<UpdatesHome />} />
                <Route path={`${HUB_SEGMENTS.updates}/:id`} element={<UpdatePage />} />
              </Route>
            </Route>
            {/* The Roadmap board (revamp R4a), and an Opportunity's pages, have the page to themselves. */}
            <Route path={HUB_SEGMENTS.roadmap} element={<RoadmapBoard />} />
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
        <RecentChatsRail />
      </div>
      {menu && <HubDrawer onClose={closeMenu} needsYouCount={count} />}
      <HubUpdateToast />
    </div>
  );
  return <DesignSystemV2Scope>{page}</DesignSystemV2Scope>;
};

export default ProductHub;
