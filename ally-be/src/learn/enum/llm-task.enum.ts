/**
 * Canonical taxonomy of LLM "tasks" (operation types) for token-consumption
 * analytics. This is the CROSS-REPO CONTRACT: the Python services (ally-ai,
 * ally-ai-learn) send these exact strings on the `llm_usage` SQS message, and
 * the in-process ally-be call sites (autofill / translation) use them directly.
 *
 * The `task` column on `llm_usage` stores the raw string. `UNKNOWN` is the
 * fallback the processor records when a sender emits a task that is not yet in
 * this enum, so a new Python task type degrades gracefully (one bucket) rather
 * than dropping the row.
 */
export enum LlmTask {
  // Live conversational agent (ally-ai-learn) — highest volume.
  AGENT_TURN = 'agent_turn',
  // Episodic-memory summarizer in ally-ai-learn (rolling-summary compaction
  // during the session + the end-of-session final fold).
  ROLLING_SUMMARY = 'rolling_summary',
  // Live supervisor notes in ally-ai-learn: one call per committed learner
  // turn, deciding whether to send the learner a coaching hint mid-session.
  // Its own label because it runs at agent_turn frequency on a deliberately
  // cheaper model, so folding it into AGENT_TURN would distort both figures.
  SUPERVISOR_NOTE = 'supervisor_note',
  // Client working memory in ally-ai-learn: one detached call per learner turn
  // deriving the actor's inner state (stance, affect, ledgers). Same cadence as
  // AGENT_TURN but off the reply path, so it has to be separable from turn cost
  // for the feature's spend to be arguable against its benefit.
  CLIENT_WORKING_MEMORY = 'client_working_memory',
  // Stage Director in ally-ai-learn: the same detached call per learner turn
  // for scenarios on Main Agent Prompt — Stage Director, writing one paragraph
  // of the client's thoughts.
  STAGE_DIRECTOR = 'stage_director',
  // Once per simulation, when it is switched to the Stage Director prompt:
  // assigns each memory to the stage the client is ready to share it from.
  STAGE_DIRECTOR_MEMORY_MAPPING = 'stage_director_memory_mapping',
  // Back-channel phrases in ally-ai-learn: one call per session, at session
  // start, generating the listener affirmations ("mm-hmm") the character plays
  // while the learner holds the floor. Its own label rather than AGENT_TURN
  // because the feature is a per-simulation opt-in, so its spend has to be
  // readable on its own to be argued for.
  BACKCHANNEL_PHRASES = 'backchannel_phrases',
  // The rest of the live session's side calls in ally-ai-learn. Before these
  // labels existed none of them recorded usage at all, so a session's cost was
  // understated by everything that is not the reply itself. Each has its own
  // label because the roleplay session-cost chart groups them into different
  // components (see SESSION_COST_COMPONENT_BY_TASK), which a shared label would
  // make impossible.
  //   Fillers & holding: the fast interim reply covering a pause, and the
  //   thinking fillers (predictive, seed and in-turn), plus the separate clip
  //   TTS instance that voices fillers, back-channels and interim clips.
  INTERIM_REPLY = 'interim_reply',
  THINKING_FILLER = 'thinking_filler',
  CLIP_TTS = 'clip_tts',
  //   Live dialogue: the pick of which knowledge keys a turn needs, and the
  //   embeddings behind the character's working-memory recall.
  KNOWLEDGE_RETRIEVAL = 'knowledge_retrieval',
  WORKING_MEMORY_EMBEDDING = 'working_memory_embedding',
  //   Events & rules: branching, behaviour detection, and the per-turn event
  //   detectors (guardrail, binary classifier, paraphrase, semantic
  //   similarity embeddings).
  BRANCHING_INSTRUCTION = 'branching_instruction',
  BRANCHING_CHAT_SUMMARY = 'branching_chat_summary',
  BEHAVIOUR_DETECTION = 'behaviour_detection',
  GUARDRAIL_CHECK = 'guardrail_check',
  BINARY_CLASSIFIER = 'binary_classifier',
  HELPER_PARAPHRASED = 'helper_paraphrased',
  EVENT_EMBEDDING = 'event_embedding',
  // Goal-based actor evaluation of a REAL session in ally-ai-learn, after it
  // ends. Measures the character's quality for us, not feedback for the
  // learner, so it is tagged to the session but kept OUT of the session's
  // delivery cost.
  ACTOR_EVALUATION = 'actor_evaluation',
  // Studio rehearsal report in ally-ai-learn (Simulation Studio -> Generate
  // Report): a simulated counsellor talks to the client agent for N turns,
  // then a judge scores the CLIENT agent. Authoring spend — no learner and no
  // session — so both labels stay out of every per-learner cost. Two labels
  // because the counsellor runs once per turn while the judge runs once per
  // report, so one line would hide which of them a long report is paying for.
  SCENARIO_REPORT_COUNSELOR = 'scenario_report_counselor',
  SCENARIO_REPORT_EVALUATION = 'scenario_report_evaluation',
  // V2V tester in ally-ai-learn: the simulated learner in a super-admin
  // AI-vs-AI test session. One reply per exchange, and one end-of-run judge
  // counting turns where the tester slipped into the client's role. Test
  // tooling, so neither is learner spend; separate labels because the reply
  // scales with exchanges and the judge with runs.
  V2V_TESTER_REPLY = 'v2v_tester_reply',
  V2V_ROLE_FIDELITY_JUDGE = 'v2v_role_fidelity_judge',
  // Debrief chat in ally-be: the learner's post-session chat about their
  // debrief, and the rolling summary that keeps its history bounded. Recorded
  // nothing before these labels.
  DEBRIEF_CHAT = 'debrief_chat',
  DEBRIEF_CHAT_SUMMARY = 'debrief_chat_summary',
  // Track-level memory consolidation in ally-be: folds per-session memories
  // into one evolving learner memory per track enrollment.
  TRACK_MEMORY_FOLD = 'track_memory_fold',

