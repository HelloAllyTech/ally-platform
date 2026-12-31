import { NavigationItem } from "@components/types";
import {
  ROUTES,
  en,
  SIDEBAR_ITEMS,
  Permissions,
  buildSidebarItemFeatureKeyMap,
  buildSidebarItemOrgToggleMap,
  FeatureToggleKey,
  OrgToggle,
} from "@constants";

import { oldRoadmapClosed } from "./hubTakeover";
import { hasFeature } from "./permissions";

/** The sidebar's sections, in display order. Item membership is `NavigationItem.section`. */
export const NAV_SECTION_IDS = [
  "create",
  "people",
  "insights",
  "ai-languages",
  "product",
  "settings-logs",
] as const;
export type NavSectionId = (typeof NAV_SECTION_IDS)[number];

const getNavSectionLabels = (): Record<NavSectionId, string> => ({
  create: en.nav.sections.create,
  people: en.nav.sections.people,
  insights: en.nav.sections.insights,
  "ai-languages": en.nav.sections.aiLanguages,
  product: en.nav.sections.product,
  "settings-logs": en.nav.sections.settingsLogs,
});

/** Where the Analytics page opens its Conversation Drift tab (see ANALYTICS_TAB_PARAM). */
// A function, not a constant: `ROUTES` must not be read while this module loads (circular imports,
// suites that mock `@constants`).
export const getConversationDriftPath = (): string => `${ROUTES.ANALYTICS}?tab=drift`;

/**
 * Builds the full set of admin navigation tabs in their default order: the sections in order,
 * each section's tabs in order. Built lazily (not at module-eval time) to avoid reading
 * `@constants` exports before they are initialized under circular imports. Permission/role
 * gating is applied by `deriveNavigationItems`; the user's personalized order by
 * `applySavedOrder`.
 */
