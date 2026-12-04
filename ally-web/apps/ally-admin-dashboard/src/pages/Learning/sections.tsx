import { lazy } from "react";

import { hubPath, type HubSection, type HubView } from "@components/admin-hub/AdminHub";
import { ROUTES, SIDEBAR_ITEMS } from "@constants";

import { LEARNING_COPY as COPY } from "./copy";

export type SectionId = "overview" | "courses" | "roleplays" | "library" | "learners";

/**
 * A Learning view holds one existing screen. `screen` is that screen's sidebar item id: the view
 * opens only when that item would show in the sidebar, so Learning never grants or removes access.
 */
export interface LearningView extends HubView {
  screen?: string;
}

/** The sidebar item ids this person can see (from `deriveNavigationItems`). */
export type LearningAccess = ReadonlySet<string>;

export interface LearningSection extends HubSection<SectionId, LearningAccess> {
  views: LearningView[];
}

// One explicit `import().then(m => m.X)` per panel, not a lookup by name: the dead-code scan
// follows named property access on a dynamic import, and a string key would hide every panel.
const Overview = lazy(() => import("./OverviewPanel").then(m => ({ default: m.OverviewPanel })));
const Courses = lazy(() => import("./panels/embedded").then(m => ({ default: m.CoursesPanel })));
const Copilot = lazy(() => import("./panels/embedded").then(m => ({ default: m.CopilotPanel })));
const Tracks = lazy(() => import("./panels/embedded").then(m => ({ default: m.TracksPanel })));
const Roleplays = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.RoleplaysPanel })),
);
const Cases = lazy(() => import("./panels/embedded").then(m => ({ default: m.CasesPanel })));
const Events = lazy(() => import("./panels/embedded").then(m => ({ default: m.EventsPanel })));
const Characters = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.CharactersPanel })),
);
const Competencies = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.CompetenciesPanel })),
);
const Components = lazy(() =>
  import("./panels/embedded").then(m => ({ default: m.ComponentsPanel })),
);
const Logs = lazy(() => import("./panels/embedded").then(m => ({ default: m.LogsPanel })));
const Debriefs = lazy(() => import("./panels/embedded").then(m => ({ default: m.DebriefsPanel })));
const Badges = lazy(() => import("./panels/embedded").then(m => ({ default: m.BadgesPanel })));

const S = COPY.sections;

/** A section opens when at least one of its screens would show in the sidebar. */
const anyScreen = (views: LearningView[]) => (visible: LearningAccess) =>
  views.some(v => !v.screen || visible.has(v.screen));

const section = (s: Omit<LearningSection, "allowed">): LearningSection => ({
  ...s,
  allowed: anyScreen(s.views),
});

/** Built lazily so nothing reads `@constants` while this module loads (circular imports). */
export const buildSections = (): LearningSection[] => {
  const I = SIDEBAR_ITEMS;
  return [
    {
      id: "overview",
      label: S.overview.label,
      purpose: S.overview.purpose,
      allowed: () => true,
      views: [{ id: "main", label: S.overview.label, Panel: Overview }],
    },
    section({
      id: "courses",
      label: S.courses.label,
      purpose: S.courses.purpose,
      tasks: S.courses.tasks,
      views: [
        { id: "list", ...S.courses.views.list, Panel: Courses, screen: I.SIMULATION_STUDIO },
        { id: "copilot", ...S.courses.views.copilot, Panel: Copilot, screen: I.COURSE_COPILOT },
        { id: "tracks", ...S.courses.views.tracks, Panel: Tracks, screen: I.SIMULATION_STUDIO },
      ],
    }),
    section({
      id: "roleplays",
      label: S.roleplays.label,
      purpose: S.roleplays.purpose,
      views: [
        {
          id: "roleplays",
          ...S.roleplays.views.roleplays,
          Panel: Roleplays,
          screen: I.SIMULATION_STUDIO,
        },
        { id: "cases", ...S.roleplays.views.cases, Panel: Cases, screen: I.SIMULATION_STUDIO },
        { id: "events", ...S.roleplays.views.events, Panel: Events, screen: I.EVENTS },
      ],
    }),
    section({
      id: "library",
      label: S.library.label,
      purpose: S.library.purpose,
      views: [
        {
          id: "characters",
          ...S.library.views.characters,
          Panel: Characters,
          screen: I.CHARACTER_LIBRARY,
        },
        {
          id: "competencies",
          ...S.library.views.competencies,
          Panel: Competencies,
          screen: I.COMPETENCIES,
        },
        {
          id: "components",
          ...S.library.views.components,
          Panel: Components,
          screen: I.COMPONENT_LIBRARY,
        },
      ],
    }),
    section({
      id: "learners",
      label: S.learners.label,
      purpose: S.learners.purpose,
      views: [
        { id: "logs", ...S.learners.views.logs, Panel: Logs, screen: I.ROLEPLAY_SESSION_LOGS },
        { id: "debriefs", ...S.learners.views.debriefs, Panel: Debriefs, screen: I.DEBRIEFS },
        { id: "badges", ...S.learners.views.badges, Panel: Badges, screen: I.USER_BADGES },
      ],
    }),
  ];
};

/**
 * The sections and views this person may use: a view whose screen they can't open is dropped, and
 * a section left with no view is dropped with it.
 */
export const sectionsFor = (visible: LearningAccess): LearningSection[] =>
  buildSections()
    .filter(s => s.allowed(visible))
    .map(s => ({ ...s, views: s.views.filter(v => !v.screen || visible.has(v.screen)) }));

export const learningPath = (section: SectionId, view?: string): string =>
  hubPath(ROUTES.LEARNING, section, view);