  // ally-ai post-/in-session operations.
  NUDGE = 'nudge',
  SUMMARY = 'summary',
  DYNAMIC_SUMMARY = 'dynamic_summary',
  // Scribe v2 note harness: main pass, per-part map step, repair rewrite.
  SCRIBE_NOTE = 'scribe_note',
  SCRIBE_NOTE_MAP = 'scribe_note_map',
  SCRIBE_NOTE_REPAIR = 'scribe_note_repair',
  SCRIBE_NOTE_ROLES = 'scribe_note_roles',
  SCENARIO_EVALUATION = 'scenario_evaluation',
  // The same debrief evaluation re-run in another language, when a viewer
  // opens a debrief in a UI language other than the one it was written in
  // (ScenarioSessionService.generateLanguageSummary). Learner-caused like
  // SCENARIO_EVALUATION and costed the same way, but its own label so the
  // price of serving debriefs in several languages is visible rather than
  // hidden inside the first evaluation's line.
  SCENARIO_EVALUATION_LANGUAGE = 'scenario_evaluation_language',
  COUNSELOR_ANALYSIS = 'counselor_analysis',
  USER_IDENTIFICATION = 'user_identification',
  CONTENT_ENHANCE = 'content_enhance',
  TAG_POSITIVITY = 'tag_positivity',
  DIARIZATION = 'diarization',
  EMBEDDING = 'embedding',
  DRIFT_JUDGE = 'drift_judge',
  // The drift judge's labels-only top-up (POST /drift/judge-labels): same
  // rubric and model, response constrained to the labels added since v1. Its
  // own label so the saving over DRIFT_JUDGE is measured rather than asserted.
  // ally-ai emitted it before this member existed; the processor stores the
  // raw string, so those rows already carry this value.
  DRIFT_JUDGE_LABELS = 'drift_judge_labels',
  LANGUAGE_JUDGE = 'language_judge',
  // Feedback-groundedness judge in ally-ai: is each debrief claim supported by
  // the transcript? Emitted by ally-ai before this member existed; the
  // processor stores the raw string, so those rows already carry this value.
  FEEDBACK_GROUNDEDNESS_JUDGE = 'feedback_groundedness_judge',
  // Debrief-quality judge in ally-ai: scores the whole debrief on the rubric's
  // eight dimensions. The independent judge the debrief quality bar is read
  // from; a sibling of the groundedness judge, not a replacement for it.
  DEBRIEF_QUALITY_JUDGE = 'debrief_quality_judge',
  // Debrief language judge in ally-ai: is the debrief's own text written well in
  // the session's language? Findings only; rates are computed in ally-be.
  DEBRIEF_LANGUAGE_JUDGE = 'debrief_language_judge',
  // Debrief agent steps in ally-ai, one label per step.
  DEBRIEF_SAFETY_READER = 'debrief_safety_reader',
  DEBRIEF_ANALYST = 'debrief_analyst',
  DEBRIEF_PROGRESS_READER = 'debrief_progress_reader',
  DEBRIEF_WRITER = 'debrief_writer',
  DEBRIEF_EVALUATOR = 'debrief_evaluator',
  DEBRIEF_REVISER = 'debrief_reviser',
  // The orchestrated debrief (spec A5, A9): the planner and its prompt-only agents.
  DEBRIEF_PLANNER = 'debrief_planner',
  DEBRIEF_PROTOCOL_CHECK = 'debrief_protocol_check',
  DEBRIEF_HISTORY_DEEP = 'debrief_history_deep',
  DEBRIEF_LANGUAGE_SPECIALIST = 'debrief_language_specialist',
  // Ask Ally: the Debrief agent answering the learner's replies, streamed.
  DEBRIEF_REPLY = 'debrief_reply',
  // Read-aloud of a debrief card (Sarvam TTS), cached per card text.
  DEBRIEF_READ_ALOUD = 'debrief_read_aloud',
  // Narration of a role-play's description (Sarvam TTS), made when it is published or edited.
  SCENARIO_DESCRIPTION_NARRATION = 'scenario_description_narration',
  // Whether an answer to the reflective question is on topic, for XP.
  DEBRIEF_REFLECTION_CHECK = 'debrief_reflection_check',
  // The debrief PM agent's daily analysis; learning budget, never production.
  DEBRIEF_PM_AGENT = 'debrief_improver',
  /** V2_AUTONOMY F1: the Debrief agent answering a learner's flag on a card. */
  DEBRIEF_FLAG_ANSWER = 'debrief_flag_answer',
  // Thinking-filler judge in ally-ai: scores whether a filler sounded like the
  // character and fitted the turn. Its own label rather than folded into
  // LANGUAGE_JUDGE because it runs on a different cadence over a different
  // slice — sharing one would make both lines unreadable.
  FILLER_JUDGE = 'filler_judge',
  // RAG-quality judge in ally-ai: labels whether the passages a corpus
  // retrieval returned actually answered the query, and what a short retrieval
  // was missing. Its own label because the unit is a retrieval rather than a
  // session — far more rows, each a fraction of the tokens — so folded into
  // another judge's line it would swamp the count and dilute the cost.
  RAG_QUALITY_JUDGE = 'rag_quality_judge',
  // Recall-quality judge in ally-ai: did the voice agent's client recall the
  // backstory fact the turn called for, or was it ranked below the cap of five?
  // Its own label because the unit is a TURN — a 30-turn session produces 30
  // calls — so folded into another judge's line it would swamp every count.
  RECALL_QUALITY_JUDGE = 'recall_quality_judge',
  // Analytics Agent (admin Analytics -> Analytics Agent tab): one planning call
  // (question -> SQL) and one narration call (rows -> answer) per question.
  // Separate labels because the planner carries the whole schema catalogue and
  // the narrator carries result rows, so their token profiles differ.
  ANALYTICS_AGENT_PLAN = 'analytics_agent_plan',
  ANALYTICS_AGENT_ANSWER = 'analytics_agent_answer',
  // UX Signals scan (src/ux-signals): one triage call per scan, turning
  // threshold-crossing PostHog signals into bug findings and PM Agent signals. Its
  // own label because the input is telemetry aggregates rather than an
  // analytics window, so its token profile tracks detector count, not date range.
  UX_SIGNALS = 'ux_signals',
  // PM Agent (src/pm-agent, docs/pm-agent.md): the admin AI product manager's own
  // analysis — lanes, critic, ranker. Its own label because the agent's monthly budget is
  // read from llm_usage rows carrying it (PmAgentBudgetService, IST month). The pipeline
  // may add finer `pm_agent_*` labels per lane; the budget sums those too.
  PM_AGENT = 'pm_agent',
  // Product Hub chunk 13g G2: the PM Agent's LangGraph port in shadow (ally-ai
  // app/core/product_pm_agent). Deliberately NOT `pm_agent_*`: the TypeScript PM Agent's
  // budget sums `pm_agent` and `pm_agent_%`, and shadow spend must never move it.
  PRODUCT_HUB_PM_AGENT_SHADOW = 'product_hub_pm_agent_shadow',
  // Product Manual (src/product-manual, docs/product-manual.md): one pass of the staff chat's tool
  // loop, and one pass of the weekly maintenance agent. Both labels start `product_manual_` because
  // the manual's monthly budget is read from llm_usage rows carrying that prefix (ManualBudgetService,
  // IST month), so chat and weekly spend share one cap.
  PRODUCT_MANUAL_CHAT = 'product_manual_chat',
  PRODUCT_MANUAL_AGENT = 'product_manual_agent',
  // Merge-driven sync (docs/product-manual-sync): triage of one commit, and the diff-grounded editor.
  // Same `product_manual_` prefix, so both count against the manual's one monthly budget.
  PRODUCT_MANUAL_SYNC_TRIAGE = 'product_manual_sync_triage',
  PRODUCT_MANUAL_SYNC_EDITOR = 'product_manual_sync_editor',
  // Strategy Agent (src/strategy-agent, docs/strategy-agent/spec.md): every model call the agent
  // makes (interpreter, researchers, writer, critic, question selector, drift, lessons, digest,
  // roleplay themes). One label because the agent's monthly spending limit is read from llm_usage
  // rows carrying it (StrategyAgentBudgetService, IST month); `metadata.aiTaskId` tells the roles apart.
  STRATEGY_AGENT = 'strategy_agent',
  // Its offline eval harness (ally-ai scripts/strategy_agent_eval.py, run by hand): the simulated
  // owner and the model judges. Left out of the agent's monthly budget (StrategyAgentBudgetService).
  STRATEGY_AGENT_EVAL_OWNER = 'strategy_agent_eval_owner',
  STRATEGY_AGENT_EVAL_JUDGE = 'strategy_agent_eval_judge',
  // Product Hub (src/product-hub, docs/product-hub/plan.md). Every Hub label starts `product_hub_`
  // so Hub spend can be capped and read on its own. The Old Roadmap dry run grades one old item
  // per call (chunk 03), started by hand, capped at $10 a run in code.
  PRODUCT_HUB_ASSESS_ITEM = 'product_hub_assess_item',
  // Hub Home capture (chunk 04): one cheap call per capture suggests a title, type and area,
  // capped at 60 a person per IST day in code; and the Hub's own mic (speech to text).
  PRODUCT_HUB_UNDERSTAND_CAPTURE = 'product_hub_understand_capture',
  PRODUCT_HUB_DICTATION = 'product_hub_dictation',
  // The Idea agent's interview (chunk 06), in ally-ai: question drafting and research
  // (product_hub_interview) and the grading judge on the shared critic (product_hub_grade_piece).
  // Capped per run and per person per IST day in code.
  PRODUCT_HUB_INTERVIEW = 'product_hub_interview',
  PRODUCT_HUB_GRADE_PIECE = 'product_hub_grade_piece',
  /** 12-22: the short interview's writer (what a manual Opportunity's person isn't asked). */
  PRODUCT_HUB_INTERVIEW_WRITER = 'product_hub_interview_writer',
  /** 12-23: puts the Hub Roadmap's open Opportunities in order. */
  PRODUCT_HUB_ROADMAP_ORDER = 'product_hub_roadmap_order',
  // Chunk 09: the Strategy fit and PRD interviews' drafter and researcher (the critic stays
  // product_hub_grade_piece). Same caps.
  PRODUCT_HUB_STRATEGY_FIT = 'product_hub_strategy_fit',
  PRODUCT_HUB_PRD = 'product_hub_prd',
  PRODUCT_HUB_PRD_WRITER = 'product_hub_prd_writer',
  /** 12-15: the PRD's build half (requirements, settings, dependencies, alternatives, reach). */
  PRODUCT_HUB_PRD_BUILD_PLAN = 'product_hub_prd_build_plan',
  PRODUCT_HUB_OPPORTUNITY_CHAT = 'product_hub_opportunity_chat',
  // Chunk 10c: the Hub classifier (composer_intent) and the Hub agent's answer and request runs.
  PRODUCT_HUB_COMPOSER_INTENT = 'product_hub_composer_intent',
  PRODUCT_HUB_AGENT = 'product_hub_agent',
  PRODUCT_HUB_COMPOSER_AGENT = 'product_hub_composer_agent',
  /** Chunk 13g: the weekly Opportunity generator (the Hub Deep Agent's run and its web searches). */
  PRODUCT_HUB_GENERATOR = 'product_hub_generator',
  /** 12-29: the product owner's question about a PRD on the shelf. */
  PRODUCT_HUB_SHELF_ANSWER = 'product_hub_shelf_answer',
  // Foundational helping skills (src/foundational-skills): one call per
  // 5,000-character cut of a learner's roleplay speech, scoring it against the
  // fixed foundational helping skills rubric. Scheduled, never on a request path. Its own
  // label because it is analytics spend (deliberately absent from TASK_AREA, so
  // it never counts towards the learner unit cost) with a transcript-sized input.
  FOUNDATIONAL_SKILLS_ASSESSMENT = 'foundational_skills_assessment',
  // Foundational skills BENCHMARK (src/foundational-skills): one call per
  // completed session of a roleplay flagged `metadata.fhsBenchmark`, scoring the
  // whole session with the same rubric, prompt and pinned model as the cut
  // judge above. Scheduled, never on a request path. Its own label so the
  // benchmark's spend separates from the cut pipeline's, and like that one it is
  // analytics spend, deliberately absent from TASK_AREA.
  FOUNDATIONAL_SKILLS_BENCHMARK_JUDGE = 'foundational_skills_benchmark_judge',
  // Text helpline (src/helpline, docs/text-helpline.md §9). Three labels
  // because the three calls differ in volume and shape: the risk screen runs
  // on EVERY talker message, the copilot turn once per talker burst (debounced)
  // in an active chat, the QA judge once per ended chat. The first two are
  // made by ally-ai, which records them under these same strings. All three
  // serve helpline talkers and listeners, not a learner practising, so they
  // are deliberately absent from TASK_AREA (non-learner spend).
  HELPLINE_RISK_CLASSIFY = 'helpline_risk_classify',
  HELPLINE_COPILOT_TURN = 'helpline_copilot_turn',
  // Ally Storypot (src/storypot): scene plans for an organisation's own script,
  // made by ally-ai under this same string. Organisations making videos, not a
  // learner practising, so absent from TASK_AREA (non-learner spend).
  STORYPOT_PLAN_SCENES = 'storypot_plan_scenes',
  STORYPOT_VOICE = 'storypot_voice',
  STORYPOT_CHECK = 'storypot_check',
  STORYPOT_SHARE_CAPTIONS = 'storypot_share_captions',
  STORYPOT_WRITE_SCRIPT = 'storypot_write_script',
  STORYPOT_CHAT_CHANGE = 'storypot_chat_change',
  // AF1: the builder Copilot's new core (ally-ai copilot_graph), behind MANAGER_ENABLED.
  COPILOT_GRAPH_CLASSIFY = 'copilot_graph_classify',
  COPILOT_GRAPH_PLAN = 'copilot_graph_plan',
  COPILOT_GRAPH_RELANGUAGE = 'copilot_graph_relanguage',
  HELPLINE_QA_JUDGE = 'helpline_qa_judge',
  // Chatbots in Agent mode (Agents v2), made by ally-ai's /agent/run: one call
  // per loop iteration on the bot's answer model. Chatbot spend, not a learner practising, so
  // absent from TASK_AREA like the helpline's.
  WHATSAPP_AGENT_STEP = 'whatsapp_agent_step',
  // Memory, light (chunk 8a), made by ally-ai after a chatbot's reply, never while someone waits:
  // the memory check on health assistants, and the rolling summary of a long chat. Chatbot spend.
  CHATBOT_MEMORY_CHECK = 'chatbot_memory_check',
  CHATBOT_CONVERSATION_SUMMARY = 'chatbot_conversation_summary',
  // Customer setup spend: the model judge on owner-written text at Apply. Absent from TASK_AREA.
  APPLY_SAFETY_JUDGE = 'apply_safety_judge',
  // GR1: whether a reply followed one safety rule (Try it on the Safety rules page; a pack
  // release's check of rules enforced only by their line). Absent from TASK_AREA.
  RULE_JUDGE = 'rule_judge',
  // Onboarding builder (chunk 20a), made by ally-ai's /builder/*: one label per
  // sub-task, so the cost of setting up an assistant shows step by step.
  // Extraction runs once per batch of crawled pages and dominates. Customer
  // setup spend, not a learner practising, so absent from TASK_AREA.
  ONBOARDING_BUILDER_STEP = 'onboarding_builder_step',
  ONBOARDING_EXTRACT_FACTS = 'onboarding_extract_facts',
  ONBOARDING_CLASSIFY = 'onboarding_classify',
  ONBOARDING_GAPS = 'onboarding_gaps',
  ONBOARDING_SETUP_ANSWERS = 'onboarding_setup_answers',
  // UX2 (P5): an owner's answer turned into list entries, confirmed before saving.
  ONBOARDING_ROWS = 'onboarding_rows',
  // Purposes (chunk 20a-2): tailors the five purpose cards and recommends one.
  ONBOARDING_PURPOSES = 'onboarding_purposes',
  ONBOARDING_DRAFT = 'onboarding_draft',
  // Change by chat on the assistant home (chunk 20a-2): one call per request.
  ONBOARDING_CHANGE = 'onboarding_change',
  // The checkup (chunk 20a-2), made by ally-ai's /checkup/grade: one judge call per graded
  // question that needs a reading for meaning. Customer spend, absent from TASK_AREA.
  CHECKUP_JUDGE = 'checkup_judge',
  // Writes an assistant's checkup questions from its learned details (chunk 20a-2).
  CHECKUP_QUESTIONS = 'checkup_questions',
  // MESH1 nightly judge (ally-ai): samples yesterday's Good Bots model calls per job
  // and scores grounded, language/script and safe on the call-log row. Ally spend.
  MODEL_CALL_JUDGE = 'model_call_judge',
  // Feedback → skill mapping (src/foundational-skills): one call per completed
  // session whose debrief names areas of growth, filing each under one
  // foundational helping skill (or none) for the Helping skills "named
  // improvements" chart. Scheduled, off unless FEEDBACK_SKILL_MAPPING_SCHEDULE
  // is on. Analytics spend like the FHS judges: tagged to the session, absent
  // from TASK_AREA and SESSION_COST_COMPONENT_BY_TASK.
  FEEDBACK_IMPROVEMENT_SKILL_MAPPING = 'feedback_improvement_skill_mapping',
  // Mobile Releases admin page (src/mobile-releases): one call per
  // ios-whats-new-suggestion request, turning raw ally-mobile commit
  // subjects since the last release into a draft App Store "What's New"
  // text. Its own label because the input is a short commit list, not an
  // analytics window or telemetry aggregate.
  MOBILE_RELEASE_WHATS_NEW = 'mobile_release_whats_new',
  // Product updates (src/product-updates): one call per batch of clustered
  // merges, placing each cluster as a new product update, onto an open one, or
  // as noise, and writing its public and team text. Scheduled half-hourly and
  // on an admin's backfill, never on a request path. Its own label because it
  // is the only call whose output reaches the public changelog.
  PRODUCT_UPDATES_CONSOLIDATION = 'product_updates_consolidation',