const buildNavigationItems = (): NavigationItem[] => {
  const { items: l } = en.nav;
  const S = SIDEBAR_ITEMS;
  return [
    // Create
    // Learning: one home for the learning screens below (learning_hub toggle). It shows only when
    // at least one of them is visible to this person; see LEARNING_SCREEN_IDS.
    { id: S.LEARNING, label: l.learning, path: ROUTES.LEARNING, section: "create" },
    {
      id: S.SIMULATION_STUDIO,
      label: l.rolePlays,
      path: ROUTES.SIMULATION_STUDIO,
      section: "create",
    },
    { id: S.EVENTS, label: l.events, path: ROUTES.MANAGE_EVENTS, section: "create" },
    {
      id: S.CHARACTER_LIBRARY,
      label: l.characters,
      path: ROUTES.CHARACTER_LIBRARY,
      section: "create",
    },
    {
      id: S.COMPONENT_LIBRARY,
      label: l.componentLibrary,
      path: ROUTES.COMPONENT_LIBRARY,
      section: "create",
    },
    { id: S.COMPETENCIES, label: l.competencies, path: ROUTES.COMPETENCIES, section: "create" },
    {
      id: S.COURSE_COPILOT,
      label: l.courseCopilot,
      path: ROUTES.COURSE_COPILOT,
      section: "create",
    },
    { id: S.BLOG, label: l.blog, path: ROUTES.BLOG, section: "create" },
    { id: S.LANDING_PAGES, label: l.landingPages, path: ROUTES.LANDING_PAGES, section: "create" },
    // Product updates is no longer a primary item: it is a tab of the Roadmap's own top menu.
    // People
    { id: S.USERS, label: l.users, path: ROUTES.USER_MANAGEMENT, section: "people" },
    { id: S.USER_BADGES, label: l.badges, path: ROUTES.USER_BADGES, section: "people" },
    { id: S.DEBRIEFS, label: l.debriefs, path: ROUTES.DEBRIEFS, section: "people" },
    {
      id: S.ROLEPLAY_SESSION_LOGS,
      label: l.roleplayLogs,
      path: ROUTES.ROLEPLAY_SESSION_LOGS,
      section: "people",
    },
    // Insights
    { id: S.ANALYTICS, label: l.analytics, path: ROUTES.ANALYTICS, section: "insights" },
    {
      id: S.CONVERSATION_DRIFT,
      label: l.conversationDrift,
      path: getConversationDriftPath(),
      section: "insights",
    },
    // AI & Languages
    { id: S.PROMPTS, label: l.prompts, path: ROUTES.MANAGE_PROMPTS, section: "ai-languages" },
    {
      id: S.MANAGE_GUARDRAILS,
      label: l.guardrails,
      path: ROUTES.MANAGE_GUARDRAILS,
      section: "ai-languages",
    },
    // TODO(admin-ux/providers): these three collapse into one "Providers" item once that page lands.
    {
      id: S.STT_CONFIGS,
      label: l.speechRecognition,
      path: ROUTES.MANAGE_STT_CONFIGS,
      section: "ai-languages",
    },
    {
      id: S.LLM_MODEL_CATALOG,
      label: l.languageModels,
      path: ROUTES.MANAGE_LLM_MODEL_CATALOG,
      section: "ai-languages",
    },
    {
      id: S.SCENARIO_VOICES,
      label: l.voices,
      path: ROUTES.MANAGE_SCENARIO_VOICES,
      section: "ai-languages",
    },
    { id: S.AI_TASKS, label: l.aiTasks, path: ROUTES.AI_TASKS, section: "ai-languages" },
    {
      id: S.SCENARIO_LANGUAGES,
      label: l.languages,
      path: ROUTES.MANAGE_SCENARIO_LANGUAGES,
      section: "ai-languages",
    },
    {
      id: S.TRANSLATIONS,
      label: l.translations,
      path: ROUTES.MANAGE_TRANSLATIONS,
      section: "ai-languages",
    },
    { id: S.TOOLTIPS, label: l.tooltips, path: ROUTES.MANAGE_TOOLTIPS, section: "ai-languages" },
    {
      id: S.AGENT_TEST_CASES,
      label: l.agentTestCases,
      path: ROUTES.AGENT_TEST_CASES,
      section: "ai-languages",
    },
    { id: S.AI_LAB, label: l.aiLab, path: ROUTES.AI_LAB, section: "ai-languages" },
    // Roleplay Lab: the `roleplay_lab` toggle alone (buildSidebarItemFeatureKeyMap). Dark, per user.
    {
      id: S.ROLEPLAY_LAB,
      label: l.roleplayLab,
      path: ROUTES.ROLEPLAY_LAB,
      section: "ai-languages",
    },
    // Course Lab: behind the same `roleplay_lab` toggle (buildSidebarItemFeatureKeyMap).
    { id: S.COURSE_LAB, label: l.courseLab, path: ROUTES.COURSE_LAB, section: "ai-languages" },
    // Product
    { id: S.ROADMAP_V2, label: l.roadmapV2, path: ROUTES.ROADMAP, section: "product" },
    // The Product Hub: the `product_hub` toggle alone (buildSidebarItemFeatureKeyMap). Dark and
    // per user, so it is absent for everyone the toggle is not switched on for.
    { id: S.PRODUCT_HUB, label: l.productHub, path: ROUTES.PRODUCT_HUB, section: "product" },
    {
      id: S.USER_INTERVIEWS,
      label: l.userInterviews,
      path: ROUTES.USER_INTERVIEWS,
      section: "product",
    },
    {
      id: S.BUG_HUNTER_V2,
      label: en.bugHunterV2.tabLabel,
      path: ROUTES.BUG_HUNTER_V2,
      section: "product",
    },
    // No PM Agent or Builder entry: both live inside Roadmap (Suggested drafts, Builder agent), and
    // their old addresses redirect there (US-41).
    // To-do: the `staff_todo` toggle alone (buildSidebarItemFeatureKeyMap). Dark, per user.
    { id: S.STAFF_TODO, label: l.todo, path: ROUTES.STAFF_TODO, section: "product" },
    {
      id: S.MOBILE_RELEASES,
      label: l.mobileReleases,
      path: ROUTES.MOBILE_RELEASES,
      section: "product",
    },
    { id: S.CRM_CONTACTS, label: l.contacts, path: ROUTES.CRM_CONTACTS, section: "people" },
    {
      id: S.CONTEXT_LIBRARY,
      label: l.contextLibrary,
      path: ROUTES.CONTEXT_LIBRARY,
      section: "product",
    },
    // The inbox lives inside this page (its Inbox tab); its unread count badges this item.
    // "Assistants" since A1, as the area is named.
    {
      id: S.WHATSAPP_BOT,
      label: en.whatsappBot.navLabel,
      path: ROUTES.WHATSAPP_BOT,
      section: "product",
    },
    // Ally staff's one home for the Assistants product: credits, pricing and costs, safety packs,
    // defaults and library, support and launch. Replaces six separate sidebar items.
    {
      id: S.ASSISTANTS_ADMIN,
      label: l.assistantsAdmin,
      path: ROUTES.ASSISTANTS_ADMIN,
      section: "product",
    },
    // Ally Storypot's staff page: organisations, credits, templates, safety, failed jobs, support.
    {
      id: S.STORYPOT_ADMIN,
      label: l.storypotAdmin,
      path: ROUTES.STORYPOT_ADMIN,
      section: "product",
    },
    { id: S.ALLY_GUIDE, label: l.allyConsole, path: ROUTES.ALLY_CONSOLE, section: "product" },
    { id: S.HANDBOOK, label: l.handbook, path: ROUTES.HANDBOOK, section: "product" },
    // Settings & Logs
    { id: S.SETTINGS, label: l.settings, path: ROUTES.SETTINGS, section: "settings-logs" },
    { id: S.LOGS, label: l.logs, path: ROUTES.LOGS, section: "settings-logs" },
  ];
};

