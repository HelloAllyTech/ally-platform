---
title: Core Concepts
tags: [platform, concepts, glossary, agents, reference]
summary: The vocabulary map of the platform — every core concept as a card (what it is, what it is made of, which code owns it, whether it is live and what gates it) plus the overloaded terms that trip agents up. CI keeps it complete.
last_reconciled: 2026-12-04
---

# Core Concepts

Read this before working in an area you don't know. It answers four questions per concept —
**what is it, what is it made of, where is its code, is it on** — and then sends you to the
page that goes deeper. It is a map, not a manual: data shapes live in
[DATA_SCHEMA](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md),
service internals in the [repo pages](../index.md#repositories), data flow in
[Architecture](architecture.md), counts in [Platform Stats](stats.md), and traps in
[Memory](../memory.md).

**Every module, package, page and feature directory in the monorepo is on a card or in
[Plumbing](#plumbing), and every `FeatureToggleKey` is named on a card.**
`scripts/concepts_lint.py` enforces both on every PR — see
[Keeping this page current](#keeping-this-page-current).

## How to read a card

| Field | Meaning |
|---|---|
| **Is** | One sentence: what it is and who it is for. |
| **Also called / Not to be confused with** | The names it goes by in UI and code, and the look-alikes. Read this line — most wrong turns start with a word that means two things. |
| **Composed of** | Its parts and the other concepts it depends on. |
| **Status** | Its lifecycle state **judged from the code on `master`**, then its gate. Not production state, and not release state — `master` is not live until tagged (see [Releases](#releases)). |
| **Code** | The directories that own it. A directory listed here is claimed by this concept. |
| **Deep doc** | Where to go next. "None yet" is a real gap. |

**Status values** — **Live**: reachable with defaults as shipped. **Dark**: merged but off by
default. **Partial**: some parts built, others explicitly not. **Deprecated**: still in code,
superseded. **Removed**: gone from code but the word still turns up.

**Gates come in five kinds**, and confusing them is a common bug:

| Gate | Scope | Where it lives |
|---|---|---|
| `FeatureToggleKey` | one platform admin | `admin_feature_toggles` rows; see [Admin feature toggle](#admin-feature-toggle) |
| Role permission | one user, via roles | `group_permissions`; see [Roles & permissions](#roles-and-permissions) |
| `PreferenceName` org preference | one organisation | `preference` rows, read fail-closed (absent = off) |
| `global_settings` / `*_settings` row | the whole platform or one subsystem | e.g. `builder_settings`, `pm_agent_settings`, `global_settings.ally_guide` |
| Env var | one deployment | `.env` / ECS-style env; usually a kill switch |

## Overloaded terms

The same word names different things in different places. When you meet one of these, find
out which meaning is in play before you change anything.

| Term | Meanings |
|---|---|
| **Skill** | a prompt in the [Skills Store](#skills-store) · an [AI Lab](#ai-lab) Skill (lab-only template) · the Studio "Skill Version" picker (a main-agent prompt variant) · a foundational [helping skill](#helping-skills) · an [Ally Guide](#ally-guide) skill · a [skill experiment](#auto-improve) · one of the five [SJT](#sjt) skills · a Claude Code skill (`.claude/skills/`) |
| **Contacts** | the admin console's internal [Contacts](#contacts) list (people the Ally team knows; code `crm`, tables `crm_contacts`) · a WhatsApp number list a [good bot](#good-bots) sends to (`ListController.searchContacts`) · the Meta provider's `contacts` payload |
| **Track** | in the UI, "Tracks" = the legacy pathway ([Track](#track), code `scenario-path`) · in code, `track`/`tracks` = Track 2.0 = what the UI calls a [Course](#course) |
| **Simulation / Roleplay / Scenario** | the authored definition is a [Scenario](#scenario); one learner's run of it is a [Roleplay session](#roleplay-session); "Simulation Studio" is the [authoring hub](#simulation-studio) |
| **Session** | [Roleplay session](#roleplay-session) (`scenario_sessions`) · [Builder](#builder) session · [Course Copilot](#course-copilot) session · a sign-in session · a [Good Bot](#good-bots)'s guided session (purpose `session`, script in `chatbots.settings.session`) |
| **Chat** | ally-be `chat` = [Scribe](#scribe) sessions · `helpline` chats = the [Text helpline](#helpline) · `chatbot` = [Good Bots](#good-bots) · `ai-chat` = a model provider layer ([Model catalog](#model-catalog)) · text-chat roleplays ([Roleplay session](#roleplay-session)) |
| **Helpline** | `ally-helpline-dashboard` is the **whole** learner/counsellor web app (and the old `helpline-v*` tag) · the [Text helpline](#helpline) is one product inside it |
| **Builder** | the engineering [Builder](#builder) agent · ally-ai `builder` = the [Good Bots](#good-bots) onboarding guide · the Builder role in [Roadmap](#roadmap) v2 |
| **PM agent** | the product [PM Agent](#pm-agent) (ally-be `pm-agent`) · the [Debrief agent](#debrief-agent)'s own PM agent (ally-ai `pm_agent`) |
| **Guide** | the [Ally Guide](#ally-guide) tutor · the wiki's [Cross-Repo Agent Guide](agent-guide.md) (a doc for agents) |
| **Debrief** | today's [Debrief](#debrief) (live) · the [Debrief agent](#debrief-agent) family (dark). Two entities are both called `DebriefFeedback`: `debrief_feedback` vs `debrief_run_feedback` |
| **Review** | [Session review](#session-review) (human peers) · expert review in the [Debrief agent](#debrief-agent) console · PR review in [Builder](#builder) / [Bug Hunter](#bug-hunter) |
| **Counselor / client** | in roleplay code the **learner** is the counselor/helper (`counselorId`) and the AI is the client; in [Scribe](#scribe) the counsellor is a real practitioner |
| **Inbox** | the [Good Bots](#good-bots) conversation inbox — not bug reports ([Report a bug](#report-a-bug)) |
| **Community** | the leaderboard and practice streaks ([Badges, streaks & leaderboard](#badges-and-leaderboard)); on mobile, a link to an external site. There is no community feed |
| **Roadmap** | the internal [Roadmap](#roadmap) (opportunities, votes) · the public roadmap page ([Public content](#public-content)) |
| **To-do** | the admin console's shared [To-do](#to-do) list (code `staff-todo`, tables `staff_todos`) · the Roadmap's **My To Do** tab (ideas you lead; route value `my-todo`) |
| **Component Library** | course item templates ([Component Library](#component-library)) · not the admin DesignSystem page (a UI-kit gallery) |
| **Guardrail** | admin-managed [Conversational guardrails](#guardrails) · the branching instructions the ally-ai-learn docs also call guardrails ([Scenario event](#scenario-event)) · the speaking guardrails ingredient (`ING-009`) a [Roleplay Lab](#roleplay-lab) roleplay's actor follows |
| **Lab** | [AI Lab](#ai-lab) (prompt experiments; `ally-be/src/lab`, `lab_*` tables) · [Roleplay Lab](#roleplay-lab) (play code-authored roleplays by voice; `lab-` LiveKit rooms) |
| **Recipe** | the [Good Bots](#good-bots) recipe registry (`assistant-copilot/recipes`, named sets of lever values a template is built from) · a [Roleplay Lab](#roleplay-lab) roleplay, built from shared ingredients (`ING-001`…) |

## Learning product

### Tenant / Organisation
<!-- concept: tenant -->
**Is:** A customer organisation — the isolation boundary for users, sessions and data, and the unit content is assigned to.
**Also called:** organisation, org, `tenantId`, tenant `code` · **Not to be confused with:** cohorts (sub-groups inside one tenant); `groups` (RBAC roles); a test organisation (`isTestOrganization`, excluded from analytics). Some columns hold the tenant **code** (e.g. `preference.relatedId`) where others hold the uuid.
**Composed of:** `tenants` (unique code, status, branding). Content reaches a tenant through `*_tenants` joins for [Scenario](#scenario), [Case](#case), [Course](#course) and [Track](#track), then **cohorts** narrow it — their restriction rows only ever subtract. Org-level switches are `preference` rows. Tenants define custom fields on [Scribe](#scribe) notes; `places` is shared geo reference data. Branding is edited by the org admin in the learner app and served publicly by code.
**Status:** Live — gate: none; admin surfaces `FeatureToggleKey.USERS`, `FeatureToggleKey.ORG_DETAIL_CONTENT_TABS`
**Code:** `ally-be/src/tenant/` · `ally-be/src/cohort/` · `ally-be/src/custom-fields/` · `ally-be/src/place/` · `ally-web/apps/ally-admin-dashboard/src/pages/OrganizationDetail/` · `ally-web/apps/ally-helpline-dashboard/src/pages/org-branding/`
**Deep doc:** [DATA_SCHEMA §3.1](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md) · [Architecture](architecture.md)

### Roles & permissions
<!-- concept: roles-and-permissions -->
**Is:** Ally's RBAC: named roles carry permission strings, and ally-be guards check them on every route.
**Also called:** groups, `UserRole`, `roles[]`, permissions (`view:admin:…`), `allowedRoles` · **Not to be confused with:** cohorts; [Admin feature toggles](#admin-feature-toggle) (a per-admin layer on top); the single collapsed `role` the API also returns — it cannot represent a multi-role account, so gate on `roles[]` or permissions, never a role name.
**Composed of:** `groups` → `group_permissions` → `permissions`, plus `user_groups`. App roles LEARNER, COUNSELOR, CLIENT; `ADMIN` is a tenant's org admin; `PLATFORM_ADMIN` is Ally staff and replaced the old SUPER_ADMIN tiers (check `PLATFORM_TIER_ROLES`, not `SUPER_ADMIN_ROLES`); additive roles such as LISTENER, HELPLINE_SUPERVISOR, CLINICAL_ADVISOR, DEBRIEF_OWNER and the reviewer roles. Platform admins can be held to a tenant allowlist. Guards: `@AuthPermissions`, `@RequireFeatureToggle`, `@OrgScopedRoute`, `@PlatformWidePermissions`.
**Status:** Live — gate: none; managing admins needs `FeatureToggleKey.ADMIN_USER_MANAGEMENT`, the tenant allowlist `FeatureToggleKey.MULTI_TENANT_ALLOWLIST_MANAGEMENT`
**Code:** `ally-be/src/auth/` · `ally-be/src/authorization/` · `ally-be/src/common/constants/user.constants.ts`
**Deep doc:** [Login allowedRoles](login-allowed-roles.md) · [DATA_SCHEMA §3.1](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Admin feature toggle
<!-- concept: admin-feature-toggle -->
**Is:** A per-admin-user on/off switch that decides which admin-console surfaces one platform admin can reach — the fine-grained layer under the single `PLATFORM_ADMIN` role.
**Also called:** feature toggle, `FeatureToggleKey`, `admin_feature_toggles` · **Not to be confused with:** org preferences (`PreferenceName`), `global_settings` rows, env flags, permissions — see the gate table above.
**Composed of:** One registry, `admin-feature-toggle.constants.ts` (key, label, `defaultEnabled`, `platformOnly`, `orgScopedRoutesOnly`), served to ally-web from `GET /v1/authorization/feature-toggles/registry`. One row per (user, key); a missing row is off unless the key is `defaultEnabled`. Enforced by `FeatureToggleGuard` + `@RequireFeatureToggle` and by `requiredFeature` on admin routes — some keys are enforced only in ally-web. A new key stays off for existing admins unless a migration backfills it. Tenant ADMINs never hold toggles. `ally-be/src/settings/` holds the other two switch stores (global settings and org preferences). Two keys gate no feature: `FeatureToggleKey.OPERATIONAL_ADMIN_ACTIONS` fences cross-tenant bulk actions and AI-vs-AI test sessions; `FeatureToggleKey.SIDEBAR_HOVER_EXPAND` is a sidebar preference.
**Status:** Live — gate: holders of `FeatureToggleKey.ADMIN_USER_MANAGEMENT` edit others' toggles
**Code:** `ally-be/src/authorization/constants/admin-feature-toggle.constants.ts` · `ally-be/src/auth/guards/feature-toggle.guard.ts` · `ally-be/src/settings/`
**Deep doc:** none yet — the route-by-route map is pinned in `ally-be/src/authorization/constants/test/admin-tab-toggle-gates.spec.ts`

### User
<!-- concept: user -->
**Is:** A person with an Ally account, scoped to one [Tenant](#tenant): a learner, a counsellor, a tenant admin, or Ally staff.
**Also called:** learner, counsellor/counselor, helper, admin, "Ally admin" (platform staff) · **Not to be confused with:** a role — a user's "type" is just the roles it holds; anonymous helpline talkers and Guide visitors, who have no account.
**Composed of:** `users` (status, profile completion, terms acceptance, `lastActiveAt`), preferences and role memberships. Sign-in by OTP, magic link, Google or Apple, filtered by the client-supplied `allowedRoles`. Staff can impersonate. Suspended users land on a dedicated screen. User Management lists organisations and users; its "Ally admins" tab grants `PLATFORM_ADMIN` and edits [toggles](#admin-feature-toggle).
**Status:** Live — gate: none; admin tab `FeatureToggleKey.USERS` (defaultEnabled)
**Code:** `ally-be/src/user/` · `ally-web/apps/ally-admin-dashboard/src/pages/UserManagement/` · `ally-web/apps/ally-admin-dashboard/src/pages/SuperAdmins/` · `ally-web/apps/ally-admin-dashboard/src/pages/Login/` · `ally-web/apps/ally-admin-dashboard/src/pages/MagicLinkVerify/` · `ally-web/apps/ally-helpline-dashboard/src/pages/auth/` · `ally-web/apps/ally-helpline-dashboard/src/pages/magic-link-verify/` · `ally-web/apps/ally-helpline-dashboard/src/pages/impersonate/` · `ally-web/apps/ally-helpline-dashboard/src/pages/complete-profile/` · `ally-web/apps/ally-helpline-dashboard/src/pages/suspended-user/` · `ally-web/apps/ally-helpline-dashboard/src/pages/access-denied/` · `ally-mobile/lib/features/auth/` · `ally-mobile/lib/features/account/` · `ally-mobile/lib/features/suspended/`
**Deep doc:** [Login allowedRoles](login-allowed-roles.md) · [DATA_SCHEMA §3.1](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Scenario
<!-- concept: scenario -->
**Is:** An authored roleplay definition — the AI character, how it behaves, and what the learner practises. Learners run it as [Roleplay sessions](#roleplay-session).
**Also called:** simulation, roleplay, sim (UI "Roleplays"/"Simulations"; code `scenario`, module `learn`) · **Not to be confused with:** Roleplay Studio v2 / AgentV2 / `roleplay_specs` (Removed); a [Case](#case) or [Course](#course) that contains scenarios; a scenario report ([Scoring](#scoring)).
**Composed of:** A `scenarios` row (prompt, states, flags, difficulty, competencies) with per-language translations and trigger warnings; a library character (persona + one voice per language from the `scenario_voices` catalog); a cover image ([Image studio](#image-studio)); [Scenario events](#scenario-event) and behaviour instructions. Versioned DRAFT → PUBLISHED → ARCHIVED; the published version is copied into `scenarios`. Visible per tenant, narrowed by cohorts. `ally-be/src/learn/` is the catch-all module that also hosts competencies, configs and test cases.
**Status:** Live — gate: none for learners. Authoring: `FeatureToggleKey.CREATE_ROLEPLAYS`, `FeatureToggleKey.CHARACTER_LIBRARY`, `FeatureToggleKey.SCENARIO_VOICES`; tenant admins reach the character library only with the org preference `CHARACTER_LIBRARY_ENABLED`
**Code:** `ally-be/src/learn/` · `ally-be/src/scenario-character/` · `ally-be/src/scenario-cover-image-library/` · `ally-be/src/voice-preview/` · `ally-ai-learn/app/core/scenario/` · `ally-web/apps/ally-admin-dashboard/src/pages/CreateSimulation/` · `ally-web/apps/ally-admin-dashboard/src/pages/CharacterLibrary/` · `ally-web/apps/ally-admin-dashboard/src/pages/ScenarioVoices/` · `ally-web/apps/ally-helpline-dashboard/src/pages/learn/` · `ally-web/apps/ally-helpline-dashboard/src/pages/scenario/` · `ally-web/apps/ally-helpline-dashboard/src/pages/character-library/` · `ally-mobile/lib/features/simulations/`
**Deep doc:** [Scenario engine](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/09-scenario-engine.md) · [Scenario versioning smoke test](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/scenario-versioning-smoke-test.md) · [DATA_SCHEMA §3.2](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Scenario event
<!-- concept: scenario-event -->
**Is:** A detectable moment in a roleplay — a phrase, behaviour, timer or score condition — that, when it fires, scores the session, shows live feedback, steers the character or ends the session.
**Also called:** event, session event, detection, branching instruction (the steering kind) · **Not to be confused with:** behaviour instructions (a sibling detector scoring a flat ±10); NestJS emitter events; PostHog events; admin [Guardrails](#guardrails).
**Composed of:** `session_events` (the reusable library, admin Events tab) → `scenario_events` (attached to one [Scenario](#scenario)) → `scenario_session_events` (what fired). In ally-ai-learn each event has a detection type — sentence or semantic similarity, LLM binary classifier, time, score threshold, combination, utterance length / interruption / paraphrase, guardrail. Fired events commit scores ([Scoring](#scoring)); branching instructions inject text into the character's reply; termination events end the session.
**Status:** Live — gate: none; the library tab needs `FeatureToggleKey.EVENTS` (defaultEnabled)
**Code:** `ally-be/src/session-event/` · `ally-ai-learn/app/core/events/` · `ally-ai-learn/app/core/branching_instructions/` · `ally-web/apps/ally-admin-dashboard/src/pages/EventManagement/`
**Deep doc:** [Event system](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/03-event-system.md) · [Event types](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/04-event-types-reference.md) · [Branching instructions](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/10-branching-instructions.md)

### Roleplay session
<!-- concept: roleplay-session -->
**Is:** One learner's live practice conversation with a scenario's AI character, from room creation to end — voice by default, typed where enabled.
**Also called:** simulation, roleplay, scenario session (`scenario_sessions`) · **Not to be confused with:** an admin preview (a `preview-*` room, no session row); a scenario report run; an [Ally Guide](#ally-guide) voice session. In session code the learner is the "counselor" (`counselorId`) and the AI is the "client".
**Composed of:** ally-be creates a LiveKit room and dispatches the ally-ai-learn worker, which plays the [Scenario](#scenario) through the [Voice agent pipeline](#voice-agent-pipeline). Turns, fired [events](#scenario-event) and metrics return over SQS ([Queues](#queues-and-jobs)). Ending emits the completion event that drives [Scoring](#scoring), [Debrief](#debrief), [XP](#xp-and-levels) and course progress. Sweepers mark stranded sessions ABANDONED.
**Status:** Live — gate: none. Text chat needs the org preference `TEXT_CHAT_ROLEPLAY_ENABLED` plus the scenario's `textChatEnabled`; the session-log viewer needs `FeatureToggleKey.ROLEPLAY_SESSION_LOGS`
**Code:** `ally-be/src/livekit/` · `ally-be/src/roleplay-session-logs/` · `ally-web/apps/ally-helpline-dashboard/src/pages/simulation/` · `ally-web/apps/ally-admin-dashboard/src/pages/LiveSimulationPreview/` · `ally-web/apps/ally-admin-dashboard/src/pages/RoleplaySessionLogs/` · `ally-mobile/lib/features/roleplay/`
**Deep doc:** [Worker lifecycle](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/01-worker-lifecycle.md) · [Text-chat roleplays](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/text-chat.md) · [DATA_SCHEMA §3.3](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Scoring & scenario report
<!-- concept: scoring -->
**Is:** How a roleplay is scored and gated — plus two LLM judges that grade the AI character, not the learner.
**Also called:** session score, minimum score, completion logic, actor evaluation · **Not to be confused with:** [XP](#xp-and-levels), which never pays for score; the [Debrief](#debrief); [Session review](#session-review).
**Composed of:** **Session score** — the sum of fired [event](#scenario-event) and behaviour-instruction scores on `scenario_sessions.score`; unbounded and author-defined, so not comparable across scenarios. **Gates** — `meetsMinimumScore` (0 means no gate) serves [Course](#course) completion logic (score / duration / both / participation), [Track](#track) and [Case](#case). **Scenario report** — an admin-run simulated conversation between the character and an AI counsellor, judged on fixed metrics. **Actor evaluation** — judges the character in a real session against [agent test cases](#agent-testing).
**Status:** Live — gate: none
**Code:** `ally-ai-learn/app/core/scoring/` · `ally-ai-learn/app/core/scenario_report/` · `ally-ai-learn/app/core/scenario_session_evaluation/` · `ally-be/src/scenario-report/` · `ally-be/src/common/util/progression.util.ts`
**Deep doc:** [DATA_SCHEMA §3.4](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Session review
<!-- concept: session-review -->
**Is:** Human peer and supervisor review of a learner's roleplay or a counsellor's [Scribe](#scribe) session: the session is shared, reviewers comment on exact transcript lines in threads and react.
**Also called:** Review tab, shared for review, reactions, `scenario-session-reviews` / `scribe-session-reviews` · **Not to be confused with:** expert review in the [Debrief agent](#debrief-agent) console; the AI [Debrief](#debrief).
**Composed of:** A shared base in ally-be `review` (review → thread anchored to a transcript selection → comment → reaction, read status, access policy), specialised for [Roleplay sessions](#roleplay-session) and for Scribe chats. Reviewers hold SIMULATION_REVIEWER or SCRIBE_REVIEWER. Comments earn `PEER_COMMENT` [XP](#xp-and-levels) (with a substance floor and daily cap) and [badges](#badges-and-leaderboard); reactions earn badges only.
**Status:** Live — gate: permissions `VIEW_SIMULATION_REVIEWS` / `VIEW_SCRIBE_REVIEWS`
**Code:** `ally-be/src/review/` · `ally-be/src/scenario-session-review/` · `ally-be/src/scribe-session-review/` · `ally-web/apps/ally-helpline-dashboard/src/pages/review/` · `ally-web/apps/ally-helpline-dashboard/src/pages/review-details/` · `ally-mobile/lib/features/reviews/` · `ally-mobile/lib/features/reactions/`
**Deep doc:** [DATA_SCHEMA §3.6](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Debrief
<!-- concept: debrief -->
**Is:** The post-roleplay coaching feedback a learner reads beside the transcript — what went well, what to work on. This is what learners get today.
**Also called:** feedback, post-simulation summary, Debrief tab, "today's debrief" · **Not to be confused with:** the [Debrief agent](#debrief-agent) (the newer generator, Dark); a scenario report; live supervisor notes.
**Composed of:** At session end ally-be calls ally-ai `POST /api/v1/summary/scenario/evaluate` (AI task `scenario-evaluation`, prompt in the [Skills Store](#skills-store)) over the [Roleplay session](#roleplay-session) transcript. Learners rate it and comment (`debrief_feedback`). A scenario can hide its Debrief tab. For an organisation switched onto the Debrief agent, that agent's output fills the same tab.
**Status:** Live — gate: none
**Code:** `ally-be/src/debrief-feedback/` · `ally-ai/app/api/v1/endpoints/summary.py` · `ally-ai/app/core/summaries/` · `ally-web/apps/ally-helpline-dashboard/src/pages/post-simulation-summary/`
**Deep doc:** [Debrief Agent](debrief-agent.md)

### Debrief agent
<!-- concept: debrief-agent -->
**Is:** The multi-agent system built to write, check and improve each learner's debrief, with a console where clinical experts review results.
**Also called:** Debrief family, Debrief console (admin "Debriefs"), debrief graph, Ask Ally · **Not to be confused with:** today's [Debrief](#debrief); the product [PM Agent](#pm-agent) — ally-ai `pm_agent` is this family's own PM agent.
**Composed of:** ally-ai's LangGraph debrief graph (safety reader, analyst, guidance, writer, checks, evaluator) and optional orchestrator; Ask Ally, which answers learners' replies under a debrief; an independent quality judge ([Quality evals](#quality-evals)); expert verdicts from CLINICAL_ADVISOR holders; releases that pin [Skills Store](#skills-store) prompts and models; a PM agent proposing changes. ally-be (`debrief_runs` and related tables) is the system of record.
**Status:** Dark — gate: a per-organisation `live` override in `agent_config_overrides` (none by default) and env `DEBRIEF_AGENT_MODE` (`off` stops it). The console opens with `FeatureToggleKey.ANALYTICS`; `FeatureToggleKey.DEBRIEF_CLINICAL_SIGN_OFF` now only routes escalation notices despite its name; `FeatureToggleKey.DEBRIEF_SCHEDULES` controls job schedules
**Code:** `ally-be/src/debrief/` · `ally-ai/app/core/debrief/` · `ally-ai/app/core/debrief_graph/` · `ally-ai/app/core/ask_ally/` · `ally-ai/app/core/pm_agent/` · `ally-web/apps/ally-admin-dashboard/src/pages/Debriefs/`
**Deep doc:** [Debrief Agent](debrief-agent.md) · [Contract](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/debrief-harness/CONTRACT.md)

### Case
<!-- concept: case -->
**Is:** A fixed, ordered set of roleplays a learner works through as one case, with a message at each step.
**Also called:** case (`cases`) · **Not to be confused with:** a scenario's "case card" on the learner app; "case memory" (a [Debrief agent](#debrief-agent) step); a helpline chat.
**Composed of:** `cases` → `case_items`, each a [Scenario](#scenario) with an order, optional message and minimum score; progress in `case_sessions`. Visible per [Tenant](#tenant) and cohort. Shares the score gate with [Track](#track) and [Course](#course), and can itself be an item inside a Course.
**Status:** Live — gate: none for learners; authoring needs `FeatureToggleKey.CREATE_CASES` (defaultEnabled)
**Code:** `ally-be/src/case/` · `ally-web/apps/ally-admin-dashboard/src/pages/CreateCase/` · `ally-web/apps/ally-helpline-dashboard/src/pages/case-track-details/`
**Deep doc:** [DATA_SCHEMA §3.5](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Track (legacy Learning Pathway)
<!-- concept: track -->
**Is:** The original ordered list of roleplays a learner works through, superseded by [Course](#course).
**Also called:** "Tracks" (Studio tab, "Create Track"), pathway, Learning Pathway, scenario path (code `scenario-path`, route `/pathway/:id`) · **Not to be confused with:** Track 2.0 (the `tracks` table), which is the [Course](#course).
**Composed of:** `scenario_paths` → `scenario_path_items` (each a [Scenario](#scenario)), visible per tenant; learner runs in `scenario_path_sessions`, gated by `meetsMinimumScore`. Shares the learner detail page with [Case](#case).
**Status:** Deprecated — gate: none for learners; the Studio's Create button shows only for the retired collapsed role `SUPER_DUPER_ADMIN`, so creation is effectively frozen
**Code:** `ally-be/src/scenario-path/` · `ally-web/apps/ally-admin-dashboard/src/pages/CreatePath/`
**Deep doc:** [DATA_SCHEMA §3.2](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Course
<!-- concept: course -->
**Is:** A structured learning programme a learner enrols in and completes in order — sections of mixed items: roleplays, cases, quizzes, articles, videos, journals, games and more.
**Also called:** Track 2.0 (code `track`, tables `tracks`/`track_*`), "Courses" in the UI · **Not to be confused with:** the legacy [Track](#track); the [Ally Guide](#ally-guide) journey through a course. Certification is planned, not in code.
**Composed of:** `tracks` → `track_sections` → `track_items` (ROLEPLAY → [Scenario](#scenario), CASE → [Case](#case)); enrolments with pre-created `track_item_progress` rows and sequential unlock; a roleplay type per roleplay item — Trial (no gate), Practice (score and/or duration, retryable) or Assessment (one valid attempt once the learner takes a minimum number of turns; optional pass mark; results can be withheld from the learner; a PRE and a POST can be paired, the POST locked until the PRE is submitted, for a per-learner pre→post gain) ([Scoring](#scoring)); quiz, journal and annotation attempts; translations; per-tenant and cohort visibility; a public share link with a story landing page; per-item discussions; reusable item templates ([Component Library](#component-library)).
**Status:** Live — gate: none for learners; authoring needs `FeatureToggleKey.CREATE_COURSES` (defaultEnabled)
**Code:** `ally-be/src/track/` · `ally-be/src/course-discussion/` · `ally-web/apps/ally-admin-dashboard/src/pages/CreateTrack/` · `ally-web/apps/ally-helpline-dashboard/src/pages/track-overview/` · `ally-web/apps/ally-helpline-dashboard/src/pages/track-player/` · `ally-web/apps/ally-helpline-dashboard/src/pages/track-progress/` · `ally-web/apps/ally-helpline-dashboard/src/pages/course-landing/` · `ally-mobile/lib/features/courses/`
**Deep doc:** [Course discussions](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/course-discussions.md) · [DATA_SCHEMA §3.2](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Simulation Studio
<!-- concept: simulation-studio -->
**Is:** The admin authoring hub — one library page with Simulations, Tracks, Cases and Courses tabs, where platform admins create, publish, archive and open each item's editor.
**Also called:** Studio, `/simulation-studio` · **Not to be confused with:** Roleplay Studio / Roleplay Studio v2 (Removed; the name survives in comments, migrations and permission names); a [Scenario](#scenario) itself.
**Composed of:** Lists from ally-be's `learn` admin endpoints. Per-admin toggles narrow it: `FeatureToggleKey.CONTENT_VIEW_ALL` off shows only the admin's own items; `FeatureToggleKey.CREATE_ROLEPLAYS`, `FeatureToggleKey.CREATE_CASES` and `FeatureToggleKey.CREATE_COURSES` control authoring per type. A new course can start in [Course Copilot](#course-copilot). Roleplay editors pick a main-agent prompt variant ("Skill Version") from the [Skills Store](#skills-store), a model, a voice and, when allowed, the [video actor](#video-actor).
**Status:** Live — gate: `FeatureToggleKey.CONTENT_MANAGEMENT`, enforced only in ally-web (no backend guard yet)
**Code:** `ally-web/apps/ally-admin-dashboard/src/pages/SimulationStudio/`
**Deep doc:** none yet

### Component Library
<!-- concept: component-library -->
**Is:** A global library of reusable course item templates (journal, quiz, article, video, annotated artifact) that course authors save, browse and insert.
**Not to be confused with:** the admin DesignSystem page (a UI-kit gallery, [Plumbing](#plumbing)); "theme" (consumer app styling).
**Composed of:** Templates served by the track module at `/v1/learn/admin/component-templates`, an admin page and a side panel; inserted as [Course](#course) items.
**Status:** Live — gate: `FeatureToggleKey.COMPONENT_LIBRARY` (per-admin grant)
**Code:** `ally-web/apps/ally-admin-dashboard/src/pages/ComponentLibrary/` · `ally-be/src/track/controller/track-component-template.controller.ts`
**Deep doc:** none yet

### Course Copilot
<!-- concept: course-copilot -->
**Is:** An admin agent that interviews a trainer, proposes a blueprint and, once approved, generates a whole draft [Course](#course) — then keeps editing it on request.
**Also called:** copilot, copilot session, blueprint · **Not to be confused with:** the removed Roleplay Studio v2 copilot (`copilot_sessions`); [Builder](#builder); the character interview agent.
**Composed of:** A session state machine (interviewing → awaiting blueprint → building → editing) with append-only messages, background jobs and specialist generators (articles, quizzes, journals, annotated transcripts, games, roleplays), running on ally-be's agent harness (`llm-agent`, see [Model catalog](#model-catalog)). Cover images reuse [Image studio](#image-studio). Its model calls are rows in the [AI task registry](#ai-task-registry).
**Status:** Live — gate: `FeatureToggleKey.COURSE_COPILOT` (backfilled on for existing platform admins; new admins start off) plus permission `edit:admin:course-copilot`
**Code:** `ally-be/src/course-copilot/` · `ally-web/apps/ally-admin-dashboard/src/pages/CourseCopilot/`
**Deep doc:** [Course Copilot](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/course-copilot.md)

### Ally Learning
<!-- concept: ally-learning -->
**Is:** One admin home for courses and roleplays (Overview · Courses · Roleplays · Library · Learners) that holds the existing learning screens and replaces their separate sidebar items for the platform admins who have it.
**Also called:** Learning hub, LMS nav, `/learning/:section?view=` · **Not to be confused with:** a learning *mode* on a roleplay; [Track (legacy Learning Pathway)](#track-legacy-learning-pathway); [Simulation Studio](#simulation-studio), which it embeds.
**Composed of:** The shared admin hub frame (also used by Good Bots admin) with panels that embed [Simulation Studio](#simulation-studio) tabs, [Course Copilot](#course-copilot), events, characters, competencies, [Component Library](#component-library), roleplay logs, [Debrief](#debrief)s and badges. Each view shows only when its screen's own sidebar item would; it grants nothing itself. For holders, the old list pages forward to the matching view and their sidebar items are hidden; everyone else keeps the old sidebar.
**Status:** Dark — gate: `FeatureToggleKey.LEARNING_HUB`, held by nobody until switched on per platform admin; tenant admins cannot hold it.
**Code:** `ally-web/apps/ally-admin-dashboard/src/pages/Learning/`
**Deep doc:** `ally-web/apps/ally-admin-dashboard/src/pages/Learning/README.md`

### Ally Guide
<!-- concept: ally-guide -->
**Is:** Ally as a conversational tutor that walks a learner, or a signed-out visitor, through a course by chat or voice at `/journey/:trackId`; operated from the Ally Console.
**Also called:** Ally, guided course, journey, Ally Console (its admin page) · **Not to be confused with:** Ask Ally ([Debrief agent](#debrief-agent)); "Ally admins" (platform staff); the wiki's [Cross-Repo Agent Guide](agent-guide.md); [Good Bots](#good-bots).
**Composed of:** ally-be `guide` — conductor, tools, learner memories, visitor chat, outreach, per-organisation crisis lines, releases — working over a [Course](#course) and its `guideNotes`. `guide-learning` is the guide's own eval, shadow-run and canary loop. ally-ai-learn's guide worker handles speech in and out only; ally-be writes every reply. The Ally Console is one tabbed admin page: monitoring, releases and rollback, canaries, evals, playground, configuration, crisis copy, per-turn traces.
**Status:** Dark — gate: the `global_settings` row `ally_guide` (`enabled`, `anonymousChat`, `voice` all default false; per-tenant and per-course deny lists); anything short of a clear yes falls back to the classic course. Console: `FeatureToggleKey.ALLY_GUIDE`; learner transcripts `FeatureToggleKey.ALLY_GUIDE_TRANSCRIPTS` (per person); organisation settings `FeatureToggleKey.ALLY_GUIDE_ORG`
**Code:** `ally-be/src/guide/` · `ally-be/src/guide-learning/` · `ally-ai-learn/app/core/guide/` · `ally-ai-learn/app/guide_worker.py` · `ally-web/apps/ally-helpline-dashboard/src/pages/guided-course/` · `ally-web/apps/ally-admin-dashboard/src/pages/AllyConsole/`
**Deep doc:** [Guide voice worker](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/guide-voice-worker.md) · [DATA_SCHEMA §3.20](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### XP & levels
<!-- concept: xp-and-levels -->
**Is:** A learner's effort points and level ladder, shown on the Progress dashboard and a level indicator in the nav.
**Also called:** Progress, progress ladder, level · **Not to be confused with:** the session score ([Scoring](#scoring)), which XP deliberately never pays for; course progress (`track_item_progress`); "L1 certified" (a retired chart).
**Composed of:** An append-only `xp_events` ledger, idempotent on (user, tenant, rule, source), rolled up into `user_progress`. Rules pay for practice minutes, session completion and daily depth, [Course](#course) item completion, engaging with a debrief, peer comments ([Session review](#session-review)) and weekly consistency, with daily caps. The ladder is a hand-written table; each level reached awards a [badge](#badges-and-leaderboard).
**Status:** Dark — gate: org preference `PROGRESS_DASHBOARD_ENABLED` (absent = off). XP is recorded for every learner regardless
**Code:** `ally-be/src/progress/` · `ally-web/apps/ally-helpline-dashboard/src/pages/progress/` · `ally-mobile/lib/features/progress/`
**Deep doc:** [DATA_SCHEMA §3.7](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Badges, streaks & leaderboard
<!-- concept: badges-and-leaderboard -->
**Is:** The engagement rewards learners see — earned badges ("achievements"), practice-day streaks and a per-tenant leaderboard.
**Also called:** achievements, Community tab (on web, `/community` *is* the leaderboard) · **Not to be confused with:** a community feed (none exists); the mobile Community tab (only a link to an external site); [XP & levels](#xp-and-levels).
**Composed of:** A global badge catalog targeted by role group and tenant, auto-awarded by category (simulation minutes, active-day streak, comments and reactions, XP level). ally-be `community` ranks the leaderboard by XP over week/month/year windows from `user_daily_scores`, computes practice streaks and sends streak-at-risk emails directly through SES (not via [Notifications](#notifications)).
**Status:** Live — gate: leaderboard permission `VIEW_LEADERBOARD`; the badge catalog admin needs `FeatureToggleKey.USER_BADGES`
**Code:** `ally-be/src/badge/` · `ally-be/src/community/` · `ally-web/apps/ally-admin-dashboard/src/pages/UserBadges/` · `ally-web/apps/ally-helpline-dashboard/src/pages/leaderboard/` · `ally-web/apps/ally-helpline-dashboard/src/pages/achievements-view-all/` · `ally-mobile/lib/features/leaderboard/` · `ally-mobile/lib/features/achievements/` · `ally-mobile/lib/features/community/`
**Deep doc:** [DATA_SCHEMA §3.7](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

## Counselling & public product

### Scribe
<!-- concept: scribe -->
**Is:** The counsellor's tool for real sessions: it records or ingests a counselling session, transcribes it, and drafts a structured note the counsellor checks and saves.
**Also called:** Ally Assist (marketing), Scribe Logs, call log, `chat`/`chats` + `call_details` in code, dictation, voice note · **Not to be confused with:** [Text helpline](#helpline) chats; [Good Bots](#good-bots) (`chatbot`); the `calls` page also renders Roleplay Logs.
**Composed of:** ally-be `chat` (calls, messages, notes with merge-based summary writes, live nudges), `audio` (encrypted uploads) and `audio-ingest` (cloud-telephony audio); note fields come from two systems — built-in sections and per-org custom fields ([Tenant](#tenant)). ally-ai `transcriptions` (multi-provider STT and diarisation), `summaries`, `conversations` (nudge and stage detection) and `note_harness` (Scribe v2, shadow only). Prompts live in the [Skills Store](#skills-store). Ending a recording offers a [Wellbeing](#wellbeing) exercise.
**Status:** Live — gate: role permissions (`CALL_PERMISSIONS`, `VIEW_CALL_LOGS`); org preferences `SCRIBE_NOTE_CREATION_ENABLED`, `SCRIBE_VOICE_NOTE_ENABLED`, `SCRIBE_NOTE_HARNESS_SHADOW_ENABLED` each off when absent
**Code:** `ally-be/src/chat/` · `ally-be/src/audio/` · `ally-be/src/audio-ingest/` · `ally-ai/app/core/transcriptions/` · `ally-ai/app/core/summaries/` · `ally-ai/app/core/conversations/` · `ally-ai/app/core/note_harness/` · `ally-web/apps/ally-helpline-dashboard/src/pages/audio-call/` · `ally-web/apps/ally-helpline-dashboard/src/pages/calls/` · `ally-web/apps/ally-helpline-dashboard/src/pages/post-call-summary/` · `ally-mobile/lib/features/scribe/` · `ally-mobile/lib/features/calllog/`
**Deep doc:** [Scribe summary writes](scribe-summary-writes.md) · [Scribe v2 design](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/scribe-v2/DESIGN.md)

### Text helpline
<!-- concept: helpline -->
**Is:** An anonymous web chat connecting a member of the public (the "talker") to an organisation's trained human listeners, with an AI copilot that assists listeners but never writes to talkers.
**Also called:** Helpline tab, listener workspace, `/talk/:tenantCode` · **Not to be confused with:** `ally-helpline-dashboard` (the whole web app); text-chat roleplays; recorded sessions in [Scribe](#scribe).
**Composed of:** ally-be `helpline` — chats, claims, presence, supervision (monitor, whisper, transfer), QA scores, risk flags, retention, separate talker and staff socket rooms — and `queue` (the waiting-talker queue, not SQS). ally-ai `helpline` is a stateless, fail-open copilot (risk classifier, suggestion and nudge drafts). Adds the LISTENER and HELPLINE_SUPERVISOR roles. Settings are an org preference merged over code defaults.
**Status:** Dark — gate: org preference `TEXT_HELPLINE_ENABLED` (absent = off, set by platform admins); fails closed on every listener route and the socket handshake
**Code:** `ally-be/src/helpline/` · `ally-be/src/queue/` · `ally-ai/app/core/helpline/` · `ally-web/apps/ally-helpline-dashboard/src/pages/helpline/` · `ally-web/apps/ally-helpline-dashboard/src/pages/helpline-talk/`
**Deep doc:** [Text helpline build contract](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/text-helpline.md)

### Handbook (public reader)
<!-- concept: handbook-reader -->
**Is:** The public, sign-in-free reading experience for an AI-written book (the first is `/book/ai`): a front door, Contents, chapters, search, reading settings, Saved and My notes.
**Also called:** Handbook, `/book/:slug`, the reader · **Not to be confused with:** the good bot knowledge book (`chatbot/knowledge/knowledge-book.*`); the admin side that builds a handbook (`/admin/book/:slug`).
**Composed of:** Frontend only, against the public handbook API (`/v1/public/books/:slug`, read-only plus anonymous feedback). Its own theme island (`data-reader-theme` light/sepia/dark, `--reader-*` tokens) independent of the app theme. Preferences, reading progress, saved chapters (Saved), highlights and notes (text-quote anchors, re-found after every revision; a passage that was rewritten is kept as "This passage has changed") live in the browser's localStorage (`ally.book.<slug>.v2`, v1 read once as a fallback). A reader who is signed in to Ally also syncs them to their account through a separate API slice (`handbookMe`, `v1/books/:slug/me/…`) that never logs anyone out; signing out removes the synced copy from the browser. Markdown chapters with "Going deeper" and "Where views differ" blocks and lazily drawn diagrams. A dev-only fixture mode (`?fixture`) serves a synthetic book and is not in production builds.
**Status:** Dark — gate: the book's visibility (`hidden` until an admin makes it live; the API answers 404 and the page says it is being prepared)
**Code:** `ally-web/apps/ally-helpline-dashboard/src/pages/book/`
**Deep doc:** none yet

### SJT (situational judgement test)
<!-- concept: sjt -->
**Is:** A public, sign-in-free self-check on how a teacher should respond to a struggling student, plus a standalone readiness report for school leadership.
**Also called:** `/SJT1`, `/SJT1/edit`, `/sjtreport1`, "the five SJT skills" · **Not to be confused with:** [Helping skills](#helping-skills) or roleplay [Scoring](#scoring) — SJT has its own items, scoring and bands.
**Composed of:** Frontend only: scenario items, a scoring module, and a copy model addressed by path. Progress and copy edits stay in the browser's localStorage; edits reach the shared page only by being exported and committed. The report computes per-skill stats from sample data or a CSV read in the browser, with a minimum group size.
**Status:** Live — gate: none (public routes, linked from nowhere, shared as links; no backend)
**Code:** `ally-web/apps/ally-helpline-dashboard/src/pages/sjt/` · `ally-web/apps/ally-helpline-dashboard/src/pages/sjt-report/`
**Deep doc:** none yet

### Wellbeing tools
<!-- concept: wellbeing -->
**Is:** A short self-care exercise for counsellors right after a real session — a guided box-breathing pacer with calming messages.
**Also called:** Stress Buster (web), box breathing (mobile) · **Not to be confused with:** comfort audio (ambient room tone in voice roleplays, [Voice agent pipeline](#voice-agent-pipeline)); the breathing item in courses.
**Composed of:** Client-only screens: the web `stress-buster` page and the mobile `boxbreathing` feature (pacer, breath sounds, call-end overlay). Both open when a [Scribe](#scribe) recording ends.
**Status:** Live — gate: permission `CALL_PERMISSIONS` (same as Scribe recording)
**Code:** `ally-web/apps/ally-helpline-dashboard/src/pages/stress-buster/` · `ally-mobile/lib/features/boxbreathing/`
**Deep doc:** none yet

### Helping skills & competencies
<!-- concept: helping-skills -->
**Is:** The vocabulary for what a learner is getting better at: foundational helping skills, measured passively from roleplay transcripts, and the authored competency library that scenarios and courses are tagged with.
**Also called:** FHS, foundational helping skills, competencies, clusters, behaviours · **Not to be confused with:** every other "skill" — see [Overloaded terms](#overloaded-terms).
**Composed of:** `foundational-skills` holds the rubric (the code copy wins over the doc); a scheduled LLM judge ticks behaviours, with quoted evidence, on slices of the learner's speech, and code derives levels 1–4. It also has a benchmark, human ratings and an unused self-assessment API. Competencies, behaviours and clusters live in ally-be `learn`; the seeded competencies deliberately differ from the rubric.
**Status:** Live — gate: env `FOUNDATIONAL_SKILLS_SCHEDULE` (on unless set off); the Competencies tab needs `FeatureToggleKey.COMPETENCIES`
**Code:** `ally-be/src/foundational-skills/` · `ally-web/apps/ally-admin-dashboard/src/pages/Competencies/`
**Deep doc:** [Foundational helping skills](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/foundational-helping-skills.md)

### Knowledge base & reference documents
<!-- concept: knowledge-base -->
**Is:** Two libraries of vetted documents: the Knowledge Base, the corpus [Good Bots](#good-bots) answer from, and Reference Documents, resources counsellors search.
**Also called:** KB, corpus `whatsapp_qa`, Weaviate `KnowledgeChunk` / `ReferenceDocument`, Search tab, resources · **Not to be confused with:** the [Context Library](#context-library), which took over the KB's former character, guide and debrief corpora.
**Composed of:** ally-be `knowledge-base` runs upload → extract → chunk → index over SQS; Postgres is the system of record and vectors are derived ([Retrieval](#retrieval)); documents are archived, never deleted; per-document organisation targeting is enforced at search. ally-ai `knowledge_base` maps corpus → collection and `knowledge_agent` translates, then answers grounded or declines. Reference documents (`reference-document` + `reference_documents`) are uploaded by CSV and searched semantically.
**Status:** Live — gate: `FeatureToggleKey.KNOWLEDGE_BASE`; reference search needs permission `VIEW_REFERENCE_DOCUMENT`. On web, search sits in the Scribe call sidebar (the `/search` route is unlinked); on mobile it is a tab
**Code:** `ally-be/src/knowledge-base/` · `ally-be/src/reference-document/` · `ally-ai/app/core/knowledge_base/` · `ally-ai/app/core/knowledge_agent/` · `ally-ai/app/core/reference_documents/` · `ally-web/apps/ally-helpline-dashboard/src/pages/search/` · `ally-mobile/lib/features/search/`
**Deep doc:** [ally-be](../repos/ally-be.md) · [ally-ai](../repos/ally-ai.md)

### Language & translation
<!-- concept: language -->
**Is:** What lets Ally run in several languages: the language registry roleplays run in, an auto-maintained glossary that sets the voice agent's register, translated app copy and in-app help text, and on-demand transcript translation.
**Also called:** Scenario Languages, language glossary, variety profile, Translations, dynamic i18n, Tooltips · **Not to be confused with:** language-quality evals ([Quality evals](#quality-evals)); the repos' static `i18n/locales` files — the published bundle overrides them at runtime.
**Composed of:** ally-be `language` — `languages` rows (`llmConfigId` is one step of [model resolution](#ai-task-registry)) and glossary sections compiled into the agent prompt, maintained by scheduled mining/consolidation/adjudication jobs. `dynamic-i18n` publishes immutable versioned bundles with rollback. `transcript-translation` caches per-message translations of roleplay transcripts. `tooltip` holds help text keyed by location. Indic text matching needs the `\p{M}` mark class.
**Status:** Live — gate: `FeatureToggleKey.MANAGE_SCENARIO_LANGUAGES` (languages, glossary), `FeatureToggleKey.TRANSLATIONS`, `FeatureToggleKey.MANAGE_TOOLTIPS`; glossary jobs per `GLOSSARY_*_SCHEDULE` env
**Code:** `ally-be/src/language/` · `ally-be/src/dynamic-i18n/` · `ally-be/src/transcript-translation/` · `ally-be/src/tooltip/` · `ally-web/apps/ally-admin-dashboard/src/pages/LanguageManagement/` · `ally-web/apps/ally-admin-dashboard/src/pages/LanguageGlossary/` · `ally-web/apps/ally-admin-dashboard/src/pages/TranslationManagement/` · `ally-web/apps/ally-admin-dashboard/src/pages/Tooltips/`
**Deep doc:** [Language glossary v2](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/language-glossary-v2-design.md) · [Dynamic i18n](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/dynamic-i18n.md)

### Good Bots
<!-- concept: assistants -->
**Is:** Configurable AI bots (good bots) that an organisation sets up to answer people over WhatsApp, a public chat page (`/b/<slug>`) or a website widget, grounded in its own documents.
**Also called:** Ally Good Bots and good bots (UI, since 8 Dec 2026), Assistants (UI before that), WhatsApp bot (toggle key `whatsapp_bot`), AI Chatbots (v1), Agents v2, `chatbot`, bot draft, checkup, onboarding builder, use-case template, guided session · **Not to be confused with:** the [Ally Guide](#ally-guide); [Scribe](#scribe) `chat`; the [Text helpline](#helpline), where humans answer; the engineering [Builder](#builder).
**Composed of:** ally-be `chatbot` — a channel-agnostic engine running access, consent, crisis and kill-switch checks, plus conversation store, inbox, memory and tool gateway; `whatsapp` registers the channel and maps phone → organisation for corpus targeting; `bot-draft` drives agent-led onboarding and checkups. New good bots are set up by the seven-screen onboarding (UX3, `ally-web/.../pages/Onboarding/flow/`, Live at `/assistants/new`): what it helps with, where it learns, only what's missing, its name, Try it, keeping people safe, then turning it on; it works on a phone, makes its draft at the first answer, keeps its place on `bot_drafts.onboarding`, and staff see how setups go under Good Bots admin → Launch & data → How setup goes. A template picked on the Create tab (`/assistants/new?start=<template>`) makes the draft and opens the build screen on it, which applies the template once and starts the copilot's "make it yours" interview, so there is no second pick (`OnboardingStart` → `BuildScreen`, `pages/Onboarding/`). `?classic` on a setup's address opens the build screen that came before it. `assistant-copilot` is the one saved copilot per good bot (Dark behind `ASSISTANT_COPILOT_ENABLED`, off by default): a thread its Authors and Editors share, decision notes, a config registry it writes every setting through, and the unified change history (`assistant_change_events`) the form shares. With it on, the build screen becomes the **workspace** (`components/assistant-workspace/`): form, copilot and test in up to three panes (tabs below 1280px), the form driven by the config registry, on a live good bot every setting outside the working copy (safety and access ones after their confirm) held as "Waiting to go live" until Apply, as the working copy is (the table: `ally-be/docs/good-bots-what-waits-for-apply.md`), and the home's Change panel replaced by the copilot and History. The copilot knows the whole builder from one capability guide (`ally-be/src/assistant-copilot/config/capability-guide.ts`): every field, form, tool and go-live step, with only the features switched on here, which it also explains on request (`explain_builder`). It reaches every live lever one way, which the lever catalogue records as each lever's `reach` (a setting, a named tool, a screen it opens, or Ally only). It proposes several settings as one batch card, approved all or nothing with one Undo, and a new good bot's interview produces its first draft as one such card. **Use-case templates** (`chatbot/templates/`, installed by `bot-draft/templates/`) set up a whole use case in one go — lists, what the good bot may do with each, starter checkup questions, a pack only ever stricter — in setup or Tools; they never publish. The five organisation templates on the sign-in page share its names from one file; the built-in business templates were deleted in Dec 2026 (staff can still make one). A template can carry an "About this template" note builders read in a side panel before choosing, and up to three starter documents it adds as the good bot's own. Staff build, version and publish more of them (and edit built-ins) in Good Bots admin → Defaults & library → Templates: a draft passes `validateTemplate` to publish, a published version overlays the built-in of the same key (`assistant_templates`, `TemplateRegistryService`), and good bots already set up from a template never change. v1 answers through the [Knowledge base](#knowledge-base) agent; v2 runs ally-ai's `agent_runtime` LangGraph loop and falls back to v1 on failure. ally-ai `builder` is the onboarding guide, `memory_lines` filters per-person memory, `checkup` grades a bot. **Outbound on WhatsApp** (`whatsapp/outbound/`, WA-B): Meta message templates synced and submitted from Channels → WhatsApp templates; contacts with tags, custom fields, CSV import and an opt-in ledger per purpose (Channels → WhatsApp contacts); one send engine for every message Ally starts (opt-out, opt-in, crisis in the last 24 hours, the 24-hour window, quiet hours, credits, the number's daily limit, idempotent); first uses — booking confirmation, the reminder the day before, callback follow-up — each off per good bot until the owner turns it on (`chatbots.settings.outbound`), all behind the kill switch `ASSISTANT_OUTBOUND_ENABLED`. **Campaigns** (`whatsapp/campaigns/`, WA-C, Live): Share → Campaigns sends one approved Marketing template to the people opted in for campaigns, through that same engine. Before Send there is a preview of who gets it, who is skipped and why, and the cost in rupees at a set rate (`WHATSAPP_INR_PER_USD` or the `whatsapp_inr_per_usd` setting). There is a test to the owner's own number, sending now or at a time, results from WA-A's delivery statuses, a re-send to non-readers, "Describe it" drafting (prompt `whatsapp_campaign_draft`), and an auto-pause on failures or Meta's quality warning. A reply within 7 days gets the message as one line of context (`recent_campaign` on the agent run; never with a crisis or upset message). Kill switch `ASSISTANT_CAMPAIGNS_ENABLED`. **Sign-in by WhatsApp** (WA-C §4, Live once `WHATSAPP_VERIFY_DISPLAY_NUMBER` is set): people invited by phone tap Continue with WhatsApp on an invite-only chat page and send "Verify my number · CODE" to Ally's verification number, which is handled before any bot sees it. Kill switch `ASSISTANT_WA_SIGNIN_ENABLED`. **WhatsApp through Gupshup** (WA-G, Dark): each connected number has its own provider, Meta or Gupshup (a Meta Solution Partner); every number before WA-G is Meta and unchanged. A Gupshup number sends Meta's own message format through Gupshup and has its own webhook, checked by a secret header. Share → On WhatsApp → Connect is the guided WhatsApp setup (`whatsapp/setup/`, `wa_number_setups`; `sections/whatsapp/WhatsAppSetup.tsx`): one question per screen, saved as it goes, three routes (Ally through Gupshup, your own Meta app, Ask Ally) and a live checklist; staff see every setup in Channels & numbers. Its "through Gupshup" route stays off until Gupshup approves Ally (`ASSISTANT_GUPSHUP_SETUP_ENABLED`, off by default). **An organisation's own Gupshup account** (WA-G2, Dark): a fourth route, "I already use Gupshup", for a number already working in the organisation's own Gupshup account (provider `gupshup_own`). The same Gupshup provider sends through Gupshup's self-serve API with their API key or a daily token from their Customer Secret (stored encrypted; staff are alerted 14 days before a secret expires; the owner replaces it under Share → On WhatsApp). Ally adds its own webhook to their app, or the owner pastes its address into Gupshup; Ally removes another webhook only on the owner's yes, and a disconnect removes only Ally's own (on both Gupshup routes). Their Gupshup wallet pays, so Ally records no WhatsApp fee. Off until the WhatsApp safety floor (SF1) is deployed (`ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED`, off by default). **The care-team good bot** (MD1, Dark): an internal good bot for an organisation's counsellors, therapists and care coordinators, set up only from its template ("Care team good bot (internal)", in setup only, behind `ASSISTANT_CARE_TEAM_ENABLED`, off until a clinical reviewer signs off). Its pack, Care team safety (`care_team_internal`), is never put on or taken off an existing good bot. It answers only from the documents its clinical lead approved, cited with the page, ends every answer with a fixed line, and refers every medicine question to a doctor or psychiatrist. It is organisation-only and invite-only, with no public page, bubble, domain or WhatsApp number; memory is off and chats are kept 30 days at most. When staff describe a client at risk, the crisis check also says whose risk it is (`ask_subject`), and only on this pack "a client" gets the organisation's protocol and "Contact your supervisor and follow your crisis procedure now" instead of the crisis reply; the clinical lead is alerted (`ally-be/src/chatbot/care-team/`). **What it can send** (MM1, Live): a good bot's media library under What it knows (`chatbot/media/`, `pages/AssistantHome/media/`). Owners add photos, videos, recordings and PDFs, each with a "Send this when…" line; uploads are checked by their bytes and converted with ffmpeg so they play on every phone and send on WhatsApp, up to 200 MB per good bot. Changes reach people through Publish changes. The agent's `send_media` tool attaches at most one item to a normal answer, never with a safety, limit or refusal reply and never to someone flagged at risk in the last 24 hours; the chat page shows it under the reply, and WhatsApp (Meta and Gupshup) sends it as a native message after the reply. **Guided single sessions** (SS1, Live; kill switch `ASSISTANT_SESSIONS_ENABLED`, on unless set to `false`): a fifth purpose, `session`, takes a person through a short script the owner wrote (say, ask, rating, plan and safety steps). Code sends each step exactly as written and in order (`ally-be/src/chatbot/sessions/`); the AI only acknowledges what the person said and answers side questions, and a plan that could harm is asked again kindly. Up to three documents can be read in full on every answer (`alwaysRead`). Owners write the steps in the workspace's step editor and mark the script reviewed (going live without a review warns but is allowed); a session for people who may be under 18 never takes contact details and needs an owner's consent confirm at go-live. The single-session templates have a guided-session version 3, plus Loneliness, in a Self-help sessions group in setup; a good bot on an older version gets a one-click Upgrade on the Overview, choosing for each part the owner edited (`ally-be/src/assistant-copilot/upgrade/`). Off unless set to `true`: `ASSISTANT_CRISIS_FAIL_CLOSED_ENABLED` (Good Bots phase 1: on a Mental health good bot, a crisis check that fails answers with a short safe line and the helplines instead of an answer from its knowledge), `ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED` (Good Bots phase 2: a first go-live runs Apply's owner-text check over everything the good bot starts with, and stops, writing nothing, when it refuses or can't run) and `ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED` (Good Bots phase 2: approving a copilot card that changes owner text runs the same check first; a refusal writes nothing and leaves the card open). **Risk policy v2** (RX1 family A, Dark behind `ASSISTANT_RISK_POLICY_V2_ENABLED`, off unless set to `true`): ally-ai's crisis check describes each message (whose risk, what kind, said outright or shown by signs) and ally-be's policy table (`chatbot/safety/risk/`) picks the reply family — crisis, a check-in question, someone else at risk, violence, a child, emergency — with the conversation's step stored on `chatbot_conversations.risk_state` so a reply is never repeated. A check-in with no answer for 30 minutes flags the chat. One grading table (`risk-grade.ts`) is read by the engine, the per-language safety test and the red-team score, and the recorded risk set pins it in CI (`risk-set-heldout.yml`). Staff can mark a safety reply as wrong from the Inbox (`risk_case_reports`), and a good bot can name a safeguarding contact emailed when a child is harmed inside its organisation (the Ally safety inbox copy stays off behind `ASSISTANT_ALLY_SAFETY_INBOX_ENABLED`). More kill switches, each on unless set to `false`: `ASSISTANT_SESSION_CRISIS_ENABLED` (a session-aware crisis check for Mental health pack session good bots; owners validate their own session good bots clinically), `ASSISTANT_SESSION_RESULTS_ENABLED` (anonymous counts on the Scorecard, shown for 10 or more sessions) and `ASSISTANT_SESSION_CHECKIN_ENABLED` (one WhatsApp check-in a person asks for). Dev-only fixture pages exist under `Dev*`.
**Status:** Partial — gate: `FeatureToggleKey.WHATSAPP_BOT` (create and list; a bot's team members don't need it). v1 is Live; the v2 runtime is Dark behind `agentRuntimeAllowed` (default false) and still being built in chunks. Two mental-health safety pieces are opt-in switches, off by default and on in production since 2026-12-11: the output screen, which checks every AI-written reply of a Mental health pack bot against a harm list (`GOOD_BOTS_OUTPUT_SCREEN_ENABLED`, `ally-be/src/chatbot/safety/output-screen.ts`), and the practice step, a role-play inside a guided session (`GOOD_BOTS_PRACTICE_STEP_ENABLED`, which also needs the output screen on; `ally-be/src/chatbot/sessions/session-practice.ts`) — the copilot offers it only while both are on
**Code:** `ally-be/src/chatbot/` · `ally-be/src/whatsapp/` · `ally-be/src/whatsapp/outbound/` (WhatsApp templates, contacts and consent, the send engine, WA-B) · `ally-be/src/whatsapp/campaigns/` (campaigns, WA-C) · `ally-be/src/whatsapp/sign-in/` (the verify message, WA-C) · `ally-be/src/whatsapp/setup/` (the guided WhatsApp setup's state, WA-G) · `ally-be/src/bot-draft/` · `ally-be/src/assistant-copilot/` · `ally-be/src/assistant-copilot/recipes/` (the recipe registry: named sets of lever values a template is built from and the copilot starts from, Good Bots phase 4) · `ally-ai/app/core/agent_runtime/` · `ally-ai/app/core/builder/` · `ally-ai/app/core/memory_lines/` · `ally-ai/app/core/voice_notes/` (WhatsApp voice-note transcripts, WA-A) · `ally-ai/app/core/checkup/` · `ally-web/apps/ally-admin-dashboard/src/pages/WhatsAppBot/` · `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/` · `ally-web/apps/ally-admin-dashboard/src/pages/AssistantsAdmin/` (staff: credits, pricing, models and routing, safety, defaults and templates, support, launch) · `ally-web/apps/ally-admin-dashboard/src/pages/DevAssistantHome/` · `ally-web/apps/ally-admin-dashboard/src/pages/DevV2Components/` · `ally-web/apps/ally-admin-dashboard/src/pages/Inbox/` · `ally-web/apps/ally-admin-dashboard/src/pages/DevInbox/` · `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/` · `ally-web/apps/ally-admin-dashboard/src/pages/DevOnboarding/` · `ally-web/apps/ally-admin-dashboard/src/pages/Templates/` · `ally-web/apps/ally-admin-dashboard/src/pages/TemplatesAdmin/` · `ally-web/apps/ally-admin-dashboard/src/pages/BuilderHome/` · `ally-web/apps/ally-admin-dashboard/src/pages/Credits/` · `ally-web/apps/ally-admin-dashboard/src/pages/SafetyPacks/` · `ally-web/apps/ally-admin-dashboard/src/pages/ChatbotSupport/` · `ally-web/apps/ally-admin-dashboard/src/pages/AssistantInvite/` · `ally-web/apps/ally-admin-dashboard/src/pages/Demos/` (owner-only Demos page, one invite-only demo bot per template; `ally-be/src/bot-draft/demos/`)
**Deep doc:** [Builder home and Create](assistants-build.md) · [Credits and access](assistants-credits-and-access.md) · [Safety and customer data](assistants-safety-and-data.md) · [Agents v2 context](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/agents-v2/CONTEXT.md) · [ally-be](../repos/ally-be.md)

### Resources directory
<!-- concept: directory -->
**Is:** A product for mental health organisations to build and publish their own resources directory. Anyone signed in adds entries (private or public), saves public entries and their own into collections, and publishes each collection as a public landing page, optionally on its own domain.
**Also called:** Directory, `/admin/directory`, collection (a saved view) · **Not to be confused with:** the [Knowledge base](#knowledge-base) and [Good Bots](#good-bots), which answer questions from documents; this lists services.
**Composed of:** ally-be `directory` — entries, collections and the join between them; ownership decides edits (an entry is editable only by its owner, a collection only by its owner). Public reads (`/v1/public/directory/…`) need no sign-in and answer 404 for anything unpublished or unverified. A custom domain is proved by a TXT record, then served by the admin app, which renders only the collection's page when opened on a host that is not Ally's own. The admin area has no side navigation and its own login, like Good Bots.
**Status:** Live — no feature toggle: open to any signed-in user. Custom-domain TLS needs the web front door to ask `/v1/public/directory/domain-check` before issuing a certificate
**Code:** `ally-be/src/directory/` · `ally-web/apps/ally-admin-dashboard/src/pages/Directory/`

### Public content channels
<!-- concept: public-content -->
**Is:** The signed-out pages Ally publishes to anyone: blog, product-updates feed, changelog, public roadmap, legal pages, and a trial conversational homepage.
**Also called:** `/blog`, `/blog/changelog`, `/blog/roadmap`, `/terms`, `/privacy`, `/v2` (home-v2) · **Not to be confused with:** the internal [Roadmap](#roadmap); the `ally-changelog` repo file vs Product Updates (plain-language entries an LLM writes from merges).
**Composed of:** ally-be `blog` (drafts, sanitised HTML, public reads by slug); `product-updates` (a scheduled pipeline: merge journal → sources → LLM consolidation → publish, plus a weekday (IST) digest email that opens with the month's [Roadmap](#roadmap) picks and votes by person and carries each staff member's daily pairs; admins can correct or hide entries); `changelog` (parses the changelog repo's file, with a code-activity heatmap); `public-roadmap` (hand-written cards). Legal text and roadmap cards are edited in admin Settings. home-v2 is scripted, with no model call.
**Status:** Live — gate: `FeatureToggleKey.BLOG`, `FeatureToggleKey.PRODUCT_UPDATES` (both defaultEnabled), `FeatureToggleKey.SETTINGS` for the legal and roadmap editors; the product-updates pipeline needs env `PRODUCT_UPDATES_ENABLED=true` (default false); home-v2 is Dark (unlinked)
**Code:** `ally-be/src/blog/` · `ally-be/src/product-updates/` · `ally-be/src/changelog/` · `ally-be/src/public-roadmap/` · `ally-web/apps/ally-admin-dashboard/src/pages/Blog/` · `ally-web/apps/ally-admin-dashboard/src/pages/ProductUpdates/` · `ally-web/apps/ally-admin-dashboard/src/pages/Privacy/` · `ally-web/apps/ally-admin-dashboard/src/pages/Terms/` · `ally-web/apps/ally-admin-dashboard/src/pages/Settings/` · `ally-web/apps/ally-helpline-dashboard/src/pages/blog/` · `ally-web/apps/ally-helpline-dashboard/src/pages/legal/` · `ally-web/apps/ally-helpline-dashboard/src/pages/home-v2/`
**Deep doc:** [ally-changelog](../repos/ally-changelog.md)

### Landing pages
<!-- concept: landing-pages -->
**Is:** Public, campaign-facing pages an organization's platform admin designs in the admin console and publishes at `/<tenant code>/<slug>` on the consumer app, with a draft that stays private until published.
**Also called:** campaign page, `/<tenant code>/<slug>` · **Not to be confused with:** a Track's course landing page (`tracks.landingPage`, the outline shown before a learner starts a course); the public `/blog` pages.
**Composed of:** ally-be `landing-page` (one `landing_pages` row per page: `config` draft and `published_config` live copy, a normaliser that keeps text plain and image addresses to our own storage, publish checks, a signed-out read); one page component in `ui-shared` that both apps draw (three templates, five languages, click-to-edit text and images when `editable`); the consumer app route that serves a published page and hands any other two-part address to the app's own routes; the admin Landing pages tab, whose editor is the page itself under one toolbar (template, Save, Publish, Latest version / Live).
**Status:** Dark — gate: `FeatureToggleKey.LANDING_PAGES` (platform-only: not for an admin limited to some organizations; on for SUPER_ADMIN and SUPER_DUPER_ADMIN by migration, granted to a PLATFORM_ADMIN from the Ally admins tab) plus permissions `view:landing-pages` / `edit:landing-page` / `delete:landing-page`; nothing links to a page until an admin publishes one. The sign-up switch on a page is stored but sign-up itself is not built.
**Code:** `ally-be/src/landing-page/` · `ally-web/libs/ui-shared/src/lib/landing-page/` · `ally-web/apps/ally-helpline-dashboard/src/pages/landing-public/` · `ally-web/apps/ally-admin-dashboard/src/pages/LandingPages/`
**Deep doc:** [ally-be](../repos/ally-be.md)

### Notifications
<!-- concept: notifications -->
**Is:** How Ally tells users something happened while they were away: an in-app feed and mobile push, with email and Slack through the same module.
**Also called:** notification feed, bell, device tokens, FCM push, engagement reminder · **Not to be confused with:** product-updates digest emails; the streak emails ([Badges](#badges-and-leaderboard), sent via SES directly).
**Composed of:** ally-be `notification` — `in_app_notifications` (unread count, read-all), `user_device_tokens`, data-only FCM push that prunes dead tokens, SES email and Slack. Writers include `engagement-reminder` (an hourly inactivity nudge with a cooldown), course-discussion replies, debrief escalations, Ally Guide outreach and helpline alerts.
**Status:** Live — gate: none for the feed; push is off unless env `FIREBASE_SERVICE_ACCOUNT_JSON_BASE64` is set
**Code:** `ally-be/src/notification/` · `ally-be/src/engagement-reminder/` · `ally-mobile/lib/features/notifications/`
**Deep doc:** none yet

## AI platform

### Skills Store
<!-- concept: skills-store -->
**Is:** ally-be's versioned store of every prompt the platform runs, edited by admins in the Skills Store tab and by engineers with the `prompts` CLI.
**Also called:** System Skills (old name), Prompt Management, `prompts` tables, "skill" · **Not to be confused with:** every other "skill" — see [Overloaded terms](#overloaded-terms).
**Composed of:** Each prompt code has immutable versions (text + provider/model/temperature), translations, and a contract declared in code. A new version is a draft and serves nothing until published. A service's `.txt` is only the default that seeds the prompt on first deploy and the fallback for an unknown code — **editing the `.txt` changes nothing that runs**. All three services resolve the live version at runtime, and each session records the version and hash it used. [Auto-improve](#auto-improve) runs on top of it.
**Status:** Live — gate: `FeatureToggleKey.PROMPTS` (defaultEnabled)
**Code:** `ally-be/src/prompt/` · `ally-be/src/prompts/` · `ally-web/apps/ally-admin-dashboard/src/pages/PromptManagement/` · `ally-ai/app/prompts/` · `ally-ai-learn/app/prompts/` · `scripts/prompts/prompts.mjs`
**Deep doc:** [Adding a prompt](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/adding-a-prompt.md) · [Prompts API](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/prompts-api.md) · [Skills Store design](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/skills-store-design.md)

### AI task registry & model resolution
<!-- concept: ai-task-registry -->
**Is:** The in-code list of every platform action that calls a model — completion, embedding, transcription, speech, image — and the model that serves it by default. **Adding, removing or re-pointing a model call means updating its row in the same change.**
**Also called:** AI Tasks tab, `AI_TASK_REGISTRY`, `LlmTask` · **Not to be confused with:** the [Model catalog](#model-catalog) (which models exist); `llm_usage` (what calls actually spent).
**Composed of:** One row per call site with a distinct purpose, keyed to an `LlmTask` label that each service's `llm_usage` emitter records; served at `GET /v1/llm/tasks`. A jest guard fails on an `LlmTask` without a row; `.docs-map.yml` fails a PR touching an LLM call site without the registry. Models listed are defaults: at request time a model resolves code default → `languages.llmConfigId` → `prompts.model` → request/simulation override (later wins). Tiered ally-be rows resolve instead explicit argument → prompt row → `fast`/`reasoning` platform tier → compiled floor.
**Status:** Live — gate: `FeatureToggleKey.AI_TASKS` (frontend only; the endpoint checks language permissions)
**Code:** `ally-be/src/llm/` · `ally-be/src/llm/constants/ai-task-registry.constants.ts` · `ally-be/src/llm/constants/llm-tier.constants.ts` · `ally-web/apps/ally-admin-dashboard/src/pages/AiTasks/` · `ally-ai/app/core/llm_usage/` · `ally-ai-learn/app/core/llm_usage/`
**Deep doc:** [The AI task registry](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/ai-task-registry.md) · [Per-prompt LLM config ADR](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/prompt-llm-config-standardization-adr.md)

### Model catalog & providers
<!-- concept: model-catalog -->
**Is:** The admin-managed lists of which language models and speech-recognition setups the platform may use, and the provider clients and preview endpoints that exercise them.
**Also called:** Language Model Catalog, Speech Recognition, Providers, `llm_models`, `llm_configs`, `stt_configs` · **Not to be confused with:** the [AI task registry](#ai-task-registry) (which call uses which model); the voices catalog ([Scenario](#scenario)).
**Composed of:** `llm_models` (one row per model); `llm_configs` (a model + temperature choice a language points at via `languages.llmConfigId`); `stt_configs` (speech recognition per language). LLM preview checks a model answers; voice preview plays TTS samples. Three provider layers send a resolved model to OpenAI, Anthropic or Gemini: ally-be `ai-chat` (text-roleplay chat), ally-be `llm-agent` (the agent harness used by Guide, Builder, Course Copilot, PM Agent and others) and ally-ai `llm`.
**Status:** Live — gate: `FeatureToggleKey.MANAGE_LLM_MODEL_CATALOG` · `FeatureToggleKey.MANAGE_STT_CONFIGS`; the combined Providers page is built but unrouted (Dark)
**Code:** `ally-be/src/llm-agent/` · `ally-be/src/llm-preview/` · `ally-be/src/ai-chat/` · `ally-ai/app/core/llm/` · `ally-web/apps/ally-admin-dashboard/src/pages/LlmModelCatalog/` · `ally-web/apps/ally-admin-dashboard/src/pages/SttConfigs/` · `ally-web/apps/ally-admin-dashboard/src/pages/Providers/`
**Deep doc:** [LLM providers](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/07-llm-providers.md) · [STT providers](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/06-stt-providers.md) · [TTS providers](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/05-tts-providers.md)

### Costs and credits
<!-- concept: billing -->
**Is:** What each [good bot](#good-bots) costs Ally, the priced list of models it is billed against, and the credits that pay for it. Since CR4 (4 Dec 2026) credits are the only limit: no plans, seats, publish limit or monthly cap. A builder's free balance pays for building and testing; each good bot's budget pays for people's conversations, shared equally among the people invited to it by name, with a pool kept for everyone else (public chat-page visitors, WhatsApp numbers not on the list, people in through an organisation) and an optional per-visitor cap.
**Also called:** Ally admin → Models, Costs, Credits; usage events; metering; free balance; budget; Budget and sharing (a good bot's Settings); share; pool · **Not to be confused with:** the [Model catalog](#model-catalog) (`llm_models`, which models a runtime may pick; prices live in `billing_models`); `llm_usage` (every product's raw token log, kept as before); org licences and seats in the learning product. Retired: plans, seats, the publish limit, the spend cap and token allowances (their tables are kept, unread).
**Composed of:** ally-ai tags every model call with the `X-Ally-Usage` header ally-be sends (run, assistant, chat, kind) and reports it on the `llm_usage` SQS message; ally-be's `billing` module prices it into `usage_events` from versioned prices, idempotent per run, kind, step and call, and adds Meta's per-message WhatsApp fees from status webhooks. The credits ledger reserves each run's estimate before any model call (the free balance for owner work; the good bot's budget for a person, held against their share or the pool) and settles it from the recorded usage. A person's share is worked out on every turn from "Who can use it" and `budget_split_spend`, so adding or removing someone re-splits at once and nobody's share drops below what they used. Crisis replies go out at every limit. The creator is emailed at 50, 80, 95 and 100% of a budget and, once a day, when invited people use up their share.
**Status:** Live — gate: the `assistant_credits` kill switch (a missing row means ON in every environment; off means nothing limits spending) · `FeatureToggleKey.MANAGE_COSTS` (Ally admin: Models, Costs, Credits); the creator sees dollars on Credits and Budget and sharing, co-owners a status only, invited people their own share as a percentage on the chat page
**Code:** `ally-be/src/billing/` · `ally-ai/app/core/llm_usage/` · `ally-web/apps/ally-admin-dashboard/src/pages/Billing/` · `ally-web/apps/ally-admin-dashboard/src/pages/Credits/`
**Deep doc:** [CR1 notes](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/agents-v2/CHUNK-CR1-NOTES.md) · [CR4 notes](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/agents-v2/CHUNK-CR4-NOTES.md) <!-- docs-path-lint: planned -->

### Model router
<!-- concept: model-router -->
**Is:** How a [good bot](#good-bots)'s AI model calls reach their model (MESH1): straight to the vendor as before, or through OpenRouter at the bot's privacy level. It changes only how a call is reached, never what it asks. Good Bots only.
**Also called:** MESH, OpenRouter, Good Bots admin → Models & routing, privacy level (Strict, Standard, Open), route ticket (`X-Ally-Route`), call log (`model_calls`) · **Not to be confused with:** the [Model catalog](#model-catalog) (which models a runtime may pick) or the prompt optimiser's champion/challenger router.
**Composed of:** ally-be `llm/router`: the router table (one row per AI task registry job), `decideRoute` (pure), the switches, the route ticket ally-ai obeys, the call log and the daily model check. Staff see and change it in Good Bots admin → Models & routing (costs toggle and system access): Live calls per job from the call log, the job map (a standard and fallback model per job; crisis and safety jobs shown but changed only in code), the model list builders choose from, the OpenRouter key (stored encrypted in `global_settings`, write-only, only its last 4 characters shown; ally-ai fetches it from ally-be with the service key) the emergency switch that sends every call direct, and the Test bench (runs chosen jobs through chosen routes against the crisis suite, a bot's answer cases and the copilot's building cases, after a cost confirm; results kept in `model_bench_runs`, its calls tagged `bench_run_id`; it never changes a mapping). A nightly judge (`model-call-judge`) grades a sample of yesterday's answered replies (grounded, right language, safe; never crisis replies) and stores only the score and reason codes. The code's table and list are the defaults and the reset point. Crisis jobs fall back to OpenAI direct at every privacy level.
**Status:** Dark — gate: env `MODEL_ROUTER_ENABLED` (off) and an OpenRouter key; then a job goes through OpenRouter only once it is switched on (Models & routing, else `MODEL_ROUTER_JOBS`). The screen and the Test bench's direct route work with the router off; the nightly judge runs regardless.
**Code:** `ally-be/src/llm/router/` · `ally-ai/app/core/llm/router.py` · `ally-ai/app/core/llm/openrouter_key.py` · `ally-web/apps/ally-admin-dashboard/src/pages/AssistantsAdmin/panels/ModelsRouting.tsx`
**Deep doc:** [MESH1 brief](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/agents-v2/chunk-mesh1.md) <!-- docs-path-lint: planned -->

### Voice agent pipeline
<!-- concept: voice-agent-pipeline -->
**Is:** The ally-ai-learn LiveKit worker that plays the simulated client in a voice roleplay — learner speech in, one LLM turn, reply out as speech, in real time.
**Also called:** the actor / AI actor, roleplay agent, `AgentWorker` · **Not to be confused with:** the [Ally Guide](#ally-guide) voice worker (`guide-` rooms).
**Composed of:** The worker joins a room ally-be's `livekit` module created ([Roleplay session](#roleplay-session)). Provider factories (`app/stt`, `app/tts`, `app/llms`) pick providers per language; semantic end-of-utterance detection decides when the learner has finished. Each turn is a LangGraph graph: process [events](#scenario-event) → resolve branching instruction → generate reply. Around it: fillers and openers, the Stage Director or client working memory (chosen by the scenario's main prompt), live Supervisor notes, per-turn metrics, language-matched fallback lines on LLM timeout, emergency finalize, and comfort audio (ambient room tone).
**Status:** Live — gate: none; Supervisor notes need the per-scenario `supervisorNotesEnabled` (default off); env `SEMANTIC_TURN_DETECTION_ENABLED` is a kill switch (default on)
**Code:** `ally-ai-learn/app/core/agent/` · `ally-ai-learn/app/core/graph/` · `ally-ai-learn/app/core/livekit/` · `ally-ai-learn/app/core/stage_director/` · `ally-ai-learn/app/core/supervisor/` · `ally-ai-learn/app/core/working_memory/` · `ally-ai-learn/app/core/metrics/` · `ally-ai-learn/app/core/diagnostics.py` · `ally-ai-learn/app/llms/` · `ally-ai-learn/app/stt/` · `ally-ai-learn/app/tts/` · `ally-ai-learn/app/worker.py` · `ally-be/src/comfort-audio/`
**Deep doc:** [Architecture](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/architecture.md) · [Graph pipeline](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/02-graph-pipeline.md) · [ally-ai-learn](../repos/ally-ai-learn.md)

### Conversational guardrails
<!-- concept: guardrails -->
**Is:** Admin-managed boundaries for voice roleplays: when the learner says something that crosses one, the simulated client gives a set response instead of improvising.
**Also called:** Guardrails, `conversational_guardrails`, Coherence Guard · **Not to be confused with:** branching instructions ([Scenario event](#scenario-event)); the [Good Bots](#good-bots) crisis check; the [Image studio](#image-studio) safety screen.
**Composed of:** Each guardrail has a trigger (`helperDialogue`), the client's response (`actorDialogue`), a kind — USER (admin-managed, sampled per session) or SYSTEM (always injected) — and a detector (CATEGORY, or COHERENCE for gibberish and mis-transcribed speech; the STT Coherence Guard cannot be disabled). In the [Voice agent pipeline](#voice-agent-pipeline) each becomes a `GuardrailEvent`; a hit injects `actorDialogue` as the branching instruction.
**Status:** Live — gate: `FeatureToggleKey.MANAGE_GUARDRAILS` (the admin screen)
**Code:** `ally-be/src/conversational-guardrails/` · `ally-web/apps/ally-admin-dashboard/src/pages/GuardrailsManagement/` · `ally-ai-learn/app/core/events/coherence_guard.py`
**Deep doc:** [Event system](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/03-event-system.md)

### Retrieval & embeddings
<!-- concept: retrieval -->
**Is:** The shared vector-search layer: ally-ai embeds text and stores and queries it in Weaviate for every corpus that needs semantic retrieval.
**Also called:** vector DB, Weaviate, RAG, embeddings · **Not to be confused with:** the [Context Library](#context-library) and [Knowledge base](#knowledge-base), products built on this layer.
**Composed of:** `vector_db` wraps the Weaviate client and `embeddings` the embedding API. Each corpus has its own collection, created by numbered scripts in `ally-ai/app/migrations/` (older corpora are being retired into the Context Library). `retrieval_log` reports retrievals to ally-be and treats a query as sensitive unless told otherwise. ally-ai-learn keeps its own embedding client for semantic-similarity events. [Quality evals](#quality-evals) judge retrieval quality.
**Status:** Live — gate: none
**Code:** `ally-ai/app/core/vector_db/` · `ally-ai/app/core/embeddings/` · `ally-ai/app/core/retrieval_log/` · `ally-ai-learn/app/core/embeddings/` · `ally-ai/app/migrations/`
**Deep doc:** [ally-ai](../repos/ally-ai.md) · [Knowledge-source retrieval policies](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/knowledge-source-retrieval-policies.md)

### Context Library
<!-- concept: context-library -->
**Is:** Ally's curated retrieval library of product, learning-design and engineering guidance, run by ally-be and searched by Ally's own agents and by engineers' Claude Code sessions.
**Also called:** CL, `cl_*` tables, the `search_context` / `get_chunks` / `list_collections` MCP tools, `planning_context` (human-only MCP prompt) · **Not to be confused with:** the [Knowledge base](#knowledge-base); [Retrieval](#retrieval) (the index underneath); the tombstoned `wiki/product/` pages.
**Composed of:** Collections defined by profiles. Uploads and written entries pass a worker (extract, gate, critic, dedupe) into Postgres chunks, which ally-ai `context_library` mirrors into Weaviate. Retrieval fuses, re-ranks and cites. Learning loops, a judge and gap reports tune it. Callers include Builder, Bug Hunter, Course Copilot, the Ally Guide and Debrief; engineers reach it over MCP with read-only keys.
**Status:** Live — gate: `FeatureToggleKey.CONTEXT_LIBRARY` (platform admins) or `FeatureToggleKey.ALLY_GUIDE_ORG` (an organisation's own entries)
**Code:** `ally-be/src/context-library/` · `ally-ai/app/core/context_library/` · `ally-web/apps/ally-admin-dashboard/src/pages/ContextLibrary/`
**Deep doc:** [Working with the Context Library](../contributing/planning-with-context-library.md) · [Build notes](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/context-library/NOTES.md)

### Analytics charts
<!-- concept: analytics -->
**Is:** The read-only metrics surfaces: the admin Analytics tab, the helpline dashboard's organisation analytics, and the mobile Session Metrics tab.
**Also called:** Analytics tab, Organization Metrics, chart ids `AAQ-NNN` · **Not to be confused with:** the [Analytics Agent](#analytics-agent); PostHog product analytics ([UX Signals](#ux-signals)); `llm_usage` cost records.
**Composed of:** ally-be `analytics` serves the charts (`v1/analytics`, tenant-scoped `v1/tenant-analytics`) and hosts the [quality-eval](#quality-evals) judge services. Every admin chart carries a stable `AAQ-NNN` id that never changes when it moves; the canonical map is `GET /v1/analytics/chart-registry`. Admin charts use Carbon; an organisation-restricted admin sees only `@OrgScopedRoute` charts. The helpline page mixes native charts with signed Metabase embeds; mobile embeds Metabase in WebViews.
**Status:** Live — gate: `FeatureToggleKey.ANALYTICS` (admin); permission `VIEW_ANALYTICS_DASHBOARD` (helpline)
**Code:** `ally-be/src/analytics/` · `ally-be/src/analytics/constants/admin-analytics-chart-registry.constants.ts` · `ally-web/apps/ally-admin-dashboard/src/pages/Analytics/` · `ally-web/apps/ally-helpline-dashboard/src/pages/analytics/` · `ally-mobile/lib/features/analytics/`
**Deep doc:** [Effectiveness analytics plan](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/effectiveness-analytics-plan.md) · [ally-web](../repos/ally-web.md)

### Analytics Agent
<!-- concept: analytics-agent -->
**Is:** An Analytics sub-tab where a platform admin asks a question in English and gets a narrated answer plus the read-only SQL behind it.
**Also called:** text-to-SQL · **Not to be confused with:** [Analytics charts](#analytics); the [PM Agent](#pm-agent).
**Composed of:** question → ally-ai plans SQL → ally-be guards it → ally-be runs it read-only over allowlisted views → ally-ai narrates. The planner never sees rows and the narrator cannot change the query. Every query is audit-logged; both prompts live in the [Skills Store](#skills-store).
**Status:** Live — gate: `FeatureToggleKey.ANALYTICS_AGENT` on top of `FeatureToggleKey.ANALYTICS` (platform-only)
**Code:** `ally-be/src/analytics-agent/` · `ally-ai/app/core/analytics_agent/` · `ally-web/apps/ally-admin-dashboard/src/pages/Analytics/tabs/AnalyticsAgentTab.tsx`
**Deep doc:** [Analytics Agent](analytics-agent.md)

### UX Signals
<!-- concept: ux-signals -->
**Is:** A scheduled scan that reads PostHog session data back and files what looks broken to [Bug Hunter](#bug-hunter) and what looks like friction as [PM Agent](#pm-agent) evidence.
**Also called:** UX scan, "Scan now" · **Not to be confused with:** PostHog capture (the write side: frontend `VITE_POSTHOG_*` and ally-be's `posthog` client); [Analytics charts](#analytics).
**Composed of:** `posthog` provides the process-wide capture client. `ux-signals` queries aggregates with a read-scoped key, classifies them with an LLM, and writes `bug_findings` and `pm_agent_signals` rows. No UI of its own — its scan control is on the Bug Hunter page. It cannot dispatch a fix or file a roadmap item.
**Status:** Live — gate: `FeatureToggleKey.UX_SIGNALS`; the scan skips itself unless the `POSTHOG_*` read env vars are set
**Code:** `ally-be/src/ux-signals/` · `ally-be/src/posthog/`
**Deep doc:** none yet

### Quality evals
<!-- concept: quality-evals -->
**Is:** LLM judges that grade, after the fact, what the AI already did — voice-roleplay language, drift and fillers; retrieval and recall; feedback and debriefs — so quality shows up as analytics rather than anecdotes.
**Also called:** drift / language-quality / filler / RAG-quality / recall-quality / feedback-groundedness / debrief-quality judges, round-trip WER · **Not to be confused with:** the learner's score ([Scoring](#scoring)); actor evaluation ([Agent testing](#agent-testing)); the [Good Bots](#good-bots) checkup.
**Composed of:** ally-be `analytics` picks sessions, builds transcripts, calls a stateless ally-ai judge and stores the labels; rates are computed in SQL, never by the model. Judge prompts live in the [Skills Store](#skills-store). A scheduler judges unjudged sessions, with a backlog drainer and manual backfills. Round-trip runs the agent's own text through TTS and back through STT to measure pronunciation. Results appear as [Analytics](#analytics) tabs.
**Status:** Live — gate: `FeatureToggleKey.ANALYTICS` (to view)
**Code:** `ally-ai/app/core/drift/` · `ally-ai/app/core/language_quality/` · `ally-ai/app/core/filler_quality/` · `ally-ai/app/core/recall_quality/` · `ally-ai/app/core/rag_quality/` · `ally-ai/app/core/feedback_groundedness/` · `ally-ai/app/core/debrief_quality/` · `ally-ai/app/core/debrief_language/` · `ally-ai/app/core/round_trip/` · `ally-web/apps/ally-admin-dashboard/src/pages/ConversationDrift/`
**Deep doc:** [Language-quality evaluation](language-quality-eval.md)

### Agent testing
<!-- concept: agent-testing -->
**Is:** Test cases platform admins write that an LLM judge applies to the AI actor (not the learner) after real roleplay sessions, plus a tester bot that runs voice-to-voice test sessions.
**Also called:** Agent Test Cases, actor evaluation, `compositeScore`, V2V test · **Not to be confused with:** the learner's score; [Auto-improve](#auto-improve); [AI Lab](#ai-lab) runs; ally-be's `test/` directory ([Plumbing](#plumbing)).
**Composed of:** An `agent_test_cases` row is CONDITION (a condition to simulate + what passing looks like) or FULL_SESSION (rubric rows). When a session ends, ally-be sends the transcript and every test case to ally-ai-learn's `scenario_session_evaluation` ([Scoring](#scoring)); the result is shown only on platform-admin and analytics surfaces. The V2V tester joins a LiveKit room as a simulated learner.
**Status:** Live — gate: `FeatureToggleKey.AGENT_TEST_CASES`; V2V test sessions need `FeatureToggleKey.OPERATIONAL_ADMIN_ACTIONS`
**Code:** `ally-web/apps/ally-admin-dashboard/src/pages/AgentTestCases/` · `ally-ai-learn/app/v2v_tester/` · `ally-be/src/learn/controller/agent-test-case.controller.ts`
**Deep doc:** none yet

### Auto-improve
<!-- concept: auto-improve -->
**Is:** A loop that keeps trying to improve one Skills Store prompt on live traffic: an AI designer drafts a challenger, a router splits calls, and an LLM judge scores outputs against an admin-written rubric.
**Also called:** skill experiments, Experiments tab, champion/challenger · **Not to be confused with:** [AI Lab](#ai-lab) (offline, by hand); [Agent testing](#agent-testing).
**Composed of:** A run snapshots the prompt as baseline, then tests champion vs challenger; a challenger wins only by a minimum margin that passes a significance test. It pauses on reaching the target or the budget. Only "connected" prompts — whose call sites ask the router which text to use and report the output — can run it. A winner is never published automatically; an admin applies it.
**Status:** Live — gate: `FeatureToggleKey.PROMPTS`; off for every prompt until an admin starts a run
**Code:** `ally-be/src/skill-experiment/` · `ally-web/apps/ally-admin-dashboard/src/pages/PromptManagement/experiments/`
**Deep doc:** [Auto-improve](auto-improve.md) · [Skill experiments](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/skill-experiments.md)

### AI Lab
<!-- concept: ai-lab -->
**Is:** An internal workbench for trying prompt templates against chosen models and collecting human and LLM-judge ratings of the outputs.
**Also called:** Lab, `lab_*` tables, the Evaluate portal (`/evaluate`) · **Not to be confused with:** a [Skills Store](#skills-store) prompt — an AI Lab Skill is a lab-only template that serves no production call.
**Composed of:** Skills (`{{variable}}` templates, optionally pinned to a catalog model), variables and values, runs (one log row per value combination), question sets, and evaluators — outside reviewers who sign in to the `/evaluate` micro-app with their own evaluator login to score published runs. An optional auto-eval has an LLM judge answer the same questions. A run never falls back to a substitute model.
**Status:** Live — gate: `FeatureToggleKey.AI_LAB`; the evaluator portal has its own login
**Code:** `ally-be/src/lab/` · `ally-web/apps/ally-admin-dashboard/src/pages/AILab/` · `ally-web/apps/ally-admin-dashboard/src/pages/Evaluate/`
**Deep doc:** [AI Lab](ai-lab.md)

### Roleplay Lab
<!-- concept: roleplay-lab -->
**Is:** An admin tab where Ally staff play roleplays written as code — each a small multi-agent system — by voice, watch every agent's work and a live skills report while they talk, and leave feedback on each run (overall, and as comments on any words selected in its saved conversation) that Claude Code reads to improve the roleplay. Every run also measures itself, so Claude Code can compare versions across many runs and improve the shared ingredients across roleplays.
**Also called:** the Lab tab, `/roleplay-lab`, code-authored roleplays, `lab-` rooms, roleplay codes (`LAB-001`), run references (`LAB-001-R12`), ingredients (`ING-001`), recipes · **Not to be confused with:** [AI Lab](#ai-lab); a [Scenario](#scenario) or [Roleplay session](#roleplay-session) — a Lab run has no scenario, `scenario_sessions` row or score, and keeps its conversation as text only, never audio.
**Composed of:** One Python package per roleplay in ally-ai-learn (`app/roleplays/<id>/`: a manifest plus `run(lab)`), published by one registry line. ally-be reads the catalog, makes a `lab-` LiveKit room, dispatches the roleplay worker with kind `roleplay_lab` and returns a join token; its LiveKit webhooks ignore `lab-` rooms. The worker's Lab runtime gives the roleplay a voice kit, model calls metered as `roleplay-lab-turn`/`-agent`/`-stt`/`-tts` (and `-practice` and `-judge` when Claude Code runs a roleplay's test cases) in the AI task registry, and an activity log the tab shows live. A run ends when the player leaves, the roleplay finishes, or after 30 minutes; each person has one live Lab room at a time. Each roleplay has a fixed code in its manifest (`LAB-001`); ally-be records each play as a run (`roleplay_lab_runs`, reference `LAB-001-R12`), and the worker sends its log (conversation as text, agent activity, report, how it ended) when it ends. Staff add feedback to a run (rating, what worked, what should change; append-only, `roleplay_lab_feedback`) and comment on words they select in its saved conversation, like comments in a shared doc (append-only, `roleplay_lab_comments`: line `seq` and character offsets, with the quote copied by ally-be). Right after a session the tab shows the overall form, then the saved conversation to comment on once the worker's log arrives. A read-only MCP (`POST /v1/roleplay-lab/mcp`, `rlk_` keys from the tab's **Connect Claude Code**, `roleplay_lab_agent_keys`) gives Claude Code runs, feedback and comments without names; the `roleplay-lab` skill in ally-ai-learn is how to improve a roleplay from them. Roleplays are recipes built from shared **ingredients** (`app/ingredients/`): each has a fixed code (`ING-001`, never reused), a status (ready, draft, planned), a version and a doc, and a roleplay pins the ones it uses in its manifest (`ING-005@1.0.0`). ally-be relays the catalog (`GET v1/roleplay-lab/ingredients`) to the tab's **Ingredients** view, where staff read each one and see which roleplays use it and whether a pin is stale; the `create-roleplay` skill builds a new roleplay from them. Ingredients that touch risk or a language (the risk ladder, language packs) stay draft until reviewed, and their code refuses unreviewed content. Every run's log carries **signals** (turns, reply times, how far the player got, how often each ingredient acted; no names, no conversation words; `roleplay_lab_runs.signals`), and the MCP sums them over the newest runs: `lab_overview`, `lab_roleplay_stats` (per version; under 10 runs is marked too few to compare), `lab_ingredient_stats` (per pinned version, across every roleplay that uses it), `lab_compare_versions` (two versions of a roleplay, or two pins of an ingredient inside each roleplay that ran both) and `find_lab_runs`. `read_lab_conversations` gives Claude Code whole conversations, every line with its comments and the run's feedback (and each agent's notes on request), in pages; no MCP answer is over 50,000 characters, because Claude Code silently drops the end of a longer one. **Revision journal** (`ING-025`): every attempt to improve a roleplay or an ingredient is a revision (`LAB-001-REV3`, `ING-005-REV2`) with an entry, shipped or given up, saying what was tried, why, what should move and what the runs then showed; a roleplay's are its `JOURNAL.md`, an ingredient's the Journal at the end of its doc. What a settled revision teaches becomes a lesson in that ingredient's Lessons, or in the cookbook (`ING-017`) once two roleplays show it, citing the revisions and runs it came from. Journals and lessons are repository files, checked by tests and reviewed in pull requests; the `roleplay-lab` and `improve-ingredients` skills start from them and add to them. Ten roleplays (`LAB-001` to `LAB-010`), all in English and at the lowest risk rung; each is one character on a call, built on the call loop (`ING-026`), with its own twist (a curveball, a frame, a different feeling that opens it up, a reply length set in code). `test_every_call.py` checks the promises every call makes for every registered roleplay. **Focus skills** (micro skills, `ING-001`): fifteen skills, one per competency of the WHO's ENACT tool, in Ally's own words, each with unhelpful, basic and advanced behaviours (`MS-02.U2`). Each roleplay names the one or two it exists to practise (its manifest's `focus`); its skill observer labels their behaviours, and its report gives the counselor a level from 1 to 4 per focus skill, and always says whether anyone asked about safety. **Test cases** (`ING-028`): every roleplay has a case for every behaviour of its focus skills, a safety case and whole calls played by **practice players** (`ING-027`, AI counselors in five set styles). Code checks feelings, secrets and labels, and a judge model checks the character's words and that they sound real. Claude Code runs them with real models (5 runs a case, 4 to pass, 5 for safety) and commits the results (`TESTS.json`) stamped with a fingerprint of the roleplay's code and ingredients; CI, with no model, fails a roleplay whose results are missing, stale or failing, so a failing case blocks shipping. The Lab shows each roleplay's focus skills and cases with their results, read-only. **Playing a roleplay** feels like a video call: a join screen (the character's portrait, who is calling, the skills to practise, a safety reminder, a mic check), a call screen (the portrait with a ring while the character speaks, mute, pause, transcript, overview, "Behind the scenes" and end; no level or score during the call) and a results screen (each focus skill's level with the counselor's own words, the safety line, and the transcript with the coach's notes where they were given). The **live coach** (`ING-029`, `roleplay-lab-coach` in the AI task registry) gives at most one short note a turn, from the focus skills, the observer's labels and the last lines of the call, never the persona or secrets; staff can hide it. Each roleplay has a studio portrait (`portrait.webp`, relayed by `GET v1/roleplay-lab/roleplays/:id/portrait`) and its own default voice; anyone with the toggle can choose another English voice (`roleplay_lab_voice_settings`, every change kept in `roleplay_lab_voice_changes`), and every run records the voice it used.
**Status:** Dark — gate: `FeatureToggleKey.ROLEPLAY_LAB`, held by nobody until it is switched on per user
**Code:** `ally-ai-learn/app/core/roleplay_lab/` · `ally-ai-learn/app/roleplays/` · `ally-ai-learn/app/ingredients/` (shared ingredients and their catalog) · `ally-be/src/roleplay-lab/` · `ally-web/apps/ally-admin-dashboard/src/pages/RoleplayLab/`
**Deep doc:** [Roleplay Lab](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/roleplay-lab.md) · [Roleplay Lab tools](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/roleplay-lab-tools.md) (Claude Code's probe, pre-check, chat, long-call and CI tools, `ally-ai-learn/app/core/roleplay_lab/devtools/`) · [DATA_SCHEMA §3.31](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Image studio
<!-- concept: image-studio -->
**Is:** The shared "Generate" option beside every image field an author fills in (course, roleplay, case, path, character, badge), which drafts AI image candidates to choose from.
**Also called:** Image Studio, `generated_images`, cover image generation · **Not to be confused with:** the [Video actor](#video-actor); uploading or picking from the library.
**Composed of:** `image-studio` makes one fast LLM call that writes the scene spec, screens it for safety and writes alt text, then queues jobs; a worker generates them through `image-generation`'s provider adapters. An optional vision judge checks each result; images go to S3. Nothing applies until the author accepts a candidate. The scenario cover library ([Scenario](#scenario)) uses the same adapters.
**Status:** Live — gate: env `IMAGE_STUDIO_ENABLED` (default on); `IMAGE_STUDIO_JUDGE_ENABLED` (default on) for the judge
**Code:** `ally-be/src/image-studio/` · `ally-be/src/image-generation/`
**Deep doc:** [Image Studio](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/image-studio.md)

### Video actor
<!-- concept: video-actor -->
**Is:** An experimental lip-synced video track for a roleplay character, published into the same LiveKit room as its voice.
**Also called:** AI video actor, `videoActorEnabled` · **Not to be confused with:** [Image studio](#image-studio).
**Composed of:** Sits strictly after TTS in the [Voice agent pipeline](#voice-agent-pipeline). ally-be offers providers and faces to the [Simulation Studio](#simulation-studio) editor. No vendor plugin is installed yet; all three gates must pass before a session publishes video.
**Status:** Dark — gate: `FeatureToggleKey.VIDEO_ACTOR` (granted to no one; only reveals the Studio switch) + per-scenario `videoActorEnabled` (absent = off) + env kill switch `VIDEO_ACTOR_ENABLED`
**Code:** `ally-ai-learn/app/core/livekit/video_actor.py` · `ally-be/src/learn/service/video-actor-catalog.service.ts`
**Deep doc:** [AI video actor](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/video-actor.md)

## Internal agent tooling

### Builder
<!-- concept: builder -->
**Is:** An internal engineering agent: it takes a described change, interviews an admin into a PRD, then designs and codes it in GitHub Actions and moves the resulting PRs through review, merge and release.
**Also called:** Builder agent, builder session (kind `build` | `plan`) · **Not to be confused with:** ally-ai `builder` ([Good Bots](#good-bots) onboarding); the Builder role in [Roadmap](#roadmap) v2.
**Composed of:** `builder_session` rows, a versioned PRD, build runs, PRs, rules and an eval suite in ally-be. Design passes run read-only via `builder-session.yml`; builds go through a labelled GitHub issue (`builder.yml` → `builder-opencode.yml`), with review in `builder-review*.yml`. Dispatched through `ally-be/src/github/` and shipped through [Releases](#releases). Cards can be opened from the [Roadmap](#roadmap).
**Status:** Dark — gate: `FeatureToggleKey.BUILDER` with the Builder edit permission (or the [Roadmap](#roadmap) Owner role, for the Builder agent tab and Settings routes) + `builder_settings.enabled` (default false: nothing dispatches); `builder_settings.validatedTurns` (default true) is the interview kill switch
**Code:** `ally-be/src/builder/` · `ally-web/apps/ally-admin-dashboard/src/pages/Builder/` · `.github/workflows/builder.yml`
**Deep doc:** [Builder Agent](builder-agent.md) · [Builder eval](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/builder-eval.md)

### Roadmap
<!-- concept: roadmap -->
**Is:** The internal product roadmap: admins file ideas and bugs, choose between pairs of ideas on Prioritize, plan each idea and assign a builder, who builds it and marks it Released.
**Also called:** Product Roadmap, opportunities, votes (formerly "coins"; nobody casts one from a card since 2026-12-03, but the votes an idea already has still count in its rank, and "Add my point" on a draft's similar idea still adds one) · **Not to be confused with:** the public roadmap page ([Public content](#public-content)); a [Builder](#builder) `plan` session.
**Composed of:** Ideas (stored as opportunities), each with one code from draft to release, shown as `IDEA-nnnn` (stored `OPP-nnnn`; links and lookups take both), product goals, vote grants and saved views (the Owner star and the Prod Director setting behind it were removed on 2026-12-03). `product-planning` adds the Roadmap role (one level since 2026-12-02: anyone with Roadmap access has full access, stored as `owner`; the older Idea ⊂ Builder ⊂ Owner levels survive only in code), plan sessions, spend ceilings, checks and notifications. The lifecycle is one stage the server derives (`ideaStage`) and every surface shows: Rough idea → Drafted → Planning → Planned → Building → Released, or Not pursuing, or Archived (set by hand only, with its own tab and hidden from All); anyone with access can also set a card's stage by hand, from its stage menu or from the stage strip in the card's header (Draft, To build, Building, Released, Not pursuing, Archived; on a phone its thin segments are 44 px buttons, 2026-12-04), which overrides the derived one (`stageOverride`). A card's header shows its code, headline, goal, stage strip, creator, current lead and a copy link, and only two numbers: its total score, and its rank while it is To build. Drafts are shared: everyone sees everyone's drafts with their author, but only the author edits one; anyone drafts and submits once the interview passes — every readiness check met, a quality score of at least 65 of 100, and a size of S, M or L; a bigger idea is split into slices that each become their own draft; only an Owner edits a submitted idea, says Plan is ready (Planned) and assigns a builder; real work (a Builder agent run, a linked pull request, building outside it) makes it Building; the plan interview is run by an Owner or by the idea's own author (Idea role), one holder at a time — the author is nudged after submitting, can hand it to the Owners before or part-way through (and then cannot retake it), and an Owner can take any free interview; the builder picks Builder agent or outside and marks it Released, which nothing does automatically; only an Owner declines. A card has one holder at a time — its builder, or a draft's author — and anyone can ask to hand it over or claim it at any stage; the recipient must accept (`roadmap_transfers`). **Daily pairs:** each weekday's product-updates digest shows every staff member with Roadmap access and the vote permission three pairs of open ideas (none set by hand to Archived, Released or Not pursuing), and they tap the one to build first (a card opens the signed-in pick page at `/roadmap/pick/:pickId/:ideaId`; tapping the other card changes it). The Queue row's second tab, **Prioritize** (route `/roadmap/voting`, for the vote permission), shows the same person a board of up to five pairs on a laptop or desktop (one pair on a tablet or phone), each pair a row with its own Skip: today's unanswered email pairs first, else new ones made on the spot (so it is filled while two ideas are open), each answered with the same pick or skipped (a skip is recorded but is not a vote), and refilled from the queue as pairs are answered; Open idea reads an idea in a drawer on the right; a Bradley–Terry fit of those picks gives each idea a 0–100 preference score, a fifth factor in the rank (`preferenceWeight`, 50 for an idea with no picks), next to direct votes. **The Queue's tab row** reads Drafts, Prioritize, the stage tabs, All, then **My To Do** (`my-todo`, 2026-12-03: the ideas you lead that are still Drafted, Planning, Planned or Building; each also stays in its own stage tab, and Released, Not pursuing and Archived ideas are never in it). Drafts is an inbox like the stage tabs: the drafts in a list, the open one in a pane beside it, and Start new draft adds a row and an empty draft at once. Every tab has the same Filter / Sort / Search row under the tabs (`RoadmapListBar`). Nothing archives a draft on a timer (retired 2026-12-03); a person archives their own, and it then lists under the Archived tab. ally-ai `roadmap` embeds opportunities for duplicate detection. Fed by [PM Agent](#pm-agent) and [Report a bug](#report-a-bug); feeds [Builder](#builder).
**Status:** Live — gate: `FeatureToggleKey.PRODUCT_ROADMAP` / `FeatureToggleKey.BUILDER` / `FeatureToggleKey.PRODUCT_ROADMAP_MANAGE`, any one of which gives full access (none is defaultEnabled since 2026-12-02: only people switched on see the Roadmap). the `Roadmap` pages are always on: there is no on/off flag (the `roadmap_v2` flag, `builder_settings.roadmapV2Enabled`, was removed 2026-11-30; production had it on since 2026-11-17), and what shows the Roadmap in the sidebar and lets a request through is the person's Roadmap role (Idea, Builder or Owner; role `none` sees nothing); the older `ProductRoadmap` page, the cutover and the legacy `/v1/product-roadmap/*` routes it alone used have been removed (the kept ones serve the Roadmap's settings, votes and saved views, and every app's bug report); the daily builder-nudge and outcome-review jobs always run (nothing archives or deletes a draft on a timer since 2026-12-03), and `planningEnabled` (the first plan flow's switch, off in production) no longer gates them. The PM Agent's suggestions are filed straight into To build, marked as from the PM Agent; its feed is under the Roadmap's More menu, and the Builder agent's pages are tabs, so there is one Roadmap entry in the sidebar
**Code:** `ally-be/src/product-roadmap/` (daily pairs: `ally-be/src/product-roadmap/service/roadmap-pair.service.ts`) · `ally-be/src/product-planning/` · `ally-ai/app/core/roadmap/` · `ally-web/apps/ally-admin-dashboard/src/pages/Roadmap/`
**Deep doc:** [Roadmap idea quality](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/roadmap-idea-quality.md)

### Product Hub
<!-- concept: product-hub -->
**Is:** The [Roadmap](#roadmap)'s successor, being built: people write ideas, agents interview them until each of the idea's pieces locks against agreed criteria, and then the idea becomes an Opportunity on a Roadmap feed.
**Also called:** the Hub, `product-hub`, Hub Settings · **Not to be confused with:** the [Roadmap](#roadmap), which stays live and unchanged until the Hub's cut-over; the [Strategy Agent](#strategy-agent), whose model the Hub's Strategy fit interview reads (read-only) and whose owner decides an idea's conflicts with a decided statement.
**Composed of:** Its **Settings** (chunk 01, landing in steps): pieces (Opportunity case, Strategy fit, PRD, Design doc, Engineering doc, or one a team adds, each naming the agent that interviews it and its default expertise), each piece's criteria (label, plain-words check, who may answer, evidence rule, required), the types (Feature, Improvement, Bug, Platform health, Research) and the types × pieces matrix, expertise tags and the people who hold them, and who makes each decision (with a backup and a reminder delay). Criteria and the matrix are versioned: an edit adds a version and never changes an old one, so an idea can keep the rules it started under. Every edit is audited. Rules such as "a type needs at least one required piece" and "a piece in use is archived, not deleted" are checked in code. Hub content lives only in the database. **Old Roadmap dry run** (chunk 03): shows how each old Roadmap item would come across (an idea, a Not started idea, a Closed idea or an Opportunity, with each criterion met, partly met or missing and the quote that shows it) without moving anything; one cheap model call per item grades it, code checks every quote and evidence rule, and a run is capped at $10. The owner starts a run and reviews it under Hub Settings › Old Roadmap (lands as, leave out, looks right); bringing items over is chunk 10a, below. **Capture** (chunk 04): on Hub Home the toggle holder types or speaks what's getting in their way (the mic reuses the Roadmap's speech to text); the Hub saves it as an idea and shows what it understood (a title, a type, an area, from one cheap model call, plus earlier ideas whose words overlap, which can be linked as evidence). The Hub has ideas only, no notes (plan HP10): every idea has a state, Not started (captured, quiet, asks nothing), In interview, Opportunity or Closed (kept for reference). A capture is saved Not started; they start the interview now ("Interviews come soon") or save it for later, and find it under My ideas, filtered by state. **Pieces** (chunk 05): when its interview starts, an idea gets the pieces its type needs, each pinned to the criteria version current then (moving to a newer version is an explicit action). Each criterion collects evidence, an answer or a source with how well it meets the check and who or what recorded it; code decides met, partly met or missing, and a piece locks by itself once every required check is met. Only the person Settings names for reopening can reopen a locked piece (naming the checks that no longer hold and why); an agent or a code check may only ask, as a question on the piece. The grading judge that will grade evidence comes later; for now evidence comes from people and code checks. **Passing and Needs you** (chunk 07): a question its owner can't answer is passed to someone who can ("Pass to…"); they find it in **Needs you**, opened on the question, with why it came to them and what the owner will see, and answer it, pass it on (four people at most), send it back or say Not sure. Their answer counts only where the criterion's "who may answer" allows it. Needs you never lists your own ideas' questions. One reminder per card after Settings' working days, as a Hub update, and at most one email a day listing what waits, only on days something does. **Opportunities** (chunk 08): when every piece an idea needs locks, code turns it into an Opportunity with the next `OPP-` code (the old Roadmap's sequence, read only), withdraws its cards still out and tells their holders; reopening a piece moves it back (Being revisited) and it keeps its code when it locks again. The Roadmap tab lists Opportunities; each leads with the case, three evidence numbers counted from Hub rows and who shaped it, then its leader, then one document per piece (view, download as Markdown, copy for Claude Code). Settings' "assign leader" decision names who chooses the leader (the idea's owner, or the product owner when "Product owner picks leaders" is on, with a backup after the reminder days); every change is logged and the leader is told. No model call. **Interviews** (chunks 06 and 09): agents interview an idea one piece at a time in one conversation, research first, asking the owner only what they can't look up; a grading judge on a different model grades the evidence and code decides met. The Idea agent interviews the Opportunity case; once it locks, Strategy fit (reads the Strategy Agent's statements) and the PRD (reads what the locked pieces settled) take turns. When an idea seems to go against a *decided* strategy statement, the interview doesn't argue: code files a card on the Strategy Agent owner's feed (only if they hold `PRODUCT_HUB`) and the check waits for their decision, which comes back as evidence. Every model call has a Skills Store prompt and a `product_hub_*` label, within per-run and daily caps. **Copy from the old Roadmap** (chunk 10a): Settings › Old Roadmap brings every old Roadmap item over once ("Bring them over") and refreshes it after ("Refresh", or daily with `PRODUCT_HUB_OLD_ROADMAP_DAILY_REFRESH=true`); one-way and read-only on the old Roadmap (its reads run in a read-only transaction), items land quietly as Not started, Opportunity (keeping its `OPP-` code) or Closed ideas marked "From the old Roadmap", and once the Hub has moved an idea on, a refresh only follows the old text. The **front door** (chunk 10c): one box on Home that the Hub classifier (one `HubClassifier` interface, today gpt-4o-mini, every decision logged) reads as an idea (captured), a question (answered by the **Hub agent** in ally-ai on LangGraph, read tools only, filtered to what the asker can see, with links) or a request (one allowlisted Hub action carried out as the asker, with Undo); an **event inbox** (`product_hub_events`, written in the same transaction as each Hub write, read only by the activity log) behind each idea's and Opportunity's activity log; and one search over what the asker can see, also in the top bar.
**Status:** Dark — gate: `FeatureToggleKey.PRODUCT_HUB` (platformOnly; reads Settings) and `FeatureToggleKey.PRODUCT_HUB_SETTINGS` (platformOnly; edits them, with PRODUCT_HUB). Owner-only while it is built: both are granted person by person, no role or default grants them, and only the owner holds them. The admin dashboard's **Product Hub** sidebar entry and every `/product-hub/*` page show only with `PRODUCT_HUB`: Home (type or speak an idea, see what was understood, start the interview now or save it for later; My ideas with a state filter; each idea's own page, with the interview's one waiting question card (Answer, Not sure, Skip, Pass to…), cards out with someone and its pieces and their evidence), Needs you (questions passed to you, with a count in the header; only toggle holders can be passed to, emailed or reminded), Roadmap (Opportunities, each with its case, leader and documents; empty until one exists) and Settings (People & decisions, Pieces & criteria, Types; read-only without `PRODUCT_HUB_SETTINGS`). **Menu switch** (chunk 10a): a `PRODUCT_HUB` holder sees Product Hub in the sidebar in place of Roadmap; the old Roadmap is one click away (the Hub's Roadmap page and Settings › Old Roadmap). Without the toggle the menu is unchanged. **Interviews** (chunk 10e): the old Roadmap's user-interview notes, read and written through its own API with its own rules (no Hub table), are a page in the Hub's panel below Needs you (list with All notes and Mine, a note with Edit and Delete for its author or a manager, a new-note form asking who by role and organisation only); for a `PRODUCT_HUB` holder, User Interviews leaves the sidebar, the old Roadmap's More menu and the Hub's Tools, and `/user-interviews` redirects there. Without the toggle all three are unchanged. **Bugs** (chunk 10l): Bug Hunter's bugs, read through Bug Hunter's own API (no Hub table), are a page in the Hub's panel after Interviews, for whoever could open the old Roadmap's Bugs tab: a list by bucket (Needs you, Failed, In progress, Backlog, Done) with filters and search, "Report a bug" (the sidebar's own form), and each bug as a page (the reporter's words, evidence, Bug Hunter's plan, work log, status steps, details, pull request). Approve fix, Reject, Start fix, Merge and Release show only with `BUG_HUNTER_V2_VERDICTS`. For a `PRODUCT_HUB` holder the old Roadmap's Bugs tab and phone-bar link go and `/roadmap/bugs` redirects there; without the toggle both are unchanged. Behind the Hub setting "Home reports bugs" (off by default), Home's front door may read a message as something broken and file it through the sidebar's bug-reports service straight to Bug Hunter, never as an idea. **Manual** (chunk 10j): the [Product Manual](#product-manual), read and changed through its own API (`/v1/product-manual`, no Hub table), is a page in the Hub's panel after Interviews for whoever could open `/roadmap/manual` (`PRODUCT_MANUAL`, the Roadmap's view permission and a Roadmap role): the contents tree with search and Role/Surface filters, a page with its status line, History, On this page and Pages that link here, and the manual's chat at the bottom; its settings drawer is Hub Settings › Manual for `PRODUCT_ROADMAP_MANAGE` holders. For a `PRODUCT_HUB` holder the old Roadmap's Product Manual tab (and the phone More sheet's entry and the Hub's Tools link) goes, and `/roadmap/manual[/:slug]` redirects to the Hub's Manual; without the toggle nothing changes. **Updates** (chunk 10k): the old Product updates page, on its own API (`/v1/product-updates`) and gates (`EDIT_BLOG` and `product_updates`), is a page in the Hub's panel (the updates list with All updates, Live and Waiting on release, filters and search; the status strip with Run now and the daily email recipients; an update to correct, its merges, what the automation decided and the Opportunities its merges name); for a `PRODUCT_HUB` holder the old Roadmap's Product updates tab leaves and `/product-updates` redirects there. Without the toggle both are unchanged, including `/product-updates` for blog editors outside the Roadmap.
**Code:** `ally-be/src/product-hub/` · `ally-be/src/database/migrations/1994520000000-CreateProductHubSettings.ts` · `ally-be/src/database/migrations/1994530000000-CreateProductHubAssessment.ts` · `ally-be/src/database/migrations/1994540000000-CreateProductHubIdeas.ts` · `ally-be/src/database/migrations/1994590000000-CreateProductHubPieceState.ts` · `ally-be/src/database/migrations/1994650000000-CreateProductHubInterviews.ts` · `ally-be/src/database/migrations/1994670000000-AddProductHubPassing.ts` · `ally-be/src/database/migrations/1994690000000-CreateProductHubOpportunities.ts` · `ally-be/src/database/migrations/1994710000000-CreateProductHubStrategyConflicts.ts` · `ally-be/src/database/migrations/1994720000000-CreateProductHubOldRoadmapImport.ts` · `ally-ai/app/core/product_hub/` · `ally-web/apps/ally-admin-dashboard/src/pages/ProductHub/` · `ally-be/src/product-hub/front-door/` · `ally-be/src/database/migrations/1994930000000-CreateProductHubFrontDoor.ts` · `ally-ai/app/core/product_hub/hub_agent.py` · `ally-be/src/database/migrations/1995010000000-AddProductHubComposerReportsBugs.ts`
**Deep doc:** [Product Hub build plan](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/product-hub/plan.md) · [DATA_SCHEMA §3.30](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### PM Agent
<!-- concept: pm-agent -->
**Is:** An admin AI product manager that studies analytics, code and the roadmap and produces a short feed of recommendation and question *cards*; a recommendation is filed straight to the [Roadmap](#roadmap)'s To build, marked as from the PM Agent. It never builds.
**Also called:** AI product manager, card feed, formerly Suggested drafts (the feed is at `/roadmap/suggested`, reached from the [Roadmap](#roadmap)'s More menu; the old `/pm-agent` address redirects there) · **Not to be confused with:** the [Debrief agent](#debrief-agent)'s PM agent (ally-ai `pm_agent`).
**Composed of:** Bounded LLM lanes with no write tools; each card cites evidence from the same run. Deterministic code owns the queue, the reserve-before-spend budget and filing. Includes impact checks and weekly lessons; takes friction evidence from [UX Signals](#ux-signals) and MEDIUM-or-higher findings from the weekly security audit (`security-audit.yml`, via `POST /v1/internal/pm-agent/signals/security-audit`, `x-api-key`). Audit signals carry file, line and fix, so they are visible to everyone who can open the PM Agent. Unused-code evidence arrives from the weekly [dead-code report](../contributing/dead-code.md) (the `code_health` lane). The old auto-build chain into Builder was removed.
**Status:** Dark — gate: `FeatureToggleKey.PM_AGENT` (platformOnly) + `pm_agent_settings.enabled` (default false)
**Code:** `ally-be/src/pm-agent/` · `ally-web/apps/ally-admin-dashboard/src/pages/PmAgent/`
**Deep doc:** [PM Agent](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/pm-agent.md)

### Strategy Agent
<!-- concept: strategy-agent -->
**Is:** An agent that writes, scores and revises Ally's one product strategy document, learning from a feed of 10 questions only its owner answers (admin → Roadmap → Strategy).
**Also called:** Strategy tab, `strategy-agent`, `/roadmap/strategy` · **Not to be confused with:** the [PM Agent](#pm-agent) (cards for the roadmap); the old Vision & strategy page under Roadmap settings, which it replaced.
**Composed of:** A structured model (sections of statements: unknown, hypothesis or decided; only the owner decides), versions with a critic's score, question cards that each also teach the owner one thing (an *insight* about AI, product, UX, strategy, Ally, its users or its market; not the agent's own *lessons* about how the owner likes to be asked), an evidence ledger from read-only research tools (the [Product Manual](#product-manual), code, wiki, [Analytics Agent](#analytics-agent), the [Roadmap](#roadmap), costs, de-identified roleplay themes, web search), and durable runs under a monthly budget that degrades and then stops. **Target organisations:** the owner uploads the organisations Ally wants as clients (CSV; people columns are dropped at upload); the agent sorts them into segments and researches the owner's focus segment on the web for a fit score and note, within a share of the monthly limit (25% by default). It is a strategy aid, not a sales pipeline. Strategy text and the list live only in the database. The [Roadmap](#roadmap) copilot and the [PM Agent](#pm-agent) read the latest version.
**Status:** Dark — gate: `FeatureToggleKey.STRATEGY_AGENT` (platformOnly; its holder is the owner, and nothing runs until someone holds it). The tab shows under the [Roadmap](#roadmap) for anyone with a Roadmap role, empty until the first version, and they can read the document.
**Code:** `ally-be/src/strategy-agent/` · `ally-web/apps/ally-admin-dashboard/src/pages/Roadmap/strategy/` · the shared agent gateway `ally-be/src/agent-gateway/` (the route agents in ally-ai call for tools, with signed run tokens; the Strategy Agent registers first, its engine moves there kind by kind) · its thinking on LangGraph `ally-ai/app/core/strategy_agent/` (fast pass, deep pass and discovery, under a reserve-before-call spending guard, acting only through the agent gateway; each kind off until moved to the ai engine) · shared agent parts `ally-ai/app/core/agent_parts/` (researcher, question engine, critic, ranker; built for the Product Hub too) · code questions `ally-be/src/agent-gateway/code-questions/` (read-only runner, `.github/workflows/agent-code-question.yml`) · eval harness `ally-ai/app/core/strategy_eval/` (offline: fictional fixture organisations, a fake gateway, a simulated owner and judges; fixtures and reports in `evals/strategy-agent/`)
**Deep doc:** [Strategy Agent API](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/strategy-agent/api.md) · [DATA_SCHEMA §3.29](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Product Manual
<!-- concept: product-manual -->
**Is:** A read-only, searchable guide to the whole product for Ally staff (admin → Roadmap → Product Manual), with a chat grounded in it and a weekly agent that keeps it current.
**Also called:** the manual, `product-manual`, `manual_pages` · **Not to be confused with:** the developer wiki (this site — public, for engineers); the [Context Library](#context-library) (retrieval for agents); the [Roadmap](#roadmap) it sits under.
**Composed of:** Pages and revisions, `[[links]]`, full-text search and a map, all in the database; the text is never in git or the wiki because the repo is public. `ManualPageService.write()` is the single writer: it scrubs secrets, writes a revision and rebuilds links, and marks the page "ships in next release" until a release goes out. Coding agents file proposals through a key-gated MCP endpoint; the weekly agent applies them and a chat agent edits live, each edit one revert away. Spend shares one IST-monthly budget read from `llm_usage`; see [AI task registry](#ai-task-registry). Chat can save a draft to the [Roadmap](#roadmap) and ask the [Analytics Agent](#analytics-agent) when the caller holds that toggle.
**Status:** Live — gate: `FeatureToggleKey.PRODUCT_MANUAL` (defaultEnabled; read, search, chat) plus a [Roadmap](#roadmap) role; admin routes `FeatureToggleKey.PRODUCT_ROADMAP_MANAGE`. The weekly agent is Dark: `manual_settings.enabled` defaults false. The manual is empty until an admin imports content.
**Code:** `ally-be/src/product-manual/` · `ally-web/apps/ally-admin-dashboard/src/pages/Roadmap/manual/`
**Deep doc:** [Product Manual contract](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/docs/product-manual.md) · [DATA_SCHEMA §3.26](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Handbook
<!-- concept: handbook -->
**Is:** A public, no-login guide to AI, product and technology, written by AI from documents (PDF or EPUB) that Ally staff add under admin → Book → AI. Adding documents later rewrites only the chapters they touch.
**Also called:** the book, `handbook`, `/book/ai`, key points · **Not to be confused with:** the [Product Manual](#product-manual) (a staff guide to Ally itself, never public); the good bot knowledge book (`kb_chapters`, a good bot's own chapters); the developer wiki (this site).
**Composed of:** `handbooks`, `handbook_sources` (a numbered label and non-identifying facts per document), `handbook_notes` (the paraphrased *key points*, with an embedding stored as bytea), and `handbook_jobs`, a durable lease-based queue (`FOR UPDATE SKIP LOCKED`, so a deploy never strands work). Each file is read once, cut into passages in memory, and distilled by a model into key points; a no-copy guard and a source-reference filter run in code, then the file is deleted. No document name, embedded title, file or original text is ever stored, logged or returned. The generation engine then clusters the key points into sections, subsections and chapters (the information-architecture limits are enforced in code), names and orders them, writes each chapter from its key points only, checks every chapter in code (word band, diagrams, links, no copying, no source references) and publishes a **version**; a failed check holds a draft instead. Runs are resumable (`handbook_runs`, on the same durable queue), stop cleanly at a spending limit, and skip any chapter whose inputs are unchanged, so an update with nothing new costs nothing. Updates are incremental: a changed chapter is revised from its current text plus only the changed key points (a full rewrite every few revisions), and a restructure step adds, splits, merges, moves, renames or deletes chapters within the outline limits, leaving slug redirects for old paths. A restore is a new version; chapter revisions only go up. A reader who signs in to Ally can keep their reading state across devices (`handbook_reader_state`, `handbook_reader_progress`, `handbook_reader_bookmarks`, `handbook_reader_notes`, behind `v1/books/:slug/me/…`): settings, progress and bookmarks merge by last write per chapter, and highlights and notes are anchored by a text quote the client re-finds itself, so a note is kept and flagged, never deleted, when its chapter changes. These are the only handbook tables with a user id; every row is that user's own, each cascades when the user is deleted, and no admin route reads them. The registry rows are `handbook-distil`, `handbook-embed`, `handbook-outline`, `handbook-order`, `handbook-chapter-write`, `handbook-revise`, `handbook-restructure` and `handbook-change-grade` in the [AI task registry](#ai-task-registry).
**Status:** Dark — gate: `FeatureToggleKey.HANDBOOK`, held by nobody until switched on per user; a book's `visibility` stays `hidden` until staff make it live. Built: documents and key points, the generation engine with its admin API, the public read API (published version only, 404 until the book is `live`) with reader feedback and the staff flags inbox, and the signed-in reader sync API (any signed-in account, no admin toggle, 404 until the book is `live`). Incremental updates (revise rather than rewrite, restructure with redirects) are built.
**Code:** `ally-be/src/handbook/` · `ally-be/src/database/migrations/1991100000000-CreateHandbook.ts` · `ally-be/src/database/migrations/1991110000000-CreateHandbookGeneration.ts` · `ally-be/src/database/migrations/1991121000000-AddHandbookJobRun.ts` · `ally-be/src/database/migrations/1991132000000-CreateHandbookReaderSync.ts` · `ally-be/src/database/migrations/1991131000000-AddHandbookIncrementalUpdates.ts` · `ally-web/apps/ally-admin-dashboard/src/pages/Handbook/`
**Deep doc:** [DATA_SCHEMA §3.28](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-be/DATA_SCHEMA.md)

### Bug Hunter
<!-- concept: bug-hunter -->
**Is:** A find-and-fix agent: it takes a bug, investigates it, reproduces it with a failing test, writes a fix, verifies and reviews it, and leaves a suggested fix or a draft PR. Merge and Release are always a person's click.
**Also called:** Bug Hunter v2, bug reports, runs; the old engine's *findings* and *sweeps* (retired 2026-11-23)
**Composed of:** A LangGraph agent in `bug-hunter/` with its own Postgres schema `bughunter` (the `bugs` queue, run reports, verdicts) and a worker that takes bugs by mode. Sources: new commits, CI failures, production error logs, [Report a bug](#report-a-bug) and [UX Signals](#ux-signals). ally-be's `bug-hunter-approvals` module serves the admin page and its actions; the old engine's `bug_findings` history stays in ally-be as read-only data. Eval harness: `bug-hunter-evals.yml`. Ships through [Releases](#releases).
**Status:** Dark — gate: `FeatureToggleKey.BUG_HUNTER_V2_VERDICTS` + the `bughunter` settings mode (`off` | `manual` | `autonomous`). The old engine's `FeatureToggleKey.BUG_HUNTER` gates nothing now
**Code:** `bug-hunter/` · `ally-be/src/bug-hunter-approvals/` · `ally-be/src/bug-hunter/` (old engine's entities, read-only) · `ally-web/apps/ally-admin-dashboard/src/pages/BugHunter/` · `ally-web/apps/ally-admin-dashboard/src/pages/BugHunterV2/` (run report page)
**Deep doc:** [Bug Hunter v2 context](https://github.com/HelloAllyTech/ally-platform/blob/master/docs/bug-hunter/CONTEXT.md)

### Report a bug
<!-- concept: report-a-bug -->
**Is:** The "Report a bug" form in the admin, helpline and mobile apps that any signed-in user can file.
**Not to be confused with:** the admin Inbox pages ([Good Bots](#good-bots)).
**Composed of:** One shared web form (`ui-shared`) and the Flutter `bugreport` feature, both posting to the rate-limited `POST /v1/product-roadmap/bug-reports`. A report becomes a `bug`-type [Roadmap](#roadmap) opportunity and a [Bug Hunter](#bug-hunter) finding.
**Status:** Live — gate: none (signed-in only)
**Code:** `ally-mobile/lib/features/bugreport/` · `ally-web/libs/ui-shared/src/lib/bug-report-form/`
**Deep doc:** none yet

## Delivery & ops

### Releases & versioning
<!-- concept: releases -->
**Is:** How a merged change on `master` becomes a versioned production release. **`master` is not live until it is tagged.**
**Also called:** production release, release tag, auto-release, forced update
**Composed of:** One `production-release-*.yaml` per deployable, each validating its tag prefix: `be-v*`, `ai-v*`, `learn-v*`, and `frontend-v*` (one tag for admin and helpline; `admin-v*`/`helpline-v*` are legacy). ally-be's release service dispatches and watches releases for [Builder](#builder) and [Bug Hunter](#bug-hunter) through the shared GitHub Actions client. Mobile releases via `scheduled-mobile-release.yml` then a promote/submit workflow. `app-version` serves the minimum versions behind the app's forced-update modal.
**Status:** Live — gate: `FeatureToggleKey.MOBILE_RELEASES` (the page); mobile auto-release kill switch in repo variable `AUTO_RELEASE_ENABLED`
**Code:** `ally-be/src/release/` · `ally-be/src/github/` · `ally-be/src/app-version/` · `ally-be/src/mobile-releases/` · `ally-web/apps/ally-admin-dashboard/src/pages/MobileReleases/`
**Deep doc:** [Release Process](../contributing/release-process.md)

### Deploy
<!-- concept: deploy -->
**Is:** How a release reaches servers: the release workflows build images and deploy them to the production stack.
**Composed of:** Production releases deploy through the `deploy-metal01` composite action, which runs an Ansible playbook from the separate private **infra** repo against Incus containers; images stay in a container registry and migrations run inside the playbook. The manual `deploy-*.yml` workflows still target the older ECS and CDN path for a chosen environment.
**Status:** Live — gate: none
**Code:** `.github/actions/` · `.github/workflows/deploy-ecs-service.yml`
**Deep doc:** [infra](../repos/infra.md)

### Queues & scheduled jobs
<!-- concept: queues-and-jobs -->
**Is:** The asynchronous machinery between and inside services: SQS queues, Redis pub/sub and ally-be's scheduler.
**Not to be confused with:** ally-be `queue` (the helpline's waiting-talker queue, [Text helpline](#helpline)).
**Composed of:** ally-be `aws` provides `@SqsListener` / `@SqsDlqListener` and a polling registry; consumers live in each feature module. `message-broker` is Redis pub/sub fanning socket events across replicas. `scheduler` holds fixed-interval tasks, guarded by a Postgres advisory lock so one replica runs each tick, plus DB-configured tasks. ally-ai's queue package runs the transcription-request worker; ally-ai-learn's publishes session messages and events.
**Status:** Live — gate: none
**Code:** `ally-be/src/aws/` · `ally-be/src/message-broker/` · `ally-be/src/scheduler/` · `ally-ai/app/core/queue/` · `ally-ai-learn/app/core/queue/`
**Deep doc:** [Queue messaging](https://github.com/HelloAllyTech/ally-platform/blob/master/ally-ai-learn/docs/11-queue-messaging.md) · [Architecture](architecture.md)

### Documentation system
<!-- concept: docs-system -->
**Is:** The routing and CI machinery that keeps docs findable and in step with the code, for AI sessions first. This page is part of it.
**Also called:** docs guard, docs map, routing index, wiki
**Composed of:** `AGENTS.md` routers in each app, mirrored byte-for-byte to `CLAUDE.md`. `.docs-map.yml` rules checked by `docs.yml`, which also runs this page's lint and the docs-path lint. The wiki source lives in `helloallytech.github.io/` and `publish-wiki.yml` mirrors it to GitHub Pages; `gen-routing.py` generates `ROUTING.md` (checked by `routing-index.yml`); `wiki-health.yml` runs a weekly lint. The book icon in the [Roadmap](#roadmap) header opens this page on the published wiki in a new tab.
**Status:** Live — gate: none (escape with the `docs:skip` label on a PR, a `Docs-Skip:` trailer on a direct push, or `Wiki-PR: none — <reason>` for a `wiki:` rule)
**Code:** `helloallytech.github.io/` · `scripts/concepts_lint.py` · `.docs-map.yml` · `ally-web/apps/ally-admin-dashboard/src/pages/Roadmap/components/ConceptsLink.tsx`
**Deep doc:** [Documentation System](../contributing/docs-system.md)

### Storage archive
<!-- concept: storage-archive -->
**Is:** A weekly job that moves private S3 objects older than 30 days to a VPN-only storage box, then deletes them from S3, to cut storage cost.
**Composed of:** The Go + htmx `ally-archiver` app with a SQLite ledger and audit table; an object is deleted only after its SHA-256 is re-verified on the box. Each bucket starts disabled and unarmed. Releases are tagged `archiver-v*`.
**Status:** Partial — gate: per-bucket enabled/armed state in the archiver's ledger (off for every new bucket)
**Code:** `ally-archiver/`
**Deep doc:** [Storage Archive](storage-archive.md) · [ally-archiver](../repos/ally-archiver.md)

### Audit & PHI logging
<!-- concept: audit-and-phi -->
**Is:** The designated places where security- and PHI-relevant events are recorded, and where ops read application logs. **Never log PII/PHI anywhere else.**
**Also called:** audit log, HIPAA audit, PHI logger, Logs page
**Composed of:** ally-be `audit` writes audit events (logins, OTPs, calls, audio uploads) to `audit_logs` and optionally a cloud log group; ally-ai's `phi_logger` / `phi_events` do the same for AI-side PHI events. `logs` backs the admin Logs page. `observability` holds OpenTelemetry spans for the agent harness — content-free, and a no-op until an SDK registers.
**Status:** Live — gate: `FeatureToggleKey.LOGS` (platformOnly) for the page; cloud shipping off by default (`ENABLE_AUDIT_LOGS_TO_CLOUDWATCH` in ally-be, `HIPAA_AUDIT.ENABLED` in ally-ai)
**Code:** `ally-be/src/audit/` · `ally-be/src/logs/` · `ally-be/src/observability/` · `ally-web/apps/ally-admin-dashboard/src/pages/Logs/` · `ally-ai/app/core/phi_logger.py` · `ally-ai/app/core/phi_events.py`
**Deep doc:** [Architecture](architecture.md)

### Contacts
<!-- concept: contacts -->
**Is:** The Ally team's own minimal shared CRM in the admin console: a list of people (full name, organization, job title, notes), a conversation log under each, and one relationship manager per contact. Everyone with access sees and edits the same list.
**Also called:** CRM, the Contacts tab, `crm_contacts` · **Not to be confused with:** [Users](#user) (accounts on the platform) and a WhatsApp contact list (see [Overloaded terms](#overloaded-terms)).
**Composed of:** `crm_contacts` and `crm_contact_logs` (platform-wide, not tenant-scoped; deleting a contact deletes its log). The relationship manager is chosen from the holders of the toggle, checked server-side, so the choices are exactly the people who can use the tab. The "already in the list" suggestions while typing a name come from `GET /v1/crm/contacts/match`.
**Status:** Dark — gate: `FeatureToggleKey.CRM_CONTACTS` (platformOnly; ships off, granted per person in Admin User Management, never backfilled)
**Code:** `ally-be/src/crm/` · `ally-web/apps/ally-admin-dashboard/src/pages/Contacts/`

### To-do
<!-- concept: staff-todo -->
**Is:** The Ally team's own shared to-do list in the admin console, at `/todo`. A task is added in one line and then carries an owner, a status (to do, in progress, blocked, done), a due date, tags, notes and a checklist of sub-tasks; its created date and done date are stamped by the server. Every task has its own address, `/todo/<id>`, which opens the list with that task open, so a task can be shared or bookmarked (Copy link in the task). Everyone with access sees the same list: open tasks grouped Overdue, Due today, Upcoming and No due date; done tasks newest first; one search across title, notes, tags and sub-tasks.
**Also called:** Staff to-do, `staff_todos` · **Not to be confused with:** the Roadmap's **My To Do** tab (ideas you lead, see [Roadmap](#roadmap)).
**Composed of:** `staff_todos` and `staff_todo_subtasks` (platform-wide, not tenant-scoped; deleting a task deletes its sub-tasks). The owner is chosen from the holders of the toggle, checked server-side, so the choices are exactly the people who can open the list; a quick-added task is owned by whoever added it. `done_at` is set when a task moves to done and cleared when it is reopened, and a CHECK keeps the two in step.
**Status:** Dark — gate: `FeatureToggleKey.STAFF_TODO` (platformOnly; ships off, granted per person in Admin User Management, never backfilled)
**Code:** `ally-be/src/staff-todo/` · `ally-web/apps/ally-admin-dashboard/src/pages/StaffTodo/`

## Plumbing

Directories with no domain meaning of their own. They are listed so the lint knows they were
left off the cards on purpose.

- `ally-be/src/common/` — shared base entities, constants and utilities
- `ally-be/src/config/` — env validation and the typed config service
- `ally-be/src/database/` — TypeORM data source, migrations, seeds
- `ally-be/src/exception/` — exception filter and error codes
- `ally-be/src/factory/` — provider factory picking the analytics integration
- `ally-be/src/health/` — health endpoint
- `ally-be/src/redis/` — Redis client and cache controller
- `ally-be/src/rate-limit/` — throttler guards and decorators
- `ally-be/src/logger/` — app logger singleton
- `ally-be/src/test/` — repo-wide env, load and lint-performance specs (not [Agent testing](#agent-testing))
- `ally-be/src/ai/` — ally-be's HTTP client to ally-ai and the transcription-response consumers
- `ally-ai/app/core/ally_core/` — ally-ai's HTTP client back to ally-be
- `ally-ai/app/core/storage/` — S3 client wrapper
- `ally-ai/app/core/text_generations/` — generic text-generation client used by summaries and notes
- `ally-web/apps/ally-admin-dashboard/src/pages/DesignSystem/` — public gallery of the UI kit's components
- `ally-web/apps/ally-helpline-dashboard/src/pages/health-check/` — health route
- `ally-web/apps/ally-helpline-dashboard/src/pages/settings/` — unrouted "Coming Soon" stub
- `ally-web/apps/ally-helpline-dashboard/src/pages/calendar/` — unrouted "Coming Soon" stub

## Keeping this page current

Three things keep this page true. Each covers a gap the others can't see.

1. **`scripts/concepts_lint.py`** — the `concepts` job in `.github/workflows/docs.yml`, on every
   PR. It fails when a module, package, page or feature directory under `ally-be/src`,
   `ally-ai/app/core`, `ally-ai-learn/app/core`, either dashboard's `src/pages` or
   `ally-mobile/lib/features` is on no card's **Code** line and not under
   [Plumbing](#plumbing); when a path this page names no longer exists; when a
   `FeatureToggleKey` is on no card; or when a card is malformed. Citing a file inside a
   directory does not claim the directory. Run it locally: `python3 scripts/concepts_lint.py`
   (`--unclaimed` lists just the gaps).
2. **The `concepts-gates` rule in `.docs-map.yml`** — touching the toggle registry or any
   `*settings*.entity.ts` requires touching this page. That is where a concept flips between
   Live and Dark without a path changing. If the change moves no status, add the `docs:skip`
   label to the PR (a `Docs-Skip:` trailer works only on a direct push to `master`).
3. **The agent rule in `AGENTS.md` / `CLAUDE.md`** — adding, retiring, renaming or re-gating a
   concept updates its card in the same PR.

**When you edit:** keep each card to the six fields and roughly 120 words — depth belongs in
the deep doc. State invariants, not counts (counts go in [Platform Stats](stats.md)). Judge
**Status** from code on `master`. A new concept gets a card in the right section with a
unique `<!-- concept: slug -->`; a removed one either goes, or stays as **Removed** with no
**Code** paths if agents will still meet the word. If a term gains a second meaning, add it
to [Overloaded terms](#overloaded-terms). The page is public: no customer names, hostnames,
internal metrics or strategy.