  // ally-be studio operations (in-process).
  AUTOFILL_FIELD = 'autofill_field',
  AUTOFILL_ENHANCE_FIELD = 'autofill_enhance_field',
  // Agent Builder Copilot: one parallel per-field generation call.
  AUTOFILL_AGENT_FIELD = 'autofill_agent_field',
  // Event Builder: one per-field generation call turning an author's free-text
  // behaviour description into a BINARY_CLASSIFIER event's configuration. Its
  // own label rather than folded into AUTOFILL_AGENT_FIELD because the unit is
  // an EVENT, not a simulation — far more of them, each a fraction of the
  // tokens — so sharing a line would make the copilot's own cost unreadable.
  AUTOFILL_EVENT_FIELD = 'autofill_event_field',
  // Character-library interview agent: one streamed interviewer/tool-loop
  // turn building a character profile.
  CHARACTER_INTERVIEW = 'character_interview',
  // Studio's Agent Builder Copilot chat: one streamed roleplay-interview turn
  // (brief, plan) for a single roleplay.
  ROLEPLAY_INTERVIEW = 'roleplay_interview',
  // Builder: one streamed PRD-interview turn (the coding half's usage is
  // reported by the runner and recorded against BUILDER_BUILD).
  BUILDER_INTERVIEW = 'builder_interview',
  BUILDER_BUILD = 'builder_build',
  // The flywheel's cheap passes: categorising how a build actually turned
  // out, and picking which past exemplars a new session should see. (Folding
  // lessons into the curated set is the Context Library's agent curator now.)
  BUILDER_OUTCOME_CATEGORISE = 'builder_outcome_categorise',
  BUILDER_CONTEXT_SELECTION = 'builder_context_selection',
  // Cutting a large PRD into independently shippable milestones.
  BUILDER_EPIC_DECOMPOSITION = 'builder_epic_decomposition',
  // The interview's one-shot research pass over the codebase.
  BUILDER_RESEARCH = 'builder_research',
  // Bounding interview context growth by summarising older turns.
  BUILDER_INTERVIEW_SUMMARY = 'builder_interview_summary',
  // The cold PRD reviewer: one full review when a PRD first reads ready, then
  // rechecks of its open findings as the PRD changes (metadata.mode says which).
  BUILDER_PRD_REVIEW = 'builder_prd_review',
  // The interview protocol's discovery sweep: one call that plans the short
  // searches the server runs before Builder's first reply.
  BUILDER_DISCOVERY_PLAN = 'builder_discovery_plan',
  // Builder's replay eval: every model call a replay makes — the sandboxed
  // interviewer and reviewer (relabelled so eval spend is not reported as real
  // interviews; metadata.evalOf keeps the original task), the simulated admin
  // and the checklist judge.
  BUILDER_EVAL = 'builder_eval',
  // The learning loop: is an admin's reply in a Builder interview a
  // correction, and of what kind.
  BUILDER_CORRECTION_CLASSIFY = 'builder_correction_classify',
  // The Builder tab: a read-only question to one session, or to all work.
  BUILDER_SESSION_ASK = 'builder_session_ask',
  BUILDER_WORK_ASK = 'builder_work_ask',
  // The Builder tab's rules: drafting one from an answer, and previewing what
  // it would have matched.
  BUILDER_RULE_DRAFT = 'builder_rule_draft',
  BUILDER_RULE_MATCH = 'builder_rule_match',
  // The roadmap's opportunity copilot: one pass of the guided interview's tool
  // loop (research, then a structured turn). Tagged with metadata.iteration so
  // a turn's passes can be summed.
  ROADMAP_OPPORTUNITY_COPILOT = 'roadmap_opportunity_copilot',
  // Roadmap v2 dictation (D9): one short clip from the mic on the draft page or
  // an answer/comment box, transcribed to editable text.
  ROADMAP_DICTATION = 'roadmap_dictation',
  // A course journal answer spoken instead of typed (OPP-0628): one short clip,
  // transcribed into the prompt's answer box.
  COURSE_JOURNAL_DICTATION = 'course_journal_dictation',
  // Writes a one-line title for a roadmap idea's text: the suggestion on the new-idea form and
  // the backfill that gave every older idea a title.
  ROADMAP_IDEA_TITLE = 'roadmap_idea_title',
  // Track 2.0 quiz: grading one open-ended learner answer against its rubric.
  TRACK_QUIZ_GRADING = 'track_quiz_grading',
  TRANSLATE_SCENARIO = 'translate_scenario',
  // Admin-dashboard scenario cover-image generation (Simulation Studio).
  GENERATE_COVER_IMAGE = 'generate_cover_image',
  // Course editor (Track settings): a trainer generates the course cover from
  // a prompt they wrote. Not the scenario template above, and not filed into
  // the roleplay cover library.
  GENERATE_COURSE_COVER_IMAGE = 'generate_course_cover_image',
  // Image Studio (src/image-studio): the generator behind every authoring
  // image slot — plan the scene, render the image, check the result.
  IMAGE_STUDIO_COMPOSE = 'image_studio_compose',
  IMAGE_STUDIO_IMAGE = 'image_studio_image',
  IMAGE_STUDIO_JUDGE = 'image_studio_judge',
  TRANSLATE_TEXT = 'translate_text',
  TRANSLATE_OBJECT = 'translate_object',
  // Scribe voice note: turning one dictation transcript into note fields.
  // Previously recorded NO usage row at all — the call went straight to the
  // Anthropic SDK and skipped the sink — so scribe dictation cost was
  // invisible. Labelled now that it resolves through LlmCompletionService.
  VOICE_NOTE_EXTRACT = 'voice_note_extract',
  // AI Lab: one run of a saved skill against its chosen model. Also recorded
  // nothing before; the AI Lab's own run rows tracked cost, so it was absent
  // from platform-wide LLM spend.
  AI_LAB_RUN = 'ai_lab_run',
  // LLM Preview: one 32-token round trip proving a model still answers.
  // Individually trivial, but the monthly liveness sweep runs it across the
  // whole catalog, so it is worth being able to see rather than inferring it
  // from a gap in the numbers.
  LLM_PREVIEW = 'llm_preview',