export interface NavSection {
  id: NavSectionId;
  label: string;
  items: NavigationItem[];
}

/**
 * Splits a flat, already-ordered list of visible tabs into the sidebar's sections. Sections come
 * out in their fixed order, each keeping the relative order its tabs had in `items` (so the user's
 * saved order still decides the order inside a section), and empty sections are dropped. Never
 * hides a tab: one with an unknown or missing section lands in the last section.
 */
export const groupNavigationItems = (items: NavigationItem[]): NavSection[] => {
  const labels = getNavSectionLabels();
  const last = NAV_SECTION_IDS[NAV_SECTION_IDS.length - 1];
  const buckets = new Map<NavSectionId, NavigationItem[]>(NAV_SECTION_IDS.map(id => [id, []]));
  items.forEach(item => {
    const id = (NAV_SECTION_IDS as readonly string[]).includes(item.section ?? "")
      ? (item.section as NavSectionId)
      : last;
    buckets.get(id)!.push(item);
  });
  return NAV_SECTION_IDS.filter(id => buckets.get(id)!.length > 0).map(id => ({
    id,
    label: labels[id],
    items: buckets.get(id)!,
  }));
};

/** The inverse of `groupNavigationItems`: the order the sidebar displays, top to bottom. */
export const flattenNavSections = (sections: NavSection[]): NavigationItem[] =>
  sections.flatMap(section => section.items);

/**
 * Whether `pathname` (+ `search`) is on `item`. Conversation Drift is a tab of the Analytics page
 * (`?tab=drift`), so the two items split that one path between them.
 */
