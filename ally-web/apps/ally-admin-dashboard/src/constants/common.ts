import { displayCode } from "./ideaCode";

export const HttpMethod = {
  GET: "GET",
  POST: "POST",
  PUT: "PUT",
  DELETE: "DELETE",
  PATCH: "PATCH",
};

export const DASHBOARD_TABS = {
  ORG_ANALYTICS: "ORG_ANALYTICS",
  CALL_LOG_ANALYTICS: "CALL_LOG_ANALYTICS",
  SIMULATION_ANALYTICS: "SIMULATION_ANALYTICS",
};

export const ApiEndpoints = {
  AUTH: {
    SIGNUP: "/v1/auth/signup",
    LOGIN: "/v1/auth/login",
    GOOGLE_SIGN_IN: "/v1/auth/google",
    GET_USER: "/v1/users/me",
    GENERATE_OTP: "/v2/auth/generate-otp",
    VERIFY_OTP: "/v2/auth/verify-otp",
    MAGIC_LINK_VERIFY: "/v1/auth/magic-link/verify",
    ACCOUNT_REQUESTS: "/v1/account-requests",
    REFRESH: "/v1/auth/refresh",
    PROFILE_IMAGE_URL: "/v1/users/profile-image-url",
    PROFILE_IMAGE: "/v1/users/profile-image",
    GET_USER_IMPERSONATED_TOKENS: "/v1/auth/impersonate",
    GET_USER_PREFERENCES: "/v1/users/me/preferences",
    UPDATE_USER_PREFERENCES: "/v1/users/preferences",
    GET_MY_FEATURE_TOGGLES: "/v1/users/me/feature-toggles",
  },
  AI: {
    GET_PREVIEW_VOICE: (voiceId: string) => `/v1/voice-preview/generate/${voiceId}`,
  },
  SIMULATION_STUDIO: {
    GET_SIMULATIONS: "/v1/learn/admin-scenarios",
    GET_ADMIN_SIMULATION_BY_ID: (id: string) => `/v1/learn/admin-scenarios/${id}`,
    CREATE_SIMULATION: "/v1/learn/scenarios",
    UPDATE_SIMULATION_BY_ID: (id: string | number) => `/v1/learn/scenarios/${id}`,
    SIMULATION_BY_ID: (id: string | number) => `/v1/learn/admin-scenarios/${id}`,
    START_SIMULATION: "/v1/learn/scenario-session-start",
    START_V2V_TEST: "/v1/learn/v2v-test-session-start",
    END_SIMULATION: (sessionId: string) => `/v1/learn/scenario-session/${sessionId}/end`,
    SCENARIO_VOICES: "/v1/learn/scenario-voices",
    CREATE_SCENARIO_VOICE: "/v1/learn/scenario-voices",
    SYNC_ELEVENLABS_VOICE: (id: string) => `/v1/learn/scenario-voices/${id}/sync-elevenlabs`,
    LOOKUP_ELEVENLABS_VOICE: "/v1/learn/scenario-voices/elevenlabs-lookup",
    BULK_SYNC_ELEVENLABS_VOICES: "/v1/learn/scenario-voices/sync-elevenlabs/bulk",
    TTS_CATALOG: "/v1/learn/scenario-voices/tts-catalog",
    VIDEO_ACTOR_PROVIDERS: "/v1/learn/scenarios/video-actor-providers",
    VIDEO_ACTOR_FACES: "/v1/learn/scenarios/video-actor-faces",
    VIDEO_ACTOR_FACE_COVER: "/v1/learn/scenarios/video-actor-face-cover",
    UPDATE_SCENARIO_VOICE: (id: string | number) => `/v1/learn/scenario-voices/${id}`,
    SCENARIO_VOICE_LANGUAGES: "/v1/learn/scenario-voice-languages",
    STT_CONFIGS: "/v1/learn/stt-configs",
    UPDATE_STT_CONFIG: (id: string) => `/v1/learn/stt-configs/${id}`,
    LLM_CONFIGS: "/v1/learn/llm-configs",
    PREVIEW_LLM_CONFIG: (id: string) => `/v1/llm-preview/generate/${id}`,
    LLM_MODEL_CATALOG: "/v1/llm/catalog",
    // The AI task registry: every platform action that calls a model, and which
    // model serves it. Read-only — ally-be derives it from code.
    AI_TASKS: "/v1/llm/tasks",
    LLM_MODEL_CATALOG_BY_ID: (id: string) => `/v1/llm/catalog/${id}`,
    /** 12-17: whether OpenRouter lists a model id (name and prices). */
    LLM_MODEL_CATALOG_OPENROUTER_CHECK: "/v1/llm/catalog/openrouter-check",
    PREVIEW_LLM_MODEL: (id: string) => `/v1/llm-preview/model/${id}`,
    PREVIEW_PROMPT: "/v1/llm-preview/prompt",
    UPDATE_LLM_CONFIG: (id: string) => `/v1/learn/llm-configs/${id}`,
    SCENARIO_LANGUAGES: "/v1/learn/scenario-languages",
    GET_LANGUAGES: "/v1/language",
    CREATE_LANGUAGE: "/v1/language",
    UPDATE_LANGUAGE: (id: string | number) => `/v1/language/${id}`,
    GET_LANGUAGE_GLOSSARY: (id: string | number) => `/v1/language/${id}/glossary`,
    UPSERT_GLOSSARY_SECTION: (id: string | number, sectionCode: string) =>
      `/v1/language/${id}/glossary/${sectionCode}`,
    PUBLISH_GLOSSARY_SECTION: (id: string | number, sectionCode: string) =>
      `/v1/language/${id}/glossary/${sectionCode}/publish`,
    ARCHIVE_GLOSSARY_SECTION: (id: string | number, sectionCode: string) =>
      `/v1/language/${id}/glossary/${sectionCode}/archive`,
    GENERATE_LANGUAGE_GLOSSARY: (id: string | number) => `/v1/language/${id}/glossary/generate`,
    ACCEPT_GLOSSARY_PROPOSAL: (id: string | number, sectionCode: string, entryId: string) =>
      `/v1/language/${id}/glossary/${sectionCode}/proposals/${entryId}/accept`,
    REJECT_GLOSSARY_PROPOSAL: (id: string | number, sectionCode: string, entryId: string) =>
      `/v1/language/${id}/glossary/${sectionCode}/proposals/${entryId}/reject`,
    GET_VARIETY_PROFILES: (id: string | number) => `/v1/language/${id}/variety-profiles`,
    CONSOLIDATE_LANGUAGE_GLOSSARY: (id: string | number) =>
      `/v1/language/${id}/glossary/consolidate`,
    BACKFILL_LANGUAGE_GLOSSARIES: "/v1/language/glossary/backfill",
    GET_GLOSSARY_ADHERENCE_OVERVIEW: "/v1/language/glossary/adherence/overview",
    GET_GLOSSARY_ADHERENCE: (id: string | number) => `/v1/language/${id}/glossary/adherence`,
    BACKFILL_GLOSSARY_ADHERENCE: (id: string | number) =>
      `/v1/language/${id}/glossary/adherence/backfill`,
    SESSION_EVENTS: "/v1/session-events",
    GET_SESSION_EVENT_BY_ID: (eventId: string) => `/v1/session-events/events/${eventId}`,
    UPDATE_SESSION_EVENT: (eventId: string) => `/v1/session-events/events/${eventId}`,
    DELETE_SESSION_EVENTS: "/v1/session-events/events",
    GENERATE_EVENT_BUILDER_FIELD: "/v1/session-events/generate-field",
    GET_COVER_IMAGE_URL: "/v1/learn/scenarios/cover-image-url",
    DELETE_COVER_IMAGE: "/v1/learn/cover-image",
    GET_COVER_VIDEO_URL: "/v1/learn/scenarios/cover-video-url",
    DELETE_COVER_VIDEO: "/v1/learn/cover-video",
    MAP_SCENARIO_EVENTS: "/v1/learn/scenarios/map-events",
    GET_MAPPED_SCENARIO_EVENTS: (id: number | string) => `/v1/learn/scenarios/${id}/events`,
    SCENARIO_EVENTS: "/v1/learn/scenarios/events",
    SCENARIO_PREVIEW: "/v1/learn/scenarios/preview",
    DISPATCH_PREVIEW_AGENT: "/v1/learn/scenarios/preview/dispatch-agent",
    PREVIEW_MONOLOGUES: (scenarioId: number) =>
      `/v1/learn/scenarios/${scenarioId}/preview-monologues`,
    PREVIEW_MONOLOGUE_RUN: (runId: string) => `/v1/learn/preview-monologues/${runId}`,
    END_SCENARIO_PREVIEW: (sessionId: number | string) =>
      `/v1/learn/scenarios/preview/${sessionId}/end`,
    SIMULATION_TENANT_VISIBILITY: (tenantId: string) => `v1/learn/scenario/tenant/${tenantId}`,
    CASE_TENANT_VISIBILITY: (tenantId: string) => `v1/learn/admin/cases/tenant/${tenantId}`,
    SCENARIO_PATHS: "v1/learn/admin/scenario-paths",
    SCENARIO_PATH_BY_ID: (id: string | number) => `/v1/learn/admin/scenario-paths/${id}`,
    DUPLICATE_SCENARIO_PATH: (id: string | number) =>
      `/v1/learn/admin/scenario-paths/${id}/duplicate`,
    DUPLICATE_SIMULATION: (id: string | number) => `/v1/learn/scenarios/${id}/duplicate`,
    PATH_TENANT_VISIBILITY: (tenantId: string | number) =>
      `v1/learn/admin/scenario-paths/tenant/${tenantId}`,
    TRIGGER_WARNINGS: "/v1/learn/trigger-warnings",
    POST_LOGO_URL: "v1/tenants/logo-url",
    DELETE_LOGO: "v1/tenants/logo",
    DYNAMIC_BRANCHING_INSTRUCTIONS: "/v1/learn/branching-instruction-dynamic-shortcuts",
    SESSION_EVENT_TAGS: "/v1/session-events/tags",
    SCENARIO_CASES: "/v1/learn/admin/cases",
    SCENARIO_CASE_BY_ID: (id: string | number) => `/v1/learn/admin/cases/${id}`,
    DUPLICATE_SCENARIO_CASE: (id: string | number) => `/v1/learn/admin/cases/${id}/duplicate`,
    UPDATE_SIMULATION_CASE_BY_ID: (id: string | number) => `/v1/learn/admin/cases/${id}`,
    GET_PROMPTS: "/v1/prompts",
    GET_PROMPTS_BY_TYPE: (promptType: string) => `/v1/prompts/by-type/${promptType}`,
    UPDATE_PROMPT: (id: string | number) => `/v1/prompts/${id}`,
    DUPLICATE_PROMPT: (id: string | number) => `/v1/prompts/${id}/duplicate`,
    REVERT_PROMPT: (id: string | number) => `/v1/prompts/${id}/revert`,
    PROMPT_VERSIONS: (id: string | number) => `/v1/prompts/${id}/versions`,
    PROMOTE_PROMPT_VERSION: (id: string | number, version: number) =>
      `/v1/prompts/${id}/versions/${version}/promote`,
    TRANSLATE_PROMPT_VERSION: (id: string | number, version: number) =>
      `/v1/prompts/${id}/versions/${version}/translations`,
    PROMPT_VERSION: (id: string | number, version: number) =>
      `/v1/prompts/${id}/versions/${version}`,
    SKILLS_STORE_KEYS: "/v1/skills-store/keys",
    SKILLS_STORE_KEY: (id: string) => `/v1/skills-store/keys/${id}`,
    GET_PROMPT_USAGE: (id: string | number) => `/v1/prompts/${id}/usage`,
    GET_PROMPT_TRANSLATIONS: (id: string | number) => `/v1/prompts/${id}/translations`,
    RETRANSLATE_PROMPT: (id: string | number) => `/v1/prompts/${id}/translations`,
    RETRANSLATE_PROMPT_LANGUAGE: (id: string | number, languageId: string | number) =>
      `/v1/prompts/${id}/translations/${languageId}`,
    SET_TRANSLATION_RUNTIME_MODEL: (id: string | number, languageId: string | number) =>
      `/v1/prompts/${id}/translations/${languageId}/runtime-model`,
    GET_LLM_MODELS: "/v1/llm/models",
    GET_REPORT_BY_ID: (reportId: string) => `/v1/learn/scenarios/reports/${reportId}`,
    GET_REPORTS: (scenarioId: string) => `/v1/learn/scenarios/${scenarioId}/reports`,
    GENERATE_REPORT: (scenarioId: string) => `/v1/learn/scenarios/${scenarioId}/reports`,
    ROLEPLAY_TEST: (scenarioId: string | number) =>
      `/v1/learn/scenarios/${scenarioId}/roleplay-test`,
    SCENARIO_VERSIONS: (scenarioId: string | number) =>
      `/v1/learn/scenarios/${scenarioId}/versions`,
    SCENARIO_VERSION_BY_ID: (scenarioId: string | number, versionId: string) =>
      `/v1/learn/scenarios/${scenarioId}/versions/${versionId}`,
    PUBLISH_SCENARIO_VERSION: (scenarioId: string | number, versionId: string) =>
      `/v1/learn/scenarios/${scenarioId}/versions/${versionId}/publish`,
    CANCEL_REPORT_GENERATION: (reportId: string) =>
      `/v1/learn/scenarios/reports/${reportId}/cancel`,
    GET_REPORT_TRANSCRIPT: (reportId: string) =>
      `/v1/learn/scenarios/reports/${reportId}/transcripts`,
    SCENARIO_COVER_IMAGE_LIBRARY: "/v1/scenario-cover-image-library",
    // AI cover generation runs as a job: start, then poll until it settles.
    COVER_IMAGE_JOBS: "/v1/scenario-cover-image-library/generate-jobs",
    COVER_IMAGE_JOB: (jobId: string) => `/v1/scenario-cover-image-library/generate-jobs/${jobId}`,
    COMFORT_AUDIO_LIBRARY: "/v1/comfort-audio",
    COMFORT_AUDIO_UPLOAD_URL: "/v1/comfort-audio/upload-url",
    COMFORT_AUDIO_BY_ID: (id: string) => `/v1/comfort-audio/${id}`,
    CONVERSATIONAL_GUARDRAILS: "/v1/learn/conversational-guardrails",
    HELPER_TAGS: "/v1/learn/scenario-behaviors",
    FILLER_TAGS: "/v1/learn/filler-tags",
    GET_AUTOFILL_MODELS: "/v1/learn/models",
    ENHANCE_FIELD: "/v1/learn/scenarios/enhance-field",
    MAP_SCENARIO_MEMORIES: "/v1/learn/scenarios/memories/map",
    GENERATE_AGENT_BUILDER_FIELD: "/v1/learn/agent-builder/generate-field",
    AGENT_BUILDER_ROLEPLAY_DESIGN: "/v1/learn/agent-builder/roleplay-design",
    AGENT_BUILDER_CHARACTER_SUGGESTIONS: "/v1/learn/agent-builder/character-suggestions",
    AGENT_BUILDER_REVISE_PLAN: "/v1/learn/agent-builder/revise-plan",
    AGENT_BUILDER_TRANSLATE: "/v1/learn/agent-builder/translate",
    AGENT_BUILDER_REVIEW: "/v1/learn/agent-builder/review",
    ROLEPLAY_INTERVIEW_SESSIONS: "/v1/learn/roleplay-interview/sessions",
    ROLEPLAY_INTERVIEW_SESSION: (id: string) => `/v1/learn/roleplay-interview/sessions/${id}`,
    ROLEPLAY_INTERVIEW_STREAM: (id: string) =>
      `/v1/learn/roleplay-interview/sessions/${id}/messages/stream`,
    ROLEPLAY_INTERVIEW_APPROVE: (id: string) =>
      `/v1/learn/roleplay-interview/sessions/${id}/approve`,
    ROLEPLAY_INTERVIEW_PLAN_STATES: (id: string) =>
      `/v1/learn/roleplay-interview/sessions/${id}/plan/states`,
    ROLEPLAY_INTERVIEW_ABANDON: (id: string) =>
      `/v1/learn/roleplay-interview/sessions/${id}/abandon`,
    ROLEPLAY_INTERVIEW_STAGES: (id: string) => `/v1/learn/roleplay-interview/sessions/${id}/stages`,
    ROLEPLAY_INTERVIEW_CHARACTER: (id: string) =>
      `/v1/learn/roleplay-interview/sessions/${id}/character`,
    COMPETENCIES: "/v1/learn/competencies",
    COMPETENCY_BY_ID: (id: string) => `/v1/learn/competencies/${id}`,
    COMPETENCY_BEHAVIOURS: (id: string) => `/v1/learn/competencies/${id}/behaviours`,
    COMPETENCY_CLUSTERS: "/v1/learn/competency-clusters",
    COMPETENCY_CLUSTER_BY_ID: (id: string) => `/v1/learn/competency-clusters/${id}`,
    AGENT_TEST_CASES: "/v1/learn/agent-test-cases",
    AGENT_TEST_CASE_BY_ID: (id: string) => `/v1/learn/agent-test-cases/${id}`,
  },

  // Track 2.0 ("Courses") — multi-component learning tracks
  TRACKS: {
    LIST: "/v1/learn/admin/tracks",
    BY_ID: (id: string) => `/v1/learn/admin/tracks/${id}`,
    STRUCTURE: (id: string) => `/v1/learn/admin/tracks/${id}/structure`,
    // Raise a live quiz's or annotation's attempt limit; the structure PUT is locked once learners enrol.
    ATTEMPT_LIMIT: (itemId: string) => `/v1/learn/admin/tracks/items/${itemId}/attempt-limit`,
    // Do a pre and a post roleplay score the same behaviours? (pre/post assessment builder)
    ASSESSMENT_PAIR_COMPAT: (preScenarioId: number, postScenarioId: number) =>
      `/v1/tenant-analytics/assessment-pair-compat/${preScenarioId}/${postScenarioId}`,
    // The trainer's notes for Ally and per-item tension.
    GUIDE_NOTES: (id: string) => `/v1/learn/admin/tracks/${id}/guide-notes`,
    DUPLICATE: (id: string) => `/v1/learn/admin/tracks/${id}/duplicate`,
    // OPP-0818: the caller's own learner-side run-through of an unpublished course.
    PREVIEW: (id: string) => `/v1/learn/admin/tracks/${id}/preview`,
    TENANT_VISIBILITY: (tenantId: string) => `/v1/learn/admin/tracks/tenant/${tenantId}`,
    MEDIA_UPLOAD_URL: "/v1/learn/admin/tracks/media/upload-url",
    MEDIA: "/v1/learn/admin/tracks/media",
    GENERATE_COVER_IMAGE: "/v1/learn/admin/tracks/cover-image/generate",
    COVER_IMAGE_JOB: (jobId: string) => `/v1/learn/admin/tracks/cover-image/generate/${jobId}`,
    // Per-language course translation.
    TRANSLATIONS: (id: string) => `/v1/learn/admin/tracks/${id}/translations`,
    TRANSLATE: (id: string) => `/v1/learn/admin/tracks/${id}/translations/translate`,
    TRANSLATION: (id: string, languageId: number) =>
      `/v1/learn/admin/tracks/${id}/translations/${languageId}`,
    TRANSLATION_FIELDS: (id: string, languageId: number) =>
      `/v1/learn/admin/tracks/${id}/translations/${languageId}/fields`,
    TRANSLATION_REVIEW: (id: string, languageId: number) =>
      `/v1/learn/admin/tracks/${id}/translations/${languageId}/review`,
    TRANSLATION_MEDIA: (id: string, languageId: number) =>
      `/v1/learn/admin/tracks/${id}/translations/${languageId}/media`,
    TRANSLATION_PUBLISH: (id: string, languageId: number) =>
      `/v1/learn/admin/tracks/${id}/translations/${languageId}/publish`,
    TRANSLATION_UNPUBLISH: (id: string, languageId: number) =>
      `/v1/learn/admin/tracks/${id}/translations/${languageId}/unpublish`,
  },

  // Image Studio — AI images for every authoring slot (ally-be docs/image-studio.md).
  IMAGE_STUDIO: {
    CONFIG: "/v1/image-studio/config",
    STYLES: "/v1/image-studio/styles",
    SLOTS: "/v1/image-studio/slots",
    DESCRIBE: "/v1/image-studio/describe",
    JOBS: "/v1/image-studio/jobs",
    JOBS_BATCH: "/v1/image-studio/jobs/batch",
    ESTIMATE: "/v1/image-studio/estimate",
    HISTORY: "/v1/image-studio/history",
    ACCEPT: (imageId: string) => `/v1/image-studio/images/${imageId}/accept`,
    CAST_SHEETS: "/v1/image-studio/cast-sheets",
  },

  // Component Library — global, cross-tenant Track/Course item templates.
  COMPONENT_TEMPLATES: {
    LIST: "/v1/learn/admin/component-templates",
    GET_BY_ID: (id: string) => `/v1/learn/admin/component-templates/${id}`,
    CREATE: "/v1/learn/admin/component-templates",
    UPDATE: (id: string) => `/v1/learn/admin/component-templates/${id}`,
    DELETE_BULK: "/v1/learn/admin/component-templates",
    DELETE_ONE: (id: string) => `/v1/learn/admin/component-templates/${id}`,
  },

  // Course discussions — per-item, per-organisation threads on Track 2.0
  // items. Moderators (edit:admin:track) pass `tenantId` to read/lock any
  // organisation's thread.
  COURSE_DISCUSSION: {
    GET: (itemId: string) => `/v1/learn/track-items/${itemId}/discussion`,
    TENANTS: (itemId: string) => `/v1/learn/track-items/${itemId}/discussion/tenants`,
    LOCK_DISCUSSION: (itemId: string) => `/v1/learn/track-items/${itemId}/discussion/lock`,
    POST: (postId: string) => `/v1/learn/discussion/posts/${postId}`,
    LOCK_POST: (postId: string) => `/v1/learn/discussion/posts/${postId}/lock`,
  },

  CHARACTERS: {
    GET_CHARACTERS: "/v1/scenario-characters",
    CREATE_CHARACTER: "/v1/scenario-characters",
    GET_CHARACTER_BY_ID: (id: string) => `/v1/scenario-characters/${id}`,
    UPDATE_CHARACTER: (id: string) => `/v1/scenario-characters/${id}`,
    DELETE_CHARACTER: "/v1/scenario-characters",
    // Interview agent (SSE chat that builds a character draft).
    INTERVIEW_SESSIONS: "/v1/scenario-characters/interview/sessions",
    INTERVIEW_SESSION: (sessionId: string) =>
      `/v1/scenario-characters/interview/sessions/${sessionId}`,
    INTERVIEW_SESSION_STREAM: (sessionId: string) =>
      `/v1/scenario-characters/interview/sessions/${sessionId}/messages/stream`,
    INTERVIEW_SESSION_ABANDON: (sessionId: string) =>
      `/v1/scenario-characters/interview/sessions/${sessionId}/abandon`,
  },

  USER_MANAGEMENT: {
    USERS: "/v1/users",
    TENANT: "/v1/tenant",
    TENANTS: "/v1/tenants",
    TENANTS_BY_ID: (id: string) => `/v1/tenants/${id}`,
    TENANT_BRANDING: (id: string) => `/v1/tenants/${id}/branding`,
    TENANT_BRANDING_FAVICON_URL: (id: string) => `/v1/tenants/${id}/branding/favicon-url`,
    ADD_USER: "/v1/users",
    BULK_ADD_USERS: "/v1/users/bulk",
    SIMULATION_CREDITS: "/v1/simulation-credits",
    SUMMARY_SECTIONS: `/v1/settings/summary-sections`,
    SUMMARY_FIELDS: `/v1/settings/summary-fields`,
    DASHBOARD_SETTINGS_ALL: `/v1/analytics/dashboard/all`,
    CUSTOM_FIELD_TYPES: `/v1/settings/custom-field-types`,
    CUSTOM_FIELDS_ENABLED: `/v1/settings/custom-fields-enabled`,
    CHARACTER_LIBRARY_ENABLED: `/v1/settings/character-library-enabled`,
    PROGRESS_DASHBOARD_ENABLED: `/v1/settings/progress-dashboard-enabled`,
    TEXT_CHAT_ROLEPLAY_ENABLED: `/v1/settings/text-chat-roleplay-enabled`,
    SCRIBE_NOTE_CREATION_ENABLED: `/v1/settings/scribe-note-creation-enabled`,
    SCRIBE_VOICE_NOTE_ENABLED: `/v1/settings/scribe-voice-note-enabled`,
    CUSTOM_FIELD_DEFINITIONS: `/v1/custom-fields/definitions`,
    CUSTOM_FIELD_DEFINITION_BY_ID: (id: string) => `/v1/custom-fields/definitions/${id}`,
    USER_ADMIN_TENANTS: (userId: number) => `/v1/users/${userId}/admin-tenants`,
    ADMIN_TENANTS: "/v1/users/admin-tenants",
    // One PLATFORM_ADMIN's full toggle state; same URL for the GET (list) and
    // the PATCH (batch upsert).
    USER_FEATURE_TOGGLES: (userId: number) => `/v1/users/${userId}/feature-toggles`,
  },
  PLATFORM_ADMINS: {
    LIST: "/v1/platform-admins",
    ELIGIBLE: "/v1/platform-admins/eligible",
    ASSIGN: "/v1/platform-admins",
    REMOVE: (userId: number) => `/v1/platform-admins/${userId}`,
  },
  // User Management › Debrief access: the Clinical advisor and Debrief owner roles (gated by
  // admin_user_management, like Ally admins).
  CLINICAL_ADVISORS: {
    LIST: "/v1/clinical-advisors",
    SEARCH: "/v1/clinical-advisors/search",
    ADD: (userId: number) => `/v1/clinical-advisors/${userId}`,
    REMOVE: (userId: number) => `/v1/clinical-advisors/${userId}`,
    // The Debrief owner role, on the same page and gate.
    OWNER: (userId: number) => `/v1/clinical-advisors/${userId}/owner`,
  },
  SUPER_DUPER_ADMINS: {
    LIST: "/v1/super-duper-admins",
    ELIGIBLE: "/v1/super-duper-admins/eligible",
    PROMOTE: "/v1/super-duper-admins",
    DEMOTE: (userId: number) => `/v1/super-duper-admins/${userId}`,
    // Super-admin management (same SDA-only surface): list/add/remove
    // SUPER_ADMINs and list candidates eligible to become one.
    SUPER_ADMINS_LIST: "/v1/super-duper-admins/super-admins",
    SUPER_ADMINS_ELIGIBLE: "/v1/super-duper-admins/super-admins/eligible",
    SUPER_ADMINS_PROMOTE: "/v1/super-duper-admins/super-admins",
    SUPER_ADMINS_REMOVE: (userId: number) => `/v1/super-duper-admins/super-admins/${userId}`,
  },
  USER_BADGES: {
    GET_BADGES: "/v1/badges",
    UPLOAD_BADGE_ICON: "/v1/badges/badge-image-url",
    DELETE_BADGE_ICON: `/v1/badges/badge-image`,
    CREATE_BADGE: "/v1/badges",
    UPDATE_BADGE: (id: string) => `/v1/badges/${id}`,
    DELETE_BADGE: (id: string) => `/v1/badges/${id}`,
    BATCH_DELETE_BADGES: "/v1/badges/batch",
    BADGES_TENANT_VISIBILITY: (tenantId: string) => `/v1/badges/tenants/${tenantId}`,
    ADD_BADGES_TO_TENANT: "/v1/badges/tenants",
    REMOVE_BADGES_FROM_TENANT: "/v1/badges/tenants",
  },
  I18N: {
    STATUS: "/v1/i18n/status",
    TRANSLATIONS: "/v1/i18n/translations",
    DIFF: "/v1/i18n/diff",
    PUBLISH: "/v1/i18n/publish",
    ROLLBACK: "/v1/i18n/rollback",
    AUDIT_LOG: "/v1/i18n/audit-log",
  },
  TOOLTIPS: {
    GET_TOOLTIPS: "/v1/tooltips",
    GET_ACTIVE_TOOLTIPS: "/v1/tooltips/active",
    CREATE_TOOLTIP: "/v1/tooltips",
    UPDATE_TOOLTIP: (id: string) => `/v1/tooltips/${id}`,
  },
  BLOG: {
    GET_BLOGS: "/v1/blog",
    GET_BLOG: (id: string) => `/v1/blog/${id}`,
    CREATE_BLOG: "/v1/blog",
    UPDATE_BLOG: (id: string) => `/v1/blog/${id}`,
    DELETE_BLOG: (id: string) => `/v1/blog/${id}`,
    PUBLISH_BLOG: (id: string) => `/v1/blog/${id}/publish`,
    UNPUBLISH_BLOG: (id: string) => `/v1/blog/${id}/unpublish`,
    UPLOAD_IMAGE_URL: "/v1/blog/upload-url",
  },
  // Review links for draft posts, and the suggestions people leave through them.
  BLOG_REVIEW: {
    POST: (id: string) => `/v1/blog-review/posts/${encodeURIComponent(id)}`,
    LINK: (id: string) => `/v1/blog-review/posts/${encodeURIComponent(id)}/link`,
    SUGGESTION: (id: string, suggestionId: string) =>
      `/v1/blog-review/posts/${encodeURIComponent(id)}/suggestions/${encodeURIComponent(suggestionId)}`,
  },
  // Contacts: the team's shared mini CRM (ally-be `src/crm`).
  CRM: {
    CONTACTS: "/v1/crm/contacts",
    CONTACT: (id: string) => `/v1/crm/contacts/${encodeURIComponent(id)}`,
    MATCH: "/v1/crm/contacts/match",
    MANAGERS: "/v1/crm/managers",
    LOGS: (id: string) => `/v1/crm/contacts/${encodeURIComponent(id)}/logs`,
    LOG: (id: string, logId: string) =>
      `/v1/crm/contacts/${encodeURIComponent(id)}/logs/${encodeURIComponent(logId)}`,
  },
  // To-do: the team's shared internal task list (ally-be `src/staff-todo`).
  STAFF_TODO: {
    TODOS: "/v1/staff-todos",
    TODO: (id: string) => `/v1/staff-todos/${encodeURIComponent(id)}`,
    OWNERS: "/v1/staff-todos/owners",
    SUBTASKS: (id: string) => `/v1/staff-todos/${encodeURIComponent(id)}/subtasks`,
    SUBTASK: (id: string, subtaskId: string) =>
      `/v1/staff-todos/${encodeURIComponent(id)}/subtasks/${encodeURIComponent(subtaskId)}`,
  },
  PRODUCT_UPDATES: {
    /** Open to everyone: the live, public updates. The corner drawer's Change log reads it. */
    PUBLIC: "/v1/product-updates/public",
    LIST: "/v1/product-updates",
    STATUS: "/v1/product-updates/status",
    RUN: "/v1/product-updates/run",
    DIGEST_RECIPIENTS: "/v1/product-updates/digest-recipients",
    DIGEST_RECIPIENT: (id: string) => `/v1/product-updates/digest-recipients/${id}`,
    GET: (id: string) => `/v1/product-updates/${id}`,
    UPDATE: (id: string) => `/v1/product-updates/${id}`,
  },
  PRODUCT_ROADMAP: {
    OPPORTUNITIES: "/v1/product-roadmap/opportunities",
    /** A one-line title suggested from an idea's text, for the Title box to prefill. */
    TITLE_SUGGESTION: "/v1/product-roadmap/title-suggestion",
    /**
     * The same route helpline and mobile file a bug on. Not `/opportunities` with
     * type=bug: this one captures the reporter's screen/device context for triage and
     * stamps `source` from the reporter's own roles, so a staff report and a consumer
     * report arrive in Bug Hunter's findings table in identical shape.
     */
    BUG_REPORTS: "/v1/product-roadmap/bug-reports",
    BUG_REPORTS_MINE: "/v1/product-roadmap/bug-reports/mine",
    OPPORTUNITY_BY_ID: (id: string) => `/v1/product-roadmap/opportunities/${id}`,
    OPPORTUNITY_SPLIT: (id: string) => `/v1/product-roadmap/opportunities/${id}/split`,
    OPPORTUNITY_MERGE: "/v1/product-roadmap/opportunities/merge",
    /**
     * Presigns one reference-image upload. NOT under `/opportunities/:id`: the drawer uploads
     * before the opportunity exists, and the image is attached by the create or update call
     * that follows.
     */
    REFERENCE_IMAGE_UPLOAD_URL: "/v1/product-roadmap/reference-images/upload-url",
    OPPORTUNITY_COMMENTS: (id: string) => `/v1/product-roadmap/opportunities/${id}/comments`,
    OPPORTUNITY_VOTERS: (id: string) => `/v1/product-roadmap/opportunities/${id}/voters`,
    /** The copilot's brief, as filed. Fetched by the drawer only when `hasBrief` is true. */
    OPPORTUNITY_BRIEF: (id: string) => `/v1/product-roadmap/opportunities/${id}/brief`,
    COMMENT_BY_ID: (id: string) => `/v1/product-roadmap/comments/${id}`,
    BOARD: "/v1/product-roadmap/board",
    BOARD_LANE: "/v1/product-roadmap/board/lane",
    ALLOCATIONS: "/v1/product-roadmap/allocations",
    VOTE_BUDGET: "/v1/product-roadmap/me/vote-budget",
    MY_BREADTH: "/v1/product-roadmap/me/breadth",
    BREADTH_EVERYONE: "/v1/product-roadmap/breadth",
    FACETS: "/v1/product-roadmap/facets",
    PRODUCT_GOALS: "/v1/product-roadmap/product-goals",
    PRODUCT_GOAL_BY_ID: (id: string) => `/v1/product-roadmap/product-goals/${id}`,
    PRODUCT_GOALS_ORDER: "/v1/product-roadmap/product-goals/order",
    PRODUCT_GOALS_USAGE: "/v1/product-roadmap/product-goals/usage",
    // Product STRATEGY goals — the outcomes the composite rank scores against. A different
    // concept from PRODUCT_GOALS above, which is the one-per-opportunity filing category.
    STRATEGY_GOALS: "/v1/product-roadmap/strategy-goals",
    STRATEGY_GOAL_BY_ID: (id: string) => `/v1/product-roadmap/strategy-goals/${id}`,
    STRATEGY_GOALS_ORDER: "/v1/product-roadmap/strategy-goals/order",
    STRATEGY_GOALS_ASSESS_MISSING: "/v1/product-roadmap/strategy-goals/assess-missing",
    RANK_WEIGHTS: "/v1/product-roadmap/rank-weights",
    /** The Vision & strategy page the opportunity copilot reads on every turn. */
    STRATEGY_CONTEXT: "/v1/product-roadmap/strategy-context",
    OPPORTUNITY_GOAL_IMPACT: (id: string) => `/v1/product-roadmap/opportunities/${id}/goal-impact`,
    OWNERS: "/v1/product-roadmap/opportunity-owners",
    OWNERS_ELIGIBLE: "/v1/product-roadmap/opportunity-owners/eligible",
    OWNER_BY_ID: (id: string) => `/v1/product-roadmap/opportunity-owners/${id}`,
    OWNERS_ORDER: "/v1/product-roadmap/opportunity-owners/order",
    OWNERS_USAGE: "/v1/product-roadmap/opportunity-owners/usage",
    IDEA_DRAFTS: "/v1/product-roadmap/idea-drafts",
    IDEA_DRAFT_BY_ID: (id: string) => `/v1/product-roadmap/idea-drafts/${id}`,
    IDEA_TRANSCRIBE: "/v1/product-roadmap/idea-drafts/transcribe",
    INTERVIEW_NOTES: "/v1/product-roadmap/interview-notes",
    INTERVIEW_NOTE_BY_ID: (id: string) => `/v1/product-roadmap/interview-notes/${id}`,
    VIEWS: "/v1/product-roadmap/views",
    VIEW_BY_ID: (id: string) => `/v1/product-roadmap/views/${id}`,
    VIEW_PIN: (id: string) => `/v1/product-roadmap/views/${id}/pin`,
    VIEW_TAB_ORDER: "/v1/product-roadmap/views/tab-order",
    AI_READINESS_CRITERIA: "/v1/product-roadmap/ai/readiness/criteria",
    AI_DUPLICATES: "/v1/product-roadmap/ai/duplicates",
    AI_CLASSIFY: "/v1/product-roadmap/ai/classify",
    AI_SUMMARISE: "/v1/product-roadmap/ai/summarise",
    /**
     * One turn of the opportunity copilot, as Server-Sent Events — research progress, then the
     * turn. Stateless: the whole conversation and the previous brief go with each call.
     */
    AI_OPPORTUNITY_INTERVIEW_STREAM: "/v1/product-roadmap/ai/opportunity-interview/stream",
    /**
     * Open or resume the Builder session for an opportunity. Replaced
     * AI_GENERATE_CLAUDE_PROMPT, whose output a human pasted into a terminal by hand.
     */
    BUILDER_SESSION: (opportunityId: string) =>
      `/v1/product-roadmap/opportunities/${opportunityId}/builder-session`,
    ADMIN_REINDEX: "/v1/product-roadmap/admin/reindex",
  },
  /**
   * Roadmap v2's idea flow (P3 contract): New idea and drafts, dictation, the Owner's review and
   * lead, and the answers and comments on a shared plan session.
   */
  ROADMAP_V2_FLOW: {
    DRAFTS: "/v1/roadmap/drafts",
    DRAFT: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}`,
    DRAFT_RESTORE: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/restore`,
    /** The author puts their own draft away; nothing archives a draft on a timer. */
    DRAFT_ARCHIVE: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/archive`,
    /** Ask to move a card's builder / a draft's author: a hand-over, by its holder, at once. */
    ITEM_TRANSFER: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/transfer`,
    DRAFT_TRANSFER: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/transfer`,
    TRANSFERS: "/v1/roadmap/transfers",
    TRANSFER_DECIDE: (id: string, decision: "accept" | "decline" | "cancel") =>
      `/v1/roadmap/transfers/${encodeURIComponent(id)}/${decision}`,
    /** Everyone with the Idea role or above, for the hand-over picker. */
    PEOPLE: "/v1/roadmap/people",
    DRAFT_TURN: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/turn`,
    DRAFT_REOPEN_CHECK: (code: string, checkId: string) =>
      `/v1/roadmap/drafts/${encodeURIComponent(code)}/checks/${encodeURIComponent(checkId)}/reopen`,
    DRAFT_SPLIT: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/split`,
    DRAFT_IDEA_CAP: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/idea-cap`,
    DRAFT_SIMILAR: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/similar`,
    DRAFT_ADD_TO: (code: string, target: string) =>
      `/v1/roadmap/drafts/${encodeURIComponent(code)}/add-to/${encodeURIComponent(target)}`,
    DRAFT_SUBMIT: (code: string) => `/v1/roadmap/drafts/${encodeURIComponent(code)}/submit`,
    DICTATION: "/v1/roadmap/dictation",
    REVIEW: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/review`,
    REVIEW_BATCH: "/v1/roadmap/items/review:batch",
    REVIEW_UNDO: "/v1/roadmap/items/review:undo",
    LEAD: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/lead`,
    LEAD_SUGGESTIONS: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/lead-suggestions`,
    ITEM_SIMILAR: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/similar`,
    START_PLANNING: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/start-planning`,
    TAKE_PLANNING: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/take-planning`,
    RELEASE_PLANNING: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/release-planning`,
    ASK_OWNER_TO_PLAN: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/ask-owner-to-plan`,
    OPEN_CONVERSATION: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/conversation`,
    CLOSE_PLAN: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/close-plan`,
    REOPEN_PLAN: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/reopen-plan`,
    CLOSE_READINESS: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/close-readiness`,
    PLAN_MESSAGE: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/plan-message`,
    PLAN_STATE: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/plan-state`,
    ITEM_CHECKS_RUN: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/checks/run`,
    ITEM_FINDING: (code: string, kind: string, findingId: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/checks/${encodeURIComponent(kind)}/findings/${encodeURIComponent(findingId)}`,
    SUCCESS_MEASURE: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/success-measure`,
    CEILING: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/ceiling`,
    TAKE_OVER_PLANNING: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/take-over-planning`,
    PLAN_CHECKS_RUN: (sessionId: string) =>
      `/v1/product-roadmap/plans/${encodeURIComponent(sessionId)}/checks/run`,
    BUILD_MODE: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/build-mode`,
    MARK_RELEASED: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/mark-released`,
    /** The card's stage menu: set the stage by hand, or null for Auto. */
    SET_STAGE: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/stage`,
    LINKED_PRS: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/linked-prs`,
    UNLINK_PR: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/linked-prs/unlink`,
    OUTCOME: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/outcome`,
    SESSION_ANSWERS: (sessionId: string) =>
      `/v1/builder/sessions/${encodeURIComponent(sessionId)}/answers`,
    SESSION_COMMENTS: (sessionId: string) =>
      `/v1/builder/sessions/${encodeURIComponent(sessionId)}/comments`,
    SESSION_USE_ANSWER: (sessionId: string, postId: string) =>
      `/v1/builder/sessions/${encodeURIComponent(sessionId)}/answers/${encodeURIComponent(postId)}/use`,
  },
  /**
   * Roadmap v2 (plans/roadmap-builder-merge §5.2, P2 contract). `ME_ROLE` is how the frontend
   * learns the caller's Roadmap role.
   */
  /** Roadmap v2 P4: build brief, roles, preferences; P5: the release policy. */
  ROADMAP_V2_OPS: {
    ITEM_BRIEF: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/brief`,
    ITEM_EXTERNAL_BUILD: (code: string) =>
      `/v1/roadmap/items/${encodeURIComponent(code)}/external-build`,
    ROLES: "/v1/roadmap/roles",
    ROLE: (userId: number) => `/v1/roadmap/roles/${userId}`,
    RELEASE_PLAN: "/v1/roadmap/release/plan",
    RELEASE: "/v1/roadmap/release",
    RELEASE_RESUME: "/v1/roadmap/release/resume",
  },
  ROADMAP_V2: {
    ME_ROLE: "/v1/roadmap/me/role",
    ITEMS: "/v1/roadmap/items",
    ITEM: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}`,
    ITEM_READ: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/read`,
    ITEM_WATCH: (code: string) => `/v1/roadmap/items/${encodeURIComponent(code)}/watch`,
    SEARCH: "/v1/roadmap/search",
    /** US-40: the one notice store; `?view=needs-you` is what waits on you (the badge). */
    NOTIFICATIONS: "/v1/roadmap/notifications",
    NOTIFICATIONS_READ: "/v1/roadmap/notifications/read",
  },
  /** Roadmap v2 P8: the Owner's Measures. 404 while the flag is off, 403 for anyone but an Owner. */
  ROADMAP_V2_MEASURES: {
    METRICS: "/v1/roadmap/metrics",
  },
  /** The daily email's "which should we build first?" pairs. */
  ROADMAP_PAIRS: {
    /** Record (or change) the caller's pick in one pair. */
    PICK: (pickId: string) => `/v1/roadmap/pairs/${encodeURIComponent(pickId)}/pick`,
    /** The pair the Voting tab shows now: today's first unanswered one, else a new one. */
    NEXT: "/v1/roadmap/pairs/next",
    /** Pass on a pair without choosing. */
    SKIP: (pickId: string) => `/v1/roadmap/pairs/${encodeURIComponent(pickId)}/skip`,
    /**
     * What every pick URL ends with, for the quiet-403 list: the pick page says in its own words
     * that a pair sent to someone else can't count.
     */
    PICK_SUFFIX: "/pick",
    /** Same for skipping a pair. */
    SKIP_SUFFIX: "/skip",
  },
  AI_LAB: {
    SKILLS: "/v1/lab/skills",
    SKILL_BY_ID: (id: string) => `/v1/lab/skills/${id}`,
    VARIABLES: "/v1/lab/variables",
    VARIABLE_BY_ID: (id: string) => `/v1/lab/variables/${id}`,
    VALUES: "/v1/lab/values",
    VALUE_BY_ID: (id: string) => `/v1/lab/values/${id}`,
    RUNS: "/v1/lab/runs",
    RUN_BY_ID: (id: string) => `/v1/lab/runs/${id}`,
    RUN_PUBLISH: (id: string) => `/v1/lab/runs/${id}/publish`,
    RUN_QUESTIONS: (id: string) => `/v1/lab/runs/${id}/questions`,
    RUN_ASSIGNMENTS: (id: string) => `/v1/lab/runs/${id}/assignments`,
    RUN_RESULTS: (id: string) => `/v1/lab/runs/${id}/results`,
    RUN_AUTO_EVALUATIONS: (id: string) => `/v1/lab/runs/${id}/auto-evaluations`,
    ASSIGNMENT_BY_ID: (id: string) => `/v1/lab/runs/assignments/${id}`,
    EVALUATORS: "/v1/lab/evaluators",
    EVALUATOR_BY_ID: (id: string) => `/v1/lab/evaluators/${id}`,
    EVALUATOR_REGENERATE_PASSWORD: (id: string) => `/v1/lab/evaluators/${id}/regenerate-password`,
    // Evaluator portal (the /evaluate micro-app; evaluator JWT, not admin)
    EVAL_LOGIN: "/v1/lab/eval/login",
    EVAL_ASSIGNMENTS: "/v1/lab/eval/assignments",
    EVAL_ASSIGNMENT_BY_ID: (id: string) => `/v1/lab/eval/assignments/${id}`,
    EVAL_ASSIGNMENT_SUBMIT: (id: string) => `/v1/lab/eval/assignments/${id}/submit`,
    // Question Sets (reusable human-eval question lists)
    QUESTION_SETS: "/v1/lab/question-sets",
    QUESTION_SET_BY_ID: (id: string) => `/v1/lab/question-sets/${id}`,
    QUESTION_SET_PUBLISH: (id: string) => `/v1/lab/question-sets/${id}/publish`,
    QUESTION_SET_ARCHIVE: (id: string) => `/v1/lab/question-sets/${id}/archive`,
  },
  /** Debrief Settings › Agents: recipes, models and tools of the live release. */
  DEBRIEF_AGENTS: {
    CONFIG: "/v1/debriefs/agents-config",
    CHANGES: "/v1/debriefs/agents-config/changes",
  },
  /** Debrief choice per roleplay: is the risk conversation the skill practised. */
  DEBRIEF_ROLEPLAY_OPTIONS: {
    AVAILABILITY: "/v1/debriefs/roleplay-options/availability",
  },
  DEBRIEF_CONSOLE: {
    OVERVIEW: "/v1/debriefs/console/overview",
    SETTINGS: "/v1/debriefs/console/settings",
    METRICS: "/v1/debriefs/console/metrics",
    NIGHTLY: "/v1/debriefs/console/metrics/nightly",
    /** Analytics › Debriefs › Guidance. */
    GUIDANCE_METRICS: "/v1/debriefs/console/guidance-metrics",
    SETTINGS_ACCEPT: "/v1/debriefs/console/settings/accept",
    /** Settings › Schedules (engineering only). */
    SCHEDULES: "/v1/debriefs/console/schedules",
    SETTINGS_BASELINE: "/v1/debriefs/console/settings/baseline",
    CLINICAL_LISTS: "/v1/debriefs/console/settings/clinical-lists",
    RUN_SESSION: (sessionId: string) => `/v1/debriefs/console/sessions/${sessionId}/run`,
    PM_AGENT: "/v1/debriefs/console/pm-agent",
    PM_AGENT_ANALYSE: "/v1/debriefs/console/pm-agent/analyse",
    PM_AGENT_REPORTS: "/v1/debriefs/console/pm-agent/reports",
    PM_AGENT_REPORT: (kind: string, period: string) =>
      `/v1/debriefs/console/pm-agent/reports/${kind}/${period}`,
    IDEA_ACTION: (id: string, action: "screen" | "approve" | "reject") =>
      `/v1/debriefs/console/pm-agent/ideas/${id}/${action}`,
    /** "Hand to Builder": where the idea stands in Builder, and answering its question. */
    MODELS: "/v1/debriefs/console/models",
    ROLLBACK: (id: string) => `/v1/debriefs/console/releases/${id}/rollback`,
    TEST_SETS_BUILD: "/v1/debriefs/console/test-sets/build",
    TENANTS: "/v1/debriefs/console/tenants",
    TENANT_LIVE: (tenantId: string) => `/v1/debriefs/console/tenants/${tenantId}/live`,
    TENANT_REGION: (tenantId: string) => `/v1/debriefs/console/tenants/${tenantId}/region`,
    TENANT_PROVIDERS: (tenantId: string) => `/v1/debriefs/console/tenants/${tenantId}/providers`,
    RUN_ACTION: (id: string, action: "publish" | "todays-debrief" | "reviewed") =>
      `/v1/debriefs/console/runs/${id}/${action}`,
    RESOLVE_FLAG: (id: string) => `/v1/debriefs/console/flags/${id}/resolve`,
    ESCALATE: (kind: "flags" | "runs", id: string) => `/v1/debriefs/console/${kind}/${id}/escalate`,
    ME: "/v1/debriefs/console/me",
    SESSIONS: "/v1/debriefs/console/sessions",
    SESSION: (runId: string) => `/v1/debriefs/console/sessions/runs/${runId}`,
    RUN_LOGS: (runId: string) => `/v1/debriefs/console/runs/${runId}/logs`,
    ATTENTION: "/v1/debriefs/console/attention",
    ANALYTICS: "/v1/debriefs/console/analytics",
    CORRECT_RUN: (runId: string) => `/v1/debriefs/console/runs/${runId}/correct`,
    COMMENTS: (runId: string) => `/v1/debriefs/console/runs/${runId}/comments`,
    COMMENT: (id: string) => `/v1/debriefs/console/comments/${id}`,
    COMMENT_ACTION: (id: string, action: "resolve" | "reopen" | "still-happening") =>
      `/v1/debriefs/console/comments/${id}/${action}`,
    IDEA_QUESTIONS: (id: string) => `/v1/debriefs/console/pm-agent/ideas/${id}/questions`,
    IDEA_START_STEP: (id: string) => `/v1/debriefs/console/pm-agent/ideas/${id}/start-step`,
    IDEA_APPROVE: (id: string) => `/v1/debriefs/console/pm-agent/ideas/${id}/approve`,
    IDEA_REJECT: (id: string) => `/v1/debriefs/console/pm-agent/ideas/${id}/reject`,
    PINNED_RULES: "/v1/debriefs/console/pinned-rules",
    LEARNER_COMMENTS: "/v1/debriefs/console/learner-comments",
    LEARNER_FEATURE: (feature: string) => `/v1/debriefs/console/learner-features/${feature}`,
    LEARNER_FEATURE_PEOPLE: (feature: string) =>
      `/v1/debriefs/console/learner-features/${feature}/people`,
    LEARNER_FEATURE_PERSON: (feature: string, userId: number) =>
      `/v1/debriefs/console/learner-features/${feature}/people/${userId}`,
    LEARNER_FEATURE_EVERYONE: (feature: string) =>
      `/v1/debriefs/console/learner-features/${feature}/everyone`,
    AUTONOMY: "/v1/debriefs/console/autonomy",
    AUTONOMY_MATRIX: "/v1/debriefs/console/autonomy/matrix",
    AUTONOMY_ORG: (tenantId: string) => `/v1/debriefs/console/autonomy/orgs/${tenantId}`,
    BUDGETS: "/v1/debriefs/console/budgets",
    RELEASE_HISTORY: "/v1/debriefs/console/release-history",
    RELEASE_HISTORY_ITEM: (id: string) => `/v1/debriefs/console/release-history/${id}`,
    RELEASE_COMPARE: (id: string) => `/v1/debriefs/console/releases/${id}/compare`,
    PROPOSE: "/v1/debriefs/console/pm-agent/ideas/propose",
    PROMOTE_WAITING: (id: string) => `/v1/debriefs/console/releases/${id}/promote-waiting`,
    DISMISS_WAITING: (id: string) => `/v1/debriefs/console/releases/${id}/dismiss-waiting`,
    EMERGENCY_STOP: (tenantId: string) => `/v1/debriefs/console/tenants/${tenantId}/emergency-stop`,
    /** v2 (docs/debrief-harness/V2_AUTONOMY.md): the home, the changes, the one PM agent thread, the score. */
    HOME: "/v1/debriefs/console/home",
    CHANGES: "/v1/debriefs/console/changes",
    CHANGE: (id: string) => `/v1/debriefs/console/changes/${id}`,
    CHANGE_ACTION: (id: string, action: "undo" | "stop") =>
      `/v1/debriefs/console/changes/${id}/${action}`,
    PM_CONVERSATION: "/v1/debriefs/console/pm-agent/conversation",
    SCORE: "/v1/debriefs/console/metrics/score",
  },
  // The caller's in-app notification feed (ally-be notification-feed.controller).
  NOTIFICATIONS: {
    LIST: "/v1/notifications",
    UNREAD_COUNT: "/v1/notifications/unread-count",
    READ: (id: string) => `/v1/notifications/${id}/read`,
    READ_ALL: "/v1/notifications/read-all",
  },
  // Expert review (debrief orchestrator spec Part B): the verdict, from the session's Review panel.
  DEBRIEF_EXPERT_REVIEW: {
    VERDICT: (runId: string) => `/v1/debriefs/expert-review/runs/${runId}/verdict`,
  },
  SKILL_EXPERIMENTS: {
    LIST: "/v1/skill-experiments",
    BY_PROMPT: (promptId: string) => `/v1/skill-experiments/${promptId}`,
    START: (promptId: string) => `/v1/skill-experiments/${promptId}/start`,
    STOP: (promptId: string) => `/v1/skill-experiments/${promptId}/stop`,
    RESUME: (promptId: string) => `/v1/skill-experiments/${promptId}/resume`,
    APPLY: (promptId: string) => `/v1/skill-experiments/${promptId}/apply`,
    OBSERVATIONS: (promptId: string) => `/v1/skill-experiments/${promptId}/observations`,
  },
  AUTHORIZATION: {
    GET_PERMISSIONS: "/v1/authorization/permissions",
    GET_ROLES: "/v1/authorization/roles",
    CHANGE_USER_ROLES: "/v1/authorization/change-roles",
    // Full feature-toggle registry (~24 keys, with labels/descriptions) — the
    // one place a new toggle key is declared. Drives both the nav-gating map
    // and the toggle-editor UI.
    GET_FEATURE_TOGGLE_REGISTRY: "/v1/authorization/feature-toggles/registry",
  },
  ANALYTICS: {
    OVERVIEW: "/v1/analytics/overview",
    HIGHLIGHTS: "/v1/analytics/highlights",
    COHORT_RETENTION: "/v1/analytics/cohort-retention",
    USAGE_LEVELS: "/v1/analytics/usage-levels",
    XP_GROWTH: "/v1/analytics/xp-growth",
    XP_GOALS: "/v1/analytics/xp-goals",
    ROLEPLAY_VOLUME: "/v1/analytics/roleplay-volume",
    PRACTICE_STICKINESS: "/v1/analytics/practice-stickiness",
    PRACTICE_QUALITY: "/v1/analytics/practice-quality",
    QUALIFIED_SESSIONS: "/v1/analytics/qualified-sessions",
    ORG_ENGAGEMENT: "/v1/analytics/org-engagement",
    ROLEPLAY_COST: "/v1/analytics/roleplay-cost",
    ROLEPLAY_SESSION_COST: "/v1/analytics/roleplay-session-cost",
    XP_PER_MINUTE: "/v1/analytics/xp-per-minute",
    CODING_AGENT_COST: "/v1/analytics/coding-agent-cost",
    FIX_SESSION_ENGINE_COST: "/v1/analytics/fix-session-engine-cost",
    QUALITY_SENTIMENT: "/v1/analytics/quality-sentiment",
    RAG_QUALITY: "/v1/analytics/rag-quality",
    CHART_PREFERENCES: "/v1/analytics/chart-preferences",
    ROADMAP_DELIVERY: "/v1/analytics/roadmap-delivery",
    SHIP_VOLUME: "/v1/analytics/ship-volume",
    VOICE_LATENCY: "/v1/analytics/voice-latency",
    VOICE_LATENCY_SESSIONS: "/v1/analytics/voice-latency/sessions",
    VOICE_LATENCY_SESSIONS_SUMMARY: "/v1/analytics/voice-latency/sessions/summary",
    VOICE_LATENCY_BY_SCENARIO: "/v1/analytics/voice-latency/by-scenario",
    AGENT_JOIN_RELIABILITY: "/v1/analytics/agent-join-reliability",
    START_LATENCY: "/v1/analytics/start-latency",
    CONVERSATION_DRIFT: "/v1/analytics/conversation-drift",
    CONVERSATION_DRIFT_BACKFILL: "/v1/analytics/conversation-drift/backfill",
    LANGUAGE_QUALITY: "/v1/analytics/language-quality",
    LANGUAGE_QUALITY_REFERENCE: "/v1/analytics/language-quality/reference",
    // Thinking-filler quality. Separate from LANGUAGE_QUALITY because the
    // denominator is different in kind: played fillers, not judged turns.
    FILLER_QUALITY: "/v1/analytics/filler-quality",
    // The five simulator-quality metrics under active repair. One endpoint
    // rather than five: they share a filter tuple, and reading them apart is
    // how a composition artefact gets mistaken for a regression.
    WEAK_PERFORMING_METRICS: "/v1/analytics/weak-performing-metrics",
    TOKEN_CONSUMPTION: "/v1/analytics/token-consumption",
    SCRIBE_OVERVIEW: "/v1/analytics/scribe/overview",
    SCRIBE_SUMMARY_FAILURES: "/v1/analytics/scribe/summary-failures",
    // Endpoints behind the Testing tab. Named for what they measure, not for the
    // tab: charts graduate from Testing onto Highlights (or are cut), and an
    // endpoint called /testing would have to be renamed the day one moved.
    ACTIVATION: "/v1/analytics/activation",
    COMPLETION_RATE: "/v1/analytics/completion-rate",
    LANGUAGE_MIX: "/v1/analytics/language-mix",
    SKILL_GROWTH: "/v1/analytics/skill-growth",
    // The drill-down behind the curve: the list, and one learner's timeline.
    // Sub-paths of skill-growth because they answer the SAME question at a
    // different grain — a separate top-level name would invite a second
    // definition of an evaluated session.
    SKILL_GROWTH_LEARNERS: "/v1/analytics/skill-growth/learners",
    // Scenario-independent counterpart to skill-growth: one fixed rubric scored
    // on fixed amounts of each learner's own speech (Priority tab, AAQ-166).
    FOUNDATIONAL_SKILLS: "/v1/analytics/foundational-skills",
    FOUNDATIONAL_SKILLS_PROGRESS: "/v1/analytics/foundational-skills/progress",
    FOUNDATIONAL_SKILLS_LEARNERS: "/v1/analytics/foundational-skills/learners",
    FOUNDATIONAL_SKILLS_BENCHMARK: "/v1/analytics/foundational-skills/benchmark",
    FOUNDATIONAL_SKILLS_BEHAVIOURS: "/v1/analytics/foundational-skills/behaviours",
    FOUNDATIONAL_SKILLS_ADVANCED_BEHAVIOURS:
      "/v1/analytics/foundational-skills/advanced-behaviours",
    // Highlights → Effectiveness (AAQ-203/204) and Helping skills' time,
    // breaks and difficulty cards (AAQ-205/206/207/219). All-time; tenantId only.
    EFFECTIVENESS_FUNNEL: "/v1/analytics/effectiveness/funnel",
    FOUNDATIONAL_SKILLS_SEGMENTS: "/v1/analytics/foundational-skills/progress/segments",
    FOUNDATIONAL_SKILLS_TIME_TO_COMPETENCE: "/v1/analytics/foundational-skills/time-to-competence",
    FOUNDATIONAL_SKILLS_RETENTION: "/v1/analytics/foundational-skills/retention",
    PRACTICE_PROGRESSION: "/v1/analytics/practice-progression",
    // Effectiveness AAQ-218: a calendar window, platform-wide by construction.
    EFFECTIVENESS_COST_PER_IMPROVEMENT: "/v1/analytics/effectiveness/cost-per-improvement",
    // Helping skills before vs after each course (Highlights → Course impact).
    COURSE_IMPACT: "/v1/analytics/course-impact",
    // Highlights → Curriculum: course funnel, quizzes, roleplay gates, scenarios as content.
    CURRICULUM_COURSE_FUNNEL: "/v1/analytics/curriculum/course-funnel",
    CURRICULUM_QUIZ_OUTCOMES: "/v1/analytics/curriculum/quiz-outcomes",
    CURRICULUM_ROLEPLAY_GATES: "/v1/analytics/curriculum/roleplay-gates",
    SCENARIO_OPPORTUNITY_COVERAGE: "/v1/analytics/scenarios/opportunity-coverage",
    SCENARIO_REPEAT_IMPROVEMENT: "/v1/analytics/scenarios/repeat-improvement",
    CURRICULUM_PROGRESS_CURVE: "/v1/analytics/curriculum/progress-curve",
    CURRICULUM_KNOWLEDGE_VS_SKILL: "/v1/analytics/curriculum/knowledge-vs-skill",
    SCENARIO_CALIBRATION: "/v1/analytics/scenarios/calibration",
    SCENARIO_PROGRESSION: "/v1/analytics/scenarios/progression",
    QUALITY_DISTRIBUTION: "/v1/analytics/quality-distribution",
    COMPETENCY_MAP: "/v1/analytics/competency-map",
    TRACK_DROPOFF: "/v1/analytics/track-dropoff",
    COACHING_LOOP: "/v1/analytics/coaching-loop",
    // Ratings & comments tab (AAQ-238/239): learners' own post-session words.
    LEARNER_FEEDBACK: "/v1/analytics/learner-feedback",
    // The Ally tab (AAQ-240 to AAQ-251).
    ALLY_GUIDE_SUMMARY: "/v1/analytics/ally-guide/summary",
    ALLY_GUIDE_WEEKLY: "/v1/analytics/ally-guide/weekly",
    ALLY_GUIDE_ENGAGEMENT_VS_LEARNING: "/v1/analytics/ally-guide/engagement-vs-learning",
    ALLY_GUIDE_COURSES: "/v1/analytics/ally-guide/courses",
    ORG_HEALTH: "/v1/analytics/org-health",
    // Helping skills → "Is the measure sound?" (AAQ-220..223), Quality &
    // sentiment confidence (AAQ-230/231) and the Orgs scorecard (AAQ-232).
    // All-time by construction; tenantId only (judge agreement takes none).
    FOUNDATIONAL_SKILLS_TRANSFER: "/v1/analytics/foundational-skills/transfer",
    FOUNDATIONAL_SKILLS_FEEDBACK_UPTAKE: "/v1/analytics/foundational-skills/feedback-uptake",
    MEASUREMENT_CONVERGENCE: "/v1/analytics/measurement/convergence",
    FOUNDATIONAL_SKILLS_JUDGE_AGREEMENT: "/v1/analytics/foundational-skills/judge-agreement",
    FOUNDATIONAL_SKILLS_SELF_EFFICACY: "/v1/analytics/foundational-skills/self-efficacy",
    EFFECTIVENESS_ORGS: "/v1/analytics/effectiveness/orgs",
    ORG_SESSION_DISTRIBUTION: "/v1/analytics/org-session-distribution",
    LEARNER_KPIS: "/v1/analytics/learner-kpis",
    SCENARIO_USAGE: "/v1/analytics/scenario-usage",
    SCRIBE_ADOPTION: "/v1/analytics/scribe-adoption",
  },
  // The Analytics Agent's own namespace, not another entry under ANALYTICS: it
  // is gated on the elevated super-duper-admin tier rather than on the pair of
  // super-admin roles the rest of the analytics endpoints accept.
  ANALYTICS_AGENT: {
    ASK: "/v1/analytics/agent/ask",
    CATALOG: "/v1/analytics/agent/catalog",
    // The caller's own saved conversations (the sidebar), and one with its turns.
    CONVERSATIONS: "/v1/analytics/agent/conversations",
    CONVERSATION_BY_ID: (id: string) => `/v1/analytics/agent/conversations/${id}`,
    // The reader's optional thumbs up / down on one saved answer (PUT; null clears it).
    MESSAGE_FEEDBACK: (messageId: string) => `/v1/analytics/agent/messages/${messageId}/feedback`,
    // Audit runs over the agent's recent answers: start one (POST), list past
    // ones (GET), open one (GET by id — polled while it is running).
    AUDITS: "/v1/analytics/agent/audits",
    AUDIT_BY_ID: (id: string) => `/v1/analytics/agent/audits/${id}`,
    // Weekly automation runs (scheduler-started; there is no start endpoint): list
    // them, open one, and approve / reject the dbt agent's proposal.
    AUTOMATION_RUNS: "/v1/analytics/agent/automation/runs",
    AUTOMATION_RUN_BY_ID: (id: string) => `/v1/analytics/agent/automation/runs/${id}`,
    AUTOMATION_APPROVE: (agentRunId: string) =>
      `/v1/analytics/agent/automation/agents/${agentRunId}/approve`,
    AUTOMATION_REJECT: (agentRunId: string) =>
      `/v1/analytics/agent/automation/agents/${agentRunId}/reject`,
  },
  // UX Signals — the PostHog scan that files bugs into Bug Hunter and improvement
  // signals for the PM Agent. Its own namespace because it is a producer for both,
  // owned by neither.
  UX_SIGNALS: {
    SCAN: "/v1/ux-signals/scan",
    SCANS: "/v1/ux-signals/scans",
  },
  // PM Agent: the daily AI product manager's card feed (ally-be `docs/pm-agent.md`). Not to be
  // confused with DEBRIEF_CONSOLE.PM_AGENT, which is the debrief console's own idea agent.
  PM_AGENT: {
    STATE: "/v1/pm-agent/state",
    CARDS: "/v1/pm-agent/cards",
    CARD: (id: string) => `/v1/pm-agent/cards/${id}`,
    ACCEPT: (id: string) => `/v1/pm-agent/cards/${id}/accept`,
    UNDO: (id: string) => `/v1/pm-agent/cards/${id}/undo`,
    REJECT: (id: string) => `/v1/pm-agent/cards/${id}/reject`,
    REASON: (id: string) => `/v1/pm-agent/cards/${id}/reason`,
    FEEDBACK: (id: string) => `/v1/pm-agent/cards/${id}/feedback`,
    ANSWER: (id: string) => `/v1/pm-agent/cards/${id}/answer`,
    SKIP: (id: string) => `/v1/pm-agent/cards/${id}/skip`,
    RETRY: (id: string) => `/v1/pm-agent/cards/${id}/retry`,
    FILE_ANYWAY: (id: string) => `/v1/pm-agent/cards/${id}/file-anyway`,
    DISMISS: (id: string) => `/v1/pm-agent/cards/${id}/dismiss`,
    TRACKING: "/v1/pm-agent/tracking",
    RUN: "/v1/pm-agent/run",
    RUNS: "/v1/pm-agent/runs",
    SETTINGS: "/v1/pm-agent/settings",
    MEMORY: "/v1/pm-agent/memory",
    MEMORY_BY_ID: (id: string) => `/v1/pm-agent/memory/${id}`,
    LESSON_CONFIRM: (id: string) => `/v1/pm-agent/lessons/${id}/confirm`,
    LESSONS_RUN: "/v1/pm-agent/lessons/run",
    HISTORY: "/v1/pm-agent/history",
    HEALTH: "/v1/pm-agent/health",
    IDEA_CARD: (code: string) => `/v1/pm-agent/ideas/${encodeURIComponent(code)}/card`,
  },
  // Strategy Agent: Roadmap → Strategy (docs/strategy-agent/api.md). Reader routes need a Roadmap
  // role; owner routes need the platform-only `strategy_agent` toggle.
  STRATEGY_AGENT: {
    ME: "/v1/strategy-agent/me",
    DOCUMENT: "/v1/strategy-agent/document",
    VERSIONS: "/v1/strategy-agent/document/versions",
    VERSION: (version: number) => `/v1/strategy-agent/document/versions/${version}`,
    DOCUMENT_SEEN: "/v1/strategy-agent/document/seen",
    EVIDENCE: (id: string) => `/v1/strategy-agent/evidence/${encodeURIComponent(id)}`,
    STATE: "/v1/strategy-agent/state",
    ANSWER: (id: string) => `/v1/strategy-agent/questions/${encodeURIComponent(id)}/answer`,
    REFRESH: "/v1/strategy-agent/refresh",
    SECTION_EDIT: (key: string) => `/v1/strategy-agent/sections/${encodeURIComponent(key)}/edit`,
    REMOVED: "/v1/strategy-agent/removed",
    ELEMENT_REMOVE: (id: string) => `/v1/strategy-agent/elements/${encodeURIComponent(id)}/remove`,
    ELEMENT_RESTORE: (id: string) =>
      `/v1/strategy-agent/elements/${encodeURIComponent(id)}/restore`,
    SECTION_COMMENT: (key: string) =>
      `/v1/strategy-agent/sections/${encodeURIComponent(key)}/comment`,
    SETTINGS: "/v1/strategy-agent/settings",
    BUDGET: "/v1/strategy-agent/budget",
    RUNS: "/v1/strategy-agent/runs",
    // Target organisations (chunk 12): owner routes.
    TARGETS: "/v1/strategy-agent/targets",
    TARGETS_SUMMARY: "/v1/strategy-agent/targets/summary",
    TARGETS_IMPORT: "/v1/strategy-agent/targets/import",
    TARGETS_FOCUS: "/v1/strategy-agent/targets/focus",
    TARGETS_RESEARCH: "/v1/strategy-agent/targets/research",
  },
  // Bug Hunter v2 (bug-hunter/ at the repo root): suggested fixes, escalations and the
  // two-part verdict that teaches it. Separate from the old Bug Hunter's endpoints.
  BUG_HUNTER_V2: {
    REPORTS: "/v1/bug-hunter-approvals/reports",
    REPORT: (id: number) => `/v1/bug-hunter-approvals/reports/${id}`,
    VERDICT: (id: number) => `/v1/bug-hunter-approvals/reports/${id}/verdict`,
    METRICS: "/v1/bug-hunter-approvals/metrics",
    // the old Bug Hunter's API shape over v2's queue (the exact-match page)
    COMPAT_SETTINGS: "/v1/bug-hunter-approvals/compat/settings",
    COMPAT_FINDINGS: "/v1/bug-hunter-approvals/compat/findings",
    COMPAT_FINDING: (id: string) => `/v1/bug-hunter-approvals/compat/findings/${id}`,
    COMPAT_FINDING_ACTION: (id: string, action: string) =>
      `/v1/bug-hunter-approvals/compat/findings/${id}/${action}`,
  },
  // Context Library — ally-be src/context-library, docs/context-library/PLAN.md.
  CONTEXT_LIBRARY: {
    COLLECTIONS: "/v1/context-library/collections",
    TEMPLATE: (collectionId: string) =>
      `/v1/context-library/collections/${encodeURIComponent(collectionId)}/template.csv`,
    // Multipart with upload progress, so sent by the upload client (XHR), not RTK Query.
    UPLOADS: "/v1/context-library/uploads",
    QUEUE: "/v1/context-library/queue",
    SOURCES: "/v1/context-library/sources",
    SOURCE_BY_ID: (id: string) => `/v1/context-library/sources/${id}`,
    SOURCE_AUDIENCE: (id: string) => `/v1/context-library/sources/${id}/audience`,
    SOURCE_ACTION: (id: string, action: "pause" | "resume" | "cancel" | "front" | "retry") =>
      `/v1/context-library/sources/${id}/${action}`,
    CHUNKS: "/v1/context-library/chunks",
    CHUNK_BY_CODE: (code: string) => `/v1/context-library/chunks/${encodeURIComponent(code)}`,
    CHUNK_AUDIENCE: (code: string) =>
      `/v1/context-library/chunks/${encodeURIComponent(code)}/audience`,
    CHUNK_ACTION: (code: string, action: "archive" | "restore" | "pin" | "unpin") =>
      `/v1/context-library/chunks/${encodeURIComponent(code)}/${action}`,
    COLLECTION_CHUNKS: (collectionId: string) =>
      `/v1/context-library/collections/${encodeURIComponent(collectionId)}/chunks`,
    BULK: "/v1/context-library/bulk",
    SEARCH: "/v1/context-library/search",
    USE_CASES: "/v1/context-library/settings/use-cases",
    // Insights and the learning loops
    INSIGHTS: (collectionId: string) =>
      `/v1/context-library/collections/${encodeURIComponent(collectionId)}/insights`,
    CHANGES: (collectionId: string) =>
      `/v1/context-library/collections/${encodeURIComponent(collectionId)}/changes`,
    CHANGE_UNDO: (actionId: string) =>
      `/v1/context-library/changes/${encodeURIComponent(actionId)}/undo`,
    GAP_DISMISS: (gapId: string) => `/v1/context-library/gaps/${encodeURIComponent(gapId)}/dismiss`,
    LOOPS: (collectionId: string) =>
      `/v1/context-library/collections/${encodeURIComponent(collectionId)}/loops`,
    LOOPS_RUN: (collectionId: string) =>
      `/v1/context-library/collections/${encodeURIComponent(collectionId)}/loops/run`,
    // The automatic steps after a release (import or enrichment, smoke check, retirement).
    ROLLOUT: "/v1/context-library/rollout",
  },
  BUILDER: {
    SESSIONS: "/v1/builder/sessions",
    SESSION_BY_ID: (id: string) => `/v1/builder/sessions/${id}`,
    SESSION_CANCEL: (id: string) => `/v1/builder/sessions/${id}/cancel`,
    SESSION_ARCHIVE: (id: string) => `/v1/builder/sessions/${id}/archive`,
    SESSION_UNARCHIVE: (id: string) => `/v1/builder/sessions/${id}/unarchive`,
    SESSION_PRD: (id: string) => `/v1/builder/sessions/${id}/prd`,
    SESSION_PRD_VERSIONS: (id: string) => `/v1/builder/sessions/${id}/prd/versions`,
    SESSION_PRD_REVIEW_DISMISS: (id: string, findingId: string) =>
      `/v1/builder/sessions/${id}/prd/review/findings/${encodeURIComponent(findingId)}/dismiss`,
    // SSE — driven by useBuilderStream (fetch + getReader), not RTK Query.
    SESSION_MESSAGES_STREAM: (id: string) => `/v1/builder/sessions/${id}/messages/stream`,
    REPO_COMMANDS: "/v1/builder/repo-commands",
    REPO_MAPS: "/v1/builder/repo-maps",
    // Builds
    SESSION_START_BUILD: (id: string) => `/v1/builder/sessions/${id}/start-build`,
    // The technical design: drafted by a read-only run, then approved before a build may start.
    SESSION_DESIGN: (id: string) => `/v1/builder/sessions/${id}/design`,
    SESSION_DESIGN_APPROVE: (id: string) => `/v1/builder/sessions/${id}/design/approve`,
    SESSION_RUNS: (id: string) => `/v1/builder/sessions/${id}/runs`,
    // The per-repo chain an issue build walks, in build order.
    SESSION_MILESTONES: (id: string) => `/v1/builder/sessions/${id}/milestones`,
    // Raising the ceiling is a POST, not part of the session PATCH: it
    // authorises spend, so it stands on its own.
    SESSION_BUDGET: (id: string) => `/v1/builder/sessions/${id}/budget`,
    RUN_EVENTS: (runId: string) => `/v1/builder/runs/${runId}/events`,
    SESSION_PULL_REQUESTS: (id: string) => `/v1/builder/sessions/${id}/pull-requests`,
    SESSION_PULL_REQUEST_MERGE: (id: string, prId: string) =>
      `/v1/builder/sessions/${id}/pull-requests/${prId}/merge`,
    // Hand a pull request Builder gave up on back to its review-and-fix loop.
    SESSION_PULL_REQUEST_RESUME: (id: string, prId: string) =>
      `/v1/builder/sessions/${id}/pull-requests/${prId}/resume-automation`,
    SESSION_PR_FEEDBACK: (id: string) => `/v1/builder/sessions/${id}/pr-feedback`,
    // Principles in play, and the per-session switch (PUT { off }).
    SESSION_PRINCIPLES: (id: string) => `/v1/builder/sessions/${id}/principles`,
    SETTINGS: "/v1/builder/settings",
    NOTIFICATIONS: "/v1/builder/notifications",
    // The decision feed: every pending decision across sessions, and the one answer endpoint
    // that routes each back to the action the session page would have taken.
    DECISIONS: "/v1/builder/decisions",
    DECISION_ANSWER: (id: string) => `/v1/builder/decisions/${encodeURIComponent(id)}/answer`,
    // The Builder tab (Now · Rules · History). DELETE on DECISION_ANSWER is Undo.
    NOW: "/v1/builder/now",
    UP_NEXT: "/v1/builder/up-next",
    UP_NEXT_START: (opportunityId: string) => `/v1/builder/up-next/${opportunityId}/start`,
    SESSION_PUT_BACK: (id: string) => `/v1/builder/sessions/${id}/put-back`,
    SESSION_ASK: (id: string) => `/v1/builder/sessions/${id}/ask`,
    SESSION_TELL: (id: string) => `/v1/builder/sessions/${id}/tell`,
    SESSION_THREAD: (id: string) => `/v1/builder/sessions/${id}/thread`,
    ASK_ALL: "/v1/builder/ask",
    HISTORY: "/v1/builder/history",
    RULES: "/v1/builder/rules",
    RULE_BY_ID: (id: string) => `/v1/builder/rules/${id}`,
    RULE_DRAFT: "/v1/builder/rules/draft",
    RULE_PREVIEW: "/v1/builder/rules/preview",
    RULE_PROPOSALS: "/v1/builder/rules/proposals",
    RULE_PROPOSAL: (key: string) => `/v1/builder/rules/proposals/${encodeURIComponent(key)}`,
    PARTNER_SCOREBOARD: "/v1/builder/partner-scoreboard",
    NOTIFICATION_READ: (id: string) => `/v1/builder/notifications/${id}/read`,
    NOTIFICATIONS_READ_ALL: "/v1/builder/notifications/read-all",
    // Scoreboard + knowledge (lessons/exemplars) — the visibility surfaces.
    SCOREBOARD: "/v1/builder/scoreboard",
    // Where a run's time and money go. The scoreboard answers "is Builder
    // getting better"; this answers "and what would make it faster".
    PIPELINE_HEALTH: "/v1/builder/pipeline-health",
    EXEMPLARS: "/v1/builder/exemplars",
    // Replay eval: recorded interviews (fixtures), suites of runs, and the gate
    // that publishes a Builder prompt change only when its suite passes.
    EVAL_GATED_PROMPTS: "/v1/builder/eval/gated-prompts",
    EVAL_FIXTURES: "/v1/builder/eval/fixtures",
    EVAL_FIXTURES_EXPORT: "/v1/builder/eval/fixtures/export",
    EVAL_FIXTURES_IMPORT: "/v1/builder/eval/fixtures/import",
    EVAL_FIXTURE_FROM_SESSION: (sessionId: string) =>
      `/v1/builder/eval/fixtures/from-session/${sessionId}`,
    EVAL_FIXTURE_FROM_EXPORT: "/v1/builder/eval/fixtures/from-export",
    EVAL_FIXTURE_BY_ID: (id: string) => `/v1/builder/eval/fixtures/${id}`,
    EVAL_SUITES: "/v1/builder/eval/suites",
    EVAL_SUITE_BY_ID: (id: string) => `/v1/builder/eval/suites/${id}`,
    EVAL_SUITE_CANCEL: (id: string) => `/v1/builder/eval/suites/${id}/cancel`,
    EVAL_RUN_BY_ID: (id: string) => `/v1/builder/eval/runs/${id}`,
    EVAL_PROMPT_CANDIDATES: "/v1/builder/eval/prompt-candidates",
  },
  // The assistant copilot (book plan P4): one saved thread per assistant.
  ASSISTANT_COPILOT: {
    THREAD: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot`,
    // SSE — driven by useAssistantCopilotStream (fetch + getReader), not RTK Query.
    STREAM: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/messages/stream`,
    MESSAGE: (chatbotId: string, messageId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/messages/${messageId}`,
    CONFIRMATION: (chatbotId: string, confirmationId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/confirmations/${confirmationId}`,
    // OX1 §2: the self-test after Approve, polled until it's done.
    BEFORE_AFTER: (chatbotId: string, messageId: string, confirmationId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/messages/${messageId}/confirmations/${confirmationId}/before-after`,
    CATCH_UP: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/catch-up`,
    // MESH4: the one section → part map, a model or cost card (polled), its Run it, and Undo.
    MODEL_PARTS: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot-models/parts`,
    AI_CARD: (chatbotId: string, messageId: string, cardId: string) =>
      `/v1/chatbots/${chatbotId}/copilot-models/cards/${encodeURIComponent(messageId)}/${encodeURIComponent(cardId)}`,
    AI_CARD_RUN: (chatbotId: string, messageId: string, cardId: string) =>
      `/v1/chatbots/${chatbotId}/copilot-models/cards/${encodeURIComponent(messageId)}/${encodeURIComponent(cardId)}/run`,
    AI_ROLL_BACK: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot-models/roll-back`,
    // Good Bots phase 3: a card's Why? link.
    EXPLAIN: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/explain`,
    // Good Bots phase 3: the mistakes checklist and Leave it.
    MISTAKES: (chatbotId: string) => `/v1/chatbots/${chatbotId}/mistakes`,
    // Good Bots phase 3, Check mode.
    CHECK: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/check`,
    CHECK_READING: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/check/reading`,
    CHECK_REVIEW_NOTICE: (chatbotId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/check/review-notice`,
    LEAVE_MISTAKE: (chatbotId: string, key: string) =>
      `/v1/chatbots/${chatbotId}/mistakes/${encodeURIComponent(key)}/leave`,
    SINCE_LAST_VISIT: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/since-last-visit`,
    HISTORY: (chatbotId: string) => `/v1/chatbots/${chatbotId}/change-history`,
    // AF3-M: the Copilot's changes and analyses across the bots this person works on.
    ACTION_LOG: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/action-log`,
    UNDO: (chatbotId: string, eventId: string) =>
      `/v1/chatbots/${chatbotId}/change-history/${eventId}/undo`,
    // Book plan P8: one knowledge operation by its id (the copilot's change card).
    UNDO_OPERATION: (chatbotId: string, operationId: string) =>
      `/v1/chatbots/${chatbotId}/change-history/operations/${operationId}/undo`,
    RESTORE: (chatbotId: string, eventId: string) =>
      `/v1/chatbots/${chatbotId}/change-history/${eventId}/restore`,
    // Book plan P6: the workspace (form through the config registry, Waiting to go live).
    CONFIG: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/config`,
    CONFIG_FIELD: (chatbotId: string, field: string) =>
      `/v1/chatbots/${chatbotId}/copilot/config/${encodeURIComponent(field)}`,
    COST_LOCK: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/cost-lock`,
    // SS1 S11: the step editor's live checks, and an owner's sign-off.
    SESSION_CHECK: (chatbotId: string) => `/v1/chatbots/${chatbotId}/session/check`,
    SESSION_SIGN_OFF: (chatbotId: string) => `/v1/chatbots/${chatbotId}/session/sign-off`,
    WAITING: (chatbotId: string) => `/v1/chatbots/${chatbotId}/change-history/waiting`,
    APPLY_WAITING: (chatbotId: string) => `/v1/chatbots/${chatbotId}/change-history/waiting/apply`,
    DISCARD: (chatbotId: string, eventId: string) =>
      `/v1/chatbots/${chatbotId}/change-history/${eventId}/discard`,
    STATUS: "/v1/assistant-copilot/status",
    // Book plan P5: the interview and the first win (B10).
    INTERVIEW: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/interview`,
    INTERVIEW_START: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/interview/start`,
    INTERVIEW_EXIT: (chatbotId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/interview/emergency-exit`,
    INTERVIEW_FINISH: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/interview/finish`,
    FIRST_WIN: (chatbotId: string) => `/v1/chatbots/${chatbotId}/copilot/first-win`,
    FIRST_WIN_QUESTIONS: (chatbotId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/first-win/questions`,
    PASSAGE: (chatbotId: string, chunkId: string) =>
      `/v1/chatbots/${chatbotId}/copilot/passages/${chunkId}`,
  },
  // Course Lab (ally-be track-course-file): courses loaded from course files, with their checks.
  COURSE_LAB: {
    LIST: "/v1/learn/admin/course-lab",
    BUILDS: "/v1/learn/admin/course-lab/builds",
    BUILD: (id: string) => `/v1/learn/admin/course-lab/builds/${id}`,
    BUILD_MESSAGES: (id: string) => `/v1/learn/admin/course-lab/builds/${id}/messages`,
    BUILD_STOP: (id: string) => `/v1/learn/admin/course-lab/builds/${id}/stop`,
  },
  COURSE_COPILOT: {
    // Platform admins only: success metrics over the last `days` (7/30/90).
    METRICS: "/v1/course-copilot/metrics",
    SESSIONS: "/v1/course-copilot/sessions",
    SESSION_BY_ID: (id: string) => `/v1/course-copilot/sessions/${id}`,
    // SSE — driven by useCourseCopilotStream (fetch + getReader), not RTK Query.
    SESSION_MESSAGES_STREAM: (id: string) => `/v1/course-copilot/sessions/${id}/messages/stream`,
    SESSION_BLUEPRINT: (id: string) => `/v1/course-copilot/sessions/${id}/blueprint`,
    SESSION_BLUEPRINT_APPROVE: (id: string) =>
      `/v1/course-copilot/sessions/${id}/blueprint/approve`,
    SESSION_BUILD_RETRY: (id: string) => `/v1/course-copilot/sessions/${id}/build/retry`,
    SESSION_BUILD_CANCEL: (id: string) => `/v1/course-copilot/sessions/${id}/build/cancel`,
    // Raising the ceiling is a POST on the same path as the read, like Builder's:
    // it authorises spend, so it is not folded into a session PATCH.
    SESSION_BUDGET: (id: string) => `/v1/course-copilot/sessions/${id}/budget`,
    // Platform admins only: every Course Pilot stage with its checks and outcome.
    SESSION_STAGES: (id: string) => `/v1/course-copilot/sessions/${id}/stages`,
    SESSION_ARCHIVE: (id: string) => `/v1/course-copilot/sessions/${id}/archive`,
    // Reference files (manuals, decks) attached to one session. One file per upload request.
    SESSION_SOURCES: (id: string) => `/v1/course-copilot/sessions/${id}/sources`,
    SESSION_SOURCE: (id: string, sourceId: string) =>
      `/v1/course-copilot/sessions/${id}/sources/${sourceId}`,
    // Drafts the story fields of a SAVED course's landing page. Returns the draft; saves nothing.
    TRACK_LANDING_PAGE_DRAFT: (trackId: string) =>
      `/v1/course-copilot/tracks/${trackId}/landing-page-draft`,
    // Drafts a saved course's notes for Ally. Returns the draft; saves nothing.
    TRACK_ALLY_NOTES_DRAFT: (trackId: string) =>
      `/v1/course-copilot/tracks/${trackId}/ally-notes-draft`,
  },
  CHATBOTS: {
    LIST: "/v1/chatbots",
    BY_ID: (id: string) => `/v1/chatbots/${id}`,
    STATUS: (id: string) => `/v1/chatbots/${id}/status`,
    ARCHIVE: (id: string) => `/v1/chatbots/${id}/archive`,
    ARCHIVED: "/v1/chatbots/archived",
    RESTORE: (id: string) => `/v1/chatbots/${id}/restore`,
    SETTINGS: (id: string) => `/v1/chatbots/${id}/settings`,
    DOCUMENTS: (id: string) => `/v1/chatbots/${id}/documents`,
    DOCUMENT_UPLOAD_URL: (id: string) => `/v1/chatbots/${id}/documents/upload-url`,
    PRIVATE_DOCUMENTS: (id: string) => `/v1/chatbots/${id}/documents/private`,
    DOCUMENT_BY_ID: (id: string, documentId: string) =>
      `/v1/chatbots/${id}/documents/${documentId}`,
    TEST: (id: string) => `/v1/chatbots/${id}/test`,
    TEST_STREAM: (id: string) => `/v1/chatbots/${id}/test/stream`,
    PAGE: (id: string) => `/v1/chatbots/${id}/page`,
    PAGE_BRAND: (id: string) => `/v1/chatbots/${id}/page/brand`,
    TEAM_NAMES: (id: string) => `/v1/chatbots/${id}/team-names`,
    HOME: (id: string) => `/v1/chatbots/${id}/home`,
    /** UX2: the home's checklist (five stages, each item's state, what's next). */
    CHECKLIST: (id: string) => `/v1/chatbots/${id}/checklist`,
    /** UX3 (U12, U14): the list cards' checklist counts and first problems, in one call. */
    CHECKLIST_SUMMARIES: "/v1/assistant-checklists",
    /** UX3: the owner's own actions the checklist ticks from (shared, learned checked). */
    CHECKLIST_MARK: (id: string) => `/v1/chatbots/${id}/checklist/mark`,
    /** UX3 (U2): answer a setup question that was skipped. */
    ANSWER: (id: string, key: string) => `/v1/chatbots/${id}/answers/${encodeURIComponent(key)}`,
    /** UX2: the example's questions, the answers as typed, and what each became. */
    ANSWERS: (id: string) => `/v1/chatbots/${id}/answers`,
    /** UX2 (P5): an answer turned into entries (preview), and adding them. */
    ANSWER_ROWS: (id: string, key: string) =>
      `/v1/chatbots/${id}/answers/${encodeURIComponent(key)}/rows`,
    ANSWER_ROWS_ADD: (id: string, key: string) =>
      `/v1/chatbots/${id}/answers/${encodeURIComponent(key)}/rows/add`,
    HOME_LIST: (id: string, list: string) => `/v1/chatbots/${id}/home/lists/${list}`,
    /** Stage 1b: the team (members with their role sets), leaving, handing over and invites. */
    MEMBERS: (id: string) => `/v1/chatbots/${id}/members`,
    MEMBER: (id: string, userId: number) => `/v1/chatbots/${id}/members/${userId}`,
    LEAVE: (id: string) => `/v1/chatbots/${id}/leave`,
    TRANSFER: (id: string) => `/v1/chatbots/${id}/transfer`,
    INVITES: (id: string) => `/v1/chatbots/${id}/invites`,
    INVITE: (id: string, inviteId: string) => `/v1/chatbots/${id}/invites/${inviteId}`,
    RULES: (id: string) => `/v1/chatbots/${id}/rules`,
    SAFETY_PACK: (id: string) => `/v1/chatbots/${id}/safety-pack`,
    LISTS: (id: string) => `/v1/chatbots/${id}/lists`,
    USER_LIST: (id: string, key: string) => `/v1/chatbots/${id}/lists/${key}`,
    LIST_RESTORE: (id: string, listId: string) => `/v1/chatbots/${id}/lists/${listId}/restore`,
    LIST_FIELDS: (id: string, key: string) => `/v1/chatbots/${id}/lists/${key}/fields`,
    LIST_FIELD: (id: string, key: string, field: string) =>
      `/v1/chatbots/${id}/lists/${key}/fields/${field}`,
    LIST_RULES: (id: string, key: string) => `/v1/chatbots/${id}/lists/${key}/rules`,
    LIST_RULE: (id: string, key: string, ruleId: string) =>
      `/v1/chatbots/${id}/lists/${key}/rules/${ruleId}`,
    LIST_ABILITIES: (id: string, key: string) => `/v1/chatbots/${id}/lists/${key}/abilities`,
    LIST_RECORDS: (id: string, key: string) => `/v1/chatbots/${id}/lists/${key}/records`,
    LIST_RECORDS_QUERY: (id: string, key: string) =>
      `/v1/chatbots/${id}/lists/${key}/records/query`,
    LIST_RECORDS_REPEAT: (id: string, key: string) =>
      `/v1/chatbots/${id}/lists/${key}/records/repeat`,
    LIST_RECORD: (id: string, key: string, recordId: string) =>
      `/v1/chatbots/${id}/lists/${key}/records/${recordId}`,
    LIST_RECORD_RESTORE: (id: string, key: string, recordId: string) =>
      `/v1/chatbots/${id}/lists/${key}/records/${recordId}/restore`,
    LIST_CONTACTS: (id: string) => `/v1/chatbots/${id}/lists/contacts`,
    READY_MADE_LISTS: (id: string) => `/v1/chatbots/${id}/lists/ready-made`,
    // Use-case templates (T1).
    TEMPLATES: (id: string) => `/v1/chatbots/${id}/templates`,
    TEMPLATE_ORIGIN: (id: string) => `/v1/chatbots/${id}/templates/origin`,
    // SS1 S10: a single-session template's guided-session version.
    TEMPLATE_UPGRADE: (id: string) => `/v1/chatbots/${id}/template-upgrade`,
    TEMPLATE: (id: string, template: string) => `/v1/chatbots/${id}/templates/${template}`,
    READY_MADE_LIST: (id: string, name: string) => `/v1/chatbots/${id}/lists/ready-made/${name}`,
    FACT_CORRECTION: (id: string, factId: string) =>
      `/v1/chatbots/${id}/facts/${encodeURIComponent(factId)}/correction`,
    IMAGES: (id: string) => `/v1/chatbots/${id}/images`,
    IMAGE: (id: string, imageId: string) => `/v1/chatbots/${id}/images/${imageId}`,
    IMAGE_RESTORE: (id: string, imageId: string) => `/v1/chatbots/${id}/images/${imageId}/restore`,
    // MM1: the media library ("What it can send").
    MEDIA: (id: string) => `/v1/chatbots/${id}/media`,
    MEDIA_FROM_DOCUMENT: (id: string) => `/v1/chatbots/${id}/media/from-document`,
    MEDIA_DOCUMENTS: (id: string) => `/v1/chatbots/${id}/media/documents`,
    MEDIA_ITEM: (id: string, mediaId: string) => `/v1/chatbots/${id}/media/${mediaId}`,
    MEDIA_RESTORE: (id: string, mediaId: string) => `/v1/chatbots/${id}/media/${mediaId}/restore`,
    MEDIA_LINKS: (id: string, mediaId: string) => `/v1/chatbots/${id}/media/${mediaId}/links`,
    MEDIA_TRY: (id: string, mediaId: string) => `/v1/chatbots/${id}/media/${mediaId}/try`,
    CONNECTOR_BIND: (id: string) => `/v1/connectors/${id}/chatbot`,
    CHECKUP: (id: string) => `/v1/chatbots/${id}/checkup`,
    CHANGES: (id: string) => `/v1/chatbots/${id}/changes`,
    HISTORY: (id: string) => `/v1/chatbots/${id}/history`,
    HOW_IT_WORKS: (id: string) => `/v1/chatbots/${id}/how-it-works`,
    HOME_NUMBERS: (id: string, days: 7 | 30) => `/v1/chatbots/${id}/home/numbers?days=${days}`,
    CHANGES_PROPOSE: (id: string) => `/v1/chatbots/${id}/changes/propose`,
    CHANGES_APPLY: (id: string) => `/v1/chatbots/${id}/changes/apply`,
    CHANGE_UNDO: (id: string, eventId: string) => `/v1/chatbots/${id}/changes/${eventId}/undo`,
    SOURCES: (id: string) => `/v1/chatbots/${id}/sources`,
    SCORECARD: (id: string) => `/v1/chatbots/${id}/scorecard`,
    SCORECARD_SESSIONS: (id: string) => `/v1/chatbots/${id}/scorecard/sessions`,
    HOME_OVERVIEW: (id: string, range: 7 | 30 | 90) =>
      `/v1/chatbots/${id}/home/overview?range=${range}`,
    SOURCE_READ_AGAIN: (id: string, documentId: string) =>
      `/v1/chatbots/${id}/knowledge/sources/${documentId}/read-again`,
    SCORECARD_ANSWER: (id: string, questionId: string) =>
      `/v1/chatbots/${id}/scorecard/unanswered/${questionId}/answer`,
    SCORECARD_DISMISS: (id: string, questionId: string) =>
      `/v1/chatbots/${id}/scorecard/unanswered/${questionId}/dismiss`,
    SCORECARD_CORRECT: (id: string, feedbackId: string) =>
      `/v1/chatbots/${id}/scorecard/feedback/${feedbackId}/correct`,
    SCORECARD_FINE: (id: string, feedbackId: string) =>
      `/v1/chatbots/${id}/scorecard/feedback/${feedbackId}/fine`,
    SOURCE_PREVIEW: (id: string) => `/v1/chatbots/${id}/sources/preview`,
    SOURCE_REMOVE: (id: string) => `/v1/chatbots/${id}/sources/remove`,
    /** UX3 (U6): forget a website that couldn't be reached. */
    SOURCE_FORGET_FAILED: (id: string) => `/v1/chatbots/${id}/sources/forget-failed`,
    SOURCE_RESTORE: (id: string, eventId: string) =>
      `/v1/chatbots/${id}/sources/${eventId}/restore`,
    CHECKUP_RUNS: (id: string) => `/v1/chatbots/${id}/checkup/runs`,
    CHECKUP_CASES: (id: string) => `/v1/chatbots/${id}/checkup/cases`,
    CHECKUP_CASE: (id: string, caseId: string) => `/v1/chatbots/${id}/checkup/cases/${caseId}`,
    CHECKUP_SUGGESTIONS: (id: string) => `/v1/chatbots/${id}/checkup/suggestions`,
    CHECKUP_RUN: (id: string, runId: string) => `/v1/chatbots/${id}/checkup/runs/${runId}`,
    CHECKUP_ANSWER: (id: string, caseId: string) =>
      `/v1/chatbots/${id}/checkup/cases/${caseId}/answer`,
    CHECKUP_NOT_OFFERED: (id: string, caseId: string) =>
      `/v1/chatbots/${id}/checkup/cases/${caseId}/not-offered`,
  },
  /** Ally admin → Models and → Costs (CR1). Every route needs `manage_costs`. */
  BILLING: {
    MODELS: "/v1/admin/billing/models",
    MODELS_UNKNOWN: "/v1/admin/billing/models/unknown",
    MODEL: (id: string) => `/v1/admin/billing/models/${id}`,
    MODEL_HISTORY: (id: string) => `/v1/admin/billing/models/${id}/history`,
    MODEL_PRICES: (id: string) => `/v1/admin/billing/models/${id}/prices`,
    MODEL_STATUS: (id: string) => `/v1/admin/billing/models/${id}/status`,
    WHATSAPP_RATES: "/v1/admin/billing/whatsapp-rates",
    WHATSAPP_RATE: (country: string, category: string) =>
      `/v1/admin/billing/whatsapp-rates/${encodeURIComponent(country)}/${encodeURIComponent(category)}`,
    COSTS: "/v1/admin/billing/costs",
    COSTS_TREND: "/v1/admin/billing/costs/trend",
    COSTS_BREAKDOWN: "/v1/admin/billing/costs/breakdown",
    COSTS_MODEL_CALLS: "/v1/admin/billing/costs/model-calls",
    COSTS_ASSISTANT: (chatbotId: string) => `/v1/admin/billing/costs/assistants/${chatbotId}`,
    COSTS_EXPORT: "/v1/admin/billing/costs/export",
    COSTS_SETTINGS: "/v1/admin/billing/costs/settings",
    FIXED_COSTS: "/v1/admin/billing/costs/fixed",
    FIXED_COST: (id: string) => `/v1/admin/billing/costs/fixed/${id}`,
  },
  /** Credits (stage 6): the builder's own, each chatbot's budget, and Ally admin → Credits. */
  CREDITS: {
    ME: "/v1/me/credits",
    /** The Credits tab's "Request credits": one email to Ally. */
    REQUEST: "/v1/me/credits/requests",
    BUDGET: (chatbotId: string) => `/v1/me/credits/chatbots/${chatbotId}/budget`,
    TOP_UP: (chatbotId: string) => `/v1/me/credits/chatbots/${chatbotId}/budget/top-up`,
    /** CR4: the pool and per-visitor cap (creator only). */
    SHARING: (chatbotId: string) => `/v1/me/credits/chatbots/${chatbotId}/sharing`,
    /** MESH2: account limits, usage by group, a bot's AI and costs, and the own OpenRouter key. */
    LIMITS: "/v1/me/credits/limits",
    USAGE: "/v1/me/credits/usage",
    AI_COSTS: (chatbotId: string) => `/v1/me/credits/chatbots/${chatbotId}/ai-costs`,
    BOT_LIMITS: (chatbotId: string) => `/v1/me/credits/chatbots/${chatbotId}/limits`,
    AI_SETTINGS: (chatbotId: string) => `/v1/me/credits/chatbots/${chatbotId}/ai-settings`,
    OWN_KEY: "/v1/me/credits/own-key",
    OWN_KEY_TEST: "/v1/me/credits/own-key/test",
    OWN_KEY_FUNDING: "/v1/me/credits/own-key/funding",
    OWN_KEY_MODELS: "/v1/me/credits/own-key/models",
    ADMIN_ACCOUNTS: "/v1/admin/billing/credits/accounts",
    ADMIN_ACCOUNT: (accountId: string) => `/v1/admin/billing/credits/accounts/${accountId}`,
    ADMIN_GRANTS: "/v1/admin/billing/credits/grants",
    ADMIN_TRANSFER: (chatbotId: string) =>
      `/v1/admin/billing/credits/budgets/${chatbotId}/transfer`,
    ADMIN_CUTOVER: "/v1/admin/billing/credits/cutover",
    // FX2 D3: reverse a grant, suspend and resume, monthly renewal.
    ADMIN_REVERSE: (grantId: string) => `/v1/admin/billing/credits/grants/${grantId}/reverse`,
    ADMIN_REVERSIBLE: (grantId: string) => `/v1/admin/billing/credits/grants/${grantId}/reversible`,
    ADMIN_SUSPEND: (accountId: string) => `/v1/admin/billing/credits/accounts/${accountId}/suspend`,
    ADMIN_RESUME: (accountId: string) => `/v1/admin/billing/credits/accounts/${accountId}/resume`,
    ADMIN_RENEWAL: (accountId: string) => `/v1/admin/billing/credits/accounts/${accountId}/renewal`,
    ADMIN_RENEWAL_STOP: (accountId: string) =>
      `/v1/admin/billing/credits/accounts/${accountId}/renewal/stop`,
  },
  /** A chatbot's "who may chat" list (stage 6): phone, email, user and organisation entries. */
  ACCESS_LIST: {
    ENTRIES: (chatbotId: string) => `/v1/chatbots/${chatbotId}/audience`,
    ENTRY: (chatbotId: string, entryId: string) => `/v1/chatbots/${chatbotId}/audience/${entryId}`,
  },
  /** Ally admin → Custom logins (CR1 Part B): the Assistant owner role. */
  CUSTOM_LOGINS: {
    CREATE: "/v1/custom-logins/users",
  },
  /** Ally Storypot: the organisation's routes, then Ally staff's. */
  STORYPOT: {
    ACCESS: "/v1/storypot/access",
    ME: "/v1/storypot/me",
    INGREDIENTS: "/v1/storypot/ingredients",
    INGREDIENT: (id: string) => `/v1/storypot/ingredients/${id}`,
    INGREDIENT_FILE: (id: string) => `/v1/storypot/ingredients/${id}/file`,
    INGREDIENT_RELEASE: (id: string) => `/v1/storypot/ingredients/${id}/release`,
    INGREDIENT_UPLOAD: "/v1/storypot/ingredients/upload",
    VIDEOS: "/v1/storypot/videos",
    VIDEO: (id: string) => `/v1/storypot/videos/${id}`,
    VIDEO_SCRIPT_FILE: "/v1/storypot/videos/script-file",
    VIDEO_WRITE: "/v1/storypot/videos/write",
    VIDEO_START_OPTIONS: "/v1/storypot/videos/start-options",
    VIDEO_STORYBOARD: (id: string) => `/v1/storypot/videos/${id}/storyboard`,
    VIDEO_UNDO: (id: string) => `/v1/storypot/videos/${id}/undo`,
    VIDEO_CHAT: (id: string) => `/v1/storypot/videos/${id}/chat`,
    VIDEO_RESTORE: (id: string, version: number) =>
      `/v1/storypot/videos/${id}/versions/${version}/restore`,
    VIDEO_CHECKS: (id: string) => `/v1/storypot/videos/${id}/checks`,
    VIDEO_CLAIM_CONFIRM: (id: string, claimId: string) =>
      `/v1/storypot/videos/${id}/claims/${claimId}/confirm`,
    VIDEO_ASK_CHANGES: (id: string) => `/v1/storypot/videos/${id}/ask-changes`,
    VIDEO_APPROVE: (id: string) => `/v1/storypot/videos/${id}/approve`,
    VIDEO_VOICE: (id: string) => `/v1/storypot/videos/${id}/voice`,
    VIDEO_VOICE_FILE: (id: string, clipId: string) =>
      `/v1/storypot/videos/${id}/voice/${clipId}/file`,
    VIDEO_FINAL: (id: string) => `/v1/storypot/videos/${id}/final`,
    VIDEO_FINAL_FILE: (id: string) => `/v1/storypot/videos/${id}/final/file`,
    VIDEO_SUGGESTION: (id: string, suggestionId: string, answer: "accept" | "decline") =>
      `/v1/storypot/videos/${id}/suggestions/${suggestionId}/${answer}`,
    THEME: "/v1/storypot/ingredients/theme",
    WEBSITE_READ: "/v1/storypot/website/read",
    WEBSITE_READ_ONE: (id: string) => `/v1/storypot/website/read/${id}`,
    TEAM: "/v1/storypot/team",
    TEAM_INVITE: "/v1/storypot/team/invite",
    TEAM_MEMBER: (id: string) => `/v1/storypot/team/${id}`,
    TEAM_RESEND: (id: string) => `/v1/storypot/team/${id}/resend`,
    CREDITS: "/v1/storypot/credits",
    ACCOUNTS: "/v1/storypot/accounts",
    ACCOUNT: (id: string) => `/v1/storypot/accounts/${id}`,
    ACCOUNT_CONNECT: "/v1/storypot/accounts/connect",
    ACCOUNT_COMPLETE: "/v1/storypot/accounts/complete",
    ACCOUNT_PRETEND: "/v1/storypot/accounts/pretend",
    VIDEO_SHARES: (id: string) => `/v1/storypot/videos/${id}/shares`,
    VIDEO_SHARE_CAPTIONS: (id: string) => `/v1/storypot/videos/${id}/share-captions`,
    SHARE_CANCEL: (shareId: string) => `/v1/storypot/shares/${shareId}/cancel`,
    SHARE_POST_RETRY: (postId: string) => `/v1/storypot/share-posts/${postId}/retry`,
    SHARE_POST_RESOLVE: (postId: string) => `/v1/storypot/share-posts/${postId}/resolve`,
    ADMIN_FAILED_POSTS: "/v1/admin/storypot/failed-posts",
    ADMIN_ORGANISATIONS: "/v1/admin/storypot/organisations",
    ADMIN_ORGANISATION: (tenantId: string) => `/v1/admin/storypot/organisations/${tenantId}`,
    ADMIN_ORGANISATION_CREDITS: (tenantId: string) =>
      `/v1/admin/storypot/organisations/${tenantId}/credits`,
    ADMIN_OPEN_CONTENT: (tenantId: string) =>
      `/v1/admin/storypot/organisations/${tenantId}/open-content`,
    ADMIN_RESEND_OWNER: (tenantId: string, memberId: string) =>
      `/v1/admin/storypot/organisations/${tenantId}/owners/${memberId}/resend`,
    ADMIN_CREDITS: "/v1/admin/storypot/credits",
    ADMIN_ACCESS_LOG: "/v1/admin/storypot/access-log",
    ADMIN_FAILED_JOBS: "/v1/admin/storypot/failed-jobs",
    ADMIN_SETTINGS: "/v1/admin/storypot/settings",
    ADMIN_SETTING: (key: string) => `/v1/admin/storypot/settings/${key}`,
  },
  /** Organisation → Partner sign-on (platform admins only). ally-be docs/partner-sso.md. */
  PARTNER_SSO: {
    TENANT: (tenantId: string) => `/v1/admin/partner-sso/tenants/${tenantId}`,
  },
  INBOX: {
    CONVERSATIONS: "/v1/inbox/conversations",
    COUNTS: "/v1/inbox/counts",
    EVENTS: "/v1/inbox/events",
    THREAD: (chatbotId: string, id: string) =>
      `/v1/inbox/chatbots/${chatbotId}/conversations/${id}`,
    TAKE_OVER: (chatbotId: string, id: string) =>
      `/v1/inbox/chatbots/${chatbotId}/conversations/${id}/take-over`,
    HAND_BACK: (chatbotId: string, id: string) =>
      `/v1/inbox/chatbots/${chatbotId}/conversations/${id}/hand-back`,
    REPLY: (chatbotId: string, id: string) =>
      `/v1/inbox/chatbots/${chatbotId}/conversations/${id}/messages`,
    /** RX1 A5: "this safety reply was wrong". */
    SAFETY_REPORT: (chatbotId: string, id: string, messageId: string) =>
      `/v1/inbox/chatbots/${chatbotId}/conversations/${id}/messages/${messageId}/safety-report`,
    /** WA-A §3: a file on the chat's WhatsApp. */
    ATTACH: (chatbotId: string, id: string) =>
      `/v1/inbox/chatbots/${chatbotId}/conversations/${id}/attachments`,
    /** What the assistant remembers about one person (chunk 8a). */
    MEMORY: (chatbotId: string, contactId: string) =>
      `/v1/inbox/chatbots/${chatbotId}/contacts/${contactId}/memory`,
    MEMORY_LINE: (chatbotId: string, entryId: string) =>
      `/v1/inbox/chatbots/${chatbotId}/memory/${entryId}`,
    FORGET_LINE: (chatbotId: string, entryId: string) =>
      `/v1/inbox/chatbots/${chatbotId}/memory/${entryId}/forget`,
    FORGET_PERSON: (chatbotId: string, contactId: string) =>
      `/v1/inbox/chatbots/${chatbotId}/contacts/${contactId}/forget`,
  },
  /** The mental health resources directory (ally-be src/directory). */
  DIRECTORY: {
    ENTRIES: "/v1/directory/entries",
    ENTRY: (id: string) => `/v1/directory/entries/${id}`,
    ENTRY_COLLECTIONS: (id: string) => `/v1/directory/entries/${id}/collections`,
    COLLECTIONS: "/v1/directory/collections",
    COLLECTION: (id: string) => `/v1/directory/collections/${id}`,
    COLLECTION_ENTRY: (id: string, entryId: string) =>
      `/v1/directory/collections/${id}/entries/${entryId}`,
    COLLECTION_DOMAIN: (id: string) => `/v1/directory/collections/${id}/domain`,
    COLLECTION_DOMAIN_VERIFY: (id: string) => `/v1/directory/collections/${id}/domain/verify`,
    PUBLIC_COLLECTION: (slug: string) =>
      `/v1/public/directory/collections/${encodeURIComponent(slug)}`,
    PUBLIC_DOMAIN: (host: string) => `/v1/public/directory/domains/${encodeURIComponent(host)}`,
  },
  /** The use-case templates before a setup starts (T1). */
  ASSISTANT_TEMPLATES: "/v1/assistant-templates",
  /** Signed-in person's own membership: accept an invite, the responder agreement (Stage 1b). */
  ASSISTANT_MEMBERS: {
    ACCEPT_INVITE: "/v1/assistant-members/invites/accept",
    RESPONDER_AGREEMENT: "/v1/assistant-members/responder-agreement",
  },
  /** The invite link's page, before sign-in. */
  PUBLIC_ASSISTANT_INVITES: {
    PREVIEW: "/v1/public/assistant-invites/preview",
    ACCEPT: "/v1/public/assistant-invites/accept",
  },
  BOT_DRAFTS: {
    LIST: "/v1/bot-drafts",
    /** T1's use-case templates, applied whole during setup (TF1: its own path). */
    TEMPLATE: (id: string) => `/v1/bot-drafts/${id}/use-case`,
    CURRENT: "/v1/bot-drafts/current",
    BY_ID: (id: string) => `/v1/bot-drafts/${id}`,
    EVENTS: (id: string) => `/v1/bot-drafts/${id}/events`,
    PAGES_FOUND: (id: string) => `/v1/bot-drafts/${id}/pages/found`,
    PAGES: (id: string) => `/v1/bot-drafts/${id}/pages`,
    PAGES_UNDO: (id: string, eventId: string) => `/v1/bot-drafts/${id}/pages/${eventId}/undo`,
    MESSAGES_STREAM: (id: string) => `/v1/bot-drafts/${id}/messages/stream`,
    UNDO: (id: string) => `/v1/bot-drafts/${id}/undo`,
    BACK: (id: string) => `/v1/bot-drafts/${id}/back`,
    /** "This isn't right for my business" in setup (Q4 A3). */
    PACK: (id: string) => `/v1/bot-drafts/${id}/pack`,
    DOCUMENTS: (id: string) => `/v1/bot-drafts/${id}/documents`,
    DESCRIPTION: (id: string) => `/v1/bot-drafts/${id}/description`,
    PUBLISH: (id: string) => `/v1/bot-drafts/${id}/publish`,
    /** UX3 Part 2: the new onboarding's place, and screen 5's first questions. */
    ONBOARDING: (id: string) => `/v1/bot-drafts/${id}/onboarding`,
    FIRST_QUESTIONS: (id: string) => `/v1/bot-drafts/${id}/first-questions`,
    /** UX3 Part 2: how the new onboarding goes, for Ally staff. */
    ONBOARDING_METRICS: "/v1/staff/onboarding-metrics",
    ABANDON: (id: string) => `/v1/bot-drafts/${id}/abandon`,
    CHECKUP: (id: string) => `/v1/bot-drafts/${id}/checkup`,
    /** Chat with the draft's real assistant while it is built (split build). */
    TEST: (id: string) => `/v1/bot-drafts/${id}/test`,
    TEST_STREAM: (id: string) => `/v1/bot-drafts/${id}/test/stream`,
    /** Ten likely questions asked of the draft's assistant, each judged (split build). */
    RUN_LIKELY: (id: string) => `/v1/bot-drafts/${id}/run-likely`,
    /** Change the draft by talking: propose, apply, undo (split build). */
    CHANGES_PROPOSE: (id: string) => `/v1/bot-drafts/${id}/changes/propose`,
    CHANGES_APPLY: (id: string) => `/v1/bot-drafts/${id}/changes/apply`,
    CHANGE_UNDO: (id: string, eventId: string) => `/v1/bot-drafts/${id}/changes/${eventId}/undo`,
  },
  WHATSAPP_BOT: {
    // Corpus (ally-be src/knowledge-base)
    DOCUMENTS: "/v1/knowledge-base/documents",
    DOCUMENT_UPLOAD_URL: "/v1/knowledge-base/documents/upload-url",
    DOCUMENT_BY_ID: (id: string) => `/v1/knowledge-base/documents/${id}`,
    DOCUMENT_CONTENT: (id: string) => `/v1/knowledge-base/documents/${id}/content`,
    DOCUMENT_TENANTS: (id: string) => `/v1/knowledge-base/documents/${id}/tenants`,
    DOCUMENT_REINDEX: (id: string) => `/v1/knowledge-base/documents/${id}/reindex`,
    DOCUMENT_ARCHIVE: (id: string) => `/v1/knowledge-base/documents/${id}/archive`,
    DOCUMENT_UNARCHIVE: (id: string) => `/v1/knowledge-base/documents/${id}/unarchive`,
    STATS: "/v1/knowledge-base/stats",
    // Bot (ally-be src/whatsapp)
    // Phone → organisation mappings. Surfaced under User Management, but owned by the bot:
    // a mapping decides which organisation's material a number can be answered from.
    PHONE_MAPPINGS: "/v1/whatsapp/phone-mappings",
    PHONE_MAPPINGS_BULK: "/v1/whatsapp/phone-mappings/bulk",
    PHONE_MAPPING_BY_ID: (id: string) => `/v1/whatsapp/phone-mappings/${id}`,
    TEMPLATES: "/v1/whatsapp/templates",
    TEMPLATE_BY_ID: (id: string) => `/v1/whatsapp/templates/${id}`,
    TEMPLATE_ARCHIVE: (id: string) => `/v1/whatsapp/templates/${id}/archive`,
    TEMPLATES_REORDER: "/v1/whatsapp/templates/reorder",
    TEMPLATES_TEST: "/v1/whatsapp/templates/test",
    TEMPLATE_CUSTOMISE: (id: string) => `/v1/whatsapp/templates/${id}/customise`,
    SETTINGS: "/v1/whatsapp/settings",
    // Organisations' own numbers
    NUMBERS: "/v1/whatsapp/numbers",
    NUMBERS_MANUAL: "/v1/whatsapp/numbers/manual",
    NUMBER_CHECK: (id: string) => `/v1/whatsapp/numbers/${id}/check`,
    NUMBER_SUBSCRIBE: (id: string) => `/v1/whatsapp/numbers/${id}/subscribe`,
    NUMBER_BY_ID: (id: string) => `/v1/whatsapp/numbers/${id}`,
    // All numbers on the assistant home's Overview
    ANALYTICS_OVERVIEW: "/v1/whatsapp/analytics/overview",
    ANALYTICS_TIMESERIES: "/v1/whatsapp/analytics/timeseries",
    ANALYTICS_LANGUAGES: "/v1/whatsapp/analytics/languages",
    ANALYTICS_CORPUS_COVERAGE: "/v1/whatsapp/analytics/corpus-coverage",
  },
  ROLEPLAY_SESSION_LOGS: {
    LIST: "/v1/roleplay-session-logs",
    BY_ID: (id: string) => `/v1/roleplay-session-logs/${id}`,
  },
  AWS_LOGS: {
    LIST: "/v1/aws-logs",
    STREAMS: "/v1/aws-logs/streams",
  },
  MOBILE_RELEASES: {
    RUNS: "/v1/mobile-releases/runs",
    CURRENT_VERSION: "/v1/mobile-releases/current-version",
    TRIGGER: "/v1/mobile-releases/trigger",
    PROMOTE_ANDROID: "/v1/mobile-releases/promote-android",
    ANDROID_PRODUCTION_STATUS: "/v1/mobile-releases/android-production-status",
    IOS_TESTFLIGHT_STATUS: "/v1/mobile-releases/ios-testflight-status",
    IOS_TESTFLIGHT_HISTORY: "/v1/mobile-releases/ios-testflight-history",
    IOS_APP_STORE_REVIEW_HISTORY: "/v1/mobile-releases/ios-app-store-review-history",
    SUBMIT_APP_STORE_REVIEW: "/v1/mobile-releases/submit-ios-app-store-review",
    IOS_WHATS_NEW_SUGGESTION: "/v1/mobile-releases/ios-whats-new-suggestion",
    ANDROID_WHATS_NEW_SUGGESTION: "/v1/mobile-releases/android-whats-new-suggestion",
  },
  APP_VERSION: {
    IOS: "/v1/app-version/ios",
    ANDROID: "/v1/app-version/android",
    UPDATE: "/v1/app-version/app-version",
  },
  SETTINGS: {
    TERMS: "/v1/settings/terms",
    PRIVACY: "/v1/settings/privacy",
    TURN_ENDPOINTING: "/v1/settings/turn-endpointing",
    VALIDATED_AGENT_TURNS: "/v1/settings/validated-agent-turns",
  },
  // MESH1: Assistants admin → Models & routing. Costs toggle + system access, like Pricing & costs.
  MODEL_ROUTER: {
    OVERVIEW: "/v1/admin/model-router",
    LIVE: "/v1/admin/model-router/live",
    JOB_MODELS: (id: string) => `/v1/admin/model-router/jobs/${encodeURIComponent(id)}/models`,
    JOB_ROUTE: (id: string) => `/v1/admin/model-router/jobs/${encodeURIComponent(id)}/route`,
    MODELS: "/v1/admin/model-router/models",
    KEY: "/v1/admin/model-router/key",
    KEY_TEST: "/v1/admin/model-router/key/test",
    EMERGENCY: "/v1/admin/model-router/emergency",
    BENCH_OPTIONS: "/v1/admin/model-router/bench/options",
    BENCH_ESTIMATE: "/v1/admin/model-router/bench/estimate",
    BENCH: "/v1/admin/model-router/bench",
    BENCH_RUNS: "/v1/admin/model-router/bench/runs",
    BENCH_RUN: (id: string) => `/v1/admin/model-router/bench/runs/${encodeURIComponent(id)}`,
    BENCH_CANCEL: (id: string) =>
      `/v1/admin/model-router/bench/runs/${encodeURIComponent(id)}/cancel`,
    // MESH3: safety models per bot (guarded) and the dress rehearsal. MANAGE_COSTS.
    RECIPE: {
      SAFETY: (id: string) =>
        `/v1/admin/model-router/recipe/bots/${encodeURIComponent(id)}/safety-models`,
      CHECKS: (id: string) =>
        `/v1/admin/model-router/recipe/bots/${encodeURIComponent(id)}/safety-models/checks`,
      CHECK: (id: string, checkId: string) =>
        `/v1/admin/model-router/recipe/bots/${encodeURIComponent(id)}/safety-models/checks/${encodeURIComponent(checkId)}`,
      APPLY: (id: string, checkId: string) =>
        `/v1/admin/model-router/recipe/bots/${encodeURIComponent(id)}/safety-models/checks/${encodeURIComponent(checkId)}/apply`,
      RESET: (id: string, job: string) =>
        `/v1/admin/model-router/recipe/bots/${encodeURIComponent(id)}/safety-models/${encodeURIComponent(job)}`,
      REHEARSAL_PLAN: "/v1/admin/model-router/recipe/rehearsal/plan",
      REHEARSAL: "/v1/admin/model-router/recipe/rehearsal",
      /** FX17 A: convert the bots a finished rehearsal matched, by name and count. */
      CONVERT: (runId: string) =>
        `/v1/admin/model-router/recipe/rehearsal/${encodeURIComponent(runId)}/convert`,
      ROLLBACK: (id: string) =>
        `/v1/admin/model-router/recipe/bots/${encodeURIComponent(id)}/rollback`,
    },
  },
  // MESH3: a bot's recipe (a model per part) and its knowledge re-read, for its builder.
  RECIPE: {
    /** MESH3-FX D: which platform switches are on. */
    SWITCHES: "/v1/platform/switches",
    VIEW: (id: string) => `/v1/chatbots/${encodeURIComponent(id)}/recipe`,
    REREAD: (id: string) => `/v1/chatbots/${encodeURIComponent(id)}/recipe/reread`,
  },
  // Cards on the public product roadmap (app.helloally.ai/blog/roadmap), edited
  // from Settings → Roadmap. Same gate as Terms/Privacy: Settings toggle + system access.
  PUBLIC_ROADMAP: {
    ITEMS: "/v1/public-roadmap/items",
    ITEM: (id: string) => `/v1/public-roadmap/items/${id}`,
    ORDER: "/v1/public-roadmap/items/order",
  },
  // The Ally Console (ally-be src/guide, `GuideAdminController`). Every route is under one prefix.
  ALLY_GUIDE: {
    SETTINGS: "/v1/guide/admin/settings",
    OVERVIEW: "/v1/guide/admin/overview",
    THREADS: "/v1/guide/admin/threads",
    THREAD_BY_ID: (threadId: string) => `/v1/guide/admin/threads/${threadId}`,
    THREAD_TRACES: (threadId: string) => `/v1/guide/admin/threads/${threadId}/traces`,
    THREAD_TRANSCRIPT: (threadId: string) => `/v1/guide/admin/threads/${threadId}/transcript`,
    TURN_TRACE: (turnId: string) => `/v1/guide/admin/turns/${turnId}/trace`,
    TURN_PAYLOAD: (turnId: string) => `/v1/guide/admin/turns/${turnId}/payload`,
    RELEASES: "/v1/guide/admin/releases",
    RELEASE_BY_ID: (id: string) => `/v1/guide/admin/releases/${id}`,
    RELEASE_PROMOTE: (id: string) => `/v1/guide/admin/releases/${id}/promote`,
    RELEASE_ROLLBACK: "/v1/guide/admin/releases/rollback",
    RELEASE_ROLLBACK_TARGET: "/v1/guide/admin/releases/rollback-target",
    RELEASE_AUDIT: "/v1/guide/admin/releases/audit",
    RELEASE_CANARY: (id: string) => `/v1/guide/admin/releases/${id}/canary`,
    RELEASE_CANARY_STOP: "/v1/guide/admin/releases/canary/stop",
    PLAYGROUND: "/v1/guide/admin/playground",
    ALERTS: "/v1/guide/admin/alerts",
    ALERTS_CHECK: "/v1/guide/admin/alerts/check",
    ALERTS_COUNTS: "/v1/guide/admin/alerts/counts",
    ALERT_ACK: (id: string) => `/v1/guide/admin/alerts/${id}/ack`,
    BASELINE: "/v1/guide/admin/baseline",
    CRISIS_RESPONSES: "/v1/guide/admin/crisis-responses",
    CRISIS_RESPONSE_BY_ID: (id: string) => `/v1/guide/admin/crisis-responses/${id}`,
    ORG_PROFILE: "/v1/guide/admin/org-profile",
    ORG_CRISIS_RESPONSES: "/v1/guide/admin/org-crisis-responses",
    ORG_CRISIS_RESPONSE_BY_ID: (id: string) => `/v1/guide/admin/org-crisis-responses/${id}`,
    // Configuration plane (plan §7.5).
    CONFIG_SCHEMA: "/v1/guide/admin/config/schema",
    CONFIG_OVERRIDES: "/v1/guide/admin/config/overrides",
    CONFIG_AUDIT: "/v1/guide/admin/config/audit",
    CONFIG_COURSE: (trackId: string) => `/v1/guide/admin/config/course/${trackId}`,
    CONFIG_ORG: "/v1/guide/admin/config/org",
    THREAD_CONFIG: (threadId: string) => `/v1/guide/admin/threads/${threadId}/config`,
    // Advice moderation.
    ADVICE: "/v1/guide/admin/advice",
    ADVICE_MODERATE: (id: string) => `/v1/guide/admin/advice/${id}/moderate`,
    // Learning loop (plan §7.13, §10.5 "Evals").
    EVALUATOR_RUBRIC: "/v1/guide/admin/evaluator/rubric",
    EVALUATOR_SUMMARY: "/v1/guide/admin/evaluator/summary",
    EVALUATOR_KAPPA: "/v1/guide/admin/evaluator/kappa",
    EVALUATOR_RUN: "/v1/guide/admin/evaluator/run",
    REVIEWS: "/v1/guide/admin/reviews",
    REVIEW: (id: string) => `/v1/guide/admin/reviews/${id}`,
    REVIEW_CLAIM: (id: string) => `/v1/guide/admin/reviews/${id}/claim`,
    REVIEW_SUBMIT: (id: string) => `/v1/guide/admin/reviews/${id}/submit`,
    REVIEW_DISMISS: (id: string) => `/v1/guide/admin/reviews/${id}/dismiss`,
    EVAL_SUITES: "/v1/guide/admin/eval-suites",
    EVAL_CASES: "/v1/guide/admin/eval-cases",
    EVAL_CASE_ACCEPT: (id: string) => `/v1/guide/admin/eval-cases/${id}/accept`,
    EVAL_CASE_RETIRE: (id: string) => `/v1/guide/admin/eval-cases/${id}/retire`,
    EVAL_CASE_VARIANTS: (id: string) => `/v1/guide/admin/eval-cases/${id}/variants`,
    RED_TEAM_GENERATE: "/v1/guide/admin/red-team/generate",
    TURN_EVAL_CASE: (turnId: string) => `/v1/guide/admin/turns/${turnId}/eval-case`,
    EVAL_RUNS: "/v1/guide/admin/eval-runs",
    EVAL_RUN: (id: string) => `/v1/guide/admin/eval-runs/${id}`,
    EVAL_RUN_OUTPUTS: (id: string) => `/v1/guide/admin/eval-runs/${id}/outputs`,
    RELEASE_EVAL_RUNS: (id: string) => `/v1/guide/admin/releases/${id}/eval-runs`,
    // Learning loop, second half: delegation, the curator, shadow, the canary's decision, synthetic.
    DELEGATION: "/v1/guide/admin/delegation",
    CURATOR_RUN: "/v1/guide/admin/curator/run",
    PLAYBOOK: "/v1/guide/admin/playbook",
    LESSONS: "/v1/guide/admin/lessons",
    LESSON_APPROVE: (id: string) => `/v1/guide/admin/lessons/${id}/approve`,
    LESSON_REJECT: (id: string) => `/v1/guide/admin/lessons/${id}/reject`,
    LESSON_RETIRE: (id: string) => `/v1/guide/admin/lessons/${id}/retire`,
    LEARNING_AUDIT: "/v1/guide/admin/learning/audit",
    RELEASE_TRAIL: (id: string) => `/v1/guide/admin/releases/${id}/trail`,
    RELEASE_SHADOW: (id: string) => `/v1/guide/admin/releases/${id}/shadow`,
    SHADOW_REPORTS: "/v1/guide/admin/shadow-reports",
    SHADOW_REPORT: (id: string) => `/v1/guide/admin/shadow-reports/${id}`,
    CANARY_DECISION: "/v1/guide/admin/canary/decision",
    SYNTHETIC_RUNS: "/v1/guide/admin/synthetic-runs",
    SYNTHETIC_RUN: (id: string) => `/v1/guide/admin/synthetic-runs/${id}`,
  },
  // Text helpline org settings (platform admin only; EDIT_GLOBAL_SETTINGS).
  HELPLINE_ADMIN: {
    SETTINGS: "/v1/helpline/admin/settings",
  },
  /** Roadmap → Product Manual (ally-be docs/product-manual.md). Gated by `product_manual`. */
  PRODUCT_MANUAL: {
    TREE: "/v1/product-manual/tree",
    PAGE: (slug: string) => `/v1/product-manual/pages/${encodeURIComponent(slug)}`,
    REVERT: (slug: string) => `/v1/product-manual/pages/${encodeURIComponent(slug)}/revert`,
    SEARCH: "/v1/product-manual/search",
    GRAPH: "/v1/product-manual/graph",
    CHANGES: "/v1/product-manual/changes",
    STATE: "/v1/product-manual/state",
    CONVERSATIONS: "/v1/product-manual/conversations",
    CONVERSATION: (id: string) => `/v1/product-manual/conversations/${encodeURIComponent(id)}`,
    CHAT_STREAM: "/v1/product-manual/chat/stream",
    DRAFTS: "/v1/product-manual/drafts",
    DRAFTS_DISMISS: "/v1/product-manual/drafts/dismiss",
    ADMIN_SETTINGS: "/v1/product-manual/admin/settings",
    ADMIN_RUN: "/v1/product-manual/admin/run",
    ADMIN_RUNS: "/v1/product-manual/admin/runs",
    ADMIN_IMPORT: "/v1/product-manual/admin/import",
    ADMIN_PROPOSALS: "/v1/product-manual/admin/proposals",
    ADMIN_PROPOSAL_DISMISS: (id: string) =>
      `/v1/product-manual/admin/proposals/${encodeURIComponent(id)}/dismiss`,
  },
  // The Handbook (ally-be `src/handbook`): `/v1/handbooks/:slug/*`, gated by the `handbook` toggle.
  // No route accepts or returns a filename: a document is a numbered label.
  // The Product Hub's Settings (ally-be `src/product-hub`), every route behind `product_hub`.
  PRODUCT_HUB: {
    // 12-15 (HP11): the product owners' decisions and the draft PRD.
    // Decisions, the one inbox: cards any agent posts, one at a time (ally-be `decision-cards`).
    DECISION_CARD_NEXT: "/v1/product-hub/decision-cards/next",
    DECISION_CARD_COUNT: "/v1/product-hub/decision-cards/count",
    DECISION_CARD_HISTORY: "/v1/product-hub/decision-cards/history",
    DECISION_CARD_ACT: (id: string, act: "answer" | "skip" | "reopen") =>
      `/v1/product-hub/decision-cards/${encodeURIComponent(id)}/${act}`,
    OWNER_DECISIONS: "/v1/product-hub/owner-decisions",
    OWNER_DECISIONS_DECIDED: "/v1/product-hub/owner-decisions/decided",
    OWNER_DECISION: (id: string) => `/v1/product-hub/owner-decisions/${encodeURIComponent(id)}`,
    OWNER_DECISION_ACT: (id: string, act: "accept" | "reject" | "seen" | "not-now" | "send-back") =>
      `/v1/product-hub/owner-decisions/${encodeURIComponent(id)}/${act}`,
    /** 12-29: the shelf of three one-page PRDs, and the metrics they are bets on. */
    SHELF: "/v1/product-hub/shelf",
    SHELF_CHANGE_DECIDE: (id: string) =>
      `/v1/product-hub/shelf/changes/${encodeURIComponent(id)}/decide`,
    SHELF_PRD: (id: string) => `/v1/product-hub/shelf/drafts/${encodeURIComponent(id)}`,
    SHELF_PRD_TALK: (id: string) => `/v1/product-hub/shelf/drafts/${encodeURIComponent(id)}/talk`,
    METRICS: "/v1/product-hub/metrics",
    /** 12-30: the outside organisations and places the agent looks at each week. */
    WATCH_LIST: "/v1/product-hub/watch-list",
    WATCH_ITEM: (id: string) => `/v1/product-hub/watch-list/${encodeURIComponent(id)}`,
    WATCH_LOOK: (id: string) => `/v1/product-hub/watch-list/${encodeURIComponent(id)}/look`,
    METRIC: (id: string) => `/v1/product-hub/metrics/${encodeURIComponent(id)}`,
    METRIC_VALUES: (id: string) => `/v1/product-hub/metrics/${encodeURIComponent(id)}/values`,
    IDEA_OWNER_DECISION: (id: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/owner-decision`,
    /** 12-29: the one page of a person's own PRD, checked before it can be submitted. */
    IDEA_PAGE: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/page`,
    IDEA_DRAFT: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/draft`,
    IDEA_DRAFT_CHANGES: (id: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/draft/changes`,
    SETTINGS: "/v1/product-hub/settings",
    // Chunk 13g: Settings › Hub agent, its runs, and the drafts it writes.
    /** 12-25: the Settings tabs you look after, and a tab's recent edits. */
    SETTINGS_ACCESS: "/v1/product-hub/settings/access",
    SETTINGS_AUDIT: (tab: string) =>
      `/v1/product-hub/settings/audit?tab=${encodeURIComponent(tab)}`,
    SETTINGS_HUB_AGENT: "/v1/product-hub/settings/hub-agent",
    /** Settings › Opportunities. */
    SETTINGS_DECISION_RULES: "/v1/product-hub/settings/decision-rules",
    SETTINGS_DECISION_RULES_VERSIONS: "/v1/product-hub/settings/decision-rules/versions",
    SETTINGS_DECISION_RULES_VERSION: (version: number) =>
      `/v1/product-hub/settings/decision-rules/versions/${version}`,
    /** 12-17: Settings › Models. */
    SETTINGS_MODELS: "/v1/product-hub/settings/models",
    HUB_AGENT_RUNS: "/v1/product-hub/hub-agent/runs",
    HUB_AGENT_TODAY: "/v1/product-hub/hub-agent/today",
    HUB_AGENT_RUN: (id: string) => `/v1/product-hub/hub-agent/runs/${encodeURIComponent(id)}`,
    HUB_AGENT_QUESTIONS: "/v1/product-hub/hub-agent/questions",
    HUB_AGENT_PASS_OPTIONS: "/v1/product-hub/hub-agent/pass-options",
    /** 12-25: what the agent learned, and how its doubts were decided. */
    HUB_AGENT_LESSONS: "/v1/product-hub/hub-agent/lessons",
    HUB_AGENT_LESSON_RESTORE: (id: string) =>
      `/v1/product-hub/hub-agent/lessons/${encodeURIComponent(id)}/restore`,
    HUB_AGENT_LESSON_REMOVE: (id: string) =>
      `/v1/product-hub/hub-agent/lessons/${encodeURIComponent(id)}/remove`,
    HUB_AGENT_RESULTS: "/v1/product-hub/hub-agent/results",
    HUB_AGENT_OVERRULES: "/v1/product-hub/hub-agent/overrules",
    /** Pieces 8-9: candidate cards and the owner's reaction. */
    HUB_AGENT_CANDIDATES: "/v1/product-hub/hub-agent/candidates",
    /** Piece 10: the Hub agent's suggestions and strategy questions. */
    HUB_AGENT_PROPOSALS: "/v1/product-hub/hub-agent/proposals",
    HUB_AGENT_PROPOSAL: (id: string) =>
      `/v1/product-hub/hub-agent/proposals/${encodeURIComponent(id)}`,
    HUB_AGENT_CANDIDATE_REACTION: (id: string) =>
      `/v1/product-hub/hub-agent/candidates/${encodeURIComponent(id)}/reaction`,
    HUB_AGENT_DRAFT: (id: string) => `/v1/product-hub/hub-agent/drafts/${encodeURIComponent(id)}`,
    HUB_AGENT_DRAFT_QUESTION: (id: string, questionId: string, act: "answer" | "pass" | "unsure") =>
      `/v1/product-hub/hub-agent/drafts/${encodeURIComponent(id)}/questions/${encodeURIComponent(questionId)}/${act}`,
    SETTINGS_PEOPLE_OPTIONS: "/v1/product-hub/settings/people-options",
    SETTINGS_GENERAL: "/v1/product-hub/settings/general",
    SETTINGS_ROLES: "/v1/product-hub/settings/roles",
    SETTINGS_ROLE: (id: string) => `/v1/product-hub/settings/roles/${encodeURIComponent(id)}`,
    SETTINGS_ROLE_DELETE: (id: string) =>
      `/v1/product-hub/settings/roles/${encodeURIComponent(id)}/delete`,
    SETTINGS_JOB: (key: string) => `/v1/product-hub/settings/jobs/${encodeURIComponent(key)}`,
    SETTINGS_PIECES: "/v1/product-hub/settings/pieces",
    SETTINGS_PIECE: (id: string) => `/v1/product-hub/settings/pieces/${encodeURIComponent(id)}`,
    SETTINGS_PIECE_CRITERIA: (id: string) =>
      `/v1/product-hub/settings/pieces/${encodeURIComponent(id)}/criteria`,
    SETTINGS_MATRIX: "/v1/product-hub/settings/matrix",
    OLD_ROADMAP_RUNS: "/v1/product-hub/old-roadmap/runs",
    OLD_ROADMAP_RUN: (runId: string) =>
      `/v1/product-hub/old-roadmap/runs/${encodeURIComponent(runId)}`,
    OLD_ROADMAP_RUN_STOP: (runId: string) =>
      `/v1/product-hub/old-roadmap/runs/${encodeURIComponent(runId)}/stop`,
    OLD_ROADMAP_ITEMS: (runId: string) =>
      `/v1/product-hub/old-roadmap/runs/${encodeURIComponent(runId)}/items`,
    OLD_ROADMAP_ITEM: (runId: string, itemId: string) =>
      `/v1/product-hub/old-roadmap/runs/${encodeURIComponent(runId)}/items/${encodeURIComponent(itemId)}`,
    OLD_ROADMAP_IMPORT: "/v1/product-hub/old-roadmap/import",
    OLD_ROADMAP_IMPORT_STOP: (refreshId: string) =>
      `/v1/product-hub/old-roadmap/import/${encodeURIComponent(refreshId)}/stop`,
    IDEAS: "/v1/product-hub/ideas",
    IDEAS_OPTIONS: "/v1/product-hub/ideas/options",
    IDEAS_DICTATION: "/v1/product-hub/ideas/dictation",
    IDEA: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}`,
    IDEA_ACTION: (
      id: string,
      action:
        | "keep-as-note"
        | "make-idea"
        | "start-interview"
        | "reopen"
        | "close"
        | "start-from-chat",
    ) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/${action}`,
    IDEA_LINKS: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/links`,
    IDEA_LINK: (id: string, linkedId: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/links/${encodeURIComponent(linkedId)}`,
    // Piece state and locking (chunk 05).
    PIECES_SUMMARY: "/v1/product-hub/pieces/summary",
    IDEA_PIECES: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/pieces`,
    IDEA_PIECE: (id: string, pieceId: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/pieces/${encodeURIComponent(pieceId)}`,
    // The Idea agent's interview (chunk 06).
    IDEA_INTERVIEW: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/interview`,
    /** Revamp R9: an Opportunity's chat, reopened (ask about it, or tell the Hub what changed). */
    OPPORTUNITY_CHAT: (code: string) =>
      `/v1/product-hub/opportunities/${encodeURIComponent(code)}/chat`,
    /** Revamp R6: an idea's draft PRD margin notes (Ask the Hub, comments). */
    IDEA_NOTES: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/notes`,
    IDEA_NOTE_REPLIES: (id: string, noteId: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}/replies`,
    IDEA_NOTE_RESOLVE: (id: string, noteId: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/notes/${encodeURIComponent(noteId)}/resolve`,
    IDEA_INTERVIEW_QUESTION: (
      id: string,
      questionId: string,
      action: "answer" | "not-sure" | "skip" | "take-back",
    ) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/interview/questions/${encodeURIComponent(questionId)}/${action}`,
    // Passing questions and Needs you (chunk 07).
    NEEDS_YOU: "/v1/product-hub/needs-you",
    NEEDS_YOU_COUNT: "/v1/product-hub/needs-you/count",
    NEEDS_YOU_READ: "/v1/product-hub/needs-you/updates/read",
    NEEDS_YOU_QUESTION: (
      questionId: string,
      action: "people" | "pass" | "send-back" | "answer" | "not-sure" | "skip",
    ) => `/v1/product-hub/needs-you/questions/${encodeURIComponent(questionId)}/${action}`,
    NEEDS_YOU_BET_DECISION: (decisionId: string, action: "accept" | "decline") =>
      `/v1/product-hub/needs-you/decisions/${encodeURIComponent(decisionId)}/${action}`,
    // Opportunities on the Hub's Roadmap (chunk 08).
    ROADMAP: "/v1/product-hub/roadmap",
    OPPORTUNITY: (code: string) => `/v1/product-hub/roadmap/${encodeURIComponent(code)}`,
    OPPORTUNITY_DOCUMENT: (code: string, pieceKey: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/documents/${encodeURIComponent(pieceKey)}`,
    /** The whole PRD: its sections with checks and evidence, and its Markdown. */
    OPPORTUNITY_PRD: (code: string) => `/v1/product-hub/roadmap/${encodeURIComponent(code)}/prd`,
    /** Chunk 10p: the PRD as a written document (a version, the Version menu), and Retry. */
    OPPORTUNITY_PRD_DOCUMENT: (code: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/prd/document`,
    OPPORTUNITY_PRD_DOCUMENT_WRITE: (code: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/prd/document/write`,
    /** 12-10: a person edits one section as Markdown, or reviews the Hub's newer text for it. */
    OPPORTUNITY_PRD_SECTION: (code: string, key: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/prd/document/sections/${encodeURIComponent(key)}`,
    OPPORTUNITY_PRD_SECTION_REVIEW: (code: string, key: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/prd/document/sections/${encodeURIComponent(key)}/review`,
    /** Add a section the idea's type leaves optional, and start its interview. */
    IDEA_ADD_SECTION: (id: string, ideaPieceId: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/interview/sections/${encodeURIComponent(ideaPieceId)}`,
    OPPORTUNITY_LEADER_OPTIONS: (code: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/leader/options`,
    OPPORTUNITY_LEADER: (code: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/leader`,
    // Chunk 10c: the front door (composer, search, activity log).
    COMPOSER: "/v1/product-hub/composer",
    COMPOSER_SWITCH: (id: string) =>
      `/v1/product-hub/composer/decisions/${encodeURIComponent(id)}/switch`,
    COMPOSER_KEEP: (id: string) =>
      `/v1/product-hub/composer/decisions/${encodeURIComponent(id)}/keep`,
    COMPOSER_UNDO: (id: string) =>
      `/v1/product-hub/composer/actions/${encodeURIComponent(id)}/undo`,
    // Chunk 10l: Undo on a bug Home filed.
    COMPOSER_UNDO_BUG: (id: string) =>
      `/v1/product-hub/composer/decisions/${encodeURIComponent(id)}/undo-bug`,
    // Chunk 10f: one composer message in its chat (the composer agent, or the simple rule).
    COMPOSER_TURNS: "/v1/product-hub/composer/turns",
    /** 12-15: my question chats, and one of them. */
    COMPOSER_CHATS: "/v1/product-hub/composer/chats",
    COMPOSER_CHAT: (id: string) => `/v1/product-hub/composer/chats/${id}`,
    /** 12-22: everyone's notes, newest first. */
    /** 12-15: notes from Home's Note kind (read-only; withdraw hides one). */
    NOTES_FEED: "/v1/product-hub/notes/feed",
    NOTE: (id: string) => `/v1/product-hub/notes/${id}`,
    NOTE_MOVE: (id: string) => `/v1/product-hub/notes/${id}/move`,
    NOTE_WITHDRAW: (id: string) => `/v1/product-hub/notes/${id}/withdraw`,
    COMPOSER_AGENT: "/v1/product-hub/composer/agent",
    COMPOSER_TURN_UNDO: (id: string, index: number) =>
      `/v1/product-hub/composer/turns/${encodeURIComponent(id)}/actions/${index}/undo`,
    IDEA_COMPOSER_TURNS: (id: string) =>
      `/v1/product-hub/ideas/${encodeURIComponent(id)}/composer-turns`,
    SEARCH: "/v1/product-hub/search",
    IDEA_ACTIVITY: (id: string) => `/v1/product-hub/ideas/${encodeURIComponent(id)}/activity`,
    OPPORTUNITY_ACTIVITY: (code: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/activity`,
    // Chunk 10d: a Hub-born Opportunity's details, stage, leader and comments.
    ROADMAP_GOALS: "/v1/product-hub/roadmap/goals",
    OPPORTUNITY_ACTION: (code: string, action: string) =>
      `/v1/product-hub/roadmap/${encodeURIComponent(code)}/${action}`,
  },
  // Roleplay Lab (ally-be `src/roleplay-lab`): every route behind the `roleplay_lab` toggle.
  // The one Ally MCP: one `amk_` key for every tool set below (ally-be src/ally-mcp).
  ALLY_MCP: {
    TOOLSETS: "/v1/ally-mcp/toolsets",
    KEYS: "/v1/ally-mcp/keys",
    KEY: (id: string) => `/v1/ally-mcp/keys/${encodeURIComponent(id)}`,
    // Claude Code's endpoint (`amk_` keys, never the admin's session).
    MCP: "/v1/ally-mcp/mcp",
  },
  ROLEPLAY_LAB: {
    ROLEPLAYS: "/v1/roleplay-lab/roleplays",
    INGREDIENTS: "/v1/roleplay-lab/ingredients",
    SESSIONS: "/v1/roleplay-lab/sessions",
    RUNS: "/v1/roleplay-lab/runs",
    RUN: (ref: string) => `/v1/roleplay-lab/runs/${encodeURIComponent(ref)}`,
    RUN_FEEDBACK: (ref: string) => `/v1/roleplay-lab/runs/${encodeURIComponent(ref)}/feedback`,
    RUN_COMMENTS: (ref: string) => `/v1/roleplay-lab/runs/${encodeURIComponent(ref)}/comments`,
    // Releasing Lab roleplays to organizations (staff only; ally-be src/roleplay-lab-release).
    RELEASES: "/v1/roleplay-lab/releases",
    RELEASES_FOR_ORG: (tenantId: string) =>
      `/v1/roleplay-lab/releases/organizations/${encodeURIComponent(tenantId)}`,
    RELEASE_HISTORY: (scenarioId: number) => `/v1/roleplay-lab/releases/${scenarioId}/history`,
    RELEASE_ORGANIZATIONS: (scenarioId: number) =>
      `/v1/roleplay-lab/releases/${scenarioId}/organizations`,
    RELEASE_AUDIENCE: (scenarioId: number, tenantId: string) =>
      `/v1/roleplay-lab/releases/${scenarioId}/organizations/${encodeURIComponent(tenantId)}/audience`,
    RELEASE_WITHDRAW: (scenarioId: number) => `/v1/roleplay-lab/releases/${scenarioId}/withdraw`,
    RELEASE_DEBRIEF: (scenarioId: number) => `/v1/roleplay-lab/releases/${scenarioId}/debrief`,
    /** What the Lab built for a released roleplay, for Studio's view and edit pages. */
    STUDIO_DETAILS: (scenarioId: number) => `/v1/learn/lab-roleplays/${scenarioId}/studio-details`,
    /** Turn a released Lab roleplay into a normal roleplay (stays live). */
    CONVERT: (scenarioId: number) => `/v1/learn/lab-roleplays/${scenarioId}/convert`,
    // Staff sign-off on a Lab roleplay's story version (any staff with Lab access).
    RELEASE_SIGNOFFS: "/v1/roleplay-lab/releases/signoffs",
    RELEASE_SIGNOFF_HISTORY: (roleplayId: string) =>
      `/v1/roleplay-lab/releases/signoffs/${encodeURIComponent(roleplayId)}`,
    // A roleplay's picture, and the voice staff chose for it over the catalog of voices.
    ROLEPLAY_PORTRAIT: (id: string) =>
      `/v1/roleplay-lab/roleplays/${encodeURIComponent(id)}/portrait`,
    ROLEPLAY_VOICE: (id: string) => `/v1/roleplay-lab/roleplays/${encodeURIComponent(id)}/voice`,
    PRACTICE_CALLS: (id: string) =>
      `/v1/roleplay-lab/roleplays/${encodeURIComponent(id)}/practice-calls`,
    VOICES: "/v1/roleplay-lab/voices",
    VOICE_PREVIEW: (voiceId: string) =>
      `/v1/roleplay-lab/voices/${encodeURIComponent(voiceId)}/preview`,
  },
  HANDBOOK: {
    OVERVIEW: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/overview`,
    SOURCES: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/sources`,
    PRESIGN: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/sources/presign`,
    SOURCE: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/sources/${encodeURIComponent(id)}`,
    CONFIRM: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/sources/${encodeURIComponent(id)}/confirm`,
    RETRY: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/sources/${encodeURIComponent(id)}/retry`,
    // Part 2: the update engine, versions, the outline, reader flags and settings.
    PREVIEW: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/updates/preview`,
    RUN_UPDATE: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/updates/run`,
    RUN: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/runs/${encodeURIComponent(id)}`,
    RESUME: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/runs/${encodeURIComponent(id)}/resume`,
    CANCEL: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/runs/${encodeURIComponent(id)}/cancel`,
    VERSIONS: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/versions`,
    VERSION: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/versions/${encodeURIComponent(id)}`,
    RESTORE: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/versions/${encodeURIComponent(id)}/restore`,
    VISIBILITY: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/visibility`,
    OUTLINE: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/outline`,
    CHAPTER: (slug: string, nodeId: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/chapters/${encodeURIComponent(nodeId)}`,
    NODE_HIDDEN: (slug: string, nodeId: string, hidden: boolean) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/nodes/${encodeURIComponent(nodeId)}/${hidden ? "hide" : "unhide"}`,
    GRADE: (slug: string, nodeId: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/nodes/${encodeURIComponent(nodeId)}/grade`,
    FLAGS: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/flags`,
    FLAG: (slug: string, id: string) =>
      `/v1/handbooks/${encodeURIComponent(slug)}/flags/${encodeURIComponent(id)}`,
    SETTINGS: (slug: string) => `/v1/handbooks/${encodeURIComponent(slug)}/settings`,
  },
};

export const ROUTES = {
  LOGIN: "/login",
  /** The emailed team-invite link (`?token=`): public, works signed in or out. */
  ASSISTANT_INVITE: "/assistant-invite",
  MAGIC_VERIFY: "/auth/verify",
  SIMULATION_STUDIO: "/simulation-studio",
  USER_MANAGEMENT: "/user-management",
  MANAGE_EVENTS: "/manage-events",
  CHARACTER_LIBRARY: "/character-library",
  CHARACTER_LIBRARY_INTERVIEW: "/character-library/interview",
  COMPONENT_LIBRARY: "/component-library",
  MANAGE_SCENARIO_VOICES: "/manage-scenario-voices",
  MANAGE_STT_CONFIGS: "/manage-stt-configs",
  MANAGE_LLM_CONFIGS: "/manage-llm-configs",
  MANAGE_LLM_MODEL_CATALOG: "/manage-llm-model-catalog",
  /** Ally admin → Models: models and WhatsApp rates with their prices (CR1, `manage_costs`). */
  BILLING_MODELS: "/billing/models",
  /** Ally admin → Costs: what every assistant costs Ally (CR1, `manage_costs`). */
  BILLING_COSTS: "/billing/costs",
  /** The builder's Credits page (stage 6): "Credits" in the corner menu opens it. */
  MY_CREDITS: "/account/credits",
  /** Ally admin → Credits (stage 6, `manage_costs`). */
  BILLING_CREDITS: "/billing/credits",
  SAFETY_PACKS: "/safety-packs",
  AI_TASKS: "/ai-tasks",
  DEBRIEFS: "/debriefs",
  DEBRIEF_SESSION: (runId: string) => `/debriefs/sessions/${runId}`,
  DEBRIEF_SESSION_LOGS: (runId: string) => `/debriefs/sessions/${runId}/logs`,
  /** The Changes page (the Debrief PM agent's changes, releases, reports and test sets). */
  DEBRIEFS_CHANGES: "/debriefs/changes",
  /** The page's old address (links, emails and notifications sent before 2026-11-18): redirects to Changes. */
  DEBRIEFS_PM_AGENT: "/debriefs/pm-agent",
  DEBRIEFS_SETTINGS: "/debriefs/settings",
  MANAGE_SCENARIO_LANGUAGES: "/manage-scenario-languages",
  MANAGE_LANGUAGE_GLOSSARY: (id: string | number) => `/manage-scenario-languages/${id}/glossary`,
  MANAGE_PROMPTS: "/manage-prompts",
  CREATE_SIMULATION: "/create-simulation",
  SIMULATION_PREVIEW: (id: string | number) => `/simulation-preview/${id}`,
  EDIT_SIMULATION: (id: string | number) => `/create-simulation/edit/${id}`,
  VIEW_SIMULATION: (id: string | number) => `/create-simulation/view/${id}`,
  ORGANIZATION_DETAIL: (id: string | number) => `/user-management/organization/${id}`,
  CREATE_PATH: "/create-path",
  EDIT_PATH: (id: string | number) => `/create-path/edit/${id}`,
  CREATE_CASE: "/create-case",
  CREATE_TRACK: "/create-track",
  EDIT_TRACK: (id: string | number) => `/edit-track/${id}`,
  USER_BADGES: "/user-badges",
  MANAGE_GUARDRAILS: "/manage-guardrails",
  EDIT_CASE: (id: string | number) => `/create-case/edit/${id}`,
  MANAGE_TRANSLATIONS: "/manage-translations",
  MANAGE_TOOLTIPS: "/manage-tooltips",
  ANALYTICS: "/analytics",
  AGENT_TEST_CASES: "/agent-test-cases",
  COMPETENCIES: "/competencies",
  ROLEPLAY_SESSION_LOGS: "/roleplay-session-logs",
  ROLEPLAY_SESSION_LOG_DETAIL: (id: string | number) => `/roleplay-session-logs/${id}`,
  SETTINGS: "/settings",
  LOGS: "/logs",
  MOBILE_RELEASES: "/mobile-releases",
  /** The assistants area (A1): its own space, out of Ally admin's navigation. */
  WHATSAPP_BOT: "/assistants",
  /** The resources directory: its own area like Assistants (no side navigation, its own login). */
  DIRECTORY: "/directory",
  DIRECTORY_COLLECTION: "/directory/collections/:id",
  DIRECTORY_COLLECTION_OF: (id: string) => `/directory/collections/${id}`,
  /** A collection's public landing page. No sign-in. */
  DIRECTORY_PUBLIC: "/d/:slug",
  DIRECTORY_PUBLIC_OF: (slug: string) => `/d/${slug}`,
  /** Bookmarks from before chatbots; redirected to WHATSAPP_BOT. */
  WHATSAPP_BOT_LEGACY: "/whatsapp-bot",
  /** Links from before A1 (`/chatbots`, `/chatbots/:id?section=…`); redirected to `/assistants…`. */
  CHATBOTS_LEGACY: "/chatbots",
  CHATBOT_DETAIL: "/assistants/:botId",
  /** Onboarding (chunk 20a). Static, so it outranks `:botId`. */
  CHATBOT_NEW: "/assistants/new",
  /** Good Bots → Demos (one account only). Static, so it outranks `:botId`. */
  GOOD_BOTS_DEMOS: "/assistants/demos",
  /** Old inbox links (emails): redirected to the assistants home. */
  INBOX: "/inbox",
  /** Staff only: the defaults every chatbot inherits, shared quick replies, library, numbers. */
  ASSISTANT_DEFAULTS: "/admin/assistants-defaults",
  /** Ally staff's one home for running the Assistants product (`/assistants-admin/<section>`). */
  ASSISTANTS_ADMIN: "/assistants-admin",
  /** Ally Storypot: an organisation's own area. No admin sidebar; its own sign-in and header. */
  STORYPOT: "/storypot",
  STORYPOT_INGREDIENTS: "/storypot/ingredients",
  STORYPOT_NEW: "/storypot/new",
  STORYPOT_VIDEOS: "/storypot/videos",
  STORYPOT_TEAM: "/storypot/team",
  STORYPOT_CREDITS: "/storypot/credits",
  STORYPOT_ACCOUNTS: "/storypot/accounts",
  /** Ally staff's Storypot page (`/storypot-admin/<section>`). */
  STORYPOT_ADMIN: "/storypot-admin",
  /** One home for building and running courses and roleplays (`/learning/<section>`). */
  LEARNING: "/learning",
  CHATBOT_NEW_SESSION: (draftId: string) => `/assistants/new/${draftId}`,
  /** There is no sign-up (A1): these redirect to the login screen. */
  SIGN_UP: "/signup",
  SIGN_UP_ALT: "/sign-up",
  TERMS: "/terms",
  PRIVACY: "/privacy",
  // Fully public, no-login gallery of the centralised design-system components.
  DESIGN_SYSTEM: "/design-system",
  /** The old public gallery's address; it now redirects to DESIGN_SYSTEM. */
  DESIGN_SYSTEM_LEGACY: "/designsystem",
  BLOG: "/blog",
  /** Landing pages: the list, and one page open in the editor. */
  LANDING_PAGES: "/landing-pages",
  LANDING_PAGE: "/landing-pages/:id",
  PRODUCT_UPDATES: "/product-updates",
  CRM_CONTACTS: "/contacts",
  /** To-do: the team's shared internal task list. */
  STAFF_TODO: "/todo",
  /** One task's own address: the list with that task open. */
  STAFF_TODO_TASK: (id: string) => `/todo/${id}`,
  AI_LAB: "/ai-lab",
  PRODUCT_ROADMAP: "/product-roadmap",
  /** Roadmap v2's Queue. */
  ROADMAP: "/roadmap",
  /** My drafts: Roadmap's own tab (§4.4). */
  ROADMAP_DRAFTS: "/roadmap/drafts",
  /** Voting: the Queue row's second tab. Pairs of ideas to prioritize; pick one or skip. */
  ROADMAP_VOTING: "/roadmap/voting",
  /** New idea: an empty draft page; the draft and its code exist once there are words (§4.2). */
  ROADMAP_NEW_IDEA: "/roadmap/new",
  /** One idea's page, by code (OPP-388). The read model also accepts the uuid. */
  // US-04: links show IDEA-nnnn; the page reads either form back (storedCode).
  ROADMAP_IDEA: (code: string) => `/roadmap/i/${displayCode(code)}`,
  /**
   * One card from the daily email's pairs, full screen: opening it records the pick. Outside the
   * admin shell and the Roadmap role gate; the server's vote permission decides.
   */
  ROADMAP_PICK: (pickId: string, opportunityId: string) =>
    `/roadmap/pick/${pickId}/${opportunityId}`,
  BUG_HUNTER: "/bug-hunter",
  /** Old address of the PM Agent; it redirects to the Roadmap's Suggested drafts (US-41). */
  PM_AGENT: "/pm-agent",
  /** Roadmap → Suggested drafts: the PM Agent's cards, inside the Roadmap (US-41). */
  ROADMAP_SUGGESTED: "/roadmap/suggested",
  BUG_HUNTER_V2: "/bug-hunter-v2",
  BUG_HUNTER_V2_REPORT: (id: string | number) => `/bug-hunter-v2/${id}`,
  BUILDER: "/builder",
  BUILDER_SESSION: (id: string) => `/builder/${id}`,
  BUILDER_SETTINGS: "/builder/settings",
  BUILDER_DECISIONS: "/builder/decisions",
  // Mission control's full session list (search, archive, start by hand), moved off /builder
  // when the Builder tab became Now · Rules · History.
  BUILDER_ALL_SESSIONS: "/builder/sessions",
  BUILDER_SCOREBOARD: "/builder/scoreboard",
  BUILDER_PIPELINE: "/builder/pipeline",
  BUILDER_KNOWLEDGE: "/builder/knowledge",
  BUILDER_EVAL: "/builder/eval",
  /** Roadmap v2's Agent tab: Builder's pages, mounted under the Roadmap (§4.1). */
  ROADMAP_AGENT: "/roadmap/agent",
  ROADMAP_AGENT_SECTION: (section: string) => `/roadmap/agent/${section}`,
  /** Roadmap v2's Settings tab (Owner). */
  ROADMAP_SETTINGS: "/roadmap/settings",
  /** Roadmap v2's Bugs tab: Bug Hunter's table, read-only. */
  ROADMAP_BUGS: "/roadmap/bugs",
  /** Roadmap v2's Measures (Owner, P8): funnel, stage times, review wait, releases, spend. */
  ROADMAP_MEASURES: "/roadmap/measures",
  /** Roadmap → Product Manual: the reader, its chat and map. */
  ROADMAP_MANUAL: "/roadmap/manual",
  ROADMAP_MANUAL_PAGE: (slug: string) => `/roadmap/manual/${slug}`,
  /** Roadmap → Strategy: the strategy agent's document, its questions (owner) and settings. */
  ROADMAP_STRATEGY: "/roadmap/strategy",
  /** User Interviews, out of the Roadmap into its own sidebar entry (D14). */
  USER_INTERVIEWS: "/user-interviews",
  COURSE_COPILOT: "/course-copilot",
  // Course Lab: courses an agent wrote as files and loaded as drafts, with their check reports.
  COURSE_LAB: "/course-lab",
  // Registered before the session route in RouteLayout: "new" would otherwise match `:sessionId`.
  // Optional `?trackId=` binds the session to an existing course (EDIT mode).
  COURSE_COPILOT_NEW: "/course-copilot/new",
  // Platform admins: success metrics. Static segment, registered before `:sessionId` like `new`.
  COURSE_COPILOT_METRICS: "/course-copilot/metrics",
  COURSE_COPILOT_SESSION: (id: string) => `/course-copilot/${id}`,
  // The Ally Console (ally guide admin). `?tab=` picks the tab; `?thread=` opens the Turn Inspector.
  ALLY_CONSOLE: "/ally",
  // `?view=` (library · insights · settings), `?collection=`, `?chunk=` and `?document=` open
  // their sheets; `?sheet=new|bulk` the add flows.
  CONTEXT_LIBRARY: "/context-library",
  // The Handbook (`handbook` toggle): the staff screen for the public handbook. `?tab=` picks the
  // tab (overview · documents · handbook · versions · settings). The slug is the book's own, `ai` today.
  HANDBOOK: "/book/ai",
  // Roleplay Lab (`roleplay_lab` toggle): play code-authored roleplays by voice.
  ROLEPLAY_LAB: "/roleplay-lab",
  // Connect Claude Code: one key for every Ally tool set you hold (profile menu).
  CONNECT_CLAUDE_CODE: "/connect-claude-code",
  // The Product Hub (`product_hub` toggle). Its own pages live under it: see
  // pages/ProductHub/hubRoutes.ts, the one place its paths are spelled out.
  PRODUCT_HUB: "/product-hub",
  // Evaluator micro-app (public routes; evaluator email+password auth)
  EVALUATE: "/evaluate",
  EVALUATE_RECORDS: "/evaluate/records",
  EVALUATE_RECORD: (assignmentId: string | number) => `/evaluate/records/${assignmentId}`,
};

export const LOCAL_STORAGE_KEYS = {
  ADMIN_ACCESS_TOKEN: "adminAccessToken",
  ADMIN_REFRESH_TOKEN: "adminRefreshToken",
  ADMIN_USER_STATUS: "adminUserStatus",
  ADMIN_IS_AUTHENTICATED: "adminIsAuthenticated",
  PREVIEW_ROOM_DATA: "previewRoomData",
  ROLEPLAY_PREVIEW_ROOM_DATA: "roleplayPreviewRoomData",
  // Evaluator micro-app session (separate from the admin session)
  EVALUATOR_ACCESS_TOKEN: "evaluatorAccessToken",
  EVALUATOR_EMAIL: "evaluatorEmail",
  EVALUATOR_ID: "evaluatorId",
  // Prefix — the copilot session id is stored per spec as `${prefix}:${specId}`
  // so a page refresh can resume the same interview session.
  ROLEPLAY_COPILOT_SESSION_PREFIX: "roleplayCopilotSession",
  // The character-interview-agent session id, so a page refresh mid-interview
  // resumes the same conversation instead of silently starting a new one.
  CHARACTER_INTERVIEW_SESSION_ID: "characterInterviewSessionId",
  // The Course Copilot session being worked on, so a reload resumes it. Cleared on archive.
  COURSE_COPILOT_SESSION_ID: "courseCopilotSessionId",
};

export enum KeyboardKeys {
  KEYDOWN = "keydown",
  BACKSPACE = "Backspace",
  ARROW_LEFT = "ArrowLeft",
  ARROW_RIGHT = "ArrowRight",
  ARROW_UP = "ArrowUp",
  ARROW_DOWN = "ArrowDown",
  ENTER = "Enter",
  ESCAPE = "Escape",
  TAB = "Tab",
  DELETE = "Delete",
  SPACE = " ",
}

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SINGLE_DIGIT_REGEX = /^\d$/;

export const ALLY_URL = "https://www.helloally.ai";
// In-app legal pages (see ROUTES.TERMS / ROUTES.PRIVACY). Opened in a new tab
// via openLinkInNewTab, which resolves the relative path against this origin.
export const ALLY_TERMS_URL = "/terms";
export const ALLY_PRIVACY_POLICY_URL = "/privacy";
export const ALLY_DATA_POLICY_URL = "/privacy";

export const SORT_BY = {
  CREATED_AT: "createdAt",
  UPDATED_AT: "updatedAt",
};

export const SORT_ORDER = {
  ASC: "ASC",
  DESC: "DESC",
};

export const INITIAL_EVENTS_LIMIT = 30;

export const TAG_TYPES = {
  USERS: "users",
  TENANTS: "tenants",
  SESSION_EVENTS: "sessionEvents",
  SESSION_EVENT_TAGS: "sessionEventTags",
  SIMULATION: "simulation",
  SCENARIO_VERSIONS: "scenarioVersions",
  SIMULATION_EVENTS: "simulationEvents",
  SIMULATION_PATHS: "simulationPaths",
  SCENARIO_PATHS: "scenarioPaths",
  EACH_SESSION: "eachSession",
  SIMULATION_CASES: "simulationCases",
  TRIGGER_WARNINGS: "triggerWarnings",
  SCENARIO_VOICES: "scenarioVoices",
  STT_CONFIGS: "sttConfigs",
  LLM_CONFIGS: "llmConfigs",
  LLM_MODEL_CATALOG: "llmModelCatalog",
  BILLING_MODELS: "billingModels",
  BILLING_WHATSAPP_RATES: "billingWhatsAppRates",
  BILLING_COSTS: "billingCosts",
  BILLING_FIXED_COSTS: "billingFixedCosts",
  CREDITS: "credits",
  DIRECTORY_ENTRIES: "directoryEntries",
  DIRECTORY_COLLECTIONS: "directoryCollections",
  CUSTOM_LOGINS: "customLogins",
  PARTNER_SSO: "partnerSso",
  LLM_MODELS: "llmModels",
  SCENARIO_LANGUAGES: "scenarioLanguages",
  LANGUAGE_GLOSSARY: "languageGlossary",
  GLOSSARY_ADHERENCE: "glossaryAdherence",
  SUMMARY_SECTIONS: "summarySections",
  UPDATE_SUMMARY_SECTIONS: "updateSummarySections",
  CUSTOM_FIELD_TYPES: "customFieldTypes",
  CUSTOM_FIELDS_ENABLED: "customFieldsEnabled",
  CHARACTER_LIBRARY_ENABLED: "characterLibraryEnabled",
  PROGRESS_DASHBOARD_ENABLED: "progressDashboardEnabled",
  TEXT_CHAT_ROLEPLAY_ENABLED: "textChatRoleplayEnabled",
  SCRIBE_NOTE_CREATION_ENABLED: "scribeNoteCreationEnabled",
  SCRIBE_VOICE_NOTE_ENABLED: "scribeVoiceNoteEnabled",
  CUSTOM_FIELD_DEFINITIONS: "customFieldDefinitions",
  CHARACTERS: "characters",
  IMAGE_LIBRARY: "imageLibrary",
  IMAGE_STUDIO_HISTORY: "imageStudioHistory",
  IMAGE_STUDIO_CAST_SHEETS: "imageStudioCastSheets",
  PROMPTS: "prompts",
  CONVERSATIONAL_GUARDRAILS: "conversationalGuardrails",
  USER_BADGES: "userBadges",
  I18N_TRANSLATIONS: "i18nTranslations",
  TOOLTIPS: "tooltips",
  HELPER_TAGS: "helperTags",
  FILLER_TAGS: "fillerTags",
  COMPETENCIES: "competencies",
  COMPETENCY_BEHAVIOURS: "competencyBehaviours",
  COMPETENCY_CLUSTERS: "competencyClusters",
  AGENT_TEST_CASES: "agentTestCases",
  ADMIN_TENANTS: "adminTenants",
  SETTINGS: "settings",
  USER_PREFERENCES: "userPreferences",
  ROLEPLAY_SESSION_LOGS: "roleplaySessionLogs",
  COMFORT_AUDIO_LIBRARY: "comfortAudioLibrary",
  WHATSAPP_BOT_DOCUMENTS: "whatsAppBotDocuments",
  WHATSAPP_BOT_STATS: "whatsAppBotStats",
  WHATSAPP_BOT_TEMPLATES: "whatsAppBotTemplates",
  /** Staff-managed use-case templates (Assistants admin → Templates). */
  ASSISTANT_TEMPLATES_ADMIN: "assistantTemplatesAdmin",
  /** Good Bots → Demos: every template with its demo bot. */
  GOOD_BOTS_DEMOS: "goodBotsDemos",
  WHATSAPP_BOT_SETTINGS: "whatsAppBotSettings",
  WHATSAPP_BOT_CONVERSATIONS: "whatsAppBotConversations",
  WHATSAPP_BOT_UNANSWERED: "whatsAppBotUnanswered",
  WHATSAPP_BOT_ANALYTICS: "whatsAppBotAnalytics",
  WHATSAPP_BOT_PHONE_MAPPINGS: "whatsAppBotPhoneMappings",
  WHATSAPP_BOT_NUMBERS: "whatsAppBotNumbers",
  CHATBOTS: "chatbots",
  CHATBOT_DETAIL: "chatbotDetail",
  BOT_DRAFT: "botDraft",
  /** UX3 (U15): the checklist and go-live gate, refreshed after any change. */
  CHECKLIST: "checklist",
  CHECKUP: "checkup",
  SOURCES: "sources",
  SCORECARD: "scorecard",
  INBOX: "inbox",
  CONNECTORS: "connectors",

  // Cohorts (per-organization user grouping). Restrictions are a separate tag so
  // a restriction edit refreshes the content tab without refetching the roster.
  COHORTS: "cohorts",
  COHORT_MEMBERS: "cohortMembers",
  COHORT_RESTRICTIONS: "cohortRestrictions",

  TRACKS_V2: "tracksV2",
  TRACK_TRANSLATIONS: "trackTranslations",
  // Component Library. Also registered in baseApi.ts's `tagTypes` — an
  // unregistered tag is silently ignored and its invalidation never fires.
  COMPONENT_LIBRARY: "componentLibrary",
  // Course discussion moderation. Also registered in baseApi.ts's `tagTypes`.
  COURSE_DISCUSSION: "courseDiscussion",
  BLOGS: "blogs",
  // Landing pages. Also registered in baseApi.ts's `tagTypes`.
  LANDING_PAGES: "landingPages",
  // Ally Storypot. Also registered in baseApi.ts's `tagTypes`.
  STORYPOT: "storypot",
  STORYPOT_ADMIN: "storypotAdmin",
  // Review link and suggestions for one blog post. Also registered in baseApi.ts's `tagTypes`.
  BLOG_REVIEW: "blogReview",
  // Product updates. Also registered in baseApi.ts's `tagTypes`.
  PRODUCT_UPDATES: "productUpdates",
  // Contacts. Also registered in baseApi.ts's `tagTypes`.
  CRM_CONTACTS: "crmContacts",
  // To-do. Also registered in baseApi.ts's `tagTypes`.
  STAFF_TODOS: "staffTodos",
  SUPER_DUPER_ADMINS: "superDuperAdmins",
  // Feature toggles (PLATFORM_ADMIN collapse). Kept apart from USERS/permissions
  // so a toggle-editor save doesn't force an unrelated re-render elsewhere.
  MY_FEATURE_TOGGLES: "myFeatureToggles",
  FEATURE_TOGGLE_REGISTRY: "featureToggleRegistry",
  USER_FEATURE_TOGGLES: "userFeatureToggles",
  PLATFORM_ADMINS: "platformAdmins",
  CLINICAL_ADVISORS: "clinicalAdvisors",
  // Product Roadmap. NOTE: every one of these must ALSO be listed in baseApi.ts's
  // `tagTypes` array — an unregistered tag makes invalidatesTags a silent no-op.
  PRODUCT_ROADMAP_OPPORTUNITIES: "productRoadmapOpportunities",
  PRODUCT_ROADMAP_VOTE_BUDGET: "productRoadmapVoteBudget",
  PRODUCT_ROADMAP_BREADTH: "productRoadmapBreadth",
  PRODUCT_ROADMAP_FACETS: "productRoadmapFacets",
  PRODUCT_ROADMAP_GOALS: "productRoadmapGoals",
  PRODUCT_ROADMAP_STRATEGY_GOALS: "productRoadmapStrategyGoals",
  PRODUCT_ROADMAP_RANK_WEIGHTS: "productRoadmapRankWeights",
  PRODUCT_ROADMAP_STRATEGY_CONTEXT: "productRoadmapStrategyContext",
  PRODUCT_ROADMAP_GOAL_IMPACT: "productRoadmapGoalImpact",
  PRODUCT_ROADMAP_OWNERS: "productRoadmapOwners",
  PRODUCT_ROADMAP_COMMENTS: "productRoadmapComments",
  PRODUCT_ROADMAP_VOTERS: "productRoadmapVoters",
  PRODUCT_ROADMAP_INTERVIEWS: "productRoadmapInterviews",
  PRODUCT_ROADMAP_IDEA_DRAFTS: "productRoadmapIdeaDrafts",
  PRODUCT_ROADMAP_SAVED_VIEWS: "productRoadmapSavedViews",
  PRODUCT_ROADMAP_VIEW_ORDER: "productRoadmapViewOrder",
  // Roadmap v2 (also registered in baseApi.ts's `tagTypes`).
  ROADMAP_V2_ROLES: "roadmapV2Roles",
  ROADMAP_V2_RELEASE: "roadmapV2Release",
  ROADMAP_V2_ROLE: "roadmapV2Role",
  ROADMAP_V2_ITEMS: "roadmapV2Items",
  // PM Agent (also registered in baseApi.ts's `tagTypes`).
  PM_AGENT_STATE: "pmAgentState",
  PM_AGENT_CARDS: "pmAgentCards",
  PM_AGENT_TRACKING: "pmAgentTracking",
  PM_AGENT_SETTINGS: "pmAgentSettings",
  PM_AGENT_MEMORY: "pmAgentMemory",
  PM_AGENT_HISTORY: "pmAgentHistory",
  PM_AGENT_HEALTH: "pmAgentHealth",
  // Strategy Agent (also registered in baseApi.ts's `tagTypes`).
  STRATEGY_AGENT_ME: "strategyAgentMe",
  STRATEGY_AGENT_STATE: "strategyAgentState",
  STRATEGY_AGENT_DOCUMENT: "strategyAgentDocument",
  STRATEGY_AGENT_SETTINGS: "strategyAgentSettings",
  STRATEGY_AGENT_RUNS: "strategyAgentRuns",
  STRATEGY_AGENT_TARGETS: "strategyAgentTargets",
  ANALYTICS_AGENT_CONVERSATIONS: "analyticsAgentConversations",
  ANALYTICS_AGENT_AUDITS: "analyticsAgentAudits",
  ANALYTICS_AGENT_AUTOMATION: "analyticsAgentAutomation",
  ANALYTICS_CHART_PREFERENCES: "analyticsChartPreferences",
  BUG_HUNTER_V2_REPORTS: "bugHunterV2Reports",
  BUG_HUNTER_SETTINGS: "bugHunterSettings",
  // Also registered in baseApi.ts's `tagTypes` — an unregistered tag is
  // silently ignored and its invalidation never fires.
  BUG_HUNTER_MODEL_SETTINGS: "bugHunterModelSettings",
  // Course Copilot's and the character interview's validated-turn switches. Also registered in
  // baseApi.ts's `tagTypes`.
  VALIDATED_AGENT_TURNS: "validatedAgentTurns",
  // MESH1: Assistants admin → Models & routing. Also registered in baseApi.ts's `tagTypes`.
  MODEL_ROUTER: "modelRouter",
  MODEL_BENCH: "modelBench",
  BUG_HUNTER_RUNS: "bugHunterRuns",
  BUG_HUNTER_FINDINGS: "bugHunterFindings",
  BUG_HUNTER_NOTIFICATIONS: "bugHunterNotifications",
  // Bug Hunter's feature map. Also registered in baseApi.ts's `tagTypes`.
  BUG_HUNTER_FEATURE_MAP: "bugHunterFeatureMap",
  // Who owns each orchestration decision point (OPP-0783). Also registered in baseApi.ts's `tagTypes`.
  BUG_HUNTER_DECISION_OWNERS: "bugHunterDecisionOwners",
  // UX Signals scan log. Also registered in baseApi.ts's `tagTypes`.
  UX_SIGNAL_SCANS: "uxSignalScans",
  // Builder. Also registered in baseApi.ts's `tagTypes` — an unregistered tag
  // is silently ignored and its invalidation never fires.
  BUILDER_SESSIONS: "builderSessions",
  BUILDER_SESSION: "builderSession",
  BUILDER_PRD_VERSIONS: "builderPrdVersions",
  BUILDER_SETTINGS: "builderSettings",
  BUILDER_NOTIFICATIONS: "builderNotifications",
  BUILDER_DECISIONS: "builderDecisions",
  BUILDER_EXEMPLARS: "builderExemplars",
  BUILDER_EVAL_FIXTURES: "builderEvalFixtures",
  BUILDER_EVAL_SUITES: "builderEvalSuites",
  BUILDER_NOW: "builderNow",
  BUILDER_UP_NEXT: "builderUpNext",
  BUILDER_HISTORY: "builderHistory",
  BUILDER_RULES: "builderRules",
  BUILDER_THREAD: "builderThread",
  // The assistant copilot. Also registered in baseApi.ts's `tagTypes`.
  ASSISTANT_COPILOT_THREAD: "assistantCopilotThread",
  ASSISTANT_MISTAKES: "assistantMistakes",
  ASSISTANT_COPILOT_CHECK: "assistantCopilotCheck",
  ASSISTANT_CHANGE_HISTORY: "assistantChangeHistory",
  ASSISTANT_CONFIG: "assistantConfig",
  ASSISTANT_INTERVIEW: "assistantInterview",
  // Course Copilot. Also registered in baseApi.ts's `tagTypes`.
  COURSE_COPILOT_SESSIONS: "courseCopilotSessions",
  COURSE_COPILOT_SESSION: "courseCopilotSession",
  COURSE_COPILOT_SOURCES: "courseCopilotSources",
  // Ally Console. Also registered in baseApi.ts's `tagTypes` — an unregistered tag is silently ignored.
  ALLY_GUIDE_SETTINGS: "allyGuideSettings",
  ALLY_GUIDE_RELEASES: "allyGuideReleases",
  ALLY_GUIDE_CRISIS_RESPONSES: "allyGuideCrisisResponses",
  ALLY_GUIDE_ORG_PROFILE: "allyGuideOrgProfile",
  ALLY_GUIDE_ALERTS: "allyGuideAlerts",
  ALLY_GUIDE_BASELINE: "allyGuideBaseline",
  ALLY_GUIDE_CONFIG: "allyGuideConfig",
  ALLY_GUIDE_ADVICE: "allyGuideAdvice",
  ALLY_GUIDE_REVIEWS: "allyGuideReviews",
  ALLY_GUIDE_EVALS: "allyGuideEvals",
  ALLY_GUIDE_NOTES: "allyGuideNotes",
  ALLY_GUIDE_DELEGATION: "allyGuideDelegation",
  ALLY_GUIDE_LESSONS: "allyGuideLessons",
  ALLY_GUIDE_SHADOW: "allyGuideShadow",
  ALLY_GUIDE_SYNTHETIC: "allyGuideSynthetic",
  AI_LAB_SKILLS: "aiLabSkills",
  AI_LAB_VARIABLES: "aiLabVariables",
  AI_LAB_VALUES: "aiLabValues",
  AI_LAB_RUNS: "aiLabRuns",
  AI_LAB_EVALUATORS: "aiLabEvaluators",
  AI_LAB_ASSIGNMENTS: "aiLabAssignments",
  AI_LAB_AUTO_EVALS: "aiLabAutoEvals",
  AI_LAB_QUESTION_SETS: "aiLabQuestionSets",
  // Evaluator portal (separate evaluatorAPI)
  EVAL_ASSIGNMENTS: "evalAssignments",
  // Mobile Releases. Also registered in baseApi.ts's `tagTypes` — an
  // unregistered tag is silently ignored and its invalidation never fires.
  MOBILE_RELEASE_RUNS: "mobileReleaseRuns",
  // Force-update minimum app version (ally-be's app-version module, not
  // mobile-releases — shared with the same admin page though). Also
  // registered in baseApi.ts's `tagTypes`, same caveat as above.
  MIN_APP_VERSION: "minAppVersion",
  // Text helpline org settings. Also registered in baseApi.ts's `tagTypes` — an
  // unregistered tag is silently ignored and its invalidation never fires.
  HELPLINE_ADMIN_SETTINGS: "helplineAdminSettings",
  // Skill experiments (auto-improve on Skills Store). Also registered in
  // baseApi.ts's `tagTypes` — an unregistered tag is silently ignored.
  SKILL_EXPERIMENTS: "skillExperiments",
  DEBRIEF_CONSOLE: "debriefConsole",
  // Also registered in baseApi.ts's `tagTypes`.
  DEBRIEF_EXPERT_REVIEW: "debriefExpertReview",
  NOTIFICATIONS: "notifications",
  // The Voting tab's current pair; answering or skipping invalidates it. Also registered in
  // baseApi.ts's `tagTypes` — an unregistered tag is silently ignored.
  ROADMAP_PAIR_NEXT: "roadmapPairNext",
  // Public roadmap cards (Settings → Roadmap). Also registered in baseApi.ts's
  // `tagTypes` — an unregistered tag is silently ignored.
  PUBLIC_ROADMAP: "publicRoadmap",
  // Context Library. Also registered in baseApi.ts's `tagTypes`.
  CONTEXT_LIBRARY_COLLECTIONS: "contextLibraryCollections",
  CONTEXT_LIBRARY_QUEUE: "contextLibraryQueue",
  CONTEXT_LIBRARY_SOURCES: "contextLibrarySources",
  CONTEXT_LIBRARY_CHUNKS: "contextLibraryChunks",
  CONTEXT_LIBRARY_USE_CASES: "contextLibraryUseCases",
  CONTEXT_LIBRARY_INSIGHTS: "contextLibraryInsights",
  CONTEXT_LIBRARY_LOOPS: "contextLibraryLoops",
  // Builder's "Principles in play", per session. Also registered in baseApi.ts's `tagTypes`.
  BUILDER_PRINCIPLES: "builderPrinciples",
  // Roadmap → Product Manual. Also registered in baseApi.ts's `tagTypes`.
  PRODUCT_MANUAL_TREE: "productManualTree",
  PRODUCT_MANUAL_PAGE: "productManualPage",
  PRODUCT_MANUAL_CHANGES: "productManualChanges",
  PRODUCT_MANUAL_STATE: "productManualState",
  PRODUCT_MANUAL_CONVERSATIONS: "productManualConversations",
  PRODUCT_MANUAL_ADMIN: "productManualAdmin",
  // The Handbook (staff screen). Also registered in baseApi.ts's `tagTypes`.
  HANDBOOK_OVERVIEW: "handbookOverview",
  HANDBOOK_SOURCES: "handbookSources",
  HANDBOOK_RUN: "handbookRun",
  HANDBOOK_VERSIONS: "handbookVersions",
  HANDBOOK_OUTLINE: "handbookOutline",
  HANDBOOK_FLAGS: "handbookFlags",
  HANDBOOK_SETTINGS: "handbookSettings",
  // Roleplay Lab's catalog, runs, Claude Code keys and each roleplay's voice. Also registered in
  // baseApi.ts's `tagTypes`.
  ROLEPLAY_LAB_ROLEPLAYS: "roleplayLabRoleplays",
  ROLEPLAY_LAB_RUNS: "roleplayLabRuns",
  ROLEPLAY_LAB_RELEASES: "roleplayLabReleases",
  ROLEPLAY_LAB_BUILDS: "roleplayLabBuilds",
  COURSE_LAB_BUILDS: "courseLabBuilds",
  ROLEPLAY_LAB_VOICE: "roleplayLabVoice",
  // Your Ally MCP keys (Connect Claude Code). Also registered in baseApi.ts's `tagTypes`.
  ALLY_MCP_KEYS: "allyMcpKeys",
  // The Product Hub's Settings. Also registered in baseApi.ts's `tagTypes`.
  PRODUCT_HUB_SETTINGS: "productHubSettings",
  // The Old Roadmap dry run (chunk 03). Also registered in baseApi.ts's `tagTypes`.
  PRODUCT_HUB_OLD_ROADMAP: "productHubOldRoadmap",
  PRODUCT_HUB_IDEAS: "productHubIdeas",
};

/**
 * Stable identifiers for data-driven tooltips. Each value is the unique
 * `location` slug of a row in the backend `tooltips` table; superadmins edit
 * the text under Manage Tooltips and it renders wherever the matching
 * `location` is consumed (see ToggleSection). Add a key here, wrap the UI with
 * the location, and seed/author the row so it shows up.
 */
export enum TooltipLocation {
  // WhatsApp Bot. Seeded blank + inactive by migration 1892000000010; a superadmin authors the text
  // and enables each under Manage Tooltips. Placed on the controls whose wrong setting is hardest to
  // notice from the screen alone — a threshold that silently declines, a safety net that is off, a
  // retention window that keeps identifiable data indefinitely.
  WA_CRISIS_CLASSIFIER = "wa_crisis_classifier",
  WA_RETENTION_DAYS = "wa_retention_days",
  WA_DECLINE_SIMILARITY = "wa_decline_similarity",
  WA_MIN_SIMILARITY = "wa_min_similarity",
  WA_TRANSLATE_QUERY = "wa_translate_query",
  WA_RATE_LIMIT = "wa_rate_limit",
  WA_CONVERSATION_IDLE = "wa_conversation_idle",
  WA_CORPUS_STATUS = "wa_corpus_status",
  WA_CORPUS_CHUNKS = "wa_corpus_chunks",
  WA_CORPUS_SOURCE_TYPE = "wa_corpus_source_type",
  WA_REVEAL_PHONE = "wa_reveal_phone",
  WA_BLOCK_CONTACT = "wa_block_contact",
  WA_RETRIEVAL_META = "wa_retrieval_meta",
  WA_UNANSWERED_REASON = "wa_unanswered_reason",
  WA_UNANSWERED_SCORE = "wa_unanswered_score",
  WA_USAGE_DECLINE_RATE = "wa_usage_decline_rate",
  WA_USAGE_LANGUAGE_DECLINE = "wa_usage_language_decline",
  WA_USAGE_CORPUS_COVERAGE = "wa_usage_corpus_coverage",

  // Edit Simulation → Basic Settings voice-session toggles
  THINKING_FILLER = "thinking_filler",
  COMFORT_AUDIO = "comfort_audio",
  TRIM_HISTORY = "trim_history",
  FHS_BENCHMARK = "fhs_benchmark",
  CONTINUOUS_BACKCHANNELING = "continuous_backchanneling",
  INTERIM_REPLY = "interim_reply",
  // Edit Simulation → Basic Settings (other toggles). Seeded blank + inactive;
  // superadmins author the text and enable each under Manage Tooltips.
  SESSION_TIMER = "session_timer",
  SCORE = "score",
  // The two post-session tab toggles. The `ai_feedback_summary` (master
  // switch) and `feedback_tab_skills` slugs were dropped on 2026-08-31 when
  // those controls were retired — any Manage Tooltips row a superadmin
  // already authored against them is left in the DB rather than deleted: the
  // Tooltips page lists rows from the DB, not from this enum, so the text
  // stays visible and editable there, it simply no longer attaches to a
  // control. Seeded blank + inactive; superadmins author the text and enable
  // each under Manage Tooltips.
  FEEDBACK_TAB_DEBRIEF = "feedback_tab_debrief",
  FEEDBACK_TAB_TRANSCRIPT = "feedback_tab_transcript",
  ALLOW_PAUSE_RESUME = "allow_pause_resume",
  // Live supervisor notes: an AI supervisor watching the session sends the
  // learner short coaching hints in a Supervisor sidebar tab, and those notes
  // also inform the post-session debrief. Off by default — mid-session
  // feedback suits a novice but breaks the pressure a confident learner
  // practises for, so it is a per-roleplay judgement call.
  SUPERVISOR_NOTES_ENABLED = "supervisor_notes_enabled",
  // Offer the roleplay as a text chat too (opt-in). The field also carries a
  // static fallback tooltip, so this row is optional.
  TEXT_CHAT_ENABLED = "text_chat_enabled",
  // Learner-facing Live events tab. Unlike supervisor notes above,
  // this is on by default (opt-out) — only an explicit false hides it.
  LIVE_TAB_ENABLED = "live_tab_enabled",
  DEFAULT_ORG_VISIBILITY = "default_org_visibility",
  PUBLIC_VISIBILITY = "public_visibility",
  CONVERSATIONAL_GUARDRAILS = "conversational_guardrails",
  CURRENT_STATE = "current_state",
  REMINDERS_ENABLED = "reminders_enabled",
  // Edit Simulation → form fields (seeded disabled; review + enable in Manage Tooltips)
  CHARACTER_PROFILE_SELECTOR = "character_profile_selector",
  CHARACTER_BACKSTORY = "character_backstory",
  CUSTOM_FIELDS = "custom_fields",
  KNOWLEDGE_SOURCES = "knowledge_sources",
  TRIGGER_WARNINGS = "trigger_warnings",
  SESSION_MAX_TIME = "session_max_time",
  EXPERIENCE_MODE_TYPE = "experience_mode_type",
  CHECKLIST_TYPE_VARIANT = "checklist_type_variant",
  LINGUISTIC_STYLE_SAMPLES = "linguistic_style_samples",
  OPENING_DIALOGUE_TEMPLATES = "opening_dialogue_templates",
  AUTO_TERMINATION_RULES = "auto_termination_rules",
  LANGUAGE_VOICE_MAPPING = "language_voice_mapping",
  SESSION_STATES_PROGRESSION = "session_states_progression",
  // Edit Simulation / studio actions
  PUBLISH_SIMULATION_VERSION = "publish_simulation_version",
  UNPUBLISH_SIMULATION = "unpublish_simulation",
  ARCHIVE_SIMULATION = "archive_simulation",
  EVENT_BRANCH_INSTRUCTION = "event_branch_instruction",
  EVENT_TRIGGER_CONDITIONS = "event_trigger_conditions",
}

export const CUSTOM_CHARACTER_ID = "custom";

// Live supervisor notes arrive on their own LiveKit data-channel topic so they
// can never be mistaken for scored coaching events. Must match
// SUPERVISOR_DATA_TOPIC in ally-ai-learn's app/core/supervisor/service.py.
export const SUPERVISOR_TOPIC = "supervisor" as const;
export const SUPERVISOR_NOTE_EVENT_TYPE = "supervisor.note" as const;

// Topics whose packets belong to the scored coaching-event feed. Coaching
// events are published on "events"; AGENT_STATE and the pause/resume control
// packets carry no topic at all. Anything else — notably the v2 "director"
// feed, which has its own observer panel — is dropped rather than folded into
// `events`, where it would silently contribute to the preview's score.
export const EVENT_FEED_TOPICS: readonly (string | undefined)[] = [undefined, "", "events"];
