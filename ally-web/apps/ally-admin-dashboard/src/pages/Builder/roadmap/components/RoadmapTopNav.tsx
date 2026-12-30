import React, { useEffect, useRef, useState } from "react";

import { Link, useLocation } from "react-router-dom";

import { FeatureToggleKey, Permissions, ROUTES, en } from "@constants";
import {
  hasFeature,
  hasPermissions,
  hubHoldsAgents,
  hubTakesOverOldRoadmap,
  oldRoadmapClosed,
} from "@utils";

import { NewIdeaButton } from "./NewIdeaButton";
import { RoadmapMoreMenu, RoleTabKey, tabLabel } from "./RoadmapAreaNav";
import { RoadmapNavBadge as NeedsYouCount } from "../../../../components/sidebar/RoadmapNavBadge";
import { useRoadmapRole } from "../../../Opportunity/access/RoadmapGate";
import { useRoadmapAccess } from "../../../Opportunity/access/useRoadmapAccess";
import { copy as strategyCopy } from "../../../ProductStrategy/copy";
import { StrategyTabBadge } from "../strategy/components/StrategyTabBadge";

type TopTab =
  | "queue"
  | "drafts"
  | "suggested"
  | "bugs"
  | "interviews"
  | "updates"
  | "manual"
  | "strategy"
  | RoleTabKey;

/**
 * Which tab the URL is on. Anything under /roadmap that is not one of the others is the Queue —
 * My drafts included: it is the first tab of the Queue's own tab row, not a top tab. The PM Agent's
 * page is opened from the ⋯ menu and gets a tab only while you are on it. Pages of the frame that
 * live outside /roadmap (User Interviews, Product updates) have their own tab, so the Queue is not
 * underlined on them.
 */
