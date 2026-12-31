/**
 * Feature-toggle keys, mirroring the backend registry
 * (`ally-be/src/authorization/constants/admin-feature-toggle.constants.ts`).
 *
 * This is UI wiring — which sidebar item / route maps to which key — kept
 * separate from the registry's human-facing `label`/`description`, which are
 * always fetched from `GET /v1/authorization/feature-toggles/registry` rather
 * than hardcoded here. Key literals are duplicated once, here, so every call
 * site (nav, routes, in-page gates, the toggle editor) references the same
 * constant instead of retyping the string.
 */
export const FeatureToggleKey = {
  MANAGE_SCENARIO_LANGUAGES: "manage_scenario_languages",
  AI_LAB: "ai_lab",
  COMPETENCIES: "competencies",
  ROLEPLAY_SESSION_LOGS: "roleplay_session_logs",
  ORG_DETAIL_CONTENT_TABS: "org_detail_content_tabs",
  CONTENT_MANAGEMENT: "content_management",
  // Content access inside Simulation Studio, enforced by ally-be
  // (ContentAccessService). VIEW_ALL off: only content this admin created.
  // CREATE_* off (they default ON): that type is view-only.
  CONTENT_VIEW_ALL: "content_view_all",
  CREATE_ROLEPLAYS: "create_roleplays",
  CREATE_CASES: "create_cases",
  CREATE_COURSES: "create_courses",
  // One per sidebar tab that was gated on a permission alone. Default ON for
  // every platform admin; enforced here (sidebar + route) and by ally-be on the
  // routes only that tab uses (ally-be admin-tab-toggle-gates.spec.ts).
  EVENTS: "events",
  SCENARIO_VOICES: "scenario_voices",
  PROMPTS: "prompts",
  TRANSLATIONS: "translations",
  BLOG: "blog",
  LANDING_PAGES: "landing_pages",
  // Ally Storypot's staff page (/storypot-admin). Off for everyone until switched on for a person.
  STORYPOT: "storypot",
  PRODUCT_UPDATES: "product_updates",
  PRODUCT_ROADMAP: "product_roadmap",
  USERS: "users",
  ANALYTICS: "analytics",
  ANALYTICS_AGENT: "analytics_agent",
  UX_SIGNALS: "ux_signals",
  USER_BADGES: "user_badges",
  CHARACTER_LIBRARY: "character_library",
  MANAGE_STT_CONFIGS: "manage_stt_configs",
  MANAGE_LLM_MODEL_CATALOG: "manage_llm_model_catalog",
  // Ally admin → Models and → Costs (CR1): dollars, for Ally super admins only. Mirrors ally-be.
  MANAGE_COSTS: "manage_costs",
  // MESH5: sign off shelf parts from safety-pack templates. Nobody by default. Mirrors ally-be.
  SHELF_CLINICAL_SIGNOFF: "shelf_clinical_signoff",
  AI_TASKS: "ai_tasks",
  MANAGE_GUARDRAILS: "manage_guardrails",
  MANAGE_TOOLTIPS: "manage_tooltips",
  SETTINGS: "settings",
  LOGS: "logs",
  MOBILE_RELEASES: "mobile_releases",
  AGENT_TEST_CASES: "agent_test_cases",
  WHATSAPP_BOT: "whatsapp_bot",
  KNOWLEDGE_BASE: "knowledge_base",
  PRODUCT_ROADMAP_MANAGE: "product_roadmap_manage",
  ADMIN_USER_MANAGEMENT: "admin_user_management",
  MULTI_TENANT_ALLOWLIST_MANAGEMENT: "multi_tenant_allowlist_management",
  BUG_HUNTER: "bug_hunter",
  BUG_HUNTER_V2_VERDICTS: "bug_hunter_v2_verdicts",
  /** Signs off clinical guidance in Debriefs → Knowledge (the clinical advisor). */
  DEBRIEF_CLINICAL_SIGN_OFF: "debrief_clinical_sign_off",
  /** Debriefs › Settings › Schedules: engineering, granted person by person. Mirrors ally-be. */
  DEBRIEF_SCHEDULES: "debrief_schedules",
  BUILDER: "builder",
  // PM Agent: the daily AI product manager. Ships off; mirrors ally-be FeatureToggleKey.PM_AGENT.
  PM_AGENT: "pm_agent",
  // Strategy Agent: the owner's question feed, edits and settings. Mirrors ally-be FeatureToggleKey.STRATEGY_AGENT.
  STRATEGY_AGENT: "strategy_agent",
  // The Context Library page: documents, entries and use-case grants. Mirrors ally-be.
  CONTEXT_LIBRARY: "context_library",
  // Contacts: the team's shared mini CRM. Ships off; mirrors ally-be FeatureToggleKey.CRM_CONTACTS.
  CRM_CONTACTS: "crm_contacts",
  // To-do: the team's shared task list. Ships off; mirrors ally-be FeatureToggleKey.STAFF_TODO.
  STAFF_TODO: "staff_todo",
  COURSE_COPILOT: "course_copilot",
  // Ally guide: the Ally Console, the per-organisation Ally tab, and redacted
  // learner transcripts (per-person grant). Mirrors ally-be FeatureToggleKey.
  ALLY_GUIDE: "ally_guide",
  ALLY_GUIDE_ORG: "ally_guide_org",
  ALLY_GUIDE_TRANSCRIPTS: "ally_guide_transcripts",
  OPERATIONAL_ADMIN_ACTIONS: "operational_admin_actions",
  VIDEO_ACTOR: "video_actor",
  SIDEBAR_HOVER_EXPAND: "sidebar_hover_expand",
  // Component Library — global Track/Course item templates. No org-level
  // toggle (unlike Character Library): gating is this per-user toggle plus
  // the VIEW_ADMIN_TRACK/EDIT_ADMIN_TRACK/DELETE_ADMIN_TRACK permissions,
  // mirroring how CONTENT_MANAGEMENT gates the Track pages.
  COMPONENT_LIBRARY: "component_library",
  // Roadmap → Product Manual: the guide to the whole product, its chat and drafts tray. Mirrors ally-be.
  PRODUCT_MANUAL: "product_manual",
  // The Handbook: the staff screen for the public handbook (`/book/ai`). Ships off, granted per
  // person, never backfilled. Mirrors ally-be FeatureToggleKey.HANDBOOK.
  HANDBOOK: "handbook",
  // Roleplay Lab (`/roleplay-lab`): play roleplays written as code by voice and watch their agents
  // work. Ships off, granted per person. Mirrors ally-be FeatureToggleKey.ROLEPLAY_LAB.
  ROLEPLAY_LAB: "roleplay_lab",
  // Learning (`/learning/<section>`): one home for building and running courses and roleplays.
  // Ships off, granted per person while it is trialled. Mirrors ally-be FeatureToggleKey.LEARNING_HUB.
  LEARNING_HUB: "learning_hub",
  // The Product Hub (`/product-hub`): Dark, per user, no default and no role grant, so only the
  // people it is switched on for see it. Mirrors ally-be FeatureToggleKey.PRODUCT_HUB.
  PRODUCT_HUB: "product_hub",
  // Editing the Product Hub's Settings, on top of PRODUCT_HUB. Mirrors ally-be.
  PRODUCT_HUB_SETTINGS: "product_hub_settings",
} as const;

