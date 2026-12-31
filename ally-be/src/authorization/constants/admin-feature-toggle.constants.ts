/**
 * Registry of per-admin-user feature toggles that gate the surfaces formerly
 * split across SUPER_ADMIN / SUPER_DUPER_ADMIN / MULTI_TENANT_ADMIN.
 *
 * This is the single source of truth for "which of the old tiers granted this
 * capability" — the role-collapse migration (see
 * src/database/migrations/*-CreatePlatformAdminRole.ts) reads `legacyGrants`
 * to backfill exact per-user toggle state at cutover, and
 * FeatureToggleGuard/@RequireFeatureToggle reads `key` to enforce it going
 * forward. Add a new key here — nowhere else — when a new admin-tier
 * capability is introduced; ally-web fetches this list via
 * GET /v1/authorization/feature-toggles/registry rather than keeping a second,
 * hand-mirrored copy (the drift the old SUPER_DUPER_ADMIN_ROLES/ally-web
 * mirror comment already flags).
 */
export enum FeatureToggleKey {
  // Content & simulation config (formerly SUPER_ADMIN-tier)
  MANAGE_SCENARIO_LANGUAGES = 'manage_scenario_languages',
  AI_LAB = 'ai_lab',
  AI_TASKS = 'ai_tasks',
  COMPETENCIES = 'competencies',
  ROLEPLAY_SESSION_LOGS = 'roleplay_session_logs',
  ORG_DETAIL_CONTENT_TABS = 'org_detail_content_tabs',

  // Simulation Studio's authoring surface — all four content types at once
  // (Simulations, Tracks, Cases, Courses). One key, not four, because an admin
  // who authors library content authors all of it; the tabs never diverged in
  // practice.
  //
  // Enforced in ally-web today (route `requiredFeature` + the studio's own
  // gate). No @RequireFeatureToggle yet — see the note below before adding it.
  //
  // When it is added, it belongs on the WRITE endpoints ONLY. The read side
  // (VIEW_ADMIN_SCENARIO(S), VIEW_ADMIN_SCENARIO_PATH(S), VIEW_ADMIN_CASES,
  // VIEW_ADMIN_TRACK(S)) is shared with the tenant-scoped ADMIN role, which
  // ally-helpline-dashboard's Org Settings → access management screen depends
  // on; gating those would break org admins this key has no business touching.
  // Same goes for the `.../tenant/:tenantId` assignment routes — their
  // EDIT_*_TENANT permissions are tenant-ADMIN-held too. The create/update/
  // delete permissions are platform-tier exclusive, so those are safe.
  //
  // One trap: EDIT_SCENARIO in learn.controller.ts also guards
  // `trigger-warnings`, `trigger-warnings/make-translations`,
  // `scenarios/enhance-field` and `agent-builder/generate-field`, which belong
  // to trigger-warning management and Roleplay Studio, not content authoring.
  // Gating by permission name alone would break Roleplay Studio for an admin
  // without this key.
  CONTENT_MANAGEMENT = 'content_management',

  // Content ownership and authoring, inside Simulation Studio. Enforced on the
  // backend by ContentAccessService, for platform admins only — a tenant's own
  // ADMIN reads the same list endpoints from the helpline dashboard and is
  // never narrowed by these.
  //
  // CONTENT_VIEW_ALL off (the default for a new admin) means the admin sees,
  // opens and picks only the roleplays, tracks, cases and courses they
  // created. Every admin who existed when it was introduced was backfilled ON
  // by *-AddModularContentAccessToggles, so nobody lost what they could see.
  CONTENT_VIEW_ALL = 'content_view_all',
  // Authoring per content type. defaultEnabled, so a missing row means ON.
  // Off makes that type read-only for the admin: no create, duplicate, edit or
  // delete, through Simulation Studio or Course Copilot.
  CREATE_ROLEPLAYS = 'create_roleplays',
  CREATE_CASES = 'create_cases',
  CREATE_COURSES = 'create_courses',