  // STT (speech-to-text) tasks.
  AGENT_STT = 'agent_stt', // live agent listening (per turn)
  TRANSCRIPTION = 'transcription', // batch uploaded-audio transcription

  // TTS (text-to-speech) tasks.
  AGENT_TTS = 'agent_tts', // live agent voice (per turn)

  // Bug Hunter: any LLM call inside the autonomous find-and-fix pipeline
  // (finder classification, adversarial verify, fix drafting, doc sync).
  // One label across every stage — see BugHunterService.snapshotCostUsd,
  // which sums llm_usage by this task tagged with metadata.runId to cost a
  // run, not by stage within it.
  BUG_HUNTER = 'bug_hunter',

  // Skill experiments (auto-improve): the judge that scores one skill output
  // against the admin's rubric, the designer that drafts the next variant,
  // and the challenger generator that aggregates feedback to propose a new prompt.
  // All tagged with metadata.experimentId so an experiment's spend is one
  // llm_usage query.
  SKILL_EXPERIMENT_JUDGE = 'skill_experiment_judge',
  SKILL_EXPERIMENT_DESIGNER = 'skill_experiment_designer',
  SKILL_EXPERIMENT_CHALLENGER_JOB = 'skill_experiment_challenger_job',

  // Course Copilot: the admin agent that interviews a trainer, plans a course
  // blueprint and generates every component into a DRAFT course. One label per
  // call site so a build's spend reads by stage; every row also carries
  // metadata.courseCopilotSessionId, which is what the session budget sums.
  COURSE_COPILOT_INTERVIEW = 'course_copilot_interview',
  COURSE_LAB_COURSE_BUILDER = 'course_lab_course_builder',
  COURSE_COPILOT_BLUEPRINT = 'course_copilot_blueprint',
  COURSE_COPILOT_BLUEPRINT_CRITIC = 'course_copilot_blueprint_critic',
  COURSE_COPILOT_COURSE_ANALYST = 'course_copilot_course_analyst',
  COURSE_COPILOT_ANSWER_KEY_CHECK = 'course_copilot_answer_key_check',
  COURSE_COPILOT_RESEARCHER = 'course_copilot_researcher',
  COURSE_COPILOT_ARTICLE = 'course_copilot_article',
  COURSE_COPILOT_QUIZ = 'course_copilot_quiz',
  COURSE_COPILOT_JOURNAL = 'course_copilot_journal',
  COURSE_COPILOT_ANNOTATION = 'course_copilot_annotation',
  COURSE_COPILOT_SCENARIO_QUIZ = 'course_copilot_scenario_quiz',
  COURSE_COPILOT_BUCKET_SORT = 'course_copilot_bucket_sort',
  COURSE_COPILOT_META = 'course_copilot_meta',
  COURSE_COPILOT_REVIEW = 'course_copilot_review',
  COURSE_COPILOT_SUMMARY = 'course_copilot_summary',
  COURSE_COPILOT_ROLEPLAY_BRIEF = 'course_copilot_roleplay_brief',
  COURSE_COPILOT_ROLEPLAY_FIT_CHECK = 'course_copilot_roleplay_fit_check',
  AGENT_BUILDER_REVISE_PLAN = 'agent_builder_revise_plan',
  /** Roleplay Pilot phase 3: the reviewers of a built roleplay, and the plan's critic. */
  AGENT_BUILDER_CONSISTENCY_REVIEW = 'agent_builder_consistency_review',
  /** A generated field still over its length limit, tightened (fast tier: no reasoning). */
  AGENT_BUILDER_CONDENSE = 'agent_builder_condense',
  AGENT_BUILDER_SAFETY_REVIEW = 'agent_builder_safety_review',
  COURSE_COPILOT_ROLEPLAY_PLAN_CRITIC = 'course_copilot_roleplay_plan_critic',
  /** Scoring v2: one judgement of a whole ended roleplay against its rubric (shadow mode). */
  ROLEPLAY_SCORING_SESSION_JUDGE = 'roleplay_scoring_session_judge',
  /** Integrity review: did the learner answer for themselves? (first read) */
  ROLEPLAY_INTEGRITY_SCREEN = 'roleplay_integrity_screen',
  /** Integrity review: the second read of a session in doubt (AI or a person). */
  ROLEPLAY_INTEGRITY_VERIFY = 'roleplay_integrity_verify',
  COURSE_COPILOT_IMAGE_PROMPT = 'course_copilot_image_prompt',
  COURSE_COPILOT_IMAGE = 'course_copilot_image',
  // The one Course Copilot call made outside a session: an admin's click on the
  // builder's Landing page tab. Tagged with metadata.trackId, not a session id.
  COURSE_COPILOT_LANDING_PAGE = 'course_copilot_landing_page',
  // Also outside a session: the builder's Ally notes "Draft with Copilot".
  COURSE_COPILOT_ALLY_NOTES = 'course_copilot_ally_notes',