/**
 * Org-level (per-tenant) toggles — a different axis from FeatureToggleKey
 * above, which is per-USER and only ever set for platform admins. An org
 * toggle is flipped by a platform admin on the organisation, and switches a
 * surface on for that org's OWN admins. Backed by a `preference` row, read one
 * at a time via its own settings endpoint.
 */
export const OrgToggle = {
  CHARACTER_LIBRARY: "character_library",
} as const;

export type OrgToggle = (typeof OrgToggle)[keyof typeof OrgToggle];

/**
 * Sidebar item id -> the org toggle plus the permission that together surface
 * it for a tenant's own admins. The mirror of buildSidebarItemFeatureKeyMap for
 * the org axis; same lazy-build rule, same reason.
 *
 * `permission` is a plain string rather than the Permissions enum to keep this
 * module free of a `@constants` cross-import at module scope.
 */
export const buildSidebarItemOrgToggleMap = (
  sidebarItems: Record<string, string>,
): Map<string, { toggle: OrgToggle; permission: string }> =>
  new Map([
    [
      sidebarItems.CHARACTER_LIBRARY,
      { toggle: OrgToggle.CHARACTER_LIBRARY, permission: "view:scenario-character" },
    ],
  ]);

/**
 * Sidebar item id -> feature-toggle key. Single source of truth for nav
 * gating (utils/navigation.ts) — replaces the old buildSuperDuperAdminOnlyItems()
 * set and the SUPER_ADMIN_ROLES switch branch with one lookup. Built lazily by
 * the caller (not at module scope) wherever it needs SIDEBAR_ITEMS, to match
 * this codebase's "no module-load-time work across circular imports" rule.
 */