  // One key per sidebar tab that was gated on a permission alone, so every tab
  // can be switched off per admin. All defaultEnabled: every platform admin
  // already had these tabs, and keeps them until someone switches one off.
  // Enforced in the admin console (sidebar + route) and on the backend routes
  // that ONLY that tab uses. A route anything else calls — the public blog,
  // the helpline and mobile apps, an X-API-Key service, the roleplay builder's
  // pickers — stays ungated, because FeatureToggleGuard fails closed for
  // everyone without admin toggles. The route-by-route map, with the reason
  // for every exception, is pinned in test/admin-tab-toggle-gates.spec.ts.
  EVENTS = 'events',
  SCENARIO_VOICES = 'scenario_voices',
  PROMPTS = 'prompts',
  TRANSLATIONS = 'translations',
  BLOG = 'blog',
  LANDING_PAGES = 'landing_pages',
  PRODUCT_UPDATES = 'product_updates',
  PRODUCT_ROADMAP = 'product_roadmap',
  PRODUCT_MANUAL = 'product_manual',
  // The Handbook (/admin/book/ai): upload documents, update and publish the public handbook.
  // Dark by default (no defaultEnabled): an owner switches it on per user.
  HANDBOOK = 'handbook',
  // Roleplay Lab (/roleplay-lab): play code-authored roleplays by voice and watch their agents
  // work. Dark by default (no defaultEnabled): an owner switches it on per user.
  ROLEPLAY_LAB = 'roleplay_lab',
  // Learning (/learning/<section>): one admin home for building and running courses and
  // roleplays. Dark by default (no defaultEnabled) while it is trialled: an owner switches it on
  // per user. Each section inside keeps the toggles and grants its screen already needs.
  LEARNING_HUB = 'learning_hub',
  USERS = 'users',

  // Analytics (route itself is SUPER_ADMIN-tier; two sub-tabs are SDA-only)
  ANALYTICS = 'analytics',
  ANALYTICS_AGENT = 'analytics_agent',
  UX_SIGNALS = 'ux_signals',

  // Platform config (formerly SUPER_DUPER_ADMIN-only)
  USER_BADGES = 'user_badges',
  CHARACTER_LIBRARY = 'character_library',
  MANAGE_STT_CONFIGS = 'manage_stt_configs',
  MANAGE_LLM_MODEL_CATALOG = 'manage_llm_model_catalog',
  // Agents v2 CR1: Ally admin → Models (prices), Costs, Plans, and each user's Tokens and Plan.
  // Dollars live behind this key only; customers and owners never see them.
  MANAGE_COSTS = 'manage_costs',
  // MESH5 decision 2: sign off shelf parts from a safety-pack template ("Clinician reviewed").
  // Nobody holds it until Shehbaz names someone; such parts stay "Awaiting review".
  SHELF_CLINICAL_SIGNOFF = 'shelf_clinical_signoff',
  MANAGE_GUARDRAILS = 'manage_guardrails',
  MANAGE_TOOLTIPS = 'manage_tooltips',
  SETTINGS = 'settings',
  // Also gates the backend's VIEW_AWS_LOGS permission — one feature, one key.
  LOGS = 'logs',
  AGENT_TEST_CASES = 'agent_test_cases',
  // Also gates the backend's VIEW_MOBILE_RELEASES permission — one feature, one key.
  MOBILE_RELEASES = 'mobile_releases',

  // WhatsApp Q&A bot (formerly SUPER_DUPER_ADMIN-only)
  WHATSAPP_BOT = 'whatsapp_bot',

  // Knowledge base backing the WhatsApp bot (formerly SUPER_DUPER_ADMIN-only)
  KNOWLEDGE_BASE = 'knowledge_base',

  // Product Roadmap management surface (view/vote stay permission-gated for
  // everyone; only the manage surface was SDA-exclusive)
  PRODUCT_ROADMAP_MANAGE = 'product_roadmap_manage',

  // Admin-of-admins surfaces (formerly SUPER_DUPER_ADMIN-only)
  ADMIN_USER_MANAGEMENT = 'admin_user_management',
  MULTI_TENANT_ALLOWLIST_MANAGEMENT = 'multi_tenant_allowlist_management',

  // Bug Hunter: the autonomous find-and-fix agent (formerly SUPER_DUPER_ADMIN-only)
  BUG_HUNTER = 'bug_hunter',
  // Bug Hunter v2 (bug-hunter/ at the repo root): read its suggested fixes and
  // escalations and give the two-part verdict (diagnosis + fix) that teaches it.
  // Granted person by person; no backfill, so a missing row means off.
  BUG_HUNTER_V2_VERDICTS = 'bug_hunter_v2_verdicts',

  // The clinical advisor: whoever holds this is notified when a debrief or a
  // flagged point is escalated to the clinical advisor (v9 FR-38). It once also
  // signed off clinical debrief guidance; that sign-off was dropped when the
  // guidance moved into the Context Library (docs/context-library/PLAN.md §1,
  // decision 8). The key keeps its name because grants are stored by it. Off for
  // everyone until named here, one person at a time.
  DEBRIEF_CLINICAL_SIGN_OFF = 'debrief_clinical_sign_off',