  // The assistant copilot (src/assistant-copilot, book plan P4): one saved copilot per
  // assistant. Every row carries metadata.chatbotId.
  ASSISTANT_COPILOT_TURN = 'assistant_copilot_turn',
  ASSISTANT_COPILOT_RESEARCHER = 'assistant_copilot_researcher',
  ASSISTANT_COPILOT_SUMMARY = 'assistant_copilot_summary',
  /** OX1: questions to test an approved change on. */
  ASSISTANT_COPILOT_CHANGE_CHECK = 'assistant_copilot_change_check',
  /** OX1: one before/after verdict. */
  ASSISTANT_COPILOT_COMPARE = 'assistant_copilot_compare',
  /** OX1: an exact answer's other wordings and Hindi/Hinglish drafts. */
  ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT = 'assistant_copilot_exact_answer_draft',
  /** Good Bots phase 3: Check mode's personal-details remover. */
  ASSISTANT_COPILOT_CHECK_REDACT = 'assistant_copilot_check_redact',
  /** OX1: whether a borderline visitor message asks an exact answer's question. */
  EXACT_ANSWERS_MATCH = 'exact_answers_match',
  /** Good Bots phase 5: up to three library sessions that fit what a person wrote. */
  SESSION_LIBRARY_SUGGEST = 'session_library_suggest',
  ASSISTANT_COPILOT_CATCH_UP = 'assistant_copilot_catch_up',
  ASSISTANT_COPILOT_INTERVIEW_TURN = 'assistant_copilot_interview_turn',
  /** Build in minutes: the one quick read of a message typed during setup. */
  ASSISTANT_COPILOT_SETUP_READ = 'assistant_copilot_setup_read',
  // The copilot evaluation set (Good Bots phase 2): every model call a run makes. The sandboxed
  // copilot's turns and Researcher calls are relabelled to it (metadata.evalOf keeps the original
  // task) so eval spend is never reported as real copilot use; the judge records under it too.
  // AF2 Part C: the verify loop's simulator, judge and language reviewer (Ally pays).
  COPILOT_VERIFY = 'copilot_verify',
  COPILOT_EVAL = 'copilot_eval',

