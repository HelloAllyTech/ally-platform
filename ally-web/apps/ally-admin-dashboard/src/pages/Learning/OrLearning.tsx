import React, { useEffect, useState } from "react";

import { Navigate, useLocation } from "react-router-dom";

import { Spinner } from "@ally-ui-mono/design-system";
import { ROUTES, SIDEBAR_ITEMS, en } from "@constants";
import { useUser } from "@hooks";

// Type only: the routes load this eagerly, and `./sections` pulls in every screen.
import type { SectionId } from "./sections";

type Place = { section: SectionId; view: string };

/** Simulation Studio's `?tab=`, and where each tab lives in Ally Learning. */
const STUDIO_TABS: Record<string, Place> = {
  simulations: { section: "roleplays", view: "roleplays" },
  cases: { section: "roleplays", view: "cases" },
  courses: { section: "courses", view: "list" },
  tracks: { section: "courses", view: "tracks" },
};

/** Each old list page Ally Learning replaces, and the view that holds it now. */
const PLACES: Record<string, Place> = {
  [ROUTES.COURSE_COPILOT]: { section: "courses", view: "copilot" },
  [ROUTES.MANAGE_EVENTS]: { section: "roleplays", view: "events" },
  [ROUTES.CHARACTER_LIBRARY]: { section: "library", view: "characters" },
  [ROUTES.COMPETENCIES]: { section: "library", view: "competencies" },
  [ROUTES.COMPONENT_LIBRARY]: { section: "library", view: "components" },
  [ROUTES.ROLEPLAY_SESSION_LOGS]: { section: "learners", view: "logs" },
  [ROUTES.DEBRIEFS]: { section: "learners", view: "debriefs" },
  [ROUTES.USER_BADGES]: { section: "learners", view: "badges" },
};

/**
 * Where an old list page's address leads in Ally Learning, keeping the rest of its query and its
 * hash. `null` when the page stays where it is: an address it doesn't replace, or an old Debriefs
 * `?tab=` link, which the Debriefs page itself sends on to the right place.
 */
export const learningPlaceFor = (pathname: string, search: string, hash = ""): string | null => {
  const params = new URLSearchParams(search);
  let place: Place | undefined;
  if (pathname === ROUTES.SIMULATION_STUDIO) {
    place = STUDIO_TABS[params.get("tab") ?? "simulations"] ?? STUDIO_TABS.simulations;
    params.delete("tab");
  } else if (pathname === ROUTES.DEBRIEFS && params.has("tab")) {
    return null;
  } else {
    place = PLACES[pathname];
  }
  if (!place) return null;
  const target = new URL(`${ROUTES.LEARNING}/${place.section}`, "http://x");
  target.searchParams.set("view", place.view);
  params.forEach((value, key) => {
    if (key !== "view") target.searchParams.append(key, value);
  });
  return `${target.pathname}${target.search}${hash}`;
};

/**
 * An old list page (Simulation Studio, Events, Characters…) for someone who has Ally Learning opens
 * the same screen inside it instead, so links, bookmarks and in-app "back" buttons keep working.
 * Everyone else gets the page exactly as before. The page's own route gate has already run.
 */
export const OrLearning: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname, search, hash } = useLocation();
  const { filteredNavigationItems } = useUser();
  const hasLearning = filteredNavigationItems.some(item => item.id === SIDEBAR_ITEMS.LEARNING);
  const to = hasLearning ? learningPlaceFor(pathname, search, hash) : null;

  // Going to Ally Learning loads its screen first. Navigating straight away left the content
  // area empty, with no sign of anything happening, for as long as that took (seconds on a slow
  // connection or API). So the access-check spinner stays up until the screen is ready, and
  // only then do we move.
  const [hubReady, setHubReady] = useState(false);
  useEffect(() => {
    if (!to) return undefined;
    let live = true;
    // A failed load still moves on: the route shows its own error, which beats a spinner forever.
    const ready = () => live && setHubReady(true);
    import("./Learning").then(ready, ready);
    return () => {
      live = false;
    };
  }, [to]);

  if (!to) return <>{children}</>;
  if (!hubReady) {
    return (
      <div
        className="flex h-full min-h-[500px] items-center justify-center"
        data-testid="entitlements-loading"
      >
        <Spinner label={en.accessCheck.checking} size="sm" showLabel />
      </div>
    );
  }
  return <Navigate to={to} replace />;
};