  // Debrief › Settings › Schedules (view, change, Run now, run history): for
  // engineering. Granted person by person, never to a group; off for everyone
  // until named (migration 1981900770000 adds no grant).
  DEBRIEF_SCHEDULES = 'debrief_schedules',

  // Builder: the PRD-interview + coding agent that opens PRs
  BUILDER = 'builder',

  // PM Agent (docs/pm-agent.md): the admin AI product manager whose accepted
  // recommendations are built by Builder. Backfilled ON for the platform tier by
  // migration 1982000000000; the agent itself ships switched off.
  PM_AGENT = 'pm_agent',

  // Strategy Agent (docs/strategy-agent/spec.md): the owner's question feed, document edits,
  // settings and budget. Platform-only and granted to one person (the owner); reading the
  // strategy document needs only a Roadmap role. Ships Dark: no backfill, no default.
  STRATEGY_AGENT = 'strategy_agent',

  // Product Hub (docs/product-hub/plan.md): the Roadmap's successor, where ideas are interviewed
  // until their pieces lock and become Opportunities. PRODUCT_HUB opens the Hub. Who sees and
  // edits each Settings tab is set in Settings › People (12-25); PRODUCT_HUB_SETTINGS edits the old
  // Roadmap import and the Roadmap's order, and opens a tab that nobody is left looking after. Both ship Dark: no backfill, no default, granted person by person.
  PRODUCT_HUB = 'product_hub',
  PRODUCT_HUB_SETTINGS = 'product_hub_settings',

  // Course Copilot: the agent that interviews a trainer and builds a whole
  // DRAFT course (Track 2.0) from the answers, then edits it on request.
  COURSE_COPILOT = 'course_copilot',
  CONTEXT_LIBRARY = 'context_library',

  // Contacts: the team's minimal shared CRM (people, their conversation log,
  // one relationship manager each). Ships OFF and is granted person by person
  // in Admin User Management — no backfill, no default.
  CRM_CONTACTS = 'crm_contacts',

  // To-do: the team's shared internal task list at /todo (title, owner, due
  // date, status, tags, notes, a link and sub-tasks). Ships OFF and is granted
  // person by person in Admin User Management — no backfill, no default.
  STAFF_TODO = 'staff_todo',

  // Ally guide (plans/ally-guide/plan.md §10.5). ALLY_GUIDE is the Ally
  // Console (settings, releases, traces) and reaches every organisation;
  // ALLY_GUIDE_ORG is the per-organisation Ally tab (crisis lines, supervisor
  // wording, protocols); ALLY_GUIDE_TRANSCRIPTS opens individual learner
  // conversations (redacted) and is granted person by person, never backfilled.
  ALLY_GUIDE = 'ally_guide',
  ALLY_GUIDE_ORG = 'ally_guide_org',
  ALLY_GUIDE_TRANSCRIPTS = 'ally_guide_transcripts',

  // Operational, all-scenarios/all-sessions bulk actions (translate-passive,
  // checklist-item translation, V2V test sessions) — historically gated to
  // SUPER_ADMIN-tier specifically so MULTI_TENANT_ADMIN, who holds the
  // underlying CRUD permission for library content, cannot trigger them.
  OPERATIONAL_ADMIN_ACTIONS = 'operational_admin_actions',

  // AI video actor: who may see the per-roleplay "AI video actor" toggle in
  // Simulation Studio. Gates AUTHORING VISIBILITY only — it does not turn video
  // on for anyone. A session publishes video only when ally-ai-learn's global
  // VIDEO_ACTOR_ENABLED is on AND that roleplay's own videoActorEnabled is
  // true, and the roleplay flag is off for every roleplay.
  //
  // Deliberately has NO backfill migration, unlike a key that gates existing
  // behaviour: nobody has ever had this surface, so "missing row means false"
  // is the intended state and every platform admin starts without it. Grant it
  // per-admin from Admin User Management.
  VIDEO_ACTOR = 'video_actor',

  // Component Library: the global, cross-tenant library of reusable
  // Track/Course item templates (Journal, Quiz, Article, Video, Annotated
  // Artifact) a course author can save, browse and insert from.
  COMPONENT_LIBRARY = 'component_library',

  // Sidebar Hover Expand: default to collapsed, expand on hover
  SIDEBAR_HOVER_EXPAND = 'sidebar_hover_expand',

  // Ally Storypot: the staff page (/storypot-admin) where Ally staff switch Storypot on for an
  // organisation and manage credits, templates, safety rules and failed jobs.
  STORYPOT = 'storypot',
}