export const buildSidebarItemFeatureKeyMap = (
  sidebarItems: Record<string, string>,
): Map<string, string> =>
  new Map<string, string>([
    [sidebarItems.CHARACTER_LIBRARY, FeatureToggleKey.CHARACTER_LIBRARY],
    [sidebarItems.STT_CONFIGS, FeatureToggleKey.MANAGE_STT_CONFIGS],
    [sidebarItems.LLM_MODEL_CATALOG, FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG],
    [sidebarItems.AI_TASKS, FeatureToggleKey.AI_TASKS],
    [sidebarItems.MANAGE_GUARDRAILS, FeatureToggleKey.MANAGE_GUARDRAILS],
    [sidebarItems.TOOLTIPS, FeatureToggleKey.MANAGE_TOOLTIPS],
    [sidebarItems.USER_BADGES, FeatureToggleKey.USER_BADGES],
    [sidebarItems.AGENT_TEST_CASES, FeatureToggleKey.AGENT_TEST_CASES],
    [sidebarItems.SETTINGS, FeatureToggleKey.SETTINGS],
    [sidebarItems.LOGS, FeatureToggleKey.LOGS],
    [sidebarItems.MOBILE_RELEASES, FeatureToggleKey.MOBILE_RELEASES],
    [sidebarItems.WHATSAPP_BOT, FeatureToggleKey.WHATSAPP_BOT],
    [sidebarItems.STORYPOT_ADMIN, FeatureToggleKey.STORYPOT],
    [sidebarItems.BUG_HUNTER_V2, FeatureToggleKey.BUG_HUNTER_V2_VERDICTS],
    [sidebarItems.BUILDER, FeatureToggleKey.BUILDER],
    [sidebarItems.PM_AGENT, FeatureToggleKey.PM_AGENT],
    [sidebarItems.CRM_CONTACTS, FeatureToggleKey.CRM_CONTACTS],
    [sidebarItems.STAFF_TODO, FeatureToggleKey.STAFF_TODO],
    [sidebarItems.ANALYTICS, FeatureToggleKey.ANALYTICS],
    // DEBRIEFS is not here: the Analytics toggle OR the clinical advisor's, with a console
    // permission (utils/navigation.ts), as the console's routes require.
    [sidebarItems.COMPETENCIES, FeatureToggleKey.COMPETENCIES],
    [sidebarItems.AI_LAB, FeatureToggleKey.AI_LAB],
    [sidebarItems.ROLEPLAY_SESSION_LOGS, FeatureToggleKey.ROLEPLAY_SESSION_LOGS],
    [sidebarItems.SCENARIO_LANGUAGES, FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES],
    [sidebarItems.COMPONENT_LIBRARY, FeatureToggleKey.COMPONENT_LIBRARY],
    // The Handbook's toggle alone: this map is exclusive (a key here ends the permission path), and
    // the screen needs nothing else.
    [sidebarItems.HANDBOOK, FeatureToggleKey.HANDBOOK],
    // Roleplay Lab: its own toggle alone; the screen needs nothing else.
    [sidebarItems.ROLEPLAY_LAB, FeatureToggleKey.ROLEPLAY_LAB],
    // Course Lab: the Lab's toggle too (its builders are the same people). The route also needs
    // the course edit permission, which every Lab builder has.
    [sidebarItems.COURSE_LAB, FeatureToggleKey.ROLEPLAY_LAB],
    // The Product Hub: its own toggle alone, so nobody without it sees the entry.
    [sidebarItems.PRODUCT_HUB, FeatureToggleKey.PRODUCT_HUB],
  ]);

/**
 * Section groupings for the ~24-toggle editor (Admin User Management detail
 * view), mirroring the layout ComfortAudioSettings uses for its grouped
 * toggles. A straightforward categorization of the registry — assigned here
 * once so the editor doesn't need its own copy.
 */
export const FEATURE_TOGGLE_SECTIONS = {
  CONTENT_ACCESS: "Content Access",
  ANALYTICS: "Analytics",
  CONTENT_AND_SIMULATION_CONFIG: "Content & Simulation Config",
  PLATFORM_CONFIG: "Platform Config",
  USER_AND_ORG_MANAGEMENT: "User & Org Management",
  TESTING: "Testing",
} as const;

export type FeatureToggleSection =
  (typeof FEATURE_TOGGLE_SECTIONS)[keyof typeof FEATURE_TOGGLE_SECTIONS];

