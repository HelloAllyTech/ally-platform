import { RouterJob } from './router.types';

/**
 * MESH1: the router table. One row per Good Bots model call, keyed by its AI
 * task registry row id (`ai-task-registry.constants.ts`; a test keeps the two
 * in step).
 *
 * `model: null` keeps today's resolution for the job, so nothing changes until
 * Stop 2 approves a default per job. ally-ai reads a generated copy of this table
 * (`ally-ai/app/core/llm/router_table.json`, written by `npm run router:table`);
 * `router-table.spec.ts` fails when the copy is stale.
 *
 * Not here, on purpose: every other product (roleplay, Guide, Course Copilot,
 * Product Hub, debrief, helpline…). OpenRouter is for Good Bots only.
 */

const judge = 20;

const aiCompletion = (
  id: string,
  task: string,
  extra: Partial<RouterJob> = {},
): RouterJob => ({
  id,
  runtime: 'ally-ai',
  kind: 'completion',
  task,
  path: 'openrouter',
  model: null,
  fallbackModel: null,
  judgeSample: judge,
  ...extra,
});

const beCompletion = (
  id: string,
  task: string | null,
  extra: Partial<RouterJob> = {},
): RouterJob => ({
  id,
  runtime: 'ally-be',
  kind: 'completion',
  task,
  path: 'openrouter',
  model: null,
  fallbackModel: null,
  judgeSample: judge,
  ...extra,
});

/** The crisis jobs: never judged by the nightly judge, never chosen by a builder. */
const crisis = {
  crisis: true,
  safety: true,
  judgeSample: 0,
  directHedgeAfterMs: 2500,
} as const;

/** Safety judges and screens: a builder never chooses their model. */
const safety = { safety: true, judgeSample: 0 } as const;

export const ROUTER_TABLE: readonly RouterJob[] = [
  // ── ally-ai: the agent, crisis, memory, judges, builder ───────────────────
  aiCompletion('whatsapp-agent-step', 'whatsapp_agent_step'),
  aiCompletion('whatsapp-answer', 'whatsapp_rag_answer'),
  aiCompletion('whatsapp-crisis-classify', 'whatsapp_crisis_classify', crisis),
  aiCompletion('whatsapp-crisis-describe', 'whatsapp_crisis_describe', crisis),
  aiCompletion('whatsapp-crisis-subject', 'whatsapp_crisis_subject', crisis),
  aiCompletion('whatsapp-translate-query', 'whatsapp_query_translate'),
  aiCompletion('chatbot-memory-check', 'chatbot_memory_check'),
  // MESH5: the fact-checker helper, the last step of the reply check.
  aiCompletion('helper-fact-check', 'helper_fact_check'),
  aiCompletion('chatbot-conversation-summary', 'chatbot_conversation_summary'),
  aiCompletion('apply-safety-judge', 'apply_safety_judge', safety),
  aiCompletion('safety-rule-judge', 'rule_judge', safety),
  aiCompletion('checkup-judge', 'checkup_judge', {
    neverFallback: true,
    judgeSample: 0,
  }),
  aiCompletion('checkup-questions', 'checkup_questions'),
  aiCompletion('onboarding-builder-step', 'onboarding_builder_step'),
  aiCompletion('onboarding-extract-facts', 'onboarding_extract_facts'),
  aiCompletion('onboarding-classify', 'onboarding_classify'),
  aiCompletion('onboarding-gaps', 'onboarding_gaps'),
  aiCompletion('onboarding-setup-answers', 'onboarding_setup_answers'),
  aiCompletion('onboarding-rows', 'onboarding_rows'),
  aiCompletion('onboarding-purposes', 'onboarding_purposes'),
  aiCompletion('onboarding-draft', 'onboarding_draft'),
  aiCompletion('onboarding-change', 'onboarding_change'),
  // FX21 TA-19: the Copilot core (AF1). Listed so every call is in the call log with its job;
  // they stay with their vendor (never routed) until the core's own routing is decided.
  aiCompletion('copilot-graph-classify', 'copilot_graph_classify', {
    path: 'direct',
    judgeSample: 0,
  }),
  aiCompletion('copilot-graph-plan', 'copilot_graph_plan', {
    path: 'direct',
    judgeSample: 0,
  }),
  aiCompletion('copilot-graph-relanguage', 'copilot_graph_relanguage', {
    path: 'direct',
    judgeSample: 0,
  }),
  aiCompletion('model-call-judge', 'model_call_judge', {
    neverFallback: true,
    judgeSample: 0,
  }),
  // Stay with their vendor in MESH1 (decision 5; Sarvam isn't on OpenRouter).
  {
    id: 'knowledge-search-embedding',
    runtime: 'ally-ai',
    kind: 'embedding',
    task: 'embedding_search',
    path: 'direct',
    model: null,
    fallbackModel: null,
    judgeSample: 0,
  },
  {
    id: 'knowledge-index-embedding',
    runtime: 'ally-ai',
    kind: 'embedding',
    task: 'embedding_index',
    path: 'direct',
    model: null,
    fallbackModel: null,
    judgeSample: 0,
  },
  {
    id: 'whatsapp-voice-note-transcribe',
    runtime: 'ally-ai',
    kind: 'transcription',
    task: null,
    path: 'direct',
    model: null,
    fallbackModel: null,
    judgeSample: 0,
  },

  // ── ally-be: in-process calls ─────────────────────────────────────────────
  beCompletion('exact-answers-match', null),
  beCompletion('output-screen', null, safety),
  // MESH5: the starter helpers (off until a bot adds one; MESH_HELPERS_ENABLED).
  beCompletion('helper-translate', null),
  beCompletion('helper-tone', null),
  beCompletion('helper-summarise', null),
  beCompletion('session-library-suggest', null),
  beCompletion('practice-step-character', null),
  beCompletion('practice-step-hint', null),
  beCompletion('practice-step-feedback', null),
  beCompletion('knowledge-conflict-judge', null),
  beCompletion('whatsapp-campaign-draft', null),
  beCompletion('knowledge-book-chaptering', null),
  beCompletion('knowledge-personal-data-scan', null),
  beCompletion('assistant-copilot-turn', null),
  beCompletion('assistant-copilot-interview-turn', null),
  beCompletion('assistant-copilot-researcher', null),
  beCompletion('assistant-copilot-summary', null),
  beCompletion('assistant-copilot-change-check', null),
  beCompletion('assistant-copilot-compare', null),
  beCompletion('assistant-copilot-catch-up', null),
  beCompletion('assistant-copilot-check-redact', null),
  beCompletion('assistant-copilot-exact-answer-draft', null),
  beCompletion('copilot-eval-judge', null, {
    neverFallback: true,
    judgeSample: 0,
  }),
];

const BY_ID = new Map(ROUTER_TABLE.map((job) => [job.id, job]));

/** The router row for a job id, or undefined when the job isn't a Good Bots call. */
export const routerJob = (
  id: string | undefined | null,
): RouterJob | undefined => (id ? BY_ID.get(id) : undefined);

/** Whether a builder may choose this job's model ("Choose my own"). */
export const builderMayChoose = (job: RouterJob): boolean =>
  job.kind === 'completion' && !job.crisis && !job.safety;

/** Router version written on every call-log row. Bump when routing behaviour changes. */
export const ROUTER_VERSION = 'mesh1.1';