export interface FeatureToggleLegacyGrants {
  superAdmin: boolean;
  superDuperAdmin: boolean;
  multiTenantAdmin: boolean;
}

export interface FeatureToggleDefinition {
  key: FeatureToggleKey;
  label: string;
  description: string;
  legacyGrants: FeatureToggleLegacyGrants;
  /**
   * The surface reaches every organization at once and cannot be narrowed to
   * some, so a platform admin restricted to an organization allowlist is
   * refused it even with the toggle on: FeatureToggleGuard 403s and
   * `/v1/users/me/feature-toggles` leaves it out, which is what hides it in
   * the admin console. Their toggle row is kept, and works again the moment
   * the restriction is lifted.
   */
  platformOnly?: true;
  /**
   * The surface is mostly per-organization, so a platform admin restricted to
   * an organization allowlist keeps the toggle — but reaches only routes marked
   * @OrgScopedRoute, and only for an organization on their allowlist
   * (FeatureToggleGuard). Every other route of the surface is refused to them.
   * Mutually exclusive with `platformOnly`.
   */
  orgScopedRoutesOnly?: true;
  /**
   * A platform admin with no row for this key has it ON. Turning it off
   * writes an `enabled: false` row, so the default never resurrects it.
   * Applies to platform-tier admins only (PLATFORM_TIER_ROLES): nobody else
   * holds admin toggles, and a default must not hand one to a tenant ADMIN.
   * For a key that switches off something every admin already had, without a
   * backfill migration.
   */
  defaultEnabled?: true;
}

const SDA_ONLY: FeatureToggleLegacyGrants = {
  superAdmin: false,
  superDuperAdmin: true,
  multiTenantAdmin: false,
};

const SUPER_ADMIN_TIER: FeatureToggleLegacyGrants = {
  superAdmin: true,
  superDuperAdmin: true,
  multiTenantAdmin: false,
};

/**
 * Every retired tier, MULTI_TENANT_ADMIN included — for a capability all three
 * had some form of before the collapse. CONTENT_MANAGEMENT was the first:
 * MULTI_TENANT_ADMIN authored simulations, so excluding them would take the
 * Simulations tab away from an admin who has it today. The content-access and
 * sidebar-tab keys use it for the same reason: every tier had those surfaces.
 */
const ALL_ADMIN_TIERS: FeatureToggleLegacyGrants = {
  superAdmin: true,
  superDuperAdmin: true,
  multiTenantAdmin: true,
};

