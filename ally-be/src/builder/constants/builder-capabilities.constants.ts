/**
 * The platform's reusable systems, one line each, written by a person.
 *
 * ## Why a hand-written list beside a generated catalog
 *
 * The catalog (`extract-catalog.mjs`, stored in `builder_repo_catalogs`) knows
 * that `src/skill-experiment` exists and that it has a `skill_experiments`
 * table. It cannot know that this is the thing to reach for when someone asks
 * to "A/B test challengers and make the winner the default". That sentence is
 * the gap that cost session 2bc3a5cf three admin corrections: the request named
 * every part of Auto-improve, and the interview proposed building it again
 * because nothing it read connected the words to the system. This list is that
 * connection — what a system is for, when a new feature should reuse it, and
 * where it extends — and it is the only part of the platform map a model does
 * not regenerate.
 *
 * ## Keeping it true
 *
 * `builder-capabilities.constants.spec.ts` fails when an entry names an ally-be
 * path that no longer exists, and lists the ally-be modules no entry covers
 * (it fails until the module gets a line or is exempted in `BUILDER_CAPABILITY_EXEMPT_MODULES`).
 * Paths are `repo:path` so an entry can point across repos.
 *
 * Write `reuseWhen` in the words a requester would use, not the words the code
 * uses: it is matched against requests, and nobody asks for "a skill
 * experiment variant router".
 */

export interface BuilderCapability {
  /** Stable slug; cited by lookups and evidence. */
  id: string;
  /** What people call it in the admin console or in conversation. */
  name: string;
  whatItIs: string;
  /** When a new feature should reuse or extend this instead of building its own. */
  reuseWhen: string;
  /** Where it is meant to be extended, when there is a designed seam. */
  extendVia?: string;
  /** `repo:path`, e.g. `ally-be:src/skill-experiment`. */
  modules: string[];
  docs?: string[];
  /** Admin console path, when it has a screen. */
  adminRoute?: string;
  /** Words a request might use for it. Matched case-insensitively. */
  keywords: string[];
}