export const tabFor = (pathname: string): TopTab => {
  if (pathname.startsWith(ROUTES.ROADMAP_SUGGESTED)) return "suggested";
  if (pathname.startsWith(ROUTES.USER_INTERVIEWS)) return "interviews";
  if (pathname.startsWith(ROUTES.ROADMAP_BUGS)) return "bugs";
  if (pathname.startsWith(ROUTES.PRODUCT_UPDATES)) return "updates";
  if (pathname.startsWith(ROUTES.ROADMAP_AGENT)) return "agent";
  if (pathname.startsWith(ROUTES.ROADMAP_SETTINGS)) return "settings";
  if (pathname.startsWith(ROUTES.ROADMAP_MEASURES)) return "measures";
  if (pathname.startsWith(ROUTES.ROADMAP_MANUAL)) return "manual";
  if (pathname.startsWith(ROUTES.ROADMAP_STRATEGY)) return "strategy";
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
 * The tab strip scrolls sideways when the tabs don't fit (a laptop-width window): it says which edges
 * have more tabs past them, so each can fade, and brings the current tab into view — again whenever
 * a tab changes size, since the count badges arrive after the first paint and push tabs along. It
 * moves only its own `scrollLeft`, never `scrollIntoView`, which would also scroll the page.
 */
const useTabStrip = (activeKey: string) => {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  useEffect(() => {
    const strip = ref.current;
    if (!strip) return undefined;
    const measure = () => {
      const left = strip.scrollLeft > 1;
      const right = strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1;
      setEdges(prev => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    const showCurrent = () => {
      const current = strip.querySelector<HTMLElement>('[aria-current="page"]');
      if (current) {
        const start = current.offsetLeft;
        const end = start + current.offsetWidth;
        if (start < strip.scrollLeft) strip.scrollLeft = start;
        else if (end > strip.scrollLeft + strip.clientWidth) {
          strip.scrollLeft = end - strip.clientWidth;
        }
      }
      measure();
    };
    // A plain mouse wheel only scrolls up and down: over an overflowing strip, turn that sideways.
    const onWheel = (event: WheelEvent) => {
      if (strip.scrollWidth <= strip.clientWidth) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
      strip.scrollLeft += event.deltaY;
      event.preventDefault();
    };
    showCurrent();
    strip.addEventListener("scroll", measure, { passive: true });
    strip.addEventListener("wheel", onWheel, { passive: false });
    // The strip itself (window resized) and every tab (a badge loaded): keep the current tab shown.
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(showCurrent);
    if (observer) {
      observer.observe(strip);
      Array.from(strip.children).forEach(child => observer.observe(child));
    }
    return () => {
      strip.removeEventListener("scroll", measure);
      strip.removeEventListener("wheel", onWheel);
      observer?.disconnect();
    };
  }, [activeKey]);

  return { ref, edges };
};

/** Fade whichever edges have tabs past them; nothing fades while every tab fits. */
const fadeMask = ({ left, right }: { left: boolean; right: boolean }): string | undefined =>
  left || right
    ? `linear-gradient(to right, ${left ? "transparent, black 24px" : "black"}, ${
        right ? "black calc(100% - 24px), transparent" : "black"
      })`
    : undefined;

/**
 * The Roadmap's top menu, the same on every page: the title, then Queue · Bugs · Product updates ·
 * Product Manual · Strategy and one menu icon that holds Agent, Settings, Measures and User Interviews (and
 * the help items). A page opened from the menu takes a tab of its own while you are on it. It sticks to the
 * top, so the tabs never move as you go from one page to another; what each page has sits
 * underneath. When the tabs don't fit, they scroll sideways in their own strip (`useTabStrip`).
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
  // Product updates sits here now, for whoever could open it from the sidebar before. A Product Hub
  // holder finds it in the Hub's panel instead (chunk 10k); nobody else sees a change.
  const canSeeUpdates =
    hasPermissions(permissions, [Permissions.EDIT_BLOG]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_UPDATES) &&
    !hubTakesOverOldRoadmap(features);
  // The Product Manual, for whoever holds its toggle (default on for every admin tier). A Product
  // Hub holder finds it in the Hub instead (chunk 10j); nobody else sees a change.
  const canSeeManual =
    hasFeature(features, FeatureToggleKey.PRODUCT_MANUAL) && !hubTakesOverOldRoadmap(features);
  // Strategy is for every Roadmap reader; its count is the owner's alone (the strategy_agent
  // toggle), and the badge itself confirms the owner with GET /v1/strategy-agent/me.
  const strategyOwner = hasFeature(features, FeatureToggleKey.STRATEGY_AGENT);
  // Bugs moved into the Product Hub for its holders (chunk 10l); everyone else keeps the tab.
  const bugsInHub = hubTakesOverOldRoadmap(features);
  const copy = en.roadmapV2;
  const active = tabFor(pathname);
  // My drafts has its own "Start new draft" button on the page, so the header's bulb steps aside.
  const onDrafts = pathname.startsWith(ROUTES.ROADMAP_DRAFTS);
  const roleTab =
    active === "agent" || active === "settings" || active === "measures" ? active : null;
  const { ref: stripRef, edges: stripEdges } = useTabStrip(active);
  const mask = fadeMask(stripEdges);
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
      {/* The strip reaches 1px into the bar's border (-mb-px), so bottom-0 sits on the border. */}
      {active === key && (
        <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary-500" aria-hidden />
      )}
    </Link>
  );
  return (
    <header className="sticky top-0 z-[5] flex h-12 items-stretch justify-between gap-4 border-b border-border-light bg-white px-4">
      {/* The left side takes what is left after the buttons on the right and never pushes past it:
          when the tabs don't fit, their strip scrolls instead of widening the bar. */}
      <div className="flex min-w-0 flex-1 items-stretch gap-4">
        <h1 className="m-0 flex shrink-0 items-center text-lg font-semibold text-typography-primary">
          {phone ? (phoneTitle ?? copy.title) : copy.title}
        </h1>
        {!phone && (
          <>
            <span className="my-3 w-px shrink-0 bg-border-light" aria-hidden />
            <nav aria-label={copy.title} className="flex min-w-0 items-stretch">
              <div
                ref={stripRef}
                data-testid="roadmap-top-tabs"
                // relative: the tabs measure offsetLeft from the strip, which the scroll math needs.
                className="relative -mb-px flex min-w-0 items-stretch overflow-x-auto overflow-y-hidden [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
              >
                {/* The list closed (12-30). */}
                {!oldRoadmapClosed.on &&
                  tab("queue", copy.mobile.queue, ROUTES.ROADMAP, <NeedsYouCount />)}
                {!bugsInHub && tab("bugs", copy.mobile.bugs, ROUTES.ROADMAP_BUGS)}
                {canSeeUpdates &&
                  tab(
                    "updates",
                    en.nav.items.productUpdates ?? "Product updates",
                    ROUTES.PRODUCT_UPDATES,
                  )}
                {canSeeManual && tab("manual", en.productManual.tab, ROUTES.ROADMAP_MANUAL)}
                {!hubHoldsAgents(features) &&
                  tab(
                    "strategy",
                    strategyCopy.tabLabel,
                    ROUTES.ROADMAP_STRATEGY,
                    strategyOwner ? <StrategyTabBadge /> : undefined,
                  )}
                {/* The page you are on from the menu (Agent, Settings, Measures) takes a tab of its own,
                  so you always see where you are. */}
                {roleTab && tab(roleTab, tabLabel(roleTab), roleTabTarget(roleTab))}
                {/* The PM Agent's page, from the ⋯ menu: a tab of its own while you are on it. */}
                {active === "suggested" &&
                  tab("suggested", en.pmAgent.tabLabel, ROUTES.ROADMAP_SUGGESTED)}
                {/* User Interviews lives in the ⋯ menu too (2026-12-03), and the same goes for it. */}
                {active === "interviews" &&
                  tab("interviews", en.nav.items.userInterviews, ROUTES.USER_INTERVIEWS)}
              </div>
              {/* Outside the strip, so the menu is always reachable and its popup is never clipped. */}
              <span className="flex shrink-0 items-center pl-1">
                <RoadmapMoreMenu
                  role={role}
                  active={
                    roleTab ??
                    (active === "suggested" || active === "interviews" ? active : undefined)
                  }
                  showShortcuts={!oldRoadmapClosed.on && active === "queue"}
                />
              </span>
            </nav>
          </>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {!phone && withNewIdea && <NewIdeaButton withIdea={!onDrafts} />}
        {phone && phoneTrailing}
      </div>
    </header>
  );
};