export const isNavItemActive = (item: NavigationItem, pathname: string, search = ""): boolean => {
  const base = item.path.split("?")[0];
  if (item.id === SIDEBAR_ITEMS.CONVERSATION_DRIFT) {
    return pathname === base && new URLSearchParams(search).get("tab") === "drift";
  }
  if (item.id === SIDEBAR_ITEMS.ANALYTICS) {
    return pathname === base && new URLSearchParams(search).get("tab") !== "drift";
  }
  if (item.id === SIDEBAR_ITEMS.LEARNING) {
    // Its screens' own pages (a roleplay's editor, one debrief…) still live at their old
    // addresses: Ally Learning stays lit there, since their sidebar items are hidden.
    return LEARNING_PAGE_PREFIXES().some(p => pathname === p || pathname.startsWith(`${p}/`));
  }
  if (item.id === SIDEBAR_ITEMS.SIMULATION_STUDIO) {
    return pathname.startsWith(base) || pathname.startsWith(ROUTES.CREATE_SIMULATION);
  }
  // Segment-aware: "/ally" must not light up for "/allyfoo", "/builder" does for "/builder/:id".
  return pathname === base || pathname.startsWith(`${base}/`);
};

/**
 * A login whose only feature is Chatbots, as a custom login with just Chatbots ticked is. It holds
 * the platform-admin role's permissions, so the permission-gated tabs would otherwise show; its
 * sidebar is the one Assistants item, and it lands there after login.
 */
export const isChatbotsOnly = (features: string[] | undefined): boolean =>
  Boolean(features?.length) && features!.every(key => key === FeatureToggleKey.WHATSAPP_BOT);

/**
 * The sidebar items whose screens the Learning hub holds. Learning appears only when the person can
 * see at least one of them, and each of its sections opens only when its item would show. A
 * function, not a constant: SIDEBAR_ITEMS comes from a barrel and must not be read at module load.
 */
export const getLearningScreenIds = (): string[] => [
  SIDEBAR_ITEMS.SIMULATION_STUDIO,
  SIDEBAR_ITEMS.COURSE_COPILOT,
  SIDEBAR_ITEMS.EVENTS,
  SIDEBAR_ITEMS.CHARACTER_LIBRARY,
  SIDEBAR_ITEMS.COMPETENCIES,
  SIDEBAR_ITEMS.COMPONENT_LIBRARY,
  SIDEBAR_ITEMS.USER_BADGES,
  SIDEBAR_ITEMS.ROLEPLAY_SESSION_LOGS,
  SIDEBAR_ITEMS.DEBRIEFS,
];

/** Where Ally Learning and its screens' own pages live, for lighting up its sidebar item. */
const LEARNING_PAGE_PREFIXES = (): string[] => [
  ROUTES.LEARNING,
  ROUTES.SIMULATION_STUDIO,
  ROUTES.CREATE_SIMULATION,
  ROUTES.COURSE_COPILOT,
  ROUTES.MANAGE_EVENTS,
  ROUTES.CHARACTER_LIBRARY,
  ROUTES.COMPETENCIES,
  ROUTES.COMPONENT_LIBRARY,
  ROUTES.USER_BADGES,
  ROUTES.ROLEPLAY_SESSION_LOGS,
  ROUTES.DEBRIEFS,
];

/**
 * The sidebar as drawn. For someone who has Ally Learning, its screens live inside it, so their own
 * items are left out. Only the drawing drops them: `filteredNavigationItems` keeps them, because
 * Ally Learning reads from that list which of its views this person can open.
 */
export const sidebarItemsToShow = <T extends { id: string }>(items: T[]): T[] => {
  // Assistants is its own product with its own home (/assistants); the admin sidebar doesn't list
  // it. Only the drawing drops it: the route, the command palette and the Assistants-only shell
  // still read it from `filteredNavigationItems`.
  const listed = items.filter(item => item.id !== SIDEBAR_ITEMS.WHATSAPP_BOT);
  if (!listed.some(item => item.id === SIDEBAR_ITEMS.LEARNING)) return listed;
  const inside = new Set(getLearningScreenIds());
  return listed.filter(item => !inside.has(item.id));
};