export const BUILDER_CAPABILITIES: BuilderCapability[] = [
  {
    id: 'billing',
    name: 'Costs, tokens, plans and seats',
    whatItIs:
      'What every good bot costs Ally (each AI call and WhatsApp message priced from a versioned ' +
      'model list), token allowances for custom logins, and plans, seats and monthly limits for ' +
      'chatbot creators, checked before each run with crisis replies always going out.',
    reuseWhen:
      'Something needs to know what an AI call or a WhatsApp message cost, to meter or cap usage ' +
      'per customer or per good bot, to add a plan, a seat type or a limit, or to price a new model.',
    extendVia:
      'A new metered call: send it inside a usage context (billing/context/usage-context.ts) and map ' +
      'its ally-ai endpoint in ENDPOINT_USAGE_KIND. A new limit: a counter subject in LimitsService.',
    modules: ['ally-be:src/billing'],
    adminRoute: '/billing/costs',
    keywords: [
      'cost',
      'costs',
      'pricing',
      'price per token',
      'model price',
      'tokens',
      'token allowance',
      'plan',
      'plans',
      'seat',
      'seats',
      'usage limit',
      'quota',
      'billing',
      'metering',
    ],
  },
  {
    id: 'auto-improve',
    name: 'Auto-improve (Skills Store → Auto-improve tab)',
    whatItIs:
      'Tests revised versions of a System Skill prompt on live traffic: a designer model drafts ' +
      'challengers, a router splits calls between champion and challenger, an LLM judge scores ' +
      'outputs against a rubric, and the experiment pauses when the best version reaches the ' +
      'target. An admin applies the winner.',
    reuseWhen:
      'A request wants to A/B test, compare or iterate prompt versions, generate challenger ' +
      'prompts, pick a winner automatically, or improve an AI output over time. Only prompts ' +
      'whose call site is "connected" (CONNECTED_SKILLS) can run it.',
    extendVia:
      'Connect a new call site in skill-experiment.constants.ts (CONNECTED_SKILLS) with a ' +
      'rubric. Outputs are scored by the LLM judge, except debriefs a learner rated: ' +
      'debrief-feedback writes that rating onto the observation as its score.',
    modules: ['ally-be:src/skill-experiment'],
    docs: ['ally-be:docs/skill-experiments.md'],
    adminRoute: '/manage-prompts?tab=experiments',
    keywords: [
      'a/b test',
      'ab test',
      'experiment',
      'challenger',
      'champion',
      'variant',
      'auto-improve',
      'auto improve',
      'rubric',
      'judge',
      'prompt version',
      'winning version',
    ],
  },
  {
    id: 'system-skills',
    name: 'Skills Store (prompt registry)',
    whatItIs:
      'Every prompt the platform runs, by code, as versions: the live text plus its model, ' +
      'provider and temperature. The Skills Store is the source of truth for prompt text. ' +
      "src/prompts holds only each prompt's default, which creates the prompt on its first " +
      'deploy; its contract (the variables the code supplies) lives in src/prompt/contracts.',
    reuseWhen:
      'A feature needs a new prompt (add a default file AND its contract in the same PR), wants ' +
      'admins to edit a prompt without a deploy, or needs a per-prompt model choice. To change an ' +
      "existing prompt's text, propose a new version in the Skills Store (or `prompts push`); " +
      'editing its default file changes nothing in production. Do not hard-code prompt text.',
    modules: [
      'ally-be:src/prompt',
      'ally-be:src/prompt/contracts',
      'ally-be:src/prompts',
    ],
    docs: ['ally-be:docs/prompts-folder.md', 'ally-be:docs/prompts-api.md'],
    adminRoute: '/manage-prompts',
    keywords: [
      'prompt',
      'skills store',
      'system skill',
      'skill',
      'prompt text',
      'template',
    ],
  },
  {
    id: 'ai-task-registry',
    name: 'AI task registry (AI Tasks tab)',
    whatItIs:
      'The canonical map of every model call on the platform — which action calls a model, which ' +
      'model serves it by default, and where in the code. Served at GET /v1/llm/tasks.',
    reuseWhen:
      'A request touches any AI output: look up which task produces it before designing a change. ' +
      'Every new model call must add a row in the same change.',
    modules: ['ally-be:src/llm'],
    docs: ['ally-be:docs/ai-task-registry.md'],
    adminRoute: '/ai-tasks',
    keywords: ['model', 'llm', 'ai call', 'which model', 'ai task', 'cost'],
  },
  {
    id: 'llm-completion',
    name: 'LLM access (agent providers and one-shot completions)',
    whatItIs:
      'Provider-neutral model access for ally-be: streamed, tool-capable agent passes for ' +
      'interview loops, and LlmCompletionService for one-shot calls with the registry’s model ' +
      'resolution, usage attribution and tier fallback.',
    reuseWhen:
      'Any new ally-be feature that calls a model. Use LlmCompletionService for a single call; ' +
      'never construct a provider SDK client directly. src/ai-chat is the older text-only SSE ' +
      'streamer (still behind the post-session debrief chat); new work goes through llm-agent.',
    modules: ['ally-be:src/llm-agent', 'ally-be:src/ai-chat'],
    keywords: ['llm', 'completion', 'openai', 'gemini', 'anthropic', 'agent'],
  },
  {
    id: 'agent-gateway',
    name: 'Agent gateway (tools for agents running in ally-ai)',
    whatItIs:
      'One ally-be route, POST /api/v1/internal/agent-gateway/tools/:name, that an agent running ' +
      'in ally-ai calls to read Ally data or write its own tables: signed 15-minute run tokens ' +
      'listing the tools a run may call, a per-agent registry of tools, run check, data fence and ' +
      'call log, and refusals returned as answers. The Strategy Agent registers first.',
    reuseWhen:
      'An agent built in ally-ai (LangGraph) needs Ally data or must write to ally-be. Register ' +
      'the agent and its tools from its own module; do not add another internal tools route. ' +
      'The chatbot and Debrief keep their own gateways.',
    extendVia:
      'AgentGatewayRegistry.register from the agent module (see StrategyGatewayToolsService); ' +
      'AgentGatewayTokenService.sign when ally-be starts a run.',
    modules: ['ally-be:src/agent-gateway'],
    keywords: [
      'agent gateway',
      'gateway tools',
      'run token',
      'langgraph',
      'ally-ai agent',
    ],
  },
  {
    id: 'scheduler',
    name: 'Scheduled tasks',
    whatItIs:
      'The in-process scheduler: modules register a named task with an interval through ' +
      'scheduledTaskRegistry.register from a *-scheduler-registration.service.ts, on one of the ' +
      'runner’s intervals: 5min, 15min, 30min, hourly, daily, weekly or monthly.',
    reuseWhen:
      'A feature needs a periodic or background job (weekly digest, nightly recompute, ' +
      'reconcile). Register a task; do not add cron infrastructure.',
    modules: ['ally-be:src/scheduler'],
    keywords: [
      'cron',
      'scheduled',
      'periodic',
      'nightly',
      'weekly',
      'background job',
    ],
  },
  {
    id: 'notifications',
    name: 'Notifications (email, push, in-app, Slack)',
    whatItIs:
      'One service for telling a user something: email, mobile push via device tokens, in-app ' +
      'notifications, and Slack.',
    reuseWhen:
      'A feature needs to notify, remind or alert someone. Reuse it rather than calling a mail or ' +
      'push provider directly.',
    modules: ['ally-be:src/notification'],
    keywords: [
      'notify',
      'notification',
      'email',
      'push',
      'alert',
      'remind',
      'slack',
    ],
  },
  {
    id: 'engagement-reminders',
    name: 'Engagement reminders',
    whatItIs:
      'Evaluates learners against reminder rules on a schedule and sends nudges through ' +
      'notifications.',
    reuseWhen:
      'A request wants to nudge inactive learners or remind them to practise. Extend the rules ' +
      'rather than adding a second reminder loop.',
    modules: ['ally-be:src/engagement-reminder'],
    keywords: ['reminder', 'nudge', 'inactive', 're-engage', 'streak reminder'],
  },
  {
    id: 'course-reminders',
    name: 'Course reminders',
    whatItIs:
      'Per-course reminders an org admin turns on, with an optional due date: learners who ' +
      'started the course and stalled get an in-app note, email and push every two days, and ' +
      'can stop them for that course.',
    reuseWhen:
      'A request wants to chase learners to finish an assigned course or set a course deadline. ' +
      'Extend these settings rather than adding another per-course reminder loop.',
    modules: ['ally-be:src/course-reminder'],
    keywords: [
      'course reminder',
      'due date',
      'deadline',
      'overdue',
      'finish course',
    ],
  },
  {
    id: 'learner-tours',
    name: 'Learner tours',
    whatItIs:
      "A short tour of the app on a learner's first visit, and a first-time explainer for each " +
      'kind of course item (roleplay, quiz, video…). The server remembers which tours each ' +
      'learner has seen, so web and app show each one once; learners can replay them.',
    reuseWhen:
      'A request wants to introduce a screen or activity to learners the first time they meet it. ' +
      'Add a tour key and its words rather than a new "seen it" flag.',
    modules: ['ally-be:src/learner-tour'],
    keywords: [
      'onboarding',
      'tour',
      'walkthrough',
      'first time',
      'coach mark',
      'first login',
    ],
  },
  {
    id: 'product-analytics',
    name: 'Product analytics (PostHog)',
    whatItIs:
      'A single process-wide PostHog client for server-side events, plus the frontends’ own ' +
      'PostHog capture.',
    reuseWhen:
      'A feature needs to measure usage or a funnel. Capture events through the existing client; ' +
      'do not add another analytics vendor.',
    modules: ['ally-be:src/posthog'],
    docs: ['ally-web:docs/new-posthog-event-adding-guide.md'],
    keywords: [
      'analytics',
      'track',
      'event',
      'funnel',
      'posthog',
      'measure usage',
    ],
  },
  {
    id: 'admin-analytics',
    name: 'Admin Analytics (charts and the analytics agent)',
    whatItIs:
      'The Analytics area’s charts, each registered with an AAQ id, served by /v1/analytics/* ' +
      'endpoints, plus the analytics agent that answers questions about the data.',
    reuseWhen:
      'A request wants a new chart, metric or dashboard for admins. Add a chart to the registry ' +
      'and an endpoint; do not build a separate dashboard page.',
    modules: ['ally-be:src/analytics', 'ally-be:src/analytics-agent'],
    adminRoute: '/analytics',
    keywords: ['chart', 'dashboard', 'metric', 'report', 'analytics', 'kpi'],
  },
  {
    id: 'roleplay-sessions',
    name: 'Roleplay sessions, debriefs and session ratings',
    whatItIs:
      'Practice sessions (scenario_sessions), their end-of-session summary and debrief note, and ' +
      'the learner’s 1–5 session rating with tags (scenario_session_feedbacks), which rates the ' +
      'practice, not the debrief.',
    reuseWhen:
      'A request concerns what happens during or after a practice session, its score, its ' +
      'debrief, or learner feedback on a session. Showing a transcript in the reader’s ' +
      'language is already built (transcript-translation, cached per message).',
    modules: ['ally-be:src/learn', 'ally-be:src/transcript-translation'],
    keywords: [
      'roleplay',
      'session',
      'simulation',
      'debrief',
      'summary',
      'session rating',
      'feedback',
      'score',
    ],
  },
  {
    id: 'debrief-feedback',
    name: 'Debrief feedback (learner rating of the debrief)',
    whatItIs:
      'A learner’s thumbs-up or thumbs-down and optional comment on a roleplay’s debrief, one per ' +
      'session. When the debrief came from an Auto-improve experiment, the rating is written ' +
      'onto that output’s observation as its score (100 or 0) in place of the judge.',
    reuseWhen:
      'A request wants learner feedback on the debrief specifically, or human ratings feeding ' +
      'Auto-improve. The 1–5 session rating rates the practice and lives in learn.',
    modules: ['ally-be:src/debrief-feedback'],
    keywords: [
      'debrief rating',
      'debrief feedback',
      'thumbs up',
      'helpful',
      'rate the debrief',
    ],
  },
  {
    id: 'session-review',
    name: 'Session review (supervisor comments and reactions)',
    whatItIs:
      'Threads, comments, reactions and read status on a session, used by supervisors and ' +
      'reviewers: scenario-session-review for roleplay sessions, scribe-session-review for a ' +
      'counsellor’s Scribe sessions, both built on the shared bases in src/review.',
    reuseWhen:
      'A request wants people to comment on, review or react to a session, or an unread-review ' +
      'count. Extend the threads rather than adding a new comment store; a new kind of ' +
      'reviewable thing gets a sibling module on src/review.',
    modules: [
      'ally-be:src/scenario-session-review',
      'ally-be:src/scribe-session-review',
      'ally-be:src/review',
    ],
    keywords: ['review', 'comment', 'supervisor', 'reaction', 'thread'],
  },
  {
    id: 'helping-skills',
    name: 'Foundational helping skills (assessment and feedback mapping)',
    whatItIs:
      'Per-session assessment of the foundational helping skills by an LLM judge, benchmarks, ' +
      'human ratings, and the mapping from debrief feedback to the skills it named.',
    reuseWhen:
      'A request concerns skill scores, skill growth, or whether feedback named a skill.',
    modules: ['ally-be:src/foundational-skills'],
    docs: ['ally-be:docs/foundational-helping-skills.md'],
    keywords: ['skill', 'helping skills', 'competency', 'assessment', 'growth'],
  },
  {
    id: 'courses',
    name: 'Courses (Tracks)',
    whatItIs:
      'Courses built from components — quizzes, journals, annotations, games, media, roleplays — ' +
      'with enrolment, progress, localisation and cover images.',
    reuseWhen:
      'A request concerns learning content a learner works through in order, or a new kind of ' +
      'step inside a course. Add a component type rather than a new content system.',
    extendVia: 'Component templates (track-component-template.service.ts).',
    modules: ['ally-be:src/track'],
    keywords: [
      'course',
      'track',
      'lesson',
      'quiz',
      'journal',
      'module',
      'learning path',
    ],
  },
  {
    id: 'context-library',
    name: 'Context Library',
    whatItIs:
      'The central library every agent retrieves context from: documents distilled into short ' +
      'chunks (the files are never kept), entries admins write or bulk-upload, and lessons agents ' +
      'write, in collections that each use case may only read when granted. One retrieval pipeline ' +
      '(keyword + two vectors, fused, re-ranked) with usage-driven learning loops.',
    reuseWhen:
      'A feature needs an agent to look things up before it acts — guidance, protocols, examples, ' +
      'lessons — or wants a new kind of reference material searchable by an agent.',
    extendVia:
      'A collection profile in src/context-library/profiles/ plus a migration for its row, and a ' +
      'use case in context-use-cases.constants.ts; agents read it through ContextToolsService.',
    modules: [
      'ally-be:src/context-library',
      'ally-ai:app/core/context_library',
    ],
    adminRoute: '/context-library',
    keywords: [
      'context library',
      'first principles',
      'principles',
      'knowledge',
      'rag',
      'retrieval',
      'search guidance',
      'lessons',
    ],
  },
  {
    id: 'ally-mcp',
    name: 'Ally MCP (Connect Claude Code)',
    whatItIs:
      'One MCP server for coding agents (Claude Code on a laptop or in a cloud session) that ' +
      'carries the Context Library, Product Manual, Roleplay Lab and Blog tools behind one ' +
      "personal key, made from the admin console's profile menu → Connect Claude Code.",
    reuseWhen:
      "A feature should let staff's or engineers' Claude Code read or change something in Ally: " +
      'add its tools as a new tool set here rather than building another MCP server with its own key.',
    extendVia:
      'A new tool set: an injectable service in its own module with definitions() and call(), a ' +
      'value in AllyMcpToolset with its toggle and permission in ALLY_MCP_TOOLSET_GATES, and an ' +
      'adapter in AllyMcpServerService. Tool names must stay unique across tool sets.',
    modules: ['ally-be:src/ally-mcp'],
    adminRoute: '/connect-claude-code',
    keywords: [
      'mcp',
      'claude code',
      'coding agent',
      'agent key',
      'connect claude code',
      'cloud session',
    ],
  },
  {
    id: 'course-copilot',
    name: 'Course Copilot',
    whatItIs:
      'An agent that interviews a trainer and drafts or edits a course.',
    reuseWhen: 'A request wants AI help authoring or editing course content.',
    modules: ['ally-be:src/course-copilot'],
    docs: ['ally-be:docs/course-copilot.md'],
    adminRoute: '/course-copilot',
    keywords: ['course copilot', 'author course', 'generate course'],
  },
  {
    id: 'course-lab',
    name: 'Course Lab (courses as files, built by an agent)',
    whatItIs:
      'Courses written as course files (ally-course/1: a whole course with keys instead of ids), ' +
      'checked (loads cleanly, skills covered, length, pass marks, safety, ready to publish) and ' +
      'loaded as drafts through the same save as the course builder. Its Build tab runs a ' +
      'tool-calling agent in ally-be that writes a course from a brief, loads one draft, updates ' +
      'that draft on request unless a person has edited it, and queues cover candidates. Admin ' +
      '/course-lab, behind the roleplay_lab toggle.',
    reuseWhen:
      'A request wants a course generated, checked or round-tripped as a file, or an agent that ' +
      'builds whole courses from a brief rather than editing one in the builder.',
    modules: ['ally-be:src/course-lab'],
    adminRoute: '/course-lab',
    keywords: ['course lab', 'course file', 'build a course', 'course checks'],
  },
  {
    id: 'debrief-agent',
    name: 'Debrief agent and its Debrief PM agent (admin Debriefs)',
    whatItIs:
      'Writes the debrief a learner reads after a roleplay by following a recipe of steps ' +
      '(Safety reader, Analyst, Progress reader, Guidance lookup, Writer, rule checks, Evaluator, ' +
      'Reviser) under a budget and deadline, with a fallback ladder; runs in shadow beside ' +
      "today's debrief and live for organisations switched on. The Debrief PM agent reads aggregate " +
      'signals daily, proposes prompt and setting changes, tries them on test sets built from ' +
      'real sessions, and a person approves each new release. Runs on the agent harness ' +
      '(agentKey debrief).',
    reuseWhen:
      'A request is about post-roleplay feedback or debriefs: what learners read after a session, ' +
      'its quality, safety (risk cues, learner distress), cost, language, or making it better over ' +
      'time. Extend a recipe or a step rather than adding a separate feedback generator.',
    extendVia:
      'A new step: a stateless ally-ai endpoint under /debrief plus a DebriefStep in the release ' +
      'bundle. A new kind of session: a new recipe, not a new agent.',
    modules: ['ally-be:src/debrief', 'ally-ai:app/core/debrief'],
    adminRoute: '/debriefs',
    keywords: [
      'debrief',
      'feedback after roleplay',
      'post-session feedback',
      'pm agent',
      'improver',
      'risk cue',
      'important moment',
    ],
  },
  {
    id: 'ally-guide',
    name: 'Ally guide (guided course experience) and the agent harness',
    whatItIs:
      'Ally, an AI companion that walks a learner through a course as a conversation, presenting ' +
      'each course item as a card; experimental, behind kill switches, on the public course link. ' +
      'It runs on the reusable agent harness in src/llm-agent/harness: a staged turn pipeline, ' +
      'versioned releases with one-call rollback, idempotent turn records and per-turn traces.',
    reuseWhen:
      'A request wants a learner-facing AI guide, coach or tutor inside a course, a conversational ' +
      'course experience, or a new long-running agent that needs releases, rollback, turn traces ' +
      'or an event stream with replay. Build the agent on the harness rather than a new loop. ' +
      'For improving the guide over time (nightly evaluator, review queue, curator, shadow replay, ' +
      'canary decision, synthetic monitoring), extend src/guide-learning instead of a new pipeline.',
    extendVia:
      'A new agent: an agentKey, its stages and a release bundle on the harness. Ally itself: ' +
      'release bundle policy keys and capabilities.',
    modules: [
      'ally-be:src/guide',
      'ally-be:src/guide-learning',
      'ally-be:src/llm-agent/harness',
    ],
    keywords: [
      'ally',
      'guide',
      'guided course',
      'companion',
      'coach',
      'journey',
      'agent harness',
      'release',
      'rollback',
    ],
  },
  {
    id: 'chat-course',
    name: 'Chat course (a course taken as a conversation)',
    whatItIs:
      'The same course taken as one conversation with Ally instead of the step-by-step player. ' +
      'The learner app drives it through the ordinary learner course routes, so locking, pass ' +
      "marks, attempt limits and progress stay the course's own. src/course-chat keeps only the " +
      "learner's place and what they asked, and answers questions from learner-safe text of the " +
      'part they are on. Off by default, turned on per organisation and course by platform admins.',
    reuseWhen:
      'A request wants a course shown as a chat, a question box about the current course part, ' +
      'or a per-organisation, per-course switch for a learner course experience. Extend this ' +
      'rather than adding a second chat player or a second place store.',
    extendVia:
      "A new part type: a step component in the learner app's pages/course-chat. What Ally may " +
      'read to answer: learnerSafeItemText. Who has it: the course_chat global setting.',
    modules: ['ally-be:src/course-chat'],
    keywords: [
      'chat course',
      'course chat',
      'conversational course',
      'course as a conversation',
      'ask ally',
    ],
  },
  {
    id: 'course-discussions',
    name: 'Course discussions',
    whatItIs: 'Per-lesson discussion threads inside a course.',
    reuseWhen:
      'A request wants learners or trainers to discuss or ask questions inside a course.',
    modules: ['ally-be:src/course-discussion'],
    docs: ['ally-be:docs/course-discussions.md'],
    keywords: ['discussion', 'question', 'forum', 'thread', 'ask trainer'],
  },
  {
    id: 'badges-xp',
    name: 'Badges, XP, streaks and the leaderboard',
    whatItIs:
      'Badge awards, streak milestones and per-tenant badge configuration; XP events (progress); ' +
      'and the community leaderboard, practice-streak heatmap and streak-at-risk reminders, fed ' +
      'by daily practice minutes recorded when a roleplay ends.',
    reuseWhen:
      'A request wants to reward, recognise or gamify learner activity, rank learners, or track ' +
      'practice streaks. New point sources belong in progress (XP events); award badges through ' +
      'the existing badge and milestone services.',
    modules: [
      'ally-be:src/badge',
      'ally-be:src/progress',
      'ally-be:src/community',
    ],
    adminRoute: '/user-badges',
    keywords: [
      'leaderboard',
      'rank',
      'badge',
      'xp',
      'streak',
      'reward',
      'gamification',
      'level',
      'leaderboard',
    ],
  },
  {
    id: 'feature-toggles',
    name: 'Admin feature toggles and permissions',
    whatItIs:
      'Every admin area sits behind a feature toggle (admin-feature-toggle.constants.ts) and ' +
      'permissions that union across a user’s roles.',
    reuseWhen:
      'A new admin surface or capability needs gating. Add a toggle and permissions; gate on ' +
      'roles[], never on the collapsed role.',
    modules: ['ally-be:src/authorization'],
    keywords: [
      'toggle',
      'permission',
      'gate',
      'access',
      'role',
      'feature flag',
    ],
  },
  {
    id: 'cohorts',
    name: 'Cohorts',
    whatItIs:
      'A tenant’s own grouping of its users, and per-cohort narrowing of content assigned to the ' +
      'tenant.',
    reuseWhen:
      'A request wants to target content or settings at a group of users within an org.',
    modules: ['ally-be:src/cohort'],
    keywords: ['cohort', 'group', 'segment', 'target users'],
  },
  {
    id: 'knowledge-base',
    name: 'Knowledge base (Weaviate corpora)',
    whatItIs:
      'Document corpora indexed for retrieval — the WhatsApp Q&A bot’s and the character ' +
      'library’s — with Postgres as the system of record and Weaviate per corpus.',
    reuseWhen:
      'A feature needs search or question answering over uploaded documents. Declare a corpus ' +
      'rather than building a second index.',
    modules: ['ally-be:src/knowledge-base'],
    keywords: [
      'knowledge base',
      'documents',
      'rag',
      'search docs',
      'retrieval',
      'corpus',
    ],
  },
  {
    id: 'dynamic-i18n',
    name: 'Dynamic i18n publishing',
    whatItIs:
      'Publishes translation bundles the apps load at runtime, so copy and translations change ' +
      'without an app release.',
    reuseWhen:
      'A request adds learner-facing copy that must be translated, or wants copy changed without ' +
      'a release.',
    modules: ['ally-be:src/dynamic-i18n'],
    docs: ['ally-be:docs/dynamic-i18n.md'],
    keywords: ['translation', 'i18n', 'language', 'copy', 'localise', 'hindi'],
  },
  {
    id: 'ai-lab',
    name: 'AI Lab',
    whatItIs:
      'A super-admin workspace for authoring reusable system prompts with variables and running ' +
      'them against models.',
    reuseWhen:
      'A request wants to try prompts against several models or inputs by hand.',
    modules: ['ally-be:src/lab'],
    adminRoute: '/ai-lab',
    keywords: ['ai lab', 'playground', 'try prompt', 'compare models'],
  },
  {
    id: 'image-generation',
    name: 'Image generation jobs',
    whatItIs:
      'Polled background jobs that generate images (course and scenario covers) with a model.',
    reuseWhen:
      'A feature needs a generated image. Reuse the job flow — long generations must be polled, ' +
      'not held open on a request.',
    modules: ['ally-be:src/image-generation'],
    keywords: ['image', 'cover', 'generate image', 'illustration'],
  },
  {
    id: 'image-studio',
    name: 'Image Studio',
    whatItIs:
      'AI image generation behind every authoring image slot: a style gallery, AI-drafted ' +
      'descriptions, reference images that keep characters and places consistent across scenes, ' +
      'a vision check, durable jobs and a per-image history with cost.',
    reuseWhen:
      'A feature lets an author set an image anywhere. Add a slot kind and use the shared ' +
      'Generate modal rather than a new generator; new styles go in the style registry.',
    modules: ['ally-be:src/image-studio'],
    keywords: [
      'image studio',
      'generate image',
      'style gallery',
      'scene image',
      'character consistency',
      'cast sheet',
    ],
  },
  {
    id: 'bug-hunter-v2',
    name: 'Bug Hunter',
    whatItIs:
      'A find-and-fix agent (the LangGraph agent in bug-hunter/ at the repo root): it reproduces ' +
      'a bug with a failing test, fixes and reviews it, and leaves a suggested fix or draft PR. ' +
      'Its admin side reads its own bughunter database, records the two-part verdict ' +
      "(diagnosis + fix) that teaches it, and shows the old engine's findings read-only.",
    reuseWhen:
      'A request concerns finding, triaging, fixing or judging bugs, or showing suggested ' +
      'fixes to staff.',
    modules: ['ally-be:src/bug-hunter-approvals'],
    docs: [],
    adminRoute: '/bug-hunter-v2',
    keywords: [
      'bug hunter v2',
      'verdict',
      'suggested fix',
      'escalation',
      'false alarm',
    ],
  },
  {
    id: 'ux-signals',
    name: 'UX signals',
    whatItIs:
      'Reads PostHog back through detectors (rage clicks, dead clicks, abandoned routes, empty ' +
      'searches, drop-off) and triages what it finds into Bug Hunter and Suggestions.',
    reuseWhen:
      'A request asks what users struggle with, or wants friction detected automatically.',
    modules: ['ally-be:src/ux-signals'],
    keywords: ['friction', 'rage click', 'drop-off', 'usability', 'ux'],
  },
  {
    id: 'product-roadmap',
    name: 'Product roadmap, votes and the opportunity copilot',
    whatItIs:
      'Roadmap ideas (opportunities) with votes, the copilot that interviews someone from a ' +
      'private draft to a submitted idea, the hand-off that opens a plan session from one, and the plan ' +
      'foundations (who may plan, the plan event log and the plan spend ledger).',
    reuseWhen:
      'A request concerns filing, prioritising or voting on product work, or planning an ' +
      'idea through PRD, design and outcome.',
    modules: [
      'ally-be:src/product-opportunities',
      'ally-be:src/product-roadmap',
      'ally-be:src/public-roadmap',
      'ally-be:src/product-planning',
    ],
    adminRoute: '/roadmap',
    keywords: [
      'roadmap',
      'opportunity',
      'vote',
      'prioritise',
      'feature request',
    ],
  },
  {
    id: 'builder',
    name: 'Builder',
    whatItIs:
      'The PRD interview and coding agent: interviews an admin into a PRD, drafts a technical ' +
      'design, then builds it and opens PRs.',
    reuseWhen:
      'A request concerns Builder itself, or turning a request into a PRD and a build.',
    modules: ['ally-be:src/builder'],
    adminRoute: '/builder',
    keywords: ['builder', 'prd', 'coding agent', 'build'],
  },
  {
    id: 'whatsapp',
    name: 'AI chatbots (WhatsApp and other channels)',
    whatItIs:
      'Configurable AI chatbots — instructions, model, picked knowledge-base documents, quick replies, ' +
      'who can chat and a dashboard team — reached through connectors (a WhatsApp number today), ' +
      'with a channel-agnostic engine and a Preview console.',
    reuseWhen:
      'A request wants a bot that answers questions from documents, or to reach users on WhatsApp ' +
      'or another messaging channel.',
    modules: ['ally-be:src/chatbot', 'ally-be:src/whatsapp'],
    adminRoute: '/assistants',
    keywords: [
      'whatsapp',
      'chatbot',
      'chat bot',
      'faq bot',
      'messaging',
      'connector',
    ],
  },
  {
    id: 'assistant-copilot',
    name: 'Assistant copilot (saved copilot, interview and book of knowledge)',
    whatItIs:
      'One saved copilot per good bot that runs the setup interview for a new good bot, edits its ' +
      'settings through the same field list the build form uses, adds and tidies its knowledge ' +
      '(chapters and passages), and records every change with Undo. Dark until switched on.',
    reuseWhen:
      'A request wants AI help building or changing one good bot, a guided setup interview, a ' +
      "change history with Undo for a good bot, or a way to organise a good bot's knowledge " +
      'into chapters.',
    extendVia:
      'A new good bot setting: add it to the config field list (config-fields.ts) so the form and ' +
      'the copilot share it. A new copilot tool: add it to the tools service and its registry row.',
    modules: [
      'ally-be:src/assistant-copilot',
      'ally-be:src/copilot-core',
      'ally-be:src/knowledge-base/book',
    ],
    docs: ['ally-be:DATA_SCHEMA.md'],
    adminRoute: '/assistants',
    keywords: [
      'assistant copilot',
      'interview',
      'change history',
      'undo',
      'knowledge book',
      'chapters',
    ],
  },
  {
    id: 'assistant-onboarding',
    name: 'New good bot setup (onboarding)',
    whatItIs:
      'A guided setup that reads a business website or documents, shows what it learned with ' +
      'sources, turns on a safety pack, asks only about gaps, offers designs, builds the good bot ' +
      'and publishes its bot page. A builder in ally-ai proposes changes; the draft service applies them.',
    reuseWhen:
      'A request wants to create a good bot from a website, or a guided, step-by-step way for a ' +
      'business owner to set one up.',
    extendVia:
      'The draft step machine and BotDraftService (later steps are added, not forked).',
    modules: ['ally-be:src/bot-draft', 'ally-ai:app/core/builder'],
    adminRoute: '/assistants/new',
    keywords: [
      'onboarding',
      'new assistant',
      'setup',
      'website',
      'crawl',
      'safety pack',
    ],
  },
  {
    id: 'file-storage',
    name: 'File uploads (S3)',
    whatItIs: 'S3 access for uploads and generated files.',
    reuseWhen:
      'A feature stores a file a user uploads or the platform generates.',
    modules: ['ally-be:src/aws'],
    keywords: ['upload', 'file', 's3', 'attachment', 'media'],
  },
  {
    id: 'agent-lessons',
    name: 'Agent lessons and notes (Context Library)',
    whatItIs:
      'Where an internal AI agent keeps short lessons (600 characters each) so its next run does ' +
      'not rediscover them: Builder Lessons and Bug Hunter Notes, two Context Library collections. ' +
      'Agents write candidates, an hourly curator folds them in (agree, edit, add, remove), runs ' +
      'report which ones they applied, and lessons that never help are retired. Admins add, edit, ' +
      'pin and archive them in the Context Library.',
    reuseWhen:
      'An internal agent or copilot should remember what it learned last time, keep lessons or ' +
      'gotchas, or have a memory people can edit and retire. Do not build another memory table.',
    extendVia:
      'A collection profile with `agentCuration` in src/context-library/profiles/ plus a ' +
      'migration for its row and grants; the agent writes through ' +
      'ContextAgentChunkService.writeAgentChunk and reads with its use case.',
    modules: ['ally-be:src/context-library'],
    adminRoute: '/context-library',
    keywords: [
      'agent memory',
      'notebook',
      'lessons learned',
      'remember',
      'gotcha',
    ],
  },
  {
    id: 'ally-ai-client',
    name: 'Calls to ally-ai and ally-ai-learn',
    whatItIs:
      'ally-be’s HTTP and SQS client for the AI services — summaries, nudges, transcription, ' +
      'scenario evaluation and reports, vector search — and the router for the events they send ' +
      'back.',
    reuseWhen:
      'A feature needs something ally-ai or ally-ai-learn already does. Call it through AiService ' +
      'rather than a second client.',
    extendVia:
      'Add the URL to ENDPOINTS and a method to AiService; inbound events get a processor ' +
      'registered in ProcessorRegistry.',
    modules: ['ally-be:src/ai'],
    keywords: [
      'ally-ai',
      'transcription',
      'summarise',
      'evaluation',
      'vector search',
    ],
  },
  {
    id: 'scribe',
    name: 'Scribe (counsellor session notes and call logs)',
    whatItIs:
      'A counsellor’s real client sessions, stored as chats: recorded live over the microphone ' +
      '(audio chunks uploaded to S3 encrypted), uploaded as a recording, or written as a note; ' +
      'transcribed, summarised by AI into a session note, and listed as call logs.',
    reuseWhen:
      'A request is about counsellors’ session notes, call or session logs, transcripts, AI ' +
      'session summaries, uploading a call recording or dictating a note. Not roleplay practice ' +
      '(learn) and not the text helpline.',
    modules: ['ally-be:src/chat', 'ally-be:src/audio'],
    docs: ['helloallytech.github.io:wiki/platform/scribe-summary-writes.md'],
    keywords: [
      'scribe',
      'session notes',
      'call logs',
      'transcript',
      'call recording',
      'dictation',
    ],
  },
  {
    id: 'cloud-telephony',
    name: 'Cloud telephony call ingest',
    whatItIs:
      'Brings calls in from a cloud telephony provider (Ozonetel today): per-org credentials, ' +
      'call-detail and call-event webhooks that create or end the chat and start transcription, ' +
      'and retries for missing recordings.',
    reuseWhen:
      'A request wants to connect a phone or call-centre provider, or have dialer call ' +
      'recordings transcribed and summarised.',
    extendVia:
      'Add a CloudTelephonyProvider value, a case in validateCredentials, and a provider service ' +
      'and webhook alongside Ozonetel’s.',
    modules: ['ally-be:src/audio-ingest'],
    keywords: ['telephony', 'ozonetel', 'call centre', 'dialer', 'phone calls'],
  },
  {
    id: 'custom-fields',
    name: 'Custom fields on Scribe session notes',
    whatItIs:
      'Per-tenant fields on a counsellor’s session notes (select, multi-select, date, text, ' +
      'number, boolean), each filled by hand, by AI from an instruction, or computed by the ' +
      'system, with control over editing, table columns and call-log filters.',
    reuseWhen:
      'A request wants a new field, column or filter on session notes or call logs, lets an org ' +
      'define its own note fields, or has AI fill a note field. Add a field, not a column.',
    extendVia:
      'A computed field is an entry in SYSTEM_FIELD_COMPUTERS; defaults live in the field ' +
      'templates constant.',
    modules: ['ally-be:src/custom-fields'],
    keywords: [
      'custom field',
      'note field',
      'session note template',
      'call log filter',
    ],
  },
  {
    id: 'text-helpline',
    name: 'Text helpline',
    whatItIs:
      'Live chat between anonymous members of the public and an org’s trained listeners: queue ' +
      'and lobby, claiming, a staff-only AI copilot, risk flags, supervisor monitoring, whisper ' +
      'and transfer, QA scoring, talker feedback and data erasure. Model output never reaches ' +
      'talkers.',
    reuseWhen:
      'A request involves live human-to-human support chat with the public, crisis or risk ' +
      'detection in those chats, the listener or supervisor workflow, or a new helpline channel.',
    extendVia:
      'The channel enum, the TEXT_HELPLINE_SETTINGS preference, per-tenant risk rules.',
    modules: ['ally-be:src/helpline'],
    docs: ['ally-be:docs/text-helpline.md'],
    keywords: [
      'helpline',
      'listener',
      'talker',
      'crisis chat',
      'risk flag',
      'live chat',
    ],
  },
  {
    id: 'languages',
    name: 'Languages and the language glossary',
    whatItIs:
      'The supported languages, each with its default LLM, STT and evaluation config, and the ' +
      'per-language glossary the live roleplay agent speaks from, maintained by an unattended ' +
      'loop (generate, consolidate, adjudicate, adherence reports).',
    reuseWhen:
      'A request adds or enables a language, changes the model or speech-to-text a language ' +
      'uses, or improves how the AI character speaks a language (register, dialect, colloquial ' +
      'words). Not content translation.',
    modules: ['ally-be:src/language'],
    docs: [
      'ally-be:docs/LANGUAGE_GLOSSARY_DESIGN.md',
      'ally-be:docs/language-glossary-v2-design.md',
    ],
    adminRoute: '/manage-scenario-languages',
    keywords: [
      'language',
      'glossary',
      'dialect',
      'hindi',
      'stt',
      'add language',
    ],
  },
  {
    id: 'roleplay-guardrails',
    name: 'Roleplay guardrails',
    whatItIs:
      'A global list pairing something a learner might say with how the AI character should ' +
      'respond, sampled into each roleplay for real-time boundary detection by the voice agent; ' +
      'platform guardrails (including the speech-coherence guard) are always on.',
    reuseWhen:
      'A request is about how the AI client reacts when a learner crosses a line, goes off-topic ' +
      'or speaks gibberish, or wants guardrails on or off for a roleplay. Add a guardrail row.',
    modules: ['ally-be:src/conversational-guardrails'],
    adminRoute: '/manage-guardrails',
    keywords: [
      'guardrail',
      'boundary',
      'off-topic',
      'inappropriate',
      'redirect',
    ],
  },
  {
    id: 'session-events',
    name: 'Session events (behaviour detection and scoring)',
    whatItIs:
      'The library of behaviours a roleplay detects while it runs — by similarity, time, score, ' +
      'combination or a binary classifier — each with a score, emoji, message, branch ' +
      'instruction, tags and translations, plus an AI Event Builder that drafts a detector.',
    reuseWhen:
      'A request wants to detect when the learner does something during a roleplay, add a ' +
      'scoring or feedback moment, or branch the conversation when something happens.',
    extendVia:
      'A new SessionEventDetectionType for new detection logic; mapping events to a scenario ' +
      'lives in learn.',
    modules: ['ally-be:src/session-event'],
    adminRoute: '/manage-events',
    keywords: [
      'session event',
      'detect',
      'behaviour',
      'scoring moment',
      'branch',
    ],
  },
  {
    id: 'character-library',
    name: 'Character Library',
    whatItIs:
      'Reusable client personas for roleplays — demographics, profile, a voice per language, ' +
      'language style, knowledge sources — owned by Ally or by one tenant, plus an AI character ' +
      'interview that drafts a character for review.',
    reuseWhen:
      'A request wants to create, edit or reuse a client persona, pick a character for a ' +
      'roleplay or course, or create characters with AI help.',
    modules: ['ally-be:src/scenario-character'],
    adminRoute: '/character-library',
    keywords: ['character', 'persona', 'client persona', 'character library'],
  },
  {
    id: 'roleplay-sequences',
    name: 'Cases and Pathways (sequences of roleplays)',
    whatItIs:
      'Two older ways to chain roleplays: Cases (2–20 roleplays where session memory carries ' +
      'forward and steps unlock in order) and Pathways (2–20 roleplays where the next unlocks ' +
      'after a minimum score). Both are assignable per tenant and translatable.',
    reuseWhen:
      'A request wants a multi-part roleplay or a story continuing across sessions (Cases), or ' +
      'roleplays that unlock in order behind a pass mark (Pathways). For a sequence mixing ' +
      'roleplays with quizzes, articles or video, use Courses (Tracks) instead.',
    modules: ['ally-be:src/case', 'ally-be:src/scenario-path'],
    keywords: [
      'case',
      'pathway',
      'series',
      'unlock',
      'sequence',
      'learning path',
    ],
  },
  {
    id: 'simulation-test-reports',
    name: 'Simulation test reports',
    whatItIs:
      'An automated test run of a roleplay: ally-ai-learn plays an N-turn conversation between a ' +
      'helper agent and the scenario (optionally a draft version), an evaluator scores the ' +
      'transcript, and the report streams live to the author.',
    reuseWhen:
      'A request wants to test or QA a simulation automatically before publishing, or run a bot ' +
      'against a roleplay and score it.',
    modules: ['ally-be:src/scenario-report'],
    keywords: [
      'test simulation',
      'qa roleplay',
      'evaluator',
      'test run',
      'report',
    ],
  },
  {
    id: 'roleplay-session-logs',
    name: 'Roleplay Logs',
    whatItIs:
      'A super-admin, read-only, all-organisation view of real learner roleplay sessions: list ' +
      'with score and cost, and a detail page with transcript, summary, scored events, latency, ' +
      'recording, lifecycle events, language judgements and weak metrics.',
    reuseWhen:
      'A request wants to see or debug a specific learner’s session, or add a diagnostic to a ' +
      'session’s detail page.',
    modules: ['ally-be:src/roleplay-session-logs'],
    adminRoute: '/roleplay-session-logs',
    keywords: [
      'session logs',
      'debug session',
      'session detail',
      'recording playback',
    ],
  },
  {
    id: 'roleplay-assets',
    name: 'Roleplay cover images and comfort audio',
    whatItIs:
      'Two shared, cross-tenant asset libraries for roleplay authoring: cover images (upload, ' +
      'URL, or AI-generated through image-generation jobs) and ambient comfort-audio tracks that ' +
      'authors pick for a roleplay.',
    reuseWhen:
      'A request wants authors to pick, upload or generate a cover image, or choose background ' +
      'or ambient sound for a roleplay. Reuse the libraries rather than storing assets per ' +
      'scenario.',
    modules: [
      'ally-be:src/scenario-cover-image-library',
      'ally-be:src/comfort-audio',
    ],
    keywords: [
      'cover image',
      'thumbnail',
      'image library',
      'comfort audio',
      'ambient sound',
    ],
  },
  {
    id: 'voices',
    name: 'Roleplay voices and voice preview',
    whatItIs:
      'Plays a short sample of a configured roleplay voice through its text-to-speech provider ' +
      'so an admin can hear it before choosing it; voice configuration itself lives in learn.',
    reuseWhen:
      'A request wants to hear, audition or compare voices, or preview a voice in a language.',
    extendVia:
      'A new TTS vendor is one ITTSProvider class plus a case in TTSProviderFactory.',
    modules: ['ally-be:src/voice-preview'],
    adminRoute: '/manage-scenario-voices',
    keywords: ['voice', 'tts', 'text to speech', 'voice preview', 'audition'],
  },
  {
    id: 'live-voice-rooms',
    name: 'Live voice rooms (LiveKit)',
    whatItIs:
      'The backend’s only LiveKit wrapper: rooms, access tokens, dispatching the AI agent into a ' +
      'room, recordings, and room events turned into roleplay session lifecycle updates.',
    reuseWhen:
      'A feature needs real-time voice or video, a recording, or the AI agent in a call. Go ' +
      'through LiveKitService rather than a new SDK client.',
    modules: ['ally-be:src/livekit'],
    keywords: ['livekit', 'voice call', 'room', 'recording', 'real-time voice'],
  },
  {
    id: 'model-test',
    name: 'Model test (LLM preview)',
    whatItIs:
      'The admin “test this model” check: one fixed prompt to a catalog model, returning the ' +
      'reply, latency and tokens, or the provider’s own error.',
    reuseWhen:
      'A request wants to check that a model still works or test one before saving it.',
    modules: ['ally-be:src/llm-preview'],
    adminRoute: '/manage-llm-model-catalog',
    keywords: ['test model', 'model health', 'llm preview', 'model catalog'],
  },
  {
    id: 'mobile-releases',
    name: 'Mobile releases',
    whatItIs:
      'A super-admin console for the ally-mobile release pipeline: workflow runs, TestFlight, ' +
      'App Store review and Play status, promoting Android, AI-drafted “What’s New” text, and an ' +
      'automatic minimum-version bump once a build is live.',
    reuseWhen:
      'A request is about releasing the app, store review status, release notes for the stores, ' +
      'or forcing users to update.',
    modules: ['ally-be:src/mobile-releases'],
    adminRoute: '/mobile-releases',
    keywords: [
      'mobile release',
      'testflight',
      'app store',
      'play store',
      'force update',
    ],
  },
  {
    id: 'product-updates',
    name: 'Product updates and the public changelog',
    whatItIs:
      'The public changelog read from the ally-private file, and product updates built from ' +
      'it: merges grouped by an LLM into one recognisable change, published once every part is ' +
      'live, with a daily digest email and admin corrections that the job never overwrites.',
    reuseWhen:
      'A request wants “what’s new”, release notes, a shipped-features feed, or the team told ' +
      'what went live.',
    modules: ['ally-be:src/product-updates', 'ally-be:src/changelog'],
    adminRoute: '/product-updates',
    keywords: [
      'changelog',
      'release notes',
      'what’s new',
      'shipped',
      'product updates',
    ],
  },
  {
    id: 'blog',
    name: 'Blog',
    whatItIs:
      'Platform-wide posts written by super-admins — draft and published, slug, tags, header ' +
      'image, sanitised HTML — shown publicly without login at /blog.',
    reuseWhen:
      'A request wants an announcement post, a public article or a news page.',
    modules: ['ally-be:src/blog'],
    adminRoute: '/blog',
    keywords: ['blog', 'post', 'article', 'announcement'],
  },
  {
    id: 'landing-pages',
    name: 'Landing pages',
    whatItIs:
      'Public pages a platform admin designs for one organisation at /<tenant-code>/<slug> — ' +
      'template, languages, headings, helpline strip, quote slider, three content cards, ' +
      'footer logos — edited as the live page, kept as a draft until published.',
    reuseWhen:
      'A request wants a campaign or partner page, a public entry point for one organisation, ' +
      'or a page visitors can reach without logging in.',
    modules: ['ally-be:src/landing-page'],
    adminRoute: '/landing-pages',
    keywords: [
      'landing page',
      'campaign',
      'public page',
      'partner page',
      'microsite',
    ],
  },
  {
    id: 'reference-documents',
    name: 'Reference documents (counsellor resource library)',
    whatItIs:
      'Searchable reference articles (heading, content, category, tags), public or per ' +
      'organisation, uploaded by CSV and searched through ally-ai’s vector store; counsellors ' +
      'use it from the helpline dashboard and the mobile app.',
    reuseWhen:
      'A request wants counsellors to search guidance or articles, or a resource library by ' +
      'category. For a new document-search feature, extend the knowledge base instead.',
    modules: ['ally-be:src/reference-document'],
    keywords: [
      'reference document',
      'resource library',
      'article search',
      'guidance',
    ],
  },
  {
    id: 'places',
    name: 'Places (city and state lookup)',
    whatItIs: 'A reference list of cities and states with type-ahead search.',
    reuseWhen:
      'A request needs a location picker or city autocomplete. Reuse it rather than adding a ' +
      'second location list.',
    modules: ['ally-be:src/place'],
    keywords: ['city', 'state', 'location', 'place', 'autocomplete'],
  },
  {
    id: 'tooltips',
    name: 'Tooltips (editable help text)',
    whatItIs:
      'Help-text tooltips a superadmin edits by location key, machine-translated into each ' +
      'language and fetched by any frontend without login.',
    reuseWhen:
      'A request wants to change help text or an info icon on a screen without a deploy.',
    modules: ['ally-be:src/tooltip'],
    adminRoute: '/manage-tooltips',
    keywords: ['tooltip', 'help text', 'info icon', 'hint'],
  },
  {
    id: 'github-client',
    name: 'GitHub client',
    whatItIs:
      'The platform’s GitHub REST client: workflow dispatch and runs, pull requests, checks, ' +
      'reviews, issues, commits and release tags.',
    reuseWhen:
      'Any backend feature that talks to GitHub injects GithubActionsService rather than ' +
      'writing its own client.',
    modules: ['ally-be:src/github'],
    keywords: ['github', 'workflow', 'pull request', 'release tag'],
  },
  {
    id: 'handbook',
    name: 'Handbook (public AI, product and technology guide built from uploaded documents)',
    whatItIs:
      'Staff add PDF or EPUB documents; each is read once into short paraphrased key points and the ' +
      'file is deleted. A public, no-login handbook is then written from all the key points, and ' +
      'adding documents later only rewrites the chapters they touch. No document name, embedded ' +
      'title or original text is stored, logged or returned. Dark behind the `handbook` toggle.',
    reuseWhen:
      'A request wants to turn a set of documents into a living reader-facing guide, to read an ' +
      'uploaded PDF or EPUB into paraphrased points without keeping the file or its name, or to ' +
      'run a durable background job with leases that survives a deploy.',
    extendVia:
      'HandbookQueueService (a lease-based job table, FOR UPDATE SKIP LOCKED), ' +
      'HandbookDistilService (chunk in, paraphrased points out, with the no-copy guard) and ' +
      'HandbookRunService (a resumable generation run with a spending limit, versions and restore).',
    modules: ['ally-be:src/handbook'],
    adminRoute: '/book/ai',
    keywords: [
      'handbook',
      'book',
      'upload pdf',
      'epub',
      'wiki',
      'guide built from documents',
      'key points',
    ],
  },
  {
    id: 'product-manual',
    name: 'Product Manual (staff guide to the whole product)',
    whatItIs:
      'A read-only, searchable, cross-linked guide to every part of the product for Ally staff, ' +
      'kept only in the database. A chat answers from it and can fix a page when it finds the ' +
      'manual wrong; coding agents propose changes and a weekly agent applies them; every change ' +
      'is a revision in a visible change log; a tray saves rough ideas to the roadmap drafts.',
    reuseWhen:
      'A request wants to explain how a screen, role or setting works to staff, to keep that ' +
      'explanation current when the product changes, or to answer "how does X work" questions ' +
      'from a single grounded source instead of writing a new help page or wiki entry.',
    extendVia:
      'ManualPageService.write (the single writer: scrub, revision, links) and the proposal-scoped ' +
      'tools coding agents reach through the Ally MCP; new pages are imported, never committed.',
    modules: ['ally-be:src/product-manual'],
    docs: ['ally-be:docs/product-manual.md'],
    adminRoute: '/roadmap/manual',
    keywords: [
      'product manual',
      'manual',
      'how does it work',
      'staff guide',
      'documentation',
      'help page',
    ],
  },
  {
    id: 'pm-agent',
    name: 'PM Agent (AI product manager)',
    whatItIs:
      'An admin feed of at most N recommendation or question cards drafted from analytics, code ' +
      'and strategy; accepting a recommendation compiles it into a Builder session that builds, ' +
      'merges and releases it.',
    reuseWhen:
      'A request wants the platform to suggest what to build next, to queue cards for an admin ' +
      'to accept or reject, or to hand an accepted idea to Builder automatically.',
    extendVia:
      'PM_AGENT_RUN_TRIGGER (the generation pipeline) and PmAgentCardRepository for new cards.',
    modules: ['ally-be:src/pm-agent'],
    docs: ['ally-be:docs/pm-agent.md'],
    adminRoute: '/pm-agent',
    keywords: [
      'pm agent',
      'product manager',
      'recommendation',
      'suggestion',
      'what to build',
    ],
  },
  {
    id: 'strategy-agent',
    name: 'Strategy Agent (product strategy document)',
    whatItIs:
      "An agent that writes, scores and revises Ally's one product strategy document from a feed " +
      'of 10 questions its owner answers, with research tools, a critic on another provider, ' +
      'durable runs and a monthly budget. The roadmap copilot and the PM Agent read its latest ' +
      'version.',
    reuseWhen:
      "A request needs Ally's product strategy (vision, focus, goals, trade-offs) as context, " +
      'wants to ask the owner a strategic question, or wants a feed of questions that improve a ' +
      'document as they are answered.',
    extendVia:
      'RoadmapStrategyContextService.renderForCopilot to read the strategy; new research tools in ' +
      'StrategyToolsService, behind the data fence.',
    modules: [
      'ally-be:src/strategy-agent',
      'ally-web:apps/ally-admin-dashboard/src/pages/Roadmap/strategy',
    ],
    docs: ['ally-be:DATA_SCHEMA.md'],
    adminRoute: '/roadmap/strategy',
    keywords: [
      'strategy',
      'product strategy',
      'vision',
      'strategy agent',
      'strategic question',
    ],
  },
  {
    id: 'resources-directory',
    name: 'Resources directory',
    whatItIs:
      'A directory of mental health resources that organisations build and publish themselves: ' +
      'anyone signed in adds entries (public or private), saves public entries and their own into ' +
      'collections, and publishes each collection as a public page, optionally on its own domain. ' +
      'Only an entry’s or collection’s owner can edit it.',
    reuseWhen:
      'A request wants a list of services, hotlines or programmes that people add to, a curated ' +
      'shortlist with its own public web page, or a page served on an organisation’s own domain.',
    extendVia:
      'DirectoryService for the ownership rules; DirectoryCollectionSettings for what a public ' +
      'page can be told to show.',
    modules: ['ally-be:src/directory'],
    adminRoute: '/directory',
    keywords: [
      'directory',
      'resources',
      'resource list',
      'collection',
      'landing page',
      'custom domain',
      'helpline list',
    ],
  },
  {
    id: 'crm-contacts',
    name: "Contacts (the team's shared CRM)",
    whatItIs:
      "The Ally team's own minimal CRM in the admin console: people we know (name, organization, " +
      'job title, notes), a dated conversation log under each that the whole team reads, and one ' +
      'relationship manager per contact chosen from the admins who have the Contacts toggle. ' +
      'One platform-wide list, switched on per admin and off by default.',
    reuseWhen:
      'Someone wants to track people or organizations the team talks to (partners, funders, ' +
      'advisors, customers), keep notes or a log of conversations with them, or assign who owns a ' +
      'relationship. Not for learners or counsellors, who are users.',
    extendVia:
      'CrmService for the rules (who may be a relationship manager, the duplicate-name match); a new ' +
      'field is a column on crm_contacts plus the Contacts side panel.',
    modules: ['ally-be:src/crm'],
    adminRoute: '/contacts',
    keywords: [
      'contacts',
      'crm',
      'relationship manager',
      'conversation log',
      'key relationships',
      'partners',
      'funders',
    ],
  },
  {
    id: 'email-logs',
    name: 'Email logs',
    whatItIs:
      'A record of every email Ally sent in the last 90 days with its latest status (sent, ' +
      'delivered, bounced and so on) and history, searchable in the admin console.',
    reuseWhen:
      'Someone wants to know whether an email or sign-in code arrived, why it bounced, or to ' +
      'report on or act on email delivery.',
    extendVia:
      'Sending through SESService.sendEmail logs the email by itself. A new kind of email gets ' +
      'its readable name in email-log/constants/email-log.constants.ts.',
    modules: ['ally-be:src/email-log'],
    docs: ['ally-be:docs/email-delivery-tracking.md'],
    adminRoute: '/email-logs',
    keywords: ['email log', 'email delivery', 'bounce', 'otp not received'],
  },
  {
    id: 'staff-todo',
    name: "To-do (the team's shared task list)",
    whatItIs:
      "The Ally team's own internal to-do list in the admin console at /todo: tasks with a title, " +
      'an owner, a due date, a status (to do, in progress, blocked, done), tags, notes and ' +
      'sub-tasks; the done date is stamped when a task is marked done, and every task has its own ' +
      'address to share (/todo/<id>). One platform-wide list that ' +
      'everyone holding the To-do toggle reads and edits, switched on per admin and off by default.',
    reuseWhen:
      'A request to track internal work for the team: assign a task to someone, give it a due ' +
      'date, tag it or break it into sub-tasks. Not for learners or counsellors, and not for ' +
      'product roadmap items, which live in the Roadmap.',
    extendVia:
      'StaffTodoService for the rules (who may own a task, how the done date and tags behave); a ' +
      'new field is a column on staff_todos plus the To-do side panel.',
    modules: ['ally-be:src/staff-todo'],
    adminRoute: '/todo',
    keywords: [
      'to-do',
      'todo',
      'tasks',
      'task list',
      'action items',
      'assign a task',
      'sub-tasks',
    ],
  },
  {
    id: 'roleplay-lab',
    name: 'Roleplay Lab (roleplays written as code)',
    whatItIs:
      'Voice roleplays written as code rather than authored in a form: each is a Python package ' +
      'in ally-ai-learn with its own agents, prompts and rules, played by voice from the admin ' +
      'Roleplay Lab tab, which shows every agent at work and a live skills report. Each roleplay ' +
      'has a code (LAB-001) and each run a reference (LAB-001-R12); a run keeps its transcript, ' +
      'agent activity and report as text (no score, no audio), staff add feedback on it, and Claude ' +
      'Code reads runs and feedback through the Ally MCP to improve the roleplay. Staff can ' +
      'release a roleplay whose test cases all pass to organizations and pick the groups who see ' +
      'it; counselors then play it from Learn → Simulations (web and mobile) and Courses, scored ' +
      'from its skills report. Dark: switched on per admin, off by default.',
    reuseWhen:
      'Someone wants a roleplay whose behaviour a scenario form cannot express (several agents, ' +
      'hidden information revealed by rules, a custom live report), or wants to try a new ' +
      'roleplay design by voice before it becomes a product. Not for ordinary authored scenarios, ' +
      'which stay in Simulation Studio.',
    extendVia:
      'A new roleplay: a package in ally-ai-learn app/roleplays/<id>/ implementing the Roleplay ' +
      'contract (app/core/roleplay_lab/contract.py), plus one line in app/core/roleplay_lab/registry.py. ' +
      'ally-be and the admin tab pick it up from the catalog with no change. Give it the next free ' +
      'LAB-NNN code, and bump its version when you change it so feedback stays tied to what ran.',
    modules: [
      'ally-be:src/roleplay-lab',
      'ally-be:src/roleplay-lab-release',
      'ally-ai-learn:app/core/roleplay_lab',
      'ally-ai-learn:app/roleplays',
      'ally-web:apps/ally-admin-dashboard/src/pages/RoleplayLab',
      'ally-web:libs/design-system/src/components/lab-call',
      'ally-web:libs/shared/src/lab-call',
      'ally-web:apps/ally-helpline-dashboard/src/pages/lab-roleplay',
      'ally-mobile:lib/features/lab_roleplay',
    ],
    docs: ['ally-ai-learn:docs/roleplay-lab.md'],
    adminRoute: '/roleplay-lab',
    keywords: [
      'roleplay lab',
      'roleplay as code',
      'code-authored roleplay',
      'multi-agent roleplay',
      'roleplay agents',
      'roleplay feedback',
      'lab runs',
    ],
  },
  {
    id: 'partner-sso',
    name: 'Partner single sign-on',
    whatItIs:
      "Signs a partner organisation's users into Ally from the partner's own login, with a JWT " +
      'the partner signs. A platform admin switches it on and configures it per organisation.',
    reuseWhen:
      'A partner wants its people to reach Ally without a separate Ally password, or a new ' +
      'way for an outside system to log its users in.',
    modules: ['ally-be:src/partner-sso'],
    docs: ['ally-be:docs/partner-sso.md'],
    keywords: [
      'partner sso',
      'single sign-on',
      'sso',
      'partner login',
      'signed jwt login',
    ],
  },
  {
    id: 'shelf',
    name: 'The shelf: ready-made parts and starter helpers for good bots',
    whatItIs:
      'A shelf of ready-made parts a builder adds to a good bot in one step: official parts ' +
      '(lists, steps, rules, exact answers) taken from the use-case templates, with a clinician ' +
      'sign-off for any that touch wellbeing, an account\'s own saved parts, and "Suggest to Ally" ' +
      'for staff to promote one. Also holds the four starter helpers (fact-checker, translator, ' +
      'tone polisher, summariser at chat end), which never run on a crisis reply or an exact ' +
      "answer. A part added to a live bot waits for the next Publish. The Copilot's part designer " +
      'drafts new parts in the same format.',
    reuseWhen:
      'A request wants to reuse a piece of one bot in another, share a ready-made list or rule ' +
      'across bots or accounts, offer templates of bot parts, or add an optional step that checks, ' +
      'translates, polishes or summarises replies. Add a shelf part or a helper rather than a new ' +
      'per-feature copy mechanism.',
    extendVia:
      'A new kind of part: a kind in shelf/part-format.ts with its validator and installer. A new ' +
      'helper: a definition in shelf/helpers/helper-definitions.ts plus its AI task registry row.',
    modules: ['ally-be:src/shelf'],
    docs: ['ally-be:DATA_SCHEMA.md'],
    keywords: [
      'shelf',
      'ready-made part',
      'reuse a part',
      'part template',
      'save this part',
      'suggest to ally',
      'helper',
      'fact-checker',
      'translator',
      'tone polisher',
      'summariser',
    ],
  },
];

/**
 * ally-be modules no capability needs to cover: plumbing every feature already
 * sits on, which no request would ask to reuse by name. The coverage spec lists
 * any module that is neither covered nor here, so a new feature module shows up
 * as a gap rather than silently staying out of the map.
 */
export const BUILDER_CAPABILITY_EXEMPT_MODULES: ReadonlySet<string> = new Set([
  'app-version',
  'audit',
  'auth',
  'common',
  'config',
  'database',
  'health',
  'logs',
  'message-broker',
  'queue',
  'rate-limit',
  'redis',
  'release',
  'settings',
  'user',
  'tenant',
  // Dark and owner-only while it is built (docs/product-hub/plan.md). Listed here, not
  // in the catalogue, so Builder plans for other people never reference or build on it.
  // Give it a capability entry at the Hub's cut-over (chunk 10), then drop it from here.
  'product-hub',
]);
