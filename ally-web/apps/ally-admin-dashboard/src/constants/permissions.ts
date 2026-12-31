export enum Permissions {
  EDIT_SCENARIO = "edit:scenario",
  EDIT_USER = "edit:user",
  VIEW_USERS = "view:users",
  EDIT_LIVEKIT = "edit:livekit",
  EDIT_EVENT = "edit:session-events",
  DELETE_EVENT = "delete:session-events",
  VIEW_ADMIN_SCENARIO = "view:admin:scenario",
  EDIT_SCENARIO_VOICE = "edit:scenario-voice",
  EDIT_SCENARIO_LANGUAGE = "edit:admin:language",
  VIEW_CHARACTER_LIBRARY = "view:scenario-character",
  CREATE_CHARACTER_LIBRARY = "create:scenario-character",
  EDIT_CHARACTER_LIBRARY = "edit:scenario-character",
  DELETE_CHARACTER_LIBRARY = "delete:scenario-character",
  EDIT_PROMPT = "edit:admin:prompts",
  VIEW_PROMPT = "view:admin:prompts",
  // Auto-improve experiments on Skills Store. Granted to roles that can edit prompts.
  VIEW_SKILL_EXPERIMENT = "view:admin:skill-experiments",
  EDIT_SKILL_EXPERIMENT = "edit:admin:skill-experiments",
  VIEW_ADMIN_BADGE = "view:admin:badges",
  EDIT_GUARDRAIL = "edit:admin:guardrails",
  EDIT_MULTI_TENANT_ADMINS = "edit:multi-tenant-admins",
  // Granted only to SUPER_DUPER_ADMIN (never SUPER_ADMIN) — gates the
  // Super Duper Admins management page.
  VIEW_SUPER_DUPER_ADMINS = "view:super-duper-admins",
  EDIT_SUPER_DUPER_ADMINS = "edit:super-duper-admins",
  VIEW_I18N_TRANSLATIONS = "view:admin:i18n-translations",
  EDIT_I18N_TRANSLATIONS = "edit:admin:i18n-translations",
  VIEW_TOOLTIPS = "view:admin:tooltips",
  EDIT_TOOLTIPS = "edit:admin:tooltips",
  VIEW_BLOGS = "view:blogs",
  EDIT_BLOG = "edit:blog",
  DELETE_BLOG = "delete:blog",
  VIEW_LANDING_PAGES = "view:landing-pages",
  EDIT_LANDING_PAGE = "edit:landing-page",
  DELETE_LANDING_PAGE = "delete:landing-page",
  VIEW_AI_LAB = "view:admin:ai-lab",
  EDIT_AI_LAB = "edit:admin:ai-lab",
  // Product Roadmap. Three tiers because the board is a voting surface, not a CRUD screen:
  // VIEW = read, VOTE = participate (file/allocate/comment/own views), EDIT = manage.
  VIEW_PRODUCT_ROADMAP = "view:admin:product-roadmap",
  VOTE_PRODUCT_ROADMAP = "vote:admin:product-roadmap",
  EDIT_PRODUCT_ROADMAP = "edit:admin:product-roadmap",
  DELETE_AI_LAB = "delete:admin:ai-lab",
  // Builder. Two tiers, not three: VIEW is read-only (catching up on a build),
  // EDIT covers the interview, PRD edits and starting or stopping a build.
  // No delete — a session is cancelled, never removed, because its PRs outlive it.
  VIEW_BUILDER = "view:admin:builder",
  EDIT_BUILDER = "edit:admin:builder",
  // Context Library. VIEW browses and searches; EDIT adds documents and entries, edits,
  // archives and changes which use case reads which collection (Settings).
  VIEW_CONTEXT_LIBRARY = "view:admin:context-library",
  EDIT_CONTEXT_LIBRARY = "edit:admin:context-library",
  // Course Copilot. Gated on toggle AND EDIT everywhere (one gate — a view-only session list has
  // nothing to show without the chat), but both grants exist so the backend can tier them later.
  VIEW_COURSE_COPILOT = "view:admin:course-copilot",
  EDIT_COURSE_COPILOT = "edit:admin:course-copilot",
  // AI Chatbots: onboarding (/assistants/new) needs the edit grant, as ally-be checks it.
  EDIT_WHATSAPP_BOT = "edit:whatsapp-bot",
  // Ally guide (Ally Console + org Ally tab). Transcripts need their own
  // permission AND the per-person ally_guide_transcripts toggle.
  VIEW_ALLY_GUIDE = "view:admin:ally-guide",
  EDIT_ALLY_GUIDE = "edit:admin:ally-guide",
  REVIEW_ALLY_GUIDE_TRANSCRIPTS = "review:admin:ally-guide-transcripts",
  // Debrief expert review: the Debrief Console's Expert review tab (with the Analytics toggle).
  REVIEW_DEBRIEFS = "review:admin:debriefs",
  // Debriefs console roles (CONSOLE_API.md "Roles"): the platform tier is the Ally team, and the
  // owner holds the debrief settings. Read through pages/Debriefs/debriefAccess.ts only.
  SYSTEM_ACCESS = "system:access",
  MANAGE_DEBRIEF_SETTINGS = "manage:admin:debrief-settings",
  // Assistants stage 9: the safety-pack curator (Ally admin -> Safety packs).
  MANAGE_SAFETY_PACKS = "manage:safety-packs",
  // Per-user preferences (e.g. the saved admin sidebar order). Held by every
  // platform-tier group — PLATFORM_ADMIN inherited both from SUPER_DUPER_ADMIN
  // in the role-collapse migration — but NOT by a plain tenant ADMIN or a
  // MULTI_TENANT_ADMIN, which is why the preferences calls in useUser's
  // checkAuth are treated as non-fatal. Gate personalisation UI on this rather
  // than on a role-tier name: permissions union across a user's groups, so a
  // dual-role account is judged on what it can actually do.
  VIEW_USER_PREFERENCES = "view:user:preferences",
  EDIT_USER_PREFERENCES = "edit:user:preferences",
  // Guards all three custom-field-definition writes (create / update / delete)
  // on ally-be's CustomFieldsController. Held by the platform tiers *and* by a
  // tenant-scoped ADMIN, who gets it for the helpline-side
  // OrgCustomFieldDefinitionsSection — an ADMIN cannot reach the admin console's
  // Organization Detail route (no view:users / edit:user), so gating this
  // console's controls on it does not widen them.
  MANAGE_CUSTOM_FIELD_DEFINITIONS = "manage:custom-field:definitions",
  // Track 2.0 ("Courses") admin surface, incl. the Component Library — mirrors
  // ally-be's PERMISSIONS.VIEW_ADMIN_TRACK(S)/EDIT_ADMIN_TRACK/DELETE_ADMIN_TRACK
  // (authorization/constants/permissions.constants.ts). Not yet mirrored here
  // before this feature; CreateTrack's own routes still gate on EDIT_EVENT.
  VIEW_ADMIN_TRACK = "view:admin:track",
  // Knowledge corpora (WhatsApp Q&A reference material and the character library). Granted to
  // SDA only on the backend, not shared with SUPER_ADMIN — the same treatment as AWS logs,
  // because unreviewed reference material reaches every answer that touches it.
  VIEW_KNOWLEDGE_BASE = "view:knowledge-base",
  EDIT_KNOWLEDGE_BASE = "edit:knowledge-base",
  UPLOAD_KNOWLEDGE_BASE = "upload:knowledge-base",
  EDIT_ADMIN_TRACK = "edit:admin:track",
  DELETE_ADMIN_TRACK = "delete:admin:track",
}