/** The retired Product Roadmap board's sidebar id; saved orders may still carry it. */
const LEGACY_ROADMAP_NAV_ID = "product-roadmap";

/**
 * Returns `items` reordered to follow `savedOrder` (a list of item ids).
 * Ids in `savedOrder` that aren't currently visible are skipped, and visible
 * items missing from `savedOrder` (e.g. newly added tabs) are appended in their
 * original relative order. Tolerant of stale/unknown ids — never hides a tab.
 *
 * Saved orders are stored per person and outlive the ids in them, and an item missing from a long
 * saved order lands at the bottom of a scrolling sidebar, where it looks missing. Roadmap must
 * never be there: the retired board's id ("product-roadmap") is read as Roadmap, and a saved order
 * that has neither puts Roadmap first.
 * Learning gets the same treatment: a saved order without it puts it first.
 */
export const applySavedOrder = (
  items: NavigationItem[],
  rawSavedOrder?: string[],
): NavigationItem[] => {
  if (!rawSavedOrder?.length) return items;
  // Lazy: SIDEBAR_ITEMS comes from a barrel and must not be read at module load.
  const roadmapId = SIDEBAR_ITEMS.ROADMAP_V2;
  const renamed = rawSavedOrder.map(id => (id === LEGACY_ROADMAP_NAV_ID ? roadmapId : id));
  const withRoadmap = renamed.includes(roadmapId) ? renamed : [roadmapId, ...renamed];
  // Learning is new and holds most of Create: an order saved before it existed would leave it at
  // the bottom, so it leads until the person moves it.
  const learningId = SIDEBAR_ITEMS.LEARNING;
  const withLearning = withRoadmap.includes(learningId)
    ? withRoadmap
    : [learningId, ...withRoadmap];
  const savedOrder = [...new Set(withLearning)];
  const byId = new Map(items.map(item => [item.id, item]));
  const ordered = savedOrder
    .map(id => byId.get(id))
    .filter((item): item is NavigationItem => Boolean(item));
  const orderedIds = new Set(savedOrder);
  const rest = items.filter(item => !orderedIds.has(item.id));
  return [...ordered, ...rest];
};

/**
 * Resolves the navigation tabs visible to a user, in their effective order,
 * then reordered by the user's saved sidebar order. The first element is the
 * user's "first tab" — used both to render the sidebar and to pick the default
 * landing route after login. Tabs fall into two gating tiers:
 *  - Feature-toggle-gated (Characters, Component Library, Speech Recognition,
 *    Language Model, Guardrails, Tooltips, Badges, Agent Test Cases, Settings, Logs,
 *    Mobile Releases, WhatsApp Bot, Bug Hunter, Analytics, Competencies,
 *    AI Lab, Roleplay Session Logs, Languages): shown once the user's feature-toggle list is
 *    loaded and holds the matching key (see `buildSidebarItemFeatureKeyMap`),
 *    independent of permissions. This one map replaces the former
 *    buildSuperDuperAdminOnlyItems() set and the SUPER_ADMIN_ROLES switch
 *    branch — both were role-tier gates for exactly these tabs.
 *  - Permission-gated (everything else): shown once permissions are loaded and
 *    the user holds the required permission.
 * The single-pass filter preserves each tab's natural order from
 * buildNavigationItems (Settings stays last).
 */