export const FEATURE_TOGGLES: FeatureToggleDefinition[] = [
  {
    key: FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES,
    label: 'Scenario Languages',
    description:
      'Manage scenario language configuration and the language glossary.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.CONTENT_MANAGEMENT,
    label: 'Content Management',
    description:
      'Open Simulation Studio (the Roleplays tab). What this admin sees and may create there is set by See All Content and the Create Roleplays / Cases / Courses toggles.',
    legacyGrants: ALL_ADMIN_TIERS,
  },
  {
    key: FeatureToggleKey.CONTENT_VIEW_ALL,
    label: 'See All Content',
    description:
      'See and open every roleplay, track, case and course. Off: Simulation Studio, its pickers and the organization content tabs show only content this admin created.',
    // Inert, like every key added after the role-collapse cutover. Existing
    // admins were backfilled ON by *-AddModularContentAccessToggles; a new
    // admin starts without it.
    legacyGrants: ALL_ADMIN_TIERS,
  },
  {
    key: FeatureToggleKey.CREATE_ROLEPLAYS,
    label: 'Create Roleplays',
    description:
      'Create, duplicate, edit and delete roleplays, including through Course Copilot. Off: roleplays are view-only for this admin.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.CREATE_CASES,
    label: 'Create Cases',
    description:
      'Create, duplicate, edit and delete cases, including through Course Copilot. Off: cases are view-only for this admin.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.CREATE_COURSES,
    label: 'Create Courses',
    description:
      'Create, duplicate, edit and delete courses, and use Course Copilot. Off: courses are view-only for this admin.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.AI_LAB,
    label: 'AI Lab',
    description: 'Access the AI Lab experimentation tables.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.AI_TASKS,
    label: 'AI Tasks',
    description:
      'View the AI task registry: every platform action that calls a model and which model serves it.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.COMPETENCIES,
    label: 'Competencies',
    description:
      'The Competencies tab: create and edit the shared competency library and its clusters. Picking competencies for a roleplay or a course does not need it.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.ROLEPLAY_SESSION_LOGS,
    label: 'Roleplay Session Logs',
    description: 'View roleplay session logs and their detail pages.',
    legacyGrants: SUPER_ADMIN_TIER,
    // Every organization's sessions and transcripts.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.ORG_DETAIL_CONTENT_TABS,
    label: 'Org Detail — Content Tabs',
    description:
      'Path, Cases and Courses (Track 2.0) tabs inside an organization’s detail page.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.ANALYTICS,
    label: 'Analytics',
    description: 'Access the Analytics tab and its general sub-tabs.',
    legacyGrants: SUPER_ADMIN_TIER,
    // Charts default to every organization and ~30 cannot be scoped to one,
    // so a restricted admin reaches only the charts marked @OrgScopedRoute.
    orgScopedRoutesOnly: true,
  },
  {
    key: FeatureToggleKey.ANALYTICS_AGENT,
    label: 'Analytics — Agent',
    description:
      'The Analytics Agent sub-tab, on top of general Analytics access.',
    legacyGrants: SDA_ONLY,
    // Model-written SQL over views that span every organization.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.UX_SIGNALS,
    label: 'UX Signals',
    description:
      'The PostHog UX scan that files findings to Bug Hunter and improvement ' +
      'signals for the PM Agent, plus its "Scan now" control.',
    legacyGrants: SDA_ONLY,
    // Scans every user's PostHog sessions across the platform.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.USER_BADGES,
    label: 'User Badges',
    description: 'Manage the global user badge catalog.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.CHARACTER_LIBRARY,
    label: 'Character Library',
    description: 'Manage the shared scenario character library.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.MANAGE_STT_CONFIGS,
    label: 'Speech Recognition',
    description: 'Manage speech-to-text provider configuration.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG,
    label: 'Language Model Catalog',
    description: 'Manage the LLM model catalog available to scenarios.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.MANAGE_COSTS,
    label: 'Costs, plans and tokens',
    description:
      'Models and prices, what each good bot costs Ally, plans and seats, and custom logins\u2019 token allowances.',
    legacyGrants: SDA_ONLY,
    // Ally's own books: every organisation's assistants at once.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.SHELF_CLINICAL_SIGNOFF,
    label: 'Clinical sign-off for shelf parts',
    description:
      'Sign off Ally shelf parts from mental health and other safety-pack templates, so builders can use them. Your name and the date are shown as \u201cClinician reviewed\u201d.',
    // Nobody has it by default (MESH5 decision 2): granted by name only.
    legacyGrants: {
      superAdmin: false,
      superDuperAdmin: false,
      multiTenantAdmin: false,
    },
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.MANAGE_GUARDRAILS,
    label: 'Guardrails',
    description: 'Manage content-safety guardrail configuration.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.MANAGE_TOOLTIPS,
    label: 'Tooltips',
    description: 'Manage the in-app tooltip CMS content.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.SETTINGS,
    label: 'Settings',
    description: 'Access the global platform settings page.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.LOGS,
    label: 'Logs',
    description: 'View AWS CloudWatch application logs.',
    legacyGrants: SDA_ONLY,
    // Application logs carry no organization at all.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.AGENT_TEST_CASES,
    label: 'Agent Test Cases',
    description: 'Manage roleplay agent test cases and rubrics.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.MOBILE_RELEASES,
    label: 'Mobile Releases',
    description:
      'View the ally-mobile automated release pipeline: current app version and recent GitHub Actions build/release run history.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.WHATSAPP_BOT,
    // Called Good Bots everywhere people see it (8 Dec 2026; Assistants from 6b); the key stays whatsapp_bot.
    label: 'Good Bots',
    description:
      'Create good bots and see Good Bots in the menu. Anyone can open a good bot whose team they are on without this.',
    legacyGrants: SDA_ONLY,
    // The platform number and global settings span every organization, but each organization
    // can connect its own number. An org-restricted admin reaches only the @OrgScopedRoute
    // routes (their organization's number and settings); everything else stays platform-wide.
    orgScopedRoutesOnly: true,
  },
  {
    key: FeatureToggleKey.KNOWLEDGE_BASE,
    label: 'Knowledge Base',
    description:
      'View, edit, upload and archive documents in the WhatsApp bot’s knowledge base.',
    legacyGrants: SDA_ONLY,
    // An org-restricted admin manages only documents targeted solely at their organisations
    // (the per-document routes, marked @OrgScopedRoute). Search, stats and the global corpus stay
    // platform-wide.
    orgScopedRoutesOnly: true,
  },
  {
    key: FeatureToggleKey.PRODUCT_ROADMAP_MANAGE,
    label: 'Product Roadmap — Manage',
    description:
      'Stage transitions, editing/deleting any opportunity, taxonomy, split/merge, month-board lane moves, and pinning a saved view for everyone. Viewing and voting stay open to every admin. Opening a card in Builder is not part of this — it follows the Builder toggle.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.ADMIN_USER_MANAGEMENT,
    label: 'Admin User Management',
    description:
      'Assign/remove the platform admin role and edit other admins’ feature toggles. Holding this is required to change anyone’s toggles, including your own.',
    legacyGrants: SDA_ONLY,
    // Could grant the platform admin role, or edit their own toggles.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.MULTI_TENANT_ALLOWLIST_MANAGEMENT,
    label: 'Tenant Allowlist Management',
    description:
      'Restrict a platform admin to a specific set of tenants (or clear the restriction).',
    legacyGrants: SDA_ONLY,
    // Could lift their own organization restriction.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF,
    label: 'Debriefs — Clinical advisor',
    description:
      'Be notified when a debrief or a flagged point is escalated to the clinical advisor, from any organisation. For the clinical advisor.',
    legacyGrants: {
      superAdmin: false,
      superDuperAdmin: false,
      multiTenantAdmin: false,
    },
    // Escalations arrive from every organisation's debriefs.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.DEBRIEF_SCHEDULES,
    label: 'Debriefs — Schedules',
    description:
      'See and change when the Debrief agent and PM agent jobs run, run one now, and read the run history. For engineering.',
    legacyGrants: {
      superAdmin: false,
      superDuperAdmin: false,
      multiTenantAdmin: false,
    },
    // The jobs run for every organisation.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.BUG_HUNTER,
    label: 'Bug Hunter',
    description:
      'Configure and run the autonomous find-and-fix agent, and review its run history.',
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.BUG_HUNTER_V2_VERDICTS,
    label: 'Bug Hunter v2 — verdicts',
    description:
      'Read Bug Hunter v2’s suggested fixes and escalations (finding, failing test, patch) and record whether its diagnosis and fix were right. Your verdicts teach it what to avoid next time.',
    // Inert, like every key added after the role-collapse cutover: no migration reads
    // it and nobody holds it until granted from Admin User Management.
    legacyGrants: SDA_ONLY,
    // The agent works across every organisation's code, not one tenant's data.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.BUILDER,
    label: 'Builder',
    description:
      'Interview an agent into a PRD, then have it build the feature and open pull requests for review — from the Builder tab or from a Product Roadmap card.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.PM_AGENT,
    label: 'PM Agent',
    description:
      "Review the AI product manager's recommendations and questions, file the ones you accept to the Product Roadmap, and configure its budget, queue and memory.",
    // Backfilled ON for platform-tier admins by 1982000000000-CreatePmAgent; inert like
    // every key added after the role-collapse cutover.
    legacyGrants: SUPER_ADMIN_TIER,
    // Reads every organisation's aggregates and ships platform-wide changes.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.STRATEGY_AGENT,
    label: 'Strategy Agent',
    description:
      "Answer the strategy agent's questions, edit and comment on Ally's product strategy, and set its spending limit and models. Grant it to one person: the strategy's owner.",
    // Inert like every key added after the role-collapse cutover: nobody holds it until granted.
    legacyGrants: SDA_ONLY,
    // Reads every organisation's aggregates and writes the platform-wide strategy.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.PRODUCT_HUB,
    label: 'Product Hub',
    description:
      'Open the Product Hub, which is replacing the Roadmap, and use its tools. In development: nothing in it is ready for the team yet.',
    // Inert like every key added after the role-collapse cutover: nobody holds it until granted.
    legacyGrants: SDA_ONLY,
    // Platform-wide product planning for all of Ally.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.PRODUCT_HUB_SETTINGS,
    label: 'Product Hub — Edit Settings',
    description:
      "Edit the old Roadmap import and the Roadmap's order in the Product Hub. Who sees the Hub's Settings is chosen in the Hub, under Settings, People; this opens them only if nobody there can. Needs Product Hub too.",
    legacyGrants: SDA_ONLY,
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.CONTEXT_LIBRARY,
    label: 'Context Library',
    description:
      'Add documentation and written entries to the central library that Builder, Bug Hunter, the character interview, Course Copilot, the Ally guide and Debrief retrieve from; see what it learned and who may read each collection.',
    // Backfilled ON for platform-tier admins by its access migration; inert like every key
    // added after the role-collapse cutover.
    legacyGrants: SUPER_ADMIN_TIER,
    // Every collection, every organisation's entries and Settings. An admin restricted to some
    // organisations reaches their organisations' entries through the organisation routes
    // instead, under the Ally organisation-settings toggle (ContextLibraryOrgController).
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.CRM_CONTACTS,
    label: 'Contacts',
    description:
      'Keep the team’s shared list of key contacts: who they are, who on the team looks after the relationship, and a log of notable conversations. Everyone with this switched on sees and edits the same list, and can be named a contact’s relationship manager.',
    // Inert, like every key added after the role-collapse cutover: nobody holds it
    // until granted from Admin User Management.
    legacyGrants: SDA_ONLY,
    // One list for the whole team, not scoped to any organisation.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.STAFF_TODO,
    label: 'To-do',
    description:
      'The team’s shared to-do list: add a task in one line, give it an owner, a due date, tags, notes and sub-tasks, and tick it off when it’s done. Every task has its own link to share. Everyone with this switched on sees the same list and can be made a task’s owner.',
    // Inert, like every key added after the role-collapse cutover: nobody holds it
    // until granted from Admin User Management.
    legacyGrants: SDA_ONLY,
    // One list for the whole team, not scoped to any organisation.
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.COURSE_COPILOT,
    label: 'Course Copilot',
    description:
      'Interview an agent about a course, approve its blueprint, and have it generate the whole course — articles, quizzes, journals, annotated transcripts, games and roleplays — as a draft you can edit by chatting or in the course editor.',
    // Backfilled ON for platform-tier admins by 1977710000000-AddCourseCopilotAccess;
    // like every key added after the role-collapse cutover, this is inert.
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.ALLY_GUIDE,
    label: 'Ally Console',
    description:
      'Run the Ally guide: kill switches, releases and rollback, configuration, health, and the trace of any turn. Does not open learner conversations — that is Ally transcripts.',
    // Backfilled ON for platform-tier admins by 1980640000000-AddAllyGuideAccess;
    // inert like every key added after the role-collapse cutover.
    legacyGrants: SUPER_ADMIN_TIER,
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.ALLY_GUIDE_ORG,
    label: 'Ally — organisation settings',
    description:
      "Edit an organisation's Ally settings: crisis and wellbeing lines per language, supervisor wording, protocols, tone and topics to avoid.",
    legacyGrants: SUPER_ADMIN_TIER,
    orgScopedRoutesOnly: true,
  },
  {
    key: FeatureToggleKey.ALLY_GUIDE_TRANSCRIPTS,
    label: 'Ally transcripts (redacted)',
    description:
      "Read individual learners' conversations with Ally, redacted, for quality review. Grant person by person: learners are told the Ally team may review their conversations, and every opening is audited.",
    // Deliberately NOT backfilled: this is a per-person grant.
    legacyGrants: SDA_ONLY,
    platformOnly: true,
  },
  {
    key: FeatureToggleKey.OPERATIONAL_ADMIN_ACTIONS,
    label: 'Operational Admin Actions',
    description:
      'Bulk/operational actions that act across every tenant (translation backfills, V2V test sessions) — deliberately excluded from tenant-restricted admins.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.VIDEO_ACTOR,
    label: 'AI Video Actor (experimental)',
    description:
      "Show the experimental per-roleplay 'AI video actor' toggle in Simulation Studio, which gives a character a lip-synced video track alongside its voice. Granting this only reveals the toggle — each roleplay is still off until an author turns it on, and the platform-level switch must be on too. Experimental: it adds start-up latency and bandwidth, and lip-sync is materially worse outside English.",
    // Inert, like every key added after the role-collapse cutover. Recorded as
    // SDA-only because that is the tier this authoring surface would have sat
    // in; no migration reads it, and nobody is granted the key by default.
    legacyGrants: SDA_ONLY,
  },
  {
    key: FeatureToggleKey.COMPONENT_LIBRARY,
    label: 'Component Library',
    description:
      'Manage the shared, cross-tenant library of reusable course component templates (Journal, Quiz, Article, Video, Annotated Artifact).',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.EVENTS,
    label: 'Events',
    description: 'The Events tab: the event library roleplays detect.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.SCENARIO_VOICES,
    label: 'Voices',
    description:
      'The Voices tab: the voice catalog. Roleplay editors can still pick a voice without it.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.PROMPTS,
    label: 'Skills Store',
    description: 'The Skills Store tab: the platform prompts.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.TRANSLATIONS,
    label: 'Translations',
    description: 'The Translations tab: app copy in every language.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.BLOG,
    label: 'Blog',
    description: 'The Blog tab.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.LANDING_PAGES,
    label: 'Landing pages',
    description:
      'The Landing pages tab: design and publish public campaign pages for an organization.',
    legacyGrants: ALL_ADMIN_TIERS,
    // Publishes to the whole internet, across organizations: a platform admin
    // limited to some organizations does not get it.
    platformOnly: true,
    // Not defaultEnabled: it is platform-only, so a default would vanish for a
    // restricted admin, and a page about suicide prevention should be switched
    // on for a person on purpose. 1986300000000 turns it on for SUPER_ADMIN and
    // SUPER_DUPER_ADMIN; a PLATFORM_ADMIN is granted it from the Ally admins tab.
  },
  {
    key: FeatureToggleKey.PRODUCT_UPDATES,
    label: 'Product Updates',
    description:
      'The Product Updates tab: correct or hide what the changelog automation published.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.PRODUCT_ROADMAP,
    label: 'Product Roadmap',
    description:
      'Roadmap access, with Builder and Product Roadmap — Manage (the admin page sets all three as one switch). Everyone with access has full access.',
    legacyGrants: ALL_ADMIN_TIERS,
    // Not on by default any more (one role, 2026-12-02): access is given per person, and migration
    // 1992600000000-RoadmapAccessOneRole kept it for everyone who had been given any of the three.
  },
  {
    key: FeatureToggleKey.PRODUCT_MANUAL,
    label: 'Product Manual',
    description:
      'The Product Manual under Roadmap: read the guide to the whole product, search it, and ask its chat. Also needs a Roadmap role.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.LEARNING_HUB,
    label: 'Ally Learning',
    description:
      'One place in the sidebar for courses, roleplays, the character and competency library, and learners. Each section inside still needs its own switch and permission. Off for everyone until switched on.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.HANDBOOK,
    label: 'Handbook',
    description:
      'The Handbook tab (Book → AI): add documents, update the public handbook and restore earlier versions. Off for everyone until switched on.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.ROLEPLAY_LAB,
    label: 'Roleplay Lab',
    description:
      'The Roleplay Lab tab: play roleplays written as code by voice, and watch their agents and a live skills report as you talk. Off for everyone until switched on.',
    legacyGrants: SUPER_ADMIN_TIER,
  },
  {
    key: FeatureToggleKey.USERS,
    label: 'Users',
    description:
      'The Users tab: organizations and their users. An admin with Admin User Management keeps the tab for its Ally admins list either way.',
    legacyGrants: ALL_ADMIN_TIERS,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.SIDEBAR_HOVER_EXPAND,
    label: 'Sidebar Hover Expand',
    description:
      'Default the admin sidebar to collapsed and expand it on hover.',
    legacyGrants: SUPER_ADMIN_TIER,
    defaultEnabled: true,
  },
  {
    key: FeatureToggleKey.STORYPOT,
    label: 'Storypot',
    description:
      'The Storypot staff page: switch Storypot on for an organisation, invite its first Owner, and manage credits, templates, safety rules and failed jobs.',
    legacyGrants: {
      superAdmin: false,
      superDuperAdmin: false,
      multiTenantAdmin: false,
    },
    // Reaches every organisation, so an admin limited to some organisations does not get it.
    platformOnly: true,
    // Not defaultEnabled: off for everyone until it is switched on for a person.
  },
];