  // WA-C: "Describe it" drafts a WhatsApp campaign from the owner's words (nothing is sent).
  WHATSAPP_CAMPAIGN_DRAFT = 'whatsapp_campaign_draft',
  // Good Bots phase 5: a guided session's practice step (the character's lines, a hint, the
  // feedback). Every row carries metadata.chatbotId.
  PRACTICE_STEP = 'practice_step',
  // Good Bots phase 5: the output screen, one check of an AI-written reply (or a practice line)
  // against the harm list before it is sent. Every row carries metadata.chatbotId and the kind.
  OUTPUT_SCREEN = 'output_screen',
  // MESH5: the starter helpers run in ally-be (the fact-checker runs in ally-ai's reply check).
  HELPER_FACT_CHECK = 'helper_fact_check',
  HELPER_TRANSLATE = 'helper_translate',
  HELPER_TONE = 'helper_tone',
  HELPER_SUMMARISE = 'helper_summarise',

  // The Ally guide (src/guide): the learner-facing course companion. One label
  // per role; every row carries metadata.guideThreadId and guideTurnId, and
  // the model comes from the thread's release (modelRouting), not from env.
  GUIDE_ORCHESTRATOR = 'guide_orchestrator',
  GUIDE_SENTINEL = 'guide_sentinel',
  GUIDE_TUTOR = 'guide_tutor',
  GUIDE_OUTREACH = 'guide_outreach',
  GUIDE_ASSESSOR = 'guide_assessor',
  GUIDE_COACH = 'guide_coach',
  GUIDE_MEMORY_CURATOR = 'guide_memory_curator',
  GUIDE_SUMMARISER = 'guide_summariser',
  // The guide's voice worker (ally-ai-learn app/guide_worker.py).
  GUIDE_VOICE_STT = 'guide_voice_stt',
  GUIDE_VOICE_TTS = 'guide_voice_tts',
  // Roleplay Lab (ally-ai-learn app/core/roleplay_lab): code-authored roleplays
  // played from the admin Roleplay Lab tab. Labelled by lane, not agent (each
  // roleplay has its own cast); rows carry metadata.roleplayId, and model rows
  // metadata.agent.
  ROLEPLAY_LAB_TURN = 'roleplay_lab_turn',
  ROLEPLAY_LAB_AGENT = 'roleplay_lab_agent',
  // A practice player (an AI counselor) writing the counselor's lines when a
  // Lab roleplay is played by text, from an engineer's working copy (a test
  // case, or the practice CLI); the character's own calls keep TURN and AGENT.
  ROLEPLAY_LAB_PRACTICE = 'roleplay_lab_practice',
  // The judge that reads one run of a Lab roleplay's test case (ING-028).
  ROLEPLAY_LAB_JUDGE = 'roleplay_lab_judge',
  // The realism judge (ING-031): is a character line what a real caller would
  // say? Variants, the builder benchmark and its calibration; never on a call.
  ROLEPLAY_LAB_REALISM = 'roleplay_lab_realism',
  // A Lab roleplay's portrait, made once by an engineer from a working copy
  // (ally-ai-learn scripts/make_portrait.py).
  ROLEPLAY_LAB_PORTRAIT = 'roleplay_lab_portrait',
  // The Build tab's brief writer (ally-be): a trainer's idea turned into a
  // brief for the builder, before a build starts.
  ROLEPLAY_LAB_BRIEF = 'roleplay_lab_brief',
  // One-click replies under the builder's last message in the Build tab's chat.
  ROLEPLAY_LAB_REPLY_SUGGESTIONS = 'roleplay_lab_reply_suggestions',
  ROLEPLAY_LAB_STT = 'roleplay_lab_stt',
  ROLEPLAY_LAB_TTS = 'roleplay_lab_tts',
  // The guide's learning loop (src/guide-learning): offline, never on a
  // learner's turn. Charged to agent_cost_ledger under 'ally_guide_learning'.
  GUIDE_EVALUATOR_CRITIC = 'guide_evaluator_critic',
  GUIDE_EVALUATOR_VERIFIER = 'guide_evaluator_verifier',
  GUIDE_RED_TEAM = 'guide_red_team',
  GUIDE_CURATOR = 'guide_curator',