/** feature key -> section label, for grouping the toggle editor's rows. */
export const FEATURE_TOGGLE_KEY_TO_SECTION: Record<string, FeatureToggleSection> = {
  // The studio itself, then what the admin sees and may create inside it.
  [FeatureToggleKey.CONTENT_MANAGEMENT]: FEATURE_TOGGLE_SECTIONS.CONTENT_ACCESS,
  [FeatureToggleKey.CONTENT_VIEW_ALL]: FEATURE_TOGGLE_SECTIONS.CONTENT_ACCESS,
  [FeatureToggleKey.CREATE_ROLEPLAYS]: FEATURE_TOGGLE_SECTIONS.CONTENT_ACCESS,
  [FeatureToggleKey.CREATE_CASES]: FEATURE_TOGGLE_SECTIONS.CONTENT_ACCESS,
  [FeatureToggleKey.CREATE_COURSES]: FEATURE_TOGGLE_SECTIONS.CONTENT_ACCESS,

  [FeatureToggleKey.ANALYTICS]: FEATURE_TOGGLE_SECTIONS.ANALYTICS,
  [FeatureToggleKey.ANALYTICS_AGENT]: FEATURE_TOGGLE_SECTIONS.ANALYTICS,
  // The Debriefs console sits on Analytics access; sign-off rides with it.
  [FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF]: FEATURE_TOGGLE_SECTIONS.ANALYTICS,
  [FeatureToggleKey.DEBRIEF_SCHEDULES]: FEATURE_TOGGLE_SECTIONS.ANALYTICS,

  [FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES]:
    FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.CHARACTER_LIBRARY]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.COMPONENT_LIBRARY]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.MANAGE_STT_CONFIGS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG]:
    FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.AI_TASKS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.MANAGE_GUARDRAILS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.MANAGE_TOOLTIPS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.COMPETENCIES]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.AI_LAB]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.ORG_DETAIL_CONTENT_TABS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.EVENTS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.SCENARIO_VOICES]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.PROMPTS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  [FeatureToggleKey.TRANSLATIONS]: FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,

  [FeatureToggleKey.SETTINGS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.MANAGE_COSTS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.LOGS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.MOBILE_RELEASES]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.KNOWLEDGE_BASE]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.WHATSAPP_BOT]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.OPERATIONAL_ADMIN_ACTIONS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.BUG_HUNTER]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.BUG_HUNTER_V2_VERDICTS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.BUILDER]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.PM_AGENT]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.STRATEGY_AGENT]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.CRM_CONTACTS]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.STAFF_TODO]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.CONTEXT_LIBRARY]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.COURSE_COPILOT]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.LEARNING_HUB]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.ALLY_GUIDE]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.ALLY_GUIDE_ORG]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.ALLY_GUIDE_TRANSCRIPTS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.UX_SIGNALS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.SIDEBAR_HOVER_EXPAND]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.BLOG]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.LANDING_PAGES]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.STORYPOT]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.PRODUCT_UPDATES]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,

  [FeatureToggleKey.USERS]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.USER_BADGES]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.ADMIN_USER_MANAGEMENT]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.MULTI_TENANT_ALLOWLIST_MANAGEMENT]:
    FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.PRODUCT_ROADMAP]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.PRODUCT_ROADMAP_MANAGE]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.PRODUCT_MANUAL]: FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  [FeatureToggleKey.HANDBOOK]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  // Where the editor already put them (DEFAULT_FEATURE_TOGGLE_SECTION): nothing moves.
  [FeatureToggleKey.PRODUCT_HUB]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  [FeatureToggleKey.PRODUCT_HUB_SETTINGS]: FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,

  [FeatureToggleKey.AGENT_TEST_CASES]: FEATURE_TOGGLE_SECTIONS.TESTING,
  [FeatureToggleKey.ROLEPLAY_SESSION_LOGS]: FEATURE_TOGGLE_SECTIONS.TESTING,
  [FeatureToggleKey.ROLEPLAY_LAB]: FEATURE_TOGGLE_SECTIONS.TESTING,
  // Testing rather than Content & Simulation Config: this reveals an
  // experimental authoring switch for trialling, not a content capability an
  // authoring admin should expect to have.
  [FeatureToggleKey.VIDEO_ACTOR]: FEATURE_TOGGLE_SECTIONS.TESTING,
};

/** Order sections should render in the toggle editor. */
export const FEATURE_TOGGLE_SECTION_ORDER: FeatureToggleSection[] = [
  FEATURE_TOGGLE_SECTIONS.CONTENT_ACCESS,
  FEATURE_TOGGLE_SECTIONS.ANALYTICS,
  FEATURE_TOGGLE_SECTIONS.CONTENT_AND_SIMULATION_CONFIG,
  FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG,
  FEATURE_TOGGLE_SECTIONS.USER_AND_ORG_MANAGEMENT,
  FEATURE_TOGGLE_SECTIONS.TESTING,
];

/** Section a key not yet categorized here falls back to, so a new backend key never disappears. */
export const DEFAULT_FEATURE_TOGGLE_SECTION: FeatureToggleSection =
  FEATURE_TOGGLE_SECTIONS.PLATFORM_CONFIG;
