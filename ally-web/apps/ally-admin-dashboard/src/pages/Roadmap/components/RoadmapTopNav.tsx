import React from "react";

import { Link, useLocation } from "react-router-dom";

import { FeatureToggleKey, Permissions, ROUTES, en } from "@constants";
import { hasFeature, hasPermissions } from "@utils";

import { NewIdeaButton } from "./NewIdeaButton";
import { RoadmapConceptsButton, RoadmapMoreMenu, RoleTabKey, tabLabel } from "./RoadmapAreaNav";
import { PmAgentNavBadge } from "../../../components/sidebar/PmAgentNavBadge";
import { RoadmapNavBadge as NeedsYouCount } from "../../../components/sidebar/RoadmapNavBadge";
import { useRoadmapAccess } from "../hooks/useRoadmapAccess";
import { useRoadmapRole } from "../RoadmapGate";

type TopTab =
  | "queue"
  | "drafts"
  | "suggested"
  | "bugs"
  | "interviews"
  | "updates"
  | "manual"
  | RoleTabKey;

/**
 * Which tab the URL is on. Anything under /roadmap that is not one of the others is the Queue.
 * Pages of the frame that live outside /roadmap (User Interviews, Product updates) have their own
 * tab, so the Queue is not underlined on them.
 */
export const tabFor = (pathname: string): TopTab => {
  if (pathname.startsWith(ROUTES.ROADMAP_DRAFTS)) return "drafts";
  if (pathname.startsWith(ROUTES.ROADMAP_SUGGESTED)) return "suggested";
  if (pathname.startsWith(ROUTES.USER_INTERVIEWS)) return "interviews";
  if (pathname.startsWith(ROUTES.ROADMAP_BUGS)) return "bugs";
  if (pathname.startsWith(ROUTES.PRODUCT_UPDATES)) return "updates";
  if (pathname.startsWith(ROUTES.ROADMAP_AGENT)) return "agent";
  if (pathname.startsWith(ROUTES.ROADMAP_SETTINGS)) return "settings";
  if (pathname.startsWith(ROUTES.ROADMAP_MEASURES)) return "measures";
  if (pathname.startsWith(ROUTES.ROADMAP_MANUAL)) return "manual";
  return "queue";
};

/** Where a role tab's own link goes. */
const roleTabTarget = (key: RoleTabKey): string =>
  ({
    agent: ROUTES.ROADMAP_AGENT,
    settings: ROUTES.ROADMAP_SETTINGS,
    measures: ROUTES.ROADMAP_MEASURES,
  })[key];

/**
 * The Roadmap's top menu, the same on every page: the title, then Queue · Drafts · Bugs and one
 * menu icon that holds Agent, Settings and Measures (and the help items). It sticks to the top, so
 * the tabs never move as you go from one page to another; what each page has sits underneath.
 *
 * A phone shows the title only: the bottom bar's ⋯ reaches the other pages there (§4.17).
 */
export const RoadmapTopNav: React.FC<{
  phone: boolean;
  /** The phone's title: the page you are on. */
  phoneTitle?: string;
  /** Phone only: what sits at the right of the title (the Queue's search). */
  phoneTrailing?: React.ReactNode;
  /** The New idea control at the right: the Queue and My drafts, where ideas are made. */
  withNewIdea?: boolean;
}> = ({ phone, phoneTitle, phoneTrailing, withNewIdea = false }) => {
  const { role } = useRoadmapRole();
  const { pathname } = useLocation();
  const { permissions, features } = useRoadmapAccess();
  // Product updates sits here now, for whoever could open it from the sidebar before.
  const canSeeUpdates =
    hasPermissions(permissions, [Permissions.EDIT_BLOG]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_UPDATES);
  // The Product Manual, for whoever holds its toggle (default on for every admin tier).
  const canSeeManual = hasFeature(features, FeatureToggleKey.PRODUCT_MANUAL);
  // The PM Agent's suggestions, for whoever holds its toggle (US-41: it lives in the Roadmap now).
  const canSeeSuggested = hasFeature(features, FeatureToggleKey.PM_AGENT);
  const copy = en.roadmapV2;
  const active = tabFor(pathname);
  const roleTab =
    active === "agent" || active === "settings" || active === "measures" ? active : null;
  // A tab sits on the bar's bottom edge: the selected one draws its 2px underline over the border,
  // so the strip reads as one navigation level whichever page you are on.
  const tab = (key: TopTab, label: string, to: string, badge?: React.ReactNode) => (
    <Link
      key={key}
      to={to}
      aria-current={active === key ? "page" : undefined}
      className={`relative inline-flex h-full shrink-0 items-center whitespace-nowrap px-4 text-base ${
        active === key
          ? "font-semibold text-typography-primary"
          : "text-typography-secondary hover:bg-neutral-100 hover:text-typography-primary"
      }`}
    >
      {label}
      {badge && <span className="ml-2 inline-flex">{badge}</span>}
      {active === key && (
        <span className="absolute inset-x-0 -bottom-px h-0.5 bg-primary-500" aria-hidden />
      )}
    </Link>
  );
  return (
    <header className="sticky top-0 z-[5] flex h-12 items-stretch justify-between gap-4 border-b border-border-light bg-white px-4">
      <div className="flex min-w-0 items-stretch gap-4">
        <h1 className="m-0 flex shrink-0 items-center text-lg font-semibold text-typography-primary">
          {phone ? (phoneTitle ?? copy.title) : copy.title}
        </h1>
        {!phone && (
          <>
            <span className="my-3 w-px bg-border-light" aria-hidden />
            <nav aria-label={copy.title} className="flex items-stretch">
              {tab("queue", copy.mobile.queue, ROUTES.ROADMAP, <NeedsYouCount />)}
              {tab("drafts", copy.mobile.drafts, ROUTES.ROADMAP_DRAFTS)}
              {canSeeSuggested &&
                tab(
                  "suggested",
                  en.pmAgent.tabLabel,
                  ROUTES.ROADMAP_SUGGESTED,
                  <PmAgentNavBadge />,
                )}
              {tab("bugs", copy.mobile.bugs, ROUTES.ROADMAP_BUGS)}
              {tab("interviews", en.nav.items.userInterviews, ROUTES.USER_INTERVIEWS)}
              {canSeeUpdates &&
                tab(
                  "updates",
                  en.nav.items.productUpdates ?? "Product updates",
                  ROUTES.PRODUCT_UPDATES,
                )}
              {canSeeManual && tab("manual", en.productManual.tab, ROUTES.ROADMAP_MANUAL)}
              {/* The page you are on from the menu (Agent, Settings, Measures) takes a tab of its own,
                  so you always see where you are. */}
              {roleTab && tab(roleTab, tabLabel(roleTab), roleTabTarget(roleTab))}
              <span className="flex items-center pl-1">
                <RoadmapMoreMenu
                  role={role}
                  active={roleTab ?? undefined}
                  showShortcuts={active === "queue"}
                />
              </span>
            </nav>
          </>
        )}
      </div>
      <div className="flex items-center gap-2">
        {!phone && <RoadmapConceptsButton />}
        {!phone && withNewIdea && <NewIdeaButton />}
        {phone && phoneTrailing}
      </div>
    </header>
  );
};