export const SIDEBAR_ITEMS = {
  SIMULATION_STUDIO: "simulation-studio",
  EVENTS: "events",
  CHARACTER_LIBRARY: "character-library",
  USERS: "users",
  SCENARIO_VOICES: "scenario-voices",
  STT_CONFIGS: "stt-configs",
  LLM_CONFIGS: "llm-configs",
  LLM_MODEL_CATALOG: "llm-model-catalog",
  BILLING_MODELS: "billing-models",
  BILLING_COSTS: "billing-costs",
  BILLING_CREDITS: "billing-credits",
  SAFETY_PACKS: "safety-packs",
  AI_TASKS: "ai-tasks",
  SCENARIO_LANGUAGES: "scenario-languages",
  PROMPTS: "prompts",
  USER_BADGES: "user-badges",
  MANAGE_GUARDRAILS: "manage-guardrails",
  TRANSLATIONS: "translations",
  TOOLTIPS: "tooltips",
  ANALYTICS: "analytics",
  CONVERSATION_DRIFT: "conversation-drift",
  DEBRIEFS: "debriefs",
  AGENT_TEST_CASES: "agent-test-cases",
  /** Roadmap v2, shown only to someone whose Roadmap role (GET /v1/roadmap/me/role) is not none. */
  ROADMAP_V2: "roadmap-v2",
  /** User Interviews, its own entry (D14), out of the old board. */
  USER_INTERVIEWS: "user-interviews",
  COMPETENCIES: "competencies",
  ROLEPLAY_SESSION_LOGS: "roleplay-session-logs",
  BLOG: "blog",
  LANDING_PAGES: "landing-pages",
  PRODUCT_UPDATES: "product-updates",
  AI_LAB: "ai-lab",
  SETTINGS: "settings",
  LOGS: "logs",
  MOBILE_RELEASES: "mobile-releases",
  WHATSAPP_BOT: "whatsapp-bot",
  /** Staff only (system:access): what every chatbot inherits. */
  ASSISTANT_DEFAULTS: "assistant-defaults",
  ASSISTANTS_ADMIN: "assistants-admin",
  /** Ally Storypot's staff page. Staff only, behind the Storypot toggle. */
  STORYPOT_ADMIN: "storypot-admin",
  BUG_HUNTER: "bug-hunter",
  PM_AGENT: "pm-agent",
  BUG_HUNTER_V2: "bug-hunter-v2",
  BUILDER: "builder",
  CONTEXT_LIBRARY: "context-library",
  CRM_CONTACTS: "crm-contacts",
  /** To-do (`staff_todo` toggle): the team's shared task list. */
  STAFF_TODO: "staff-todo",
  COURSE_COPILOT: "course-copilot",
  ALLY_GUIDE: "ally-guide",
  COMPONENT_LIBRARY: "component-library",
  /** The Handbook (`handbook` toggle): staff add documents and manage the public handbook. */
  HANDBOOK: "handbook",
  /** Roleplay Lab (`roleplay_lab` toggle): play code-authored roleplays and watch their agents. */
  ROLEPLAY_LAB: "roleplay-lab",
  /** Course Lab (`roleplay_lab` toggle): courses written as files, with their checks. */
  COURSE_LAB: "course-lab",
  /** Learning (`learning_hub` toggle): courses, roleplays, the library and learners in one place. */
  LEARNING: "learning",
  /** The Product Hub (`product_hub` toggle, owner-only while Dark): ideas, Needs you, Roadmap, Settings. */
  PRODUCT_HUB: "product-hub",
};

/**
 * Canonicalize an email for allowlist matching: lower-case, trim, and drop any
 * `+tag` sub-address, so gopikrishnan.sasikumar+admin@… matches the single
 * gopikrishnan.sasikumar@… allowlist entry. Mirrors the backend's
 * normalizeEmailForAllowlist (ally-be roleplay-v2-access.util) so both gates
 * agree on who is allowlisted.
 */
export const normalizeEmailForAllowlist = (raw?: string | null): string => {
  const email = (raw ?? "").trim().toLowerCase();
  const at = email.indexOf("@");
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at); // includes '@'
  const plus = local.indexOf("+");
  const baseLocal = plus === -1 ? local : local.slice(0, plus);
  return `${baseLocal}${domain}`;
};