export const FEATURE_TOGGLE_KEYS: FeatureToggleKey[] = FEATURE_TOGGLES.map(
  (definition) => definition.key,
);

export function isValidFeatureToggleKey(key: string): key is FeatureToggleKey {
  return FEATURE_TOGGLE_KEYS.includes(key as FeatureToggleKey);
}

/**
 * Whether a toggle is withheld from organization-restricted admins — see
 * FeatureToggleDefinition.platformOnly.
 */
export function isPlatformOnlyToggle(key: string): boolean {
  return FEATURE_TOGGLES.some(
    (definition) => definition.key === key && definition.platformOnly === true,
  );
}

/** Keys a platform admin holds while they have no row — see FeatureToggleDefinition.defaultEnabled. */
export const DEFAULT_ENABLED_FEATURE_TOGGLE_KEYS: FeatureToggleKey[] =
  FEATURE_TOGGLES.filter(
    (definition) => definition.defaultEnabled === true,
  ).map((definition) => definition.key);

/**
 * Whether a restricted admin keeps this toggle only for its org-scoped routes —
 * see FeatureToggleDefinition.orgScopedRoutesOnly.
 */
export function isOrgScopedRoutesOnlyToggle(key: string): boolean {
  return FEATURE_TOGGLES.some(
    (definition) =>
      definition.key === key && definition.orgScopedRoutesOnly === true,
  );
}