export const deriveNavigationItems = ({
  permissions,
  features,
  savedOrder,
  orgToggles,
  roadmapV2 = false,
}: {
  // Accepts `string[]` to match how permissions/features are stored in Redux;
  // enum members compare cleanly against the string entries.
  permissions: string[] | undefined;
  features: string[] | undefined;
  savedOrder: string[] | undefined;
  /**
   * Org-level (per-tenant) toggles the caller's organisation has switched on.
   * A tab whose per-user feature toggle is absent can still appear via this
   * route — that is how a tenant's own ADMINs see Characters. Optional: an
   * omitted or empty map behaves exactly as before.
   */
  orgToggles?: Partial<Record<OrgToggle, boolean>>;
  /**
   * Roadmap v2 is on for this caller: `GET /v1/roadmap/me/role` answered. Absent or false hides
   * the entry, so with the flag off the sidebar is exactly what it was.
   */
  roadmapV2?: boolean;
}): NavigationItem[] => {
  const navigationItems = buildNavigationItems();
  if (isChatbotsOnly(features)) {
    return navigationItems.filter(item => item.id === SIDEBAR_ITEMS.WHATSAPP_BOT);
  }
  const featureGatedItems = buildSidebarItemFeatureKeyMap(SIDEBAR_ITEMS);
  const orgGatedItems = buildSidebarItemOrgToggleMap(SIDEBAR_ITEMS);
  const hasPermissions = Boolean(permissions && permissions.length > 0);

  const visible = navigationItems.filter(item => {
    // Feature-toggle-gated tabs. Independent of permissions — a tab here is
    // either the user's toggle grants it or it does not exist for them.
    const featureKey = featureGatedItems.get(item.id);
    if (featureKey) {
      if (hasFeature(features, featureKey)) return true;
      // Second grant path for a tenant's own admins: the ORG has the feature
      // on and this user holds the permission to use it. Both halves are
      // required — the org switch alone must not surface the tab for, say, a
      // counsellor who happens to log into admin.
      const orgGate = orgGatedItems.get(item.id);
      return Boolean(
        orgGate &&
        orgToggles?.[orgGate.toggle] &&
        hasPermissions &&
        permissions!.includes(orgGate.permission),
      );
    }

    // Conversation Drift is a tab of Analytics: it follows that toggle.
    if (item.id === SIDEBAR_ITEMS.CONVERSATION_DRIFT)
      return hasFeature(features, FeatureToggleKey.ANALYTICS);

    // Assistants admin opens on the costs toggle alone, like the Models and Costs items it
    // replaced did, so it doesn't wait for the permission list to load. Its other two grants
    // (safety-pack curator, system access) are permissions and are checked below.
    if (
      item.id === SIDEBAR_ITEMS.ASSISTANTS_ADMIN &&
      hasFeature(features, FeatureToggleKey.MANAGE_COSTS)
    )
      return true;

    switch (item.id) {
      // Permission-gated tabs require permissions to be loaded; until then
      // show nothing for them.
      default:
        if (!hasPermissions) return false;
        switch (item.id) {
          // Deliberately NOT in buildSidebarItemFeatureKeyMap: an entry there
          // becomes feature-ONLY (the map branch returns before this switch),
          // which would drop the EDIT_SCENARIO requirement. Content management
          // needs both — the permission to author, and the toggle to see the
          // studio at all.
          case SIDEBAR_ITEMS.SIMULATION_STUDIO:
            return (
              permissions!.includes(Permissions.EDIT_SCENARIO) &&
              hasFeature(features, FeatureToggleKey.CONTENT_MANAGEMENT)
            );
          // Toggle AND edit grant, like Simulation Studio, so deliberately NOT in
          // buildSidebarItemFeatureKeyMap (which would make it feature-only and drop the grant).
          // Copilot builds courses, so it also follows Create Courses.
          case SIDEBAR_ITEMS.COURSE_COPILOT:
            return (
              permissions!.includes(Permissions.EDIT_COURSE_COPILOT) &&
              hasFeature(features, FeatureToggleKey.COURSE_COPILOT) &&
              hasFeature(features, FeatureToggleKey.CREATE_COURSES)
            );
          // The Context Library: its own toggle for platform admins (platform-only, so never an
          // admin restricted to some organisations), OR an organisation's admin — the Ally
          // organisation-settings toggle with the Ally guide's view grant, who sees only their
          // organisation's entries there (docs/context-library/PLAN.md §10.2). Not in
          // buildSidebarItemFeatureKeyMap, which allows one key and no grant.
          case SIDEBAR_ITEMS.CONTEXT_LIBRARY:
            return (
              hasFeature(features, FeatureToggleKey.CONTEXT_LIBRARY) ||
              (hasFeature(features, FeatureToggleKey.ALLY_GUIDE_ORG) &&
                permissions!.includes(Permissions.VIEW_ALLY_GUIDE))
            );
          // Assistants admin: any one of its sections' own grants opens the tab (costs toggle, the
          // safety-pack curator grant, or the system grant). Each section re-checks its own grant
          // inside the page, so nobody sees a section they could not use. Staff pages never depend
          // on the Chatbots toggle.
          case SIDEBAR_ITEMS.ASSISTANTS_ADMIN:
            return (
              hasFeature(features, FeatureToggleKey.MANAGE_COSTS) ||
              permissions!.includes(Permissions.MANAGE_SAFETY_PACKS) ||
              permissions!.includes(Permissions.SYSTEM_ACCESS)
            );
          // The Ally Console: the ally_guide toggle AND the view grant, like Course Copilot, so
          // deliberately NOT in buildSidebarItemFeatureKeyMap (which would make it toggle-only and
          // drop the permission). The permission alone shows it to every platform admin.
          // Learning: its own toggle here; dropped below when none of its screens is visible.
          case SIDEBAR_ITEMS.LEARNING:
            return hasFeature(features, FeatureToggleKey.LEARNING_HUB);
          case SIDEBAR_ITEMS.ALLY_GUIDE:
            return (
              permissions!.includes(Permissions.VIEW_ALLY_GUIDE) &&
              hasFeature(features, FeatureToggleKey.ALLY_GUIDE)
            );
          // The tabs below each have a per-admin toggle (ON by default) AND keep
          // their permission, so they stay out of buildSidebarItemFeatureKeyMap,
          // which would make them toggle-only.
          case SIDEBAR_ITEMS.EVENTS:
            return (
              permissions!.includes(Permissions.EDIT_EVENT) &&
              hasFeature(features, FeatureToggleKey.EVENTS)
            );
          case SIDEBAR_ITEMS.SCENARIO_VOICES:
            return (
              permissions!.includes(Permissions.EDIT_SCENARIO_VOICE) &&
              hasFeature(features, FeatureToggleKey.SCENARIO_VOICES)
            );
          case SIDEBAR_ITEMS.PROMPTS:
            return (
              permissions!.includes(Permissions.EDIT_PROMPT) &&
              hasFeature(features, FeatureToggleKey.PROMPTS)
            );
          // Admin User Management also keeps the tab: its Ally admins list —
          // where every toggle, this one included, is edited — lives inside it.
          case SIDEBAR_ITEMS.USERS:
            return (
              (permissions!.includes(Permissions.EDIT_USER) ||
                permissions!.includes(Permissions.VIEW_USERS)) &&
              (hasFeature(features, FeatureToggleKey.USERS) ||
                hasFeature(features, FeatureToggleKey.ADMIN_USER_MANAGEMENT))
            );
          case SIDEBAR_ITEMS.TRANSLATIONS:
            return (
              permissions!.includes(Permissions.VIEW_I18N_TRANSLATIONS) &&
              hasFeature(features, FeatureToggleKey.TRANSLATIONS)
            );
          case SIDEBAR_ITEMS.BLOG:
            return (
              permissions!.includes(Permissions.VIEW_BLOGS) &&
              hasFeature(features, FeatureToggleKey.BLOG)
            );
          case SIDEBAR_ITEMS.LANDING_PAGES:
            return (
              permissions!.includes(Permissions.VIEW_LANDING_PAGES) &&
              hasFeature(features, FeatureToggleKey.LANDING_PAGES)
            );
          // On the edit grant, unlike Blog: this page corrects and hides what
          // the automation published.
          case SIDEBAR_ITEMS.PRODUCT_UPDATES:
            return (
              permissions!.includes(Permissions.EDIT_BLOG) &&
              hasFeature(features, FeatureToggleKey.PRODUCT_UPDATES)
            );
          // Viewing and voting reach a wider group than the manage surface
          // (PRODUCT_ROADMAP_MANAGE); this key switches the tab itself.
          // The Debriefs console: the Analytics toggle or the clinical advisor's toggle (the
          // routes' DEBRIEF_CONSOLE_FEATURES), and one of the console's permissions — the Ally
          // team (system:access), the clinical advisor (review:admin:debriefs, held without any
          // platform group) or the owner. Not in buildSidebarItemFeatureKeyMap (one key, no grant).
          case SIDEBAR_ITEMS.DEBRIEFS:
            return (
              (hasFeature(features, FeatureToggleKey.ANALYTICS) ||
                hasFeature(features, FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF)) &&
              (permissions!.includes(Permissions.SYSTEM_ACCESS) ||
                permissions!.includes(Permissions.REVIEW_DEBRIEFS) ||
                permissions!.includes(Permissions.MANAGE_DEBRIEF_SETTINGS))
            );
          // Same grant as the board, and only for someone whose Roadmap role is not none.
          case SIDEBAR_ITEMS.ROADMAP_V2:
            // Closed (12-30): only a Hub holder still counts as having it, so the Hub takes its
            // place below.
            return (
              roadmapV2 &&
              (!oldRoadmapClosed.on || hasFeature(features, FeatureToggleKey.PRODUCT_HUB)) &&
              permissions!.includes(Permissions.VIEW_PRODUCT_ROADMAP) &&
              hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP)
            );
          // User Interviews has its own entry for the same people (D14); it did not close.
          case SIDEBAR_ITEMS.USER_INTERVIEWS:
            return (
              roadmapV2 &&
              permissions!.includes(Permissions.VIEW_PRODUCT_ROADMAP) &&
              hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP)
            );
          default:
            return true;
        }
    }
  });

  // Learning is a home for other screens: with none of them visible it would open on nothing.
  const learningScreens = new Set(getLearningScreenIds());
  const withLearning = visible.some(item => learningScreens.has(item.id))
    ? visible
    : visible.filter(item => item.id !== SIDEBAR_ITEMS.LEARNING);

  // The menu switch (Product Hub chunk 10a): someone who holds the Product Hub toggle sees the Hub
  // where Roadmap was, and the old Roadmap is one click away inside it (its Roadmap page and
  // Settings › Old Roadmap). Without the toggle nothing here changes.
  const hubId = SIDEBAR_ITEMS.PRODUCT_HUB;
  if (!withLearning.some(item => item.id === hubId)) {
    return applySavedOrder(withLearning, savedOrder);
  }
  // User Interviews lives inside the Hub for its holders (chunk 10e), so it leaves the menu too.
  const withHub = withLearning.filter(item => item.id !== SIDEBAR_ITEMS.USER_INTERVIEWS);
  const roadmapId = SIDEBAR_ITEMS.ROADMAP_V2;
  if (!withHub.some(item => item.id === roadmapId)) {
    return applySavedOrder(withHub, savedOrder);
  }
  // In the default order the Hub already sits just after Roadmap, so dropping Roadmap is enough;
  // in a saved order the Hub takes Roadmap's place (which leads when the order never had it).
  const withoutRoadmap = withHub.filter(item => item.id !== roadmapId);
  if (!savedOrder?.length) return withoutRoadmap;
  const isRoadmap = (id: string) => id === roadmapId || id === LEGACY_ROADMAP_NAV_ID;
  const rest = savedOrder.filter(id => id !== hubId);
  const order = rest.some(isRoadmap)
    ? rest.map(id => (isRoadmap(id) ? hubId : id))
    : [hubId, ...rest];
  return applySavedOrder(withoutRoadmap, order);
};