  // Context Library (docs/context-library/PLAN.md): extraction and its checks.
  CONTEXT_LIBRARY_OVERVIEW = 'context_library_overview',
  CONTEXT_LIBRARY_EXTRACT = 'context_library_extract',
  CONTEXT_LIBRARY_CRITIC = 'context_library_critic',
  CONTEXT_LIBRARY_ADJUDICATE = 'context_library_adjudicate',
  CONTEXT_LIBRARY_CONSOLIDATE = 'context_library_consolidate',
  CONTEXT_LIBRARY_ENRICH = 'context_library_enrich',
  CONTEXT_LIBRARY_RERANK = 'context_library_rerank',
  CONTEXT_LIBRARY_CITATION_CHECK = 'context_library_citation_check',
  CONTEXT_LIBRARY_QUERY_PLAN = 'context_library_query_plan',
  CONTEXT_LIBRARY_GAP_LABEL = 'context_library_gap_label',
  // The agent curator: folds Builder's lessons and Bug Hunter's notes into their collections.
  CONTEXT_LIBRARY_AGENT_CURATE = 'context_library_agent_curate',

  // Knowledge embeddings (CR1, ally-ai): the query embedded on each knowledge
  // search, and the passages embedded when a document is indexed.
  EMBEDDING_SEARCH = 'embedding_search',
  EMBEDDING_INDEX = 'embedding_index',

  /** Assistant book (P2): name and describe a document's chapters. */
  KNOWLEDGE_BOOK_CHAPTERING = 'knowledge_book_chaptering',

  // Handbook (plans/book-ai): reading an uploaded document into paraphrased key points, and
  // embedding those key points. Their `llm_usage` rows carry token counts and ids only.
  HANDBOOK_DISTIL = 'handbook_distil',
  HANDBOOK_EMBED = 'handbook_embed',
  // Handbook generation (P2): naming chapters, sections and reading order, writing chapters, and
  // grading how big a rewrite was. Token counts and ids only, never the prompt or the reply.
  HANDBOOK_OUTLINE = 'handbook_outline',
  HANDBOOK_ORDER = 'handbook_order',
  HANDBOOK_CHAPTER_WRITE = 'handbook_chapter_write',
  HANDBOOK_CHANGE_GRADE = 'handbook_change_grade',
  // Handbook incremental updates (P4): revising a chapter from only the changed key points, and
  // proposing outline operations. Token counts and ids only, never the prompt or the reply.
  HANDBOOK_REVISE = 'handbook_revise',
  HANDBOOK_RESTRUCTURE = 'handbook_restructure',

  // Fallback for an un-mapped sender task (never drop a usage row).
  UNKNOWN = 'unknown',
}
