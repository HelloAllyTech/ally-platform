import { definePrompt } from './define-prompt';

/**
 * The contract of every ally-be prompt, one exported `definePrompt` per
 * default in src/prompts. The code is the file's path under src/prompts with
 * `/` as `_`. Exporting it is the whole registration: `PROMPT_CONTRACTS`
 * (./index.ts) collects every export, and a jest test fails if a default has
 * no contract or a contract has no default.
 *
 * A variable is `'required'` when the code always supplies it and the text
 * depends on it; anything else is `'optional'`. Contracts are open (undeclared
 * variables allowed) until `open: false`. `name`, `description`, `category`,
 * `runtimes` and `defaultModel` are how the prompt shows up in the Skills
 * Store; see `PromptDetails`. Recipe: docs/adding-a-prompt.md.
 */

/** src/prompts/agent_builder/allowed_filler_words.txt */
export const AGENT_BUILDER_ALLOWED_FILLER_WORDS = definePrompt(
  'agent_builder_allowed_filler_words',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
    languageCode: 'optional',
    languageName: 'required',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/backstory.txt */
export const AGENT_BUILDER_BACKSTORY = definePrompt('agent_builder_backstory', {
  actorDescription: 'required',
  agentTestCases: 'optional',
  competency: 'optional',
});

/** src/prompts/agent_builder/challenge_description.txt */
export const AGENT_BUILDER_CHALLENGE_DESCRIPTION = definePrompt(
  'agent_builder_challenge_description',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
  },
);

/** src/prompts/agent_builder/knowledge_sources.txt */
export const AGENT_BUILDER_KNOWLEDGE_SOURCES = definePrompt(
  'agent_builder_knowledge_sources',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
    numKnowledgeSources: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/condense.txt (a generated field still over its length limit, tightened) */
export const AGENT_BUILDER_CONDENSE = definePrompt('agent_builder_condense', {
  fieldName: 'required',
  text: 'required',
  words: 'required',
  targetWords: 'required',
  cutPercent: 'required',
});

/** src/prompts/agent_builder/consistency_review.txt (Roleplay Pilot phase 3) */
export const AGENT_BUILDER_CONSISTENCY_REVIEW = definePrompt(
  'agent_builder_consistency_review',
  { plan: 'required', roleplay: 'required', maxProblems: 'required' },
  { output: 'structured' },
);

/** src/prompts/agent_builder/safety_review.txt (Roleplay Pilot phase 3) */
export const AGENT_BUILDER_SAFETY_REVIEW = definePrompt(
  'agent_builder_safety_review',
  {
    plan: 'optional',
    roleplay: 'required',
    triggerWarnings: 'optional',
    maxProblems: 'required',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/assessment.txt (Roleplay Pilot phase 2: the Assessment Designer) */
export const AGENT_BUILDER_ASSESSMENT = definePrompt(
  'agent_builder_assessment',
  {
    actorDescription: 'required',
    competency: 'optional',
    passCriteria: 'required',
    learningMoments: 'optional',
    libraryBehaviours: 'optional',
    libraryEvents: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/language_voices.txt */
export const AGENT_BUILDER_LANGUAGE_VOICES = definePrompt(
  'agent_builder_language_voices',
  {
    actorDescription: 'required',
    personaAge: 'optional',
    personaGender: 'optional',
    voiceCandidates: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/linguistic_style_samples.txt */
export const AGENT_BUILDER_LINGUISTIC_STYLE_SAMPLES = definePrompt(
  'agent_builder_linguistic_style_samples',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
    languageCode: 'optional',
    languageName: 'required',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/opening_statements.txt */
export const AGENT_BUILDER_OPENING_STATEMENTS = definePrompt(
  'agent_builder_opening_statements',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
    languageCode: 'optional',
    languageName: 'required',
  },
);

/** src/prompts/agent_builder/persona.txt */
export const AGENT_BUILDER_PERSONA = definePrompt(
  'agent_builder_persona',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/reminders.txt */
export const AGENT_BUILDER_REMINDERS = definePrompt('agent_builder_reminders', {
  actorDescription: 'required',
  agentTestCases: 'optional',
  competency: 'optional',
});

/** src/prompts/agent_builder/role_instruction.txt */
export const AGENT_BUILDER_ROLE_INSTRUCTION = definePrompt(
  'agent_builder_role_instruction',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
  },
);

/** src/prompts/agent_builder/spoken_languages.txt */
export const AGENT_BUILDER_SPOKEN_LANGUAGES = definePrompt(
  'agent_builder_spoken_languages',
  {
    actorDescription: 'required',
    availableLanguages: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/states.txt */
export const AGENT_BUILDER_STATES = definePrompt(
  'agent_builder_states',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/agent_builder/title.txt */
export const AGENT_BUILDER_TITLE = definePrompt(
  'agent_builder_title',
  {
    actorDescription: 'required',
    agentTestCases: 'optional',
    competency: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/bug_hunter/classify_repo.txt */
export const BUG_HUNTER_CLASSIFY_REPO = definePrompt(
  'bug_hunter_classify_repo',
  {},
  {
    name: 'Bug Hunter — Classify Repo',
    description:
      'Triages a human-reported bug (no repo attached yet) to the codebase whose fix session should run it.',
    category: 'Bug Hunter',
    output: 'structured',
  },
);

/** src/prompts/builder/interviewer_system.txt */
export const BUILDER_INTERVIEWER_SYSTEM = definePrompt(
  'builder_interviewer_system',
  {},
  {
    name: 'Builder Interviewer — System',
    description:
      'System prompt for the Builder PRD-interview agent: interviews an Ally admin one option-card question at a time, grounding each question in the codebase (GitHub tools + repo knowledge packs) and the team’s principles (the Context Library’s First Principles), resolving contradictions between answers, and keeping a living PRD patched to build-readiness for the coding agent to implement.',
    category: 'Builder',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/builder/platform_rules.txt */
export const BUILDER_PLATFORM_RULES = definePrompt(
  'builder_platform_rules',
  {},
  {
    name: 'Builder — Platform Rules',
    description:
      'Standing rules every Builder agent receives — interviewer, technical designer, planner, coder and reviewer: additive API and data changes because released mobile apps lag the backend, never renaming persisted keys, finding every reader before changing a field, reusing existing components, scope and test discipline. Hand-written and authoritative, unlike lessons, which are learned and advisory.',
    category: 'Builder',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/builder/correction_system.txt */
export const BUILDER_CORRECTION_SYSTEM = definePrompt(
  'builder_correction_system',
  {},
  {
    name: 'Builder — Correction Classifier',
    description:
      "Reads one exchange from a Builder interview and decides whether the admin's reply corrected Builder, and of what kind (missing capability, stale doc, platform scope, over-asking), drafting the lesson, reuse line, doc fix and eval checklist line it should teach. Runs daily over recent admin replies.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/builder/discovery_plan_system.txt */
export const BUILDER_DISCOVERY_PLAN_SYSTEM = definePrompt(
  'builder_discovery_plan_system',
  {},
  {
    name: 'Builder — Discovery Planner',
    description:
      "Plans the discovery sweep Builder runs before it first replies to an admin: 8–12 one-to-three-word queries over the platform map, docs, wiki, code search and the AI task registry. The server runs the queries; a failure falls back to queries from the request's own words.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/builder/epic_system.txt */
export const BUILDER_EPIC_SYSTEM = definePrompt(
  'builder_epic_system',
  {},
  {
    name: 'Builder — Milestone Planner',
    description:
      'Splits a large PRD into an ordered series of milestones, each mergeable on its own, with every requirement in exactly one. Answers with a JSON array; the assignment is validated in code.',
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/eval_admin_system.txt */
export const BUILDER_EVAL_ADMIN_SYSTEM = definePrompt(
  'builder_eval_admin_system',
  {},
  {
    name: 'Builder Eval — Simulated Admin',
    description:
      "Plays the admin in a Builder replay eval: answers the sandboxed interviewer from the fixture's recorded admin words and ground-truth checklist, and corrects it wherever the truth contradicts it. Part of the eval's measuring instrument.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/builder/eval_judge_system.txt */
export const BUILDER_EVAL_JUDGE_SYSTEM = definePrompt(
  'builder_eval_judge_system',
  {},
  {
    name: 'Builder Eval — Checklist Judge',
    description:
      "Scores a Builder replay's final PRD against the fixture's ground-truth checklist, item by item. Scores only; the eval's deterministic gates decide a pass. Part of the eval's measuring instrument.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/builder/exemplar_rank_system.txt */
export const BUILDER_EXEMPLAR_RANK_SYSTEM = definePrompt(
  'builder_exemplar_rank_system',
  {},
  {
    name: 'Builder — Past-Build Ranker',
    description:
      'Picks which past builds are worth showing an agent starting a new one, by overlap of the work rather than of the words. Answers with a JSON array of ids; a failure falls back to the most recent merged builds.',
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/exemplar_summary_system.txt */
export const BUILDER_EXEMPLAR_SUMMARY_SYSTEM = definePrompt(
  'builder_exemplar_summary_system',
  {},
  {
    name: 'Builder — Past-Build Note',
    description:
      'Writes the 120–150 word note about a finished build that later builds are shown: what was asked, the approach, and what happened after it shipped.',
    category: 'Builder',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/builder/interview_summary_system.txt */
export const BUILDER_INTERVIEW_SUMMARY_SYSTEM = definePrompt(
  'builder_interview_summary_system',
  {},
  {
    name: 'Builder — Interview Summariser',
    description:
      'Compresses the oldest turns of a long Builder interview into notes the interviewer keeps instead of the full transcript: decisions and reasons, rejected options, stated constraints, open items and unrepaired failures.',
    category: 'Builder',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/builder/rule_draft_system.txt */
export const BUILDER_RULE_DRAFT_SYSTEM = definePrompt(
  'builder_rule_draft_system',
  {},
  {
    name: 'Builder — Rule Draft',
    description:
      'Turns one answer the admin gave Builder into a general rule (one sentence) and the area it belongs to, for the admin to edit before saving. Answers in JSON.',
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/rule_match_system.txt */
export const BUILDER_RULE_MATCH_SYSTEM = definePrompt(
  'builder_rule_match_system',
  {},
  {
    name: 'Builder — Rule Preview',
    description:
      'Checks a proposed rule against the admin\'s earlier decisions: which it would have answered, and whether it agrees with what was chosen. Powers the rule editor\'s "would have applied to" preview. Answers in JSON.',
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/session_ask_system.txt */
export const BUILDER_SESSION_ASK_SYSTEM = definePrompt(
  'builder_session_ask_system',
  {},
  {
    name: 'Builder — Ask a Session',
    description:
      "Answers an admin's read-only question about one Builder session from its PRD, transcript, runs, pull requests, decisions and rules. Never changes the session; may suggest an instruction for the admin to send. Answers in JSON.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/work_ask_system.txt */
export const BUILDER_WORK_ASK_SYSTEM = definePrompt(
  'builder_work_ask_system',
  {},
  {
    name: 'Builder — Ask About All Work',
    description:
      "Answers an admin's read-only question across every Builder session in progress, the decisions waiting, the admin's rules, recent history and Up next. Answers in JSON.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/outcome_system.txt */
export const BUILDER_OUTCOME_SYSTEM = definePrompt(
  'builder_outcome_system',
  {},
  {
    name: 'Builder — Outcome Categoriser',
    description:
      'Reads what happened to a finished change — merge, CI, review comments — and returns rework tags, up to three reusable lessons, and the existing lessons that failed to prevent the problem.',
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/builder/prd_recheck_system.txt */
export const BUILDER_PRD_RECHECK_SYSTEM = definePrompt(
  'builder_prd_recheck_system',
  {},
  {
    name: 'Builder — PRD Recheck',
    description:
      "The cold PRD reviewer's later passes: judges only the open findings against the changed PRD and can close one but never add one, so the loop converges.",
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/builder/prd_review_system.txt */
export const BUILDER_PRD_REVIEW_SYSTEM = definePrompt(
  'builder_prd_review_system',
  {
    // BUILDER_PRD_REVIEW_SECTION_KEYS joined with '|': the keys the parser accepts.
    sectionKeys: 'optional',
    // BUILDER_PRD_REVIEW_MAX_FINDINGS: the parser keeps no more than this.
    maxFindings: 'optional',
  },
  {
    name: 'Builder — PRD Review',
    description:
      'The cold reviewer that reads a PRD when it first reads ready, against the evidence log, the transcript and the reusable-systems map, and files contradictions, unsupported claims, unapplied corrections, missed reuse, a missing success metric, a missing edge case and a missing platform. Findings block readiness until fixed or dismissed.',
    category: 'Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/builder/research_system.txt */
export const BUILDER_RESEARCH_SYSTEM = definePrompt(
  'builder_research_system',
  {},
  {
    name: 'Builder — Research Pass',
    description:
      "System prompt for the unattended research pass that reads the codebase with the interview's tools and writes what it finds into the PRD (a technical plan, or a first draft). The platform rules are appended to it.",
    category: 'Builder',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/character_interview/interviewer_system.txt */
export const CHARACTER_INTERVIEW_INTERVIEWER_SYSTEM = definePrompt(
  'character_interview_interviewer_system',
  {},
  {
    name: 'Character Interviewer — System',
    description:
      'System prompt for the Character Library interview agent: runs a ~20-25 question deep-dive interview (identity, life context, inner life, history, speech style, voice pick), every question as an option card with a custom answer, then distils the answers into a complete character draft the admin reviews in the character form.',
    category: 'Character Library',
  },
);

/** src/prompts/roleplay_interview/interviewer_system.txt */
export const ROLEPLAY_INTERVIEW_INTERVIEWER_SYSTEM = definePrompt(
  'roleplay_interview_interviewer_system',
  {},
  {
    name: 'Roleplay Interviewer — System',
    description:
      "System prompt for Studio's Agent Builder Copilot chat: interviews a trainer one choice question at a time, records a roleplay brief, looks up competencies, learner profiles, Character Library characters and languages, then proposes a roleplay plan (character sheet, moments, states, pass criteria, opening line) for the trainer to approve.",
    category: 'Agent Builder',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/course_copilot/ally_notes_writer.txt */
export const COURSE_COPILOT_ALLY_NOTES_WRITER = definePrompt(
  'course_copilot_ally_notes_writer',
  {
    course_description: 'optional',
    course_outline: 'required',
    course_title: 'optional',
    current_notes: 'optional',
    trigger_warnings: 'optional',
  },
  {
    name: 'Course Copilot — Ally Notes Writer',
    description:
      "Drafts a course's notes for Ally, the AI guide (who the learners are, where the course is emotionally heavy and how to pace it, the ideas it returns to), plus per-item pacing tension overrides where the type-based default is wrong. Never sees answer keys and must never hint at one; the draft is checked against the course's correct answers in code. Called when an admin clicks Draft with Copilot in the builder's Ally notes; nothing is saved server-side. JSON mode.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/annotation_writer.txt */
export const COURSE_COPILOT_ANNOTATION_WRITER = definePrompt(
  'course_copilot_annotation_writer',
  {
    brief_json: 'optional',
    course_outline: 'optional',
    helpful_behaviours: 'optional',
    item_json: 'required',
    label_instruction: 'optional',
    line_count: 'optional',
    max_labels: 'optional',
    next_practice: 'optional',
    objectives: 'optional',
    unhelpful_behaviours: 'optional',
  },
  {
    name: 'Course Copilot — Annotated Transcript Writer',
    description:
      "Writes one ANNOTATED_ARTIFACT item: a fictional helper conversation (a worked example), up to 6 helpful/unhelpful labels taken from the brief's confirmed behaviours, and an answer key whose notes explain each line's effect. JSON mode; ids and colours assigned in code.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/article_writer.txt */
export const COURSE_COPILOT_ARTICLE_WRITER = definePrompt(
  'course_copilot_article_writer',
  {
    brief_json: 'optional',
    course_outline: 'optional',
    image_instruction: 'optional',
    item_json: 'required',
    next_practice: 'optional',
    objectives: 'optional',
    question_count: 'optional',
    word_target: 'optional',
  },
  {
    name: 'Course Copilot — Article Writer',
    description:
      'Writes one ARTICLE item for a helper-training course: supportive reading organised around at most 5-7 key points, 600-900 words by default, with optional single-answer inline checks anchored by data-ally-question placeholders. JSON mode; html sanitised and ids re-minted in code.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/blueprint_planner.txt */
export const COURSE_COPILOT_BLUEPRINT_PLANNER = definePrompt(
  'course_copilot_blueprint_planner',
  {
    brief_json: 'required',
    duration_minutes: 'optional',
    games_json: 'optional',
    item_minutes_json: 'optional',
    library_picks_json: 'optional',
    limits_json: 'optional',
    max_article_questions: 'optional',
    max_labels: 'optional',
    max_new_roleplays: 'optional',
    max_quiz_questions: 'optional',
    objectives_list: 'optional',
    trainer_notes: 'optional',
    video_urls_json: 'optional',
  },
  {
    name: 'Course Copilot — Blueprint Planner',
    description:
      "Turns the trainer's interview brief into a course blueprint for approval: sections as simple-to-complex task classes, each item's type, purpose, outcomes, minutes, source (library pick, new, or needs a video link), generation spec and completion rule. Capstone last, worked example before the first roleplay, journal after every practice block, games only as breaks. JSON mode; normalised and limit-checked in code.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/bucket_sort_writer.txt */
export const COURSE_COPILOT_BUCKET_SORT_WRITER = definePrompt(
  'course_copilot_bucket_sort_writer',
  {
    brief_json: 'optional',
    bucket_instruction: 'optional',
    course_characters: 'optional',
    course_outline: 'optional',
    helpful_behaviours: 'optional',
    item_count: 'optional',
    item_json: 'required',
    max_buckets: 'optional',
    objectives: 'optional',
    unhelpful_behaviours: 'optional',
  },
  {
    name: 'Course Copilot — Bucket Sort Writer',
    description:
      "Writes one BUCKET_SORT item: 2-6 buckets (often the brief's rubric categories) and up to 20 items learners are likely to misplace, each with its right bucket and an explanation written for the wrong guess. Practice, never a gate. JSON mode; ids and the key checked in code.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/course_meta.txt */
export const COURSE_COPILOT_COURSE_META = definePrompt(
  'course_copilot_course_meta',
  {
    brief_json: 'optional',
    course_outline: 'optional',
    duration_minutes: 'optional',
    working_description: 'optional',
    working_title: 'optional',
  },
  {
    name: 'Course Copilot — Course Title and Description',
    description:
      "Polishes a built course's title (at most 80 characters, says what the learner will be able to do) and its catalogue description (two short plain-text paragraphs). JSON mode.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/researcher.txt */
export const COURSE_COPILOT_RESEARCHER = definePrompt(
  'course_copilot_researcher',
  {
    question: 'required',
    stage: 'required',
    brief_json: 'required',
    snippets_json: 'required',
    max_points: 'optional',
  },
  {
    name: 'Course Copilot — Researcher',
    description:
      "Course Pilot: condenses snippets from the current stage's knowledge (files, principles, learner profiles, example courses, learner results) into a short cited knowledge pack for the course designer. Never writes content or decides. JSON mode.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/answer_key_check.txt */
export const COURSE_COPILOT_ANSWER_KEY_CHECK = definePrompt(
  'course_copilot_answer_key_check',
  {
    brief_json: 'required',
    questions_json: 'required',
  },
  {
    name: 'Course Copilot — Answer Key Check',
    description:
      "Course Pilot: answers a freshly written quiz's choice and true/false questions without the answer key, flagging ambiguous ones; code compares the answers with the key and sends disputes back to the quiz writer once. JSON mode.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/blueprint_critic.txt */
export const COURSE_COPILOT_BLUEPRINT_CRITIC = definePrompt(
  'course_copilot_blueprint_critic',
  {
    blueprint_json: 'required',
    brief_json: 'required',
    design_guidance: 'optional',
    max_findings: 'optional',
  },
  {
    name: 'Course Copilot — Blueprint Critic',
    description:
      'Course Pilot: checks a freshly planned blueprint against the confirmed brief and Learning Design principles (assessment, skill targets at their A/B, progression, reflection, fit) before the trainer sees it. Returns at most 8 blocking/advisory findings; blocking ones send the plan back to the planner once. JSON mode.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/course_analyst.txt */
export const COURSE_COPILOT_COURSE_ANALYST = definePrompt(
  'course_copilot_course_analyst',
  {
    course_outline: 'required',
    learner_facts: 'required',
    max_suggestions: 'optional',
    signals: 'required',
  },
  {
    name: 'Course Copilot — Course Analyst',
    description:
      'Course Pilot Improve stage: reads the group numbers of how learners did on a published course (completion, drop-off, attempts, first-try right rate per quiz question; never one learner) and the signals code raised, and proposes at most 6 concrete edits for the trainer to approve. JSON mode.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/course_reviewer.txt */
export const COURSE_COPILOT_COURSE_REVIEWER = definePrompt(
  'course_copilot_course_reviewer',
  {
    allowed_tools: 'optional',
    brief_json: 'optional',
    course_digest: 'required',
    max_findings: 'optional',
  },
  {
    name: 'Course Copilot — Course Reviewer',
    description:
      'Critic pass after a build: reviews the course outline and inline content against a fixed rubric (outcome coverage, capstone, progression, reflection, answer-key accuracy, duplication, audience fit, safety, publish readiness) and returns at most 10 fix/consider findings, each with an optional one-click edit. JSON mode.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/history_summary.txt */
export const COURSE_COPILOT_HISTORY_SUMMARY = definePrompt(
  'course_copilot_history_summary',
  {},
  {
    name: 'Course Copilot — Conversation Summary',
    description:
      'Compresses the oldest turns of a long Course Copilot conversation into notes (decided, rejected, preferences, changes, open) so they can leave the replayed transcript without losing what they settled. Used as the system prompt; the turns go in the user message.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/course_copilot/image_prompt.txt */
export const COURSE_COPILOT_IMAGE_PROMPT = definePrompt(
  'course_copilot_image_prompt',
  {
    audience_json: 'optional',
    course_tone: 'optional',
    image_context: 'optional',
    image_purpose: 'optional',
    image_title: 'optional',
  },
  {
    name: 'Course Copilot — Image Prompt Writer',
    description:
      'Writes the image-generation prompt for a course cover or an article illustration in the house documentary-photography style: real settings, no text in the image, no identifiable real people, nothing distressing, 16:9. JSON mode; guardrail sentence appended in code.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/interviewer_system.txt */
export const COURSE_COPILOT_INTERVIEWER_SYSTEM = definePrompt(
  'course_copilot_interviewer_system',
  {},
  {
    name: 'Course Copilot Interviewer — System',
    description:
      'System prompt for Course Copilot: interviews a trainer one option-card question at a time (seed, learners, outcomes, assessment first, shape, practice ladder, look, final check), keeps the course brief patched, proposes a blueprint for approval, and edits the built course on request with course-aware tools. Set the model on this row to change the interview model (Claude Sonnet recommended for tool-use reliability).',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/course_copilot/journal_writer.txt */
export const COURSE_COPILOT_JOURNAL_WRITER = definePrompt(
  'course_copilot_journal_writer',
  {
    brief_json: 'optional',
    course_outline: 'optional',
    item_json: 'required',
    objectives: 'optional',
    preceding_practice: 'optional',
    prompt_count: 'optional',
  },
  {
    name: 'Course Copilot — Journal Writer',
    description:
      'Writes the 1-3 reflection prompts of one JOURNAL item as an after-action review of the practice block it follows: what happened, why, and what the learner will do differently. JSON mode.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/landing_page_writer.txt */
export const COURSE_COPILOT_LANDING_PAGE_WRITER = definePrompt(
  'course_copilot_landing_page_writer',
  {
    course_description: 'optional',
    course_duration_minutes: 'optional',
    course_outline: 'optional',
    course_title: 'optional',
    current_landing_page: 'optional',
    trigger_warnings: 'optional',
  },
  {
    name: 'Course Copilot — Landing Page Writer',
    description:
      "Drafts a course's story-led landing page from the saved course: hook, question, one persona, a first move with three labelled replies, one beat and teaser per section (one hard call), three outcomes and the cast. Never scores the client's outcome or reveals a quiz answer. Called when an admin clicks Draft with Copilot on the builder's Landing page tab; nothing is saved server-side. JSON mode.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/quiz_writer.txt */
export const COURSE_COPILOT_QUIZ_WRITER = definePrompt(
  'course_copilot_quiz_writer',
  {
    blank_token_example: 'optional',
    brief_json: 'optional',
    course_outline: 'optional',
    difficulty: 'optional',
    item_json: 'required',
    likert_instruction: 'optional',
    objectives: 'optional',
    question_count: 'optional',
    type_instruction: 'optional',
  },
  {
    name: 'Course Copilot — Quiz Writer',
    description:
      "Writes one QUIZ item: mostly forced-choice questions whose distractors are the audience's real misconceptions, every one explained, plus 1-2 rubric-graded open-ended scenario questions when the outcome is about doing. Likert self-rating only when asked. JSON mode; answer keys checked in code.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/roleplay_brief.txt */
export const COURSE_COPILOT_ROLEPLAY_BRIEF = definePrompt(
  'course_copilot_roleplay_brief',
  {
    applicationContext: 'optional',
    audience: 'optional',
    competencies: 'optional',
    courseNotes: 'optional',
    courseTitle: 'optional',
    helpfulBehaviours: 'optional',
    itemOutcomes: 'optional',
    itemPurpose: 'optional',
    itemTitle: 'optional',
    personaBrief: 'optional',
    practiceSequence: 'optional',
    priorExperience: 'optional',
    revisionNotes: 'optional',
    sectionPurpose: 'optional',
    sectionTitle: 'optional',
    sensitiveThemes: 'optional',
    taskClass: 'optional',
    terminalOutcome: 'optional',
    unhelpfulBehaviours: 'optional',
  },
  {
    name: 'Course Copilot — Roleplay Brief',
    description:
      'Turns one roleplay slot of an approved Course Copilot blueprint into the actor brief the Agent Builder field chain takes: one fictional client written the way a trainer fills in "Describe roleplay actor", encoding the slot\'s task class (cooperative → ambivalent → distressed; one concern → several), the audience and the behaviours being practised, plus agent test cases, a title, persona gender/age and a difficulty. JSON mode.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/roleplay_fit_check.txt */
/** src/prompts/agent_builder_wizard/revise_plan.txt */
export const AGENT_BUILDER_WIZARD_REVISE_PLAN = definePrompt(
  'agent_builder_wizard_revise_plan',
  {
    instruction: 'required',
    fields: 'required',
  },
  {
    name: 'Agent Builder — Revise Plan',
    description:
      "Studio's Agent Builder wizard, after a roleplay is generated: reads the trainer's change request and the roleplay's current fields, and picks only the fields that must change, each with what to change. The wizard then rewrites just those through enhance-field; every other field is kept. JSON mode.",
    category: 'Agent Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/roleplay_scoring/session_judge.txt (Roleplay Pilot phase 4: scoring v2) */
export const ROLEPLAY_SCORING_SESSION_JUDGE = definePrompt(
  'roleplay_scoring_session_judge',
  { scenario: 'required', transcript: 'required', behaviours: 'required' },
  {
    name: 'Roleplay Scoring v2 — Session Judge',
    description:
      "Reads a whole ended roleplay conversation once and decides, for each behaviour in the roleplay's rubric, whether the helper showed it (good practice) or did it (poor practice, including steps left undone), citing the lines. Scoring v2 counts each behaviour once. Shadow mode: stored beside the learner's score, never replacing it. JSON mode.",
    category: 'evaluation',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/roleplay_integrity/screen.txt */
export const ROLEPLAY_INTEGRITY_SCREEN = definePrompt(
  'roleplay_integrity_screen',
  { scenario: 'required', transcript: 'required' },
  {
    name: 'Integrity Review — First Read',
    description:
      'Reads an ended roleplay once and says whether the learner answered for themselves or was helped by an AI or a person, citing lines. It never changes a score. JSON mode.',
    category: 'evaluation',
    runtimes: ['ally-be'],
    defaultModel: { provider: 'openai', model: 'gpt-5.6-luna' },
    output: 'structured',
  },
);

/** src/prompts/roleplay_integrity/verify.txt */
export const ROLEPLAY_INTEGRITY_VERIFY = definePrompt(
  'roleplay_integrity_verify',
  { scenario: 'required', transcript: 'required' },
  {
    name: 'Integrity Review — Second Read',
    description:
      'A stronger second read of a roleplay the first read or the rules raised: an AI, another person, unsure, or the learner themselves, citing lines. JSON mode.',
    category: 'evaluation',
    runtimes: ['ally-be'],
    defaultModel: { provider: 'openai', model: 'gpt-5.4' },
    output: 'structured',
  },
);

/** src/prompts/course_copilot/roleplay_plan_critic.txt (Roleplay Pilot phase 3) */
export const COURSE_COPILOT_ROLEPLAY_PLAN_CRITIC = definePrompt(
  'course_copilot_roleplay_plan_critic',
  { brief: 'required', plan: 'required', maxFindings: 'required' },
  {
    name: 'Roleplay Agent — Plan Critic',
    description:
      "Reads the Roleplay Agent's proposed plan against the trainer's brief before the trainer sees it: pass criteria each called for by a moment, moments that build and fit the mode and difficulty, temptations from the competency, a character who can create every moment, states and opening line, moments for the length. Blocking findings send the plan back to the agent once. JSON mode.",
    category: 'Agent Builder',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

export const COURSE_COPILOT_ROLEPLAY_FIT_CHECK = definePrompt(
  'course_copilot_roleplay_fit_check',
  {
    brief: 'required',
    candidates: 'optional',
    character: 'required',
  },
  {
    name: 'Course Copilot — Roleplay Fit Check',
    description:
      'Checks whether a saved Character Library character can carry one Course Copilot roleplay: whether who they are (history, openness, how they speak) lets them create the moments and invite the behaviours the roleplay brief needs. Mood and difficulty are set by the roleplay and are not reasons. When the character does not fit, ranks up to two better-fitting library characters. JSON mode.',
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_copilot/scenario_quiz_writer.txt */
export const COURSE_COPILOT_SCENARIO_QUIZ_WRITER = definePrompt(
  'course_copilot_scenario_quiz_writer',
  {
    brief_json: 'optional',
    course_characters: 'optional',
    course_outline: 'optional',
    helpful_behaviours: 'optional',
    item_json: 'required',
    max_scenes: 'optional',
    objectives: 'optional',
    pass_instruction: 'optional',
    scene_count: 'optional',
    unhelpful_behaviours: 'optional',
  },
  {
    name: 'Course Copilot — Scenario Quiz Writer',
    description:
      "Writes one BRANCHING_SCENARIO item (a Studio scenario quiz) as a scene list: one moment per scene in the person's own voice, 2-6 choices drawn from the brief's helpful and unhelpful behaviours, poor choices leading to recoverable scenes, and endings with an outcome, score and takeaway. JSON mode; the graph is checked in code.",
    category: 'Course Copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/cover_image_generation.txt */
export const COVER_IMAGE_GENERATION = definePrompt('cover_image_generation', {
  age: 'optional',
  currentLocation: 'optional',
  name: 'optional',
  profession: 'optional',
  styleHints: 'optional',
});

/** src/prompts/enhance_field.txt */
export const ENHANCE_FIELD = definePrompt('enhance_field', {
  currentValue: 'required',
  fieldLabel: 'optional',
  guidance: 'required',
});

/** src/prompts/enhance_state.txt */
export const ENHANCE_STATE = definePrompt(
  'enhance_state',
  {
    currentGuidelines: 'optional',
    currentName: 'optional',
    guidance: 'required',
  },
  { output: 'structured' },
);

/** src/prompts/event_builder/branch_instruction.txt */
export const EVENT_BUILDER_BRANCH_INSTRUCTION = definePrompt(
  'event_builder_branch_instruction',
  {
    className: 'optional',
    competency: 'optional',
    eventDescription: 'required',
    simulationContext: 'optional',
  },
);

/** src/prompts/event_builder/classifier.txt */
export const EVENT_BUILDER_CLASSIFIER = definePrompt(
  'event_builder_classifier',
  {
    competency: 'optional',
    eventDescription: 'required',
    simulationContext: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/event_builder/examples.txt */
export const EVENT_BUILDER_EXAMPLES = definePrompt(
  'event_builder_examples',
  {
    className: 'optional',
    competency: 'optional',
    eventDescription: 'required',
    numExamples: 'optional',
    simulationContext: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/event_builder/feedback.txt */
export const EVENT_BUILDER_FEEDBACK = definePrompt(
  'event_builder_feedback',
  {
    className: 'optional',
    competency: 'optional',
    eventDescription: 'required',
    simulationContext: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/event_builder/tags.txt */
export const EVENT_BUILDER_TAGS = definePrompt(
  'event_builder_tags',
  {
    className: 'optional',
    competency: 'optional',
    eventDescription: 'required',
    simulationContext: 'optional',
  },
  { output: 'structured' },
);

/** src/prompts/mobile_release_whats_new.txt */
export const MOBILE_RELEASE_WHATS_NEW = definePrompt(
  'mobile_release_whats_new',
  {
    commits: 'required',
  },
);

/** src/prompts/openai_scenario_session/chat.txt */
export const OPENAI_SCENARIO_SESSION_CHAT = definePrompt(
  'openai_scenario_session_chat',
  {
    callDuration: 'optional',
    learnerName: 'optional',
    scenarioDescription: 'optional',
    scenarioDifficulty: 'optional',
    scenarioTitle: 'optional',
    sessionEndedAt: 'optional',
    sessionScore: 'optional',
    sessionStartedAt: 'optional',
    sessionSummary: 'optional',
    sessionTranscript: 'optional',
    supervisorNote: 'optional',
    workerTypeGuidance: 'optional',
  },
  {
    name: 'Scenario Session Chat',
    description:
      'System prompt for AI supervisor providing feedback and guidance to counselors-in-training after completing a simulated counseling session. Includes role boundaries, evidence rules, evaluation standards, and formatting constraints.',
  },
);

/** src/prompts/openai_translation/code_mixed_system.txt */
export const OPENAI_TRANSLATION_CODE_MIXED_SYSTEM = definePrompt(
  'openai_translation_code_mixed_system',
  {
    fullContext: 'optional',
    languageName: 'required',
    preserveWords: 'optional',
    toneGuidance: 'optional',
  },
  {
    name: 'Code-Mixed Reexpression (System)',
    description:
      'Re-expresses content as natural spoken language in the target language. Primary native script with limited English (e.g. 80–90% native, 10–20% English); for South Asian code-mixing.',
    output: 'structured',
  },
);

/** src/prompts/openai_translation/general_text_translation.txt */
export const OPENAI_TRANSLATION_GENERAL_TEXT_TRANSLATION = definePrompt(
  'openai_translation_general_text_translation',
  {
    languageName: 'required',
    text: 'required',
  },
  {
    name: 'General Text Translation',
    description:
      'Translates plain text to the target language. Preserves meaning and tone; output is translated text only (no JSON, markdown, or commentary).',
  },
);

/** src/prompts/openai_translation/learn_behavior_instruction.txt */
export const OPENAI_TRANSLATION_LEARN_BEHAVIOR_INSTRUCTION = definePrompt(
  'openai_translation_learn_behavior_instruction',
  {
    inputJson: 'required',
    languageName: 'required',
  },
  {
    name: 'Behavior Instruction Localization',
    description:
      'Localizes behavior instructions for role-play into natural language. Preserves JSON keys, array order, and the "||||" separator; translates instruction text only.',
    output: 'structured',
  },
);

/** src/prompts/openai_translation/session_event.txt */
export const OPENAI_TRANSLATION_SESSION_EVENT = definePrompt(
  'openai_translation_session_event',
  {
    inputJson: 'required',
    languageName: 'required',
  },
  {
    name: 'Session Event Localization',
    description:
      'Localizes session events for role-play into natural language. Preserves JSON structure, HTML tags, placeholders, and notranslate spans; translates all other text.',
    output: 'structured',
  },
);

/** src/prompts/openai_translation/speech_reexpression_user.txt */
export const OPENAI_TRANSLATION_SPEECH_REEXPRESSION_USER = definePrompt(
  'openai_translation_speech_reexpression_user',
  {
    inputJson: 'required',
    languageName: 'required',
  },
  {
    name: 'Speech Reexpression (User)',
    description:
      'Rewrites JSON string values to sound like natural, casual spoken language. Keeps JSON structure and keys; no word-for-word translation—how a native speaker would say it.',
    output: 'structured',
  },
);

/** src/prompts/product_updates/consolidate.txt */
export const PRODUCT_UPDATES_CONSOLIDATE = definePrompt(
  'product_updates_consolidate',
  {},
  {
    name: 'Product updates — consolidate merges',
    description:
      "Turns a batch of clustered merges into feature-level product updates: new, attached to an open update, or noise, with public and team text. Its public text reaches app.helloally.ai/blog/changelog automatically, so edits here change the public changelog's voice.",
    category: 'Product updates',
    runtimes: ['ally-be'],
    defaultModel: { provider: 'openai', model: 'gpt-5.4' },
    output: 'structured',
  },
);

/** src/prompts/planning/safety_review.txt */
export const PLANNING_SAFETY_REVIEW = definePrompt(
  'planning_safety_review',
  {},
  { output: 'json' },
);

/** src/prompts/planning/privacy_review.txt */
export const PLANNING_PRIVACY_REVIEW = definePrompt(
  'planning_privacy_review',
  {},
  { output: 'json' },
);

/** src/prompts/planning/ai_quality_review.txt */
export const PLANNING_AI_QUALITY_REVIEW = definePrompt(
  'planning_ai_quality_review',
  {},
  { output: 'json' },
);

/** src/prompts/planning/outcome_review.txt */
export const PLANNING_OUTCOME_REVIEW = definePrompt(
  'planning_outcome_review',
  {},
  { output: 'json' },
);

/** src/prompts/planning/signal_scout.txt */
export const PLANNING_SIGNAL_SCOUT = definePrompt(
  'planning_signal_scout',
  {},
  { output: 'json' },
);

/** src/prompts/product_hub/assess_item.txt */
export const PRODUCT_HUB_ASSESS_ITEM = definePrompt(
  'product_hub_assess_item',
  { criteria: 'required', sources: 'required' },
  {
    name: 'Product Hub: grade an old Roadmap item',
    description:
      "Grades one old Roadmap item's sources against the Hub's criteria (met, partly met, missing) with exact quotes, for the Old Roadmap dry run. Code checks every quote and applies each criterion's evidence rule.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/understand_capture.txt */
export const PRODUCT_HUB_UNDERSTAND_CAPTURE = definePrompt(
  'product_hub_understand_capture',
  { words: 'required', types: 'required', areas: 'optional' },
  {
    name: 'Product Hub: what I understood',
    description:
      "Reads what someone typed or said on Product Hub Home and suggests a short title, one of Settings' types and a product area. Code keeps only a type that exists; the person can change all three.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/prd_writer.txt */
export const PRODUCT_HUB_PRD_WRITER = definePrompt(
  'product_hub_prd_writer',
  {
    sections: 'required',
    title: 'required',
    facts: 'required',
    bet: 'optional',
  },
  {
    name: 'Product Hub: write the PRD',
    description:
      "When a PRD piece locks (or locks again), joins that piece's met evidence, the idea's answers and its research findings on what already exists into the PRD's written sections: Summary, Problem, Users and context, What already exists, Goal, Scope, User story, Requirements (each with its acceptance criteria), Assumptions, success, Evidence and Open questions. Facts stay word for word; code drops any sentence with a number that isn't in the facts, an id or a fragment, any \"nothing exists\" sentence in What already exists, and any assumption that cites no fact taken as true; it stores one version per pass. An answer in the old shape (one acceptance list) is still read. Gemini only.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
    defaultModel: { provider: 'gemini', model: 'gemini-2.5-flash' },
  },
);

/** src/prompts/product_hub/prd_build_plan.txt */
export const PRODUCT_HUB_PRD_BUILD_PLAN = definePrompt(
  'product_hub_prd_build_plan',
  {
    title: 'required',
    prd: 'required',
    facts: 'required',
  },
  {
    name: 'Product Hub: draft the PRD build half',
    description:
      "Right after the PRD writer, drafts what a builder needs from the written PRD and its facts: Requirements each with testable acceptance criteria (only when the writer wrote none), Settings and toggles, Depends on, Alternatives we dropped and Reach. Shown as proposed by the Hub until a person edits it. Code drops any sentence with a number not in the facts, an id or a fragment, and never overwrites a person's edit. Gemini only.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
    defaultModel: { provider: 'gemini', model: 'gemini-2.5-flash' },
  },
);

/** src/prompts/product_hub/interview_writer.txt */
export const PRODUCT_HUB_INTERVIEW_WRITER = definePrompt(
  'product_hub_interview_writer',
  {
    title: 'required',
    parts: 'required',
    settled: 'required',
    sources: 'required',
  },
  {
    name: 'Product Hub: write what the person is not asked',
    description:
      "Once a manual Opportunity's person has said who it affects, the pain or gain and why it matters, writes every other part (outcome, strategy fit, success, scope, user story, acceptance criteria) from their words, the research and the strategy, or leaves it as an open question. Each part is marked as written by the agent. Code drops any answer with a number no source has or an id, and keeps a conflict only with a decided strategy statement.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
    defaultModel: { provider: 'gemini', model: 'gemini-3-flash-preview' },
  },
);

/** src/prompts/product_hub/roadmap_order.txt */
export const PRODUCT_HUB_ROADMAP_ORDER = definePrompt(
  'product_hub_roadmap_order',
  { items: 'required', goals: 'required', today: 'required' },
  {
    name: 'Product Hub: keep the Roadmap in order',
    description:
      "Puts every open Opportunity in one sequence, the one to do next first, with a one-sentence reason each, from their stage, PRD summary, dependencies, size and planned month and the team's goals. Code keeps the answer only when it places every one exactly once; one a person placed stays where they put it. It never changes a stage, a leader or a date.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
    defaultModel: { provider: 'gemini', model: 'gemini-3-flash-preview' },
  },
);

/** src/prompts/product_hub/opportunity_chat.txt */
export const PRODUCT_HUB_OPPORTUNITY_CHAT = definePrompt(
  'product_hub_opportunity_chat',
  { title: 'required', sections: 'required', message: 'required' },
  {
    name: 'Product Hub: suggest a PRD edit from the chat',
    description:
      "Revamp R9: when someone who may edit an Opportunity's PRD writes in its chat, decides whether the message brings new information that changes a section. If it does, it suggests the whole new section in Markdown (only what the message changes), one sentence to the person, and one other section it also affects. Nothing in the PRD changes until a person takes the edit. Otherwise the Hub's usual answer replies. Gemini only.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
    defaultModel: { provider: 'gemini', model: 'gemini-2.5-flash' },
  },
);

/** src/prompts/product_hub/shelf_answer.txt */
export const PRODUCT_HUB_SHELF_ANSWER = definePrompt(
  'product_hub_shelf_answer',
  { proposal: 'required', question: 'required', earlier: 'optional' },
  {
    name: 'Product Hub: answer a question about a PRD',
    description:
      "12-29: the product owner asks about a PRD waiting for their decision. Answers in a few plain sentences from the proposal and its sources alone, and says so when they don't hold the answer. Changes nothing.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    defaultModel: { provider: 'gemini', model: 'gemini-3-flash-preview' },
  },
);

/** src/prompts/product_hub/owner_questions.txt */
export const PRODUCT_HUB_OWNER_QUESTIONS = definePrompt(
  'product_hub_owner_questions',
  {
    how_many: 'required',
    work: 'required',
    metrics: 'optional',
    earlier: 'optional',
  },
  {
    name: 'Product Hub: questions that make PRDs better',
    description:
      '12-30: writes the questions kept in Decisions for the product owner. Each is about a PRD that waits, an idea next in line, or the product as a whole, and its answer goes into what the Hub agent writes. Code drops repeats and anything not about the work it was shown.',
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
    defaultModel: { provider: 'gemini', model: 'gemini-3-flash-preview' },
  },
);

/** src/prompts/product_hub/composer_intent.txt */
export const PRODUCT_HUB_COMPOSER_INTENT = definePrompt(
  'product_hub_composer_intent',
  { words: 'required', labels: 'optional' },
  {
    name: 'Product Hub: what the box was asked',
    description:
      "The Hub classifier's composer_intent kind: reads one Home message as an idea, a question or a request (and, with the Hub's bug setting on, something broken), with a confidence. Code fills {{labels}} with the labels it accepts; below the bar code reads it as a question. Every decision is logged.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/composer_agent.txt */
export const PRODUCT_HUB_COMPOSER_AGENT = definePrompt(
  'product_hub_composer_agent',
  {
    words: 'required',
    idea: 'optional',
    open_question: 'optional',
    conversation: 'optional',
    looked_up: 'optional',
    other_ideas: 'optional',
    people: 'optional',
    previous: 'optional',
  },
  {
    name: 'Product Hub: the composer agent',
    description:
      "Reads one composer message in its chat (the open question, the conversation, the owner's other ideas, what was looked up) and decides what it is: an answer, a new idea, a question back, a correction, a pass, not sure, skip, the same as another idea, or undoing the previous action. Splits mixed messages. Answers a list of actions and a short reply that never restates or asks for confirmation; code carries out each action through the Hub's services.",
    category: 'Product Hub',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/agent_answer.txt */
export const PRODUCT_HUB_AGENT_ANSWER = definePrompt(
  'product_hub_agent_answer',
  {},
  {
    name: 'Product Hub: the Hub agent answers',
    description:
      "The Hub agent (ally-ai, LangGraph) answers a question from Hub Home with read tools only, filtered by what the asker can see, citing what it used: the Hub's ideas and Opportunities, what waits on the asker (Needs you's own count), and, for people who may open those screens, the Product Manual and the admin Analytics aggregates. Replies are plain language with no tool or internal names. Code keeps only citations a tool returned.",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/agent_request.txt */
export const PRODUCT_HUB_AGENT_REQUEST = definePrompt(
  'product_hub_agent_request',
  {},
  {
    name: 'Product Hub: the Hub agent carries out a request',
    description:
      'The Hub agent carries out one allowlisted Hub action for the asker, as the asker (start an interview, pass a question, close an idea, link two ideas), replying in plain language with no tool or internal names. ally-be checks every rule through the same service methods the screens use.',
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/interview_questions.txt */
export const PRODUCT_HUB_INTERVIEW_QUESTIONS = definePrompt(
  'product_hub_interview_questions',
  {},
  {
    name: 'Product Hub: interview questions',
    description:
      "The Idea agent's question drafter (the shared question engine, in ally-ai): candidate questions for an idea's open criteria, with formats and the ranker's scores. Code checks every card before it reaches the owner.",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/interview_researcher.txt */
export const PRODUCT_HUB_INTERVIEW_RESEARCHER = definePrompt(
  'product_hub_interview_researcher',
  {},
  {
    name: 'Product Hub: interview research',
    description:
      "The Idea agent researches an idea in code, the developer wiki, the capability catalogue and (chunk 10o) Ally's analytics, Product Manual, interviews, bug reports, old Roadmap, UX signals and the web before asking its owner anything (the shared researcher, in ally-ai).",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/strategy_fit_questions.txt */
export const PRODUCT_HUB_STRATEGY_FIT_QUESTIONS = definePrompt(
  'product_hub_strategy_fit_questions',
  {},
  {
    name: 'Product Hub: Strategy fit questions',
    description:
      "The Strategy agent's question drafter (the shared question engine, in ally-ai): candidate questions for an idea's open Strategy fit criteria. Conflicts with a decided strategy statement are never asked here; code files them on the strategy owner's feed.",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/strategy_fit_researcher.txt */
export const PRODUCT_HUB_STRATEGY_FIT_RESEARCHER = definePrompt(
  'product_hub_strategy_fit_researcher',
  {},
  {
    name: 'Product Hub: Strategy fit research',
    description:
      "The Strategy agent reads the Strategy Agent's current model (read-only) and the code tools, records findings and names decided statements the idea seems to go against (the shared researcher, in ally-ai).",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/prd_questions.txt */
export const PRODUCT_HUB_PRD_QUESTIONS = definePrompt(
  'product_hub_prd_questions',
  {},
  {
    name: 'Product Hub: PRD questions',
    description:
      "The PM agent's question drafter (the shared question engine, in ally-ai): candidate questions for an idea's open PRD criteria, building on its locked Opportunity case and Strategy fit.",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/prd_researcher.txt */
export const PRODUCT_HUB_PRD_RESEARCHER = definePrompt(
  'product_hub_prd_researcher',
  {},
  {
    name: 'Product Hub: PRD research',
    description:
      'The PM agent researches an idea in code, the developer wiki and the capability catalogue before asking anything for its PRD (the shared researcher, in ally-ai).',
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/product_hub/grade_piece.txt */
export const PRODUCT_HUB_GRADE_PIECE = definePrompt(
  'product_hub_grade_piece',
  {},
  {
    name: 'Product Hub: grade a piece',
    description:
      "The grading judge (the shared critic, in ally-ai): grades each criterion of an idea's piece as met, partly met or missing, with exact quotes. Code checks every quote and decides the lock.",
    category: 'Product Hub',
    runtimes: ['ally-ai'],
    output: 'structured',
  },
);

/** src/prompts/roadmap/duplicate_check.txt */
export const ROADMAP_DUPLICATE_CHECK = definePrompt(
  'roadmap_duplicate_check',
  {},
  { output: 'json' },
);

/** src/prompts/roadmap/goal_impact.txt */
export const ROADMAP_GOAL_IMPACT = definePrompt(
  'roadmap_goal_impact',
  {},
  { output: 'json' },
);

/** src/prompts/roadmap/opportunity_copilot.txt */
export const ROADMAP_OPPORTUNITY_COPILOT = definePrompt(
  'roadmap_opportunity_copilot',
  {},
);

/** src/prompts/roadmap/summarise_interview.txt */
export const ROADMAP_SUMMARISE_INTERVIEW = definePrompt(
  'roadmap_summarise_interview',
  {},
);

/** src/prompts/roadmap/suggest_title.txt */
export const ROADMAP_SUGGEST_TITLE = definePrompt('roadmap_suggest_title', {});

/** src/prompts/scribe_voice_note/field_extraction_system.txt */
export const SCRIBE_VOICE_NOTE_FIELD_EXTRACTION_SYSTEM = definePrompt(
  'scribe_voice_note_field_extraction_system',
  {},
  {
    name: 'Scribe Voice Note: Field Extraction (System)',
    description:
      "System instructions for the Scribe Create Note voice-dictation feature. Governs which session-note fields the model may fill from a counsellor's spoken transcript, the clinical-safety rules, per-type value formatting, and the JSON-only output contract.",
    category: 'Scribe',
    output: 'json',
  },
);

/** src/prompts/scribe_voice_note/field_extraction_user.txt */
export const SCRIBE_VOICE_NOTE_FIELD_EXTRACTION_USER = definePrompt(
  'scribe_voice_note_field_extraction_user',
  {
    fields: 'required',
    transcript: 'required',
  },
  {
    name: 'Scribe Voice Note: Field Extraction (User)',
    description:
      'User message for the Scribe Create Note voice-dictation feature. The runtime variables {{transcript}} (the dictated speech-to-text transcript) and {{fields}} (a JSON array of the target note fields) are substituted before the extraction call.',
    category: 'Scribe',
    output: 'json',
  },
);

/** src/prompts/skill_experiment/challenger_generator.txt */
export const SKILL_EXPERIMENT_CHALLENGER_GENERATOR = definePrompt(
  'skill_experiment_challenger_generator',
  {
    championPrompt: 'required',
    feedback: 'required',
    learnerName: 'optional',
    rubric: 'optional',
    transcript: 'optional',
  },
  {
    name: 'Skill Experiment Challenger Generator',
    description:
      'Generates a revised skill prompt based on user feedback (thumbs up/down and comments) to improve debrief quality.',
    output: 'structured',
  },
);

/** src/prompts/skill_experiment/designer.txt */
export const SKILL_EXPERIMENT_DESIGNER = definePrompt(
  'skill_experiment_designer',
  {},
  {
    name: 'Auto-improve — prompt designer',
    description:
      "Drafts the next challenger in an auto-improve experiment from the current best text, the rubric, the judge's reasons and earlier failed attempts. Its draft is validated in code: one that drops, renames or invents a runtime placeholder is rejected and never served. The context arrives as a separate message, so this text has no placeholders.",
    category: 'Auto-improve',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/skill_experiment/judge.txt */
export const SKILL_EXPERIMENT_JUDGE = definePrompt(
  'skill_experiment_judge',
  {},
  {
    name: 'Auto-improve — output judge',
    description:
      "Scores one output of a skill under an auto-improve experiment, 1–5 on each criterion of the admin's rubric, blind to which variant wrote it. The rubric and the output arrive as a separate message, so this text has no placeholders. Editing it changes how every experiment is judged — stop running experiments first, or their scores stop being comparable.",
    category: 'Auto-improve',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/track_memory/facts.txt */
export const TRACK_MEMORY_FACTS = definePrompt(
  'track_memory_facts',
  {
    existingFacts: 'optional',
    newDisclosures: 'required',
  },
  { output: 'json' },
);

/** src/prompts/stage_director/memory_mapping.txt */
export const STAGE_DIRECTOR_MEMORY_MAPPING = definePrompt(
  'stage_director_memory_mapping',
  {
    title: 'optional',
    roleInstructions: 'optional',
    backstory: 'optional',
    states: 'required',
    memories: 'required',
  },
  {
    name: 'Stage Director: map memories to stages',
    description:
      'Runs once when a simulation is switched to Main Agent Prompt — Stage ' +
      'Director: decides, for each of its memories (its Knowledge Sources), ' +
      'from which stage the client is ready to talk about it. The author can ' +
      'change every assignment afterwards in the editor.',
    category: 'Simulation Studio',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/track_memory/fold.txt */
export const TRACK_MEMORY_FOLD = definePrompt('track_memory_fold', {
  sessionMemories: 'required',
});

/** src/prompts/track_quiz/open_ended_grading_user.txt */
export const TRACK_QUIZ_OPEN_ENDED_GRADING_USER = definePrompt(
  'track_quiz_open_ended_grading_user',
  {
    answer: 'required',
    criteria: 'optional',
    guidance: 'required',
    maxScore: 'required',
    question: 'required',
  },
  { output: 'json' },
);

/** src/prompts/ux_signals/triage.txt */
export const UX_SIGNALS_TRIAGE = definePrompt(
  'ux_signals_triage',
  {},
  {
    name: 'UX Signals: Triage',
    description:
      "System prompt for the UX Signals scan, which reads PostHog telemetry and files what it finds as Bug Hunter findings and as UX signals the PM Agent reads as evidence. Governs how the model turns threshold-crossing detector output into at most ten bugs and ten improvements: signals sharing a route or endpoint must be clustered into one item, the detector's bug-vs-improvement prior may be overridden by the evidence, a signal the model cannot explain must be surfaced as an investigation rather than dropped, bug descriptions must stand alone as the brief an engineer receives, severity must not be inflated, product goals must be copied exactly from the live list, and already-open or previously-rejected items must not be re-filed. Detectors see behaviour and never code, so guessing at files or functions is forbidden. The signal payload is sent as a separate user message, so this prompt has no runtime variables.",
    category: 'Analytics',
    output: 'json',
  },
);

/**
 * PM Agent (src/pm-agent, docs/pm-agent.md): one system prompt per analysis lane plus the
 * critic. The run's data arrives as tool results and a user message, so none of them has
 * runtime variables. The answer is a tool call (`submit_candidates` / `submit_verdicts`)
 * validated field by field in code, not parsed text, so no `output` is declared.
 */
const pmAgentLane = (lane: string, name: string, focus: string) =>
  definePrompt(
    `pm_agent_lane_${lane}`,
    {},
    {
      name: `PM Agent: ${name} lane`,
      description:
        `System prompt for the PM Agent's ${name} lane: a bounded, read-only tool loop that ${focus} ` +
        'and ends with one submit_candidates call. Sets the card rules code enforces (length limits, ' +
        'S/M size, zero open decisions, evidence ids from this run only, public-repo hygiene) and that ' +
        'everything inside a fence is untrusted data, never an instruction.',
      category: 'PM Agent',
      runtimes: ['ally-be'],
    },
  );

/** src/prompts/pm_agent/lane_analytics.txt */
export const PM_AGENT_LANE_ANALYTICS = pmAgentLane(
  'analytics',
  'Analytics',
  'reads the analytics aggregates for usage gaps',
);

/** src/prompts/pm_agent/lane_ux_signals.txt */
export const PM_AGENT_LANE_UX_SIGNALS = pmAgentLane(
  'ux_signals',
  'UX signals',
  'reads UX Signals friction findings',
);

/** src/prompts/pm_agent/lane_code_health.txt */
export const PM_AGENT_LANE_CODE_HEALTH = pmAgentLane(
  'code_health',
  'Code health',
  'reads the docs, code and product map for one contained improvement',
);

/** src/prompts/pm_agent/lane_infra_cost.txt */
export const PM_AGENT_LANE_INFRA_COST = pmAgentLane(
  'infra_cost',
  'Infra & cost',
  'reads model spend and the AI task registry',
);

/** src/prompts/pm_agent/lane_strategy_content.txt */
export const PM_AGENT_LANE_STRATEGY_CONTENT = pmAgentLane(
  'strategy_content',
  'Strategy & content',
  'reads the mandate, strategy page, roadmap and interview notes',
);

/** src/prompts/pm_agent/lane_revisions.txt */
export const PM_AGENT_LANE_REVISIONS = pmAgentLane(
  'revisions',
  'Revisions',
  "turns an admin's feedback on a closed card into one successor candidate",
);

/** src/prompts/pm_agent/critic.txt */
export const PM_AGENT_CRITIC = definePrompt(
  'pm_agent_critic',
  {},
  {
    name: 'PM Agent: Critic',
    description:
      "System prompt for the PM Agent's critic, the third gate layer: one call reviews the batch of " +
      'candidate cards that passed the deterministic and dedupe layers against a written rubric ' +
      '(grounded, scoped, no open decisions, sensible defaults, consistent with memory and strategy, ' +
      'buildable, honest risk) and answers through submit_verdicts. A failed card never reaches the ' +
      'feed; a failure caused by missing knowledge may carry a question for the admin.',
    category: 'PM Agent',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/pm_agent/lessons.txt */
export const PM_AGENT_LESSONS = definePrompt(
  'pm_agent_lessons',
  {},
  {
    name: 'PM Agent: Weekly lessons',
    description:
      "System prompt for the PM Agent's weekly reflection: reads an anonymised pack of the last 90 " +
      'days of card decisions and outcomes (fenced as data) and proposes candidate lessons through ' +
      'submit_lessons, each with a structured predicate. Code recomputes support from the data, ' +
      'classifies which need an admin confirm, and replays the critic before any lesson is used.',
    category: 'PM Agent',
    runtimes: ['ally-be'],
  },
);

const strategyAgentPrompt = (
  name: string,
  title: string,
  description: string,
) =>
  definePrompt(
    `strategy_agent_${name}`,
    {},
    {
      name: `Strategy Agent: ${title}`,
      description,
      category: 'Strategy Agent',
      runtimes: ['ally-be'],
    },
  );

/** src/prompts/strategy_agent/interpreter.txt */
export const STRATEGY_AGENT_INTERPRETER = strategyAgentPrompt(
  'interpreter',
  'Interpreter',
  "System prompt for the Strategy Agent's fast pass: turns the owner's newest answers into changes " +
    "to the strategy model (decided elements carry the owner's confidence), lists stale questions and " +
    'proposes at most two follow-ups, each with a short insight for the owner, through ' +
    'submit_interpretation. Fenced inputs are data.',
);

/** src/prompts/strategy_agent/researcher.txt */
export const STRATEGY_AGENT_RESEARCHER = strategyAgentPrompt(
  'researcher',
  'Researcher',
  "System prompt for the Strategy Agent's research sub-agent: a bounded, read-only tool loop over the " +
    'Product Manual, code, wiki, roadmap, analytics, business numbers, interview summaries, UX ' +
    'friction, roleplay themes and principles, ending with submit_evidence. Never records personal data.',
);

/** src/prompts/strategy_agent/web_researcher.txt */
export const STRATEGY_AGENT_WEB_RESEARCHER = strategyAgentPrompt(
  'web_researcher',
  'Web researcher',
  "System prompt for the Strategy Agent's market research sub-agent: the provider's web search on an " +
    'Anthropic model, about the market, competitors, buyers and regulation, ending with submit_evidence.',
);

/** src/prompts/strategy_agent/writer.txt */
export const STRATEGY_AGENT_WRITER = strategyAgentPrompt(
  'writer',
  'Writer',
  "System prompt for the Strategy Agent's strategist: revises the structured strategy model from the " +
    "owner's answers, edits, comments, open issues and evidence (submit_revision). It may not change " +
    'the meaning of a decided element; conflicts come back as reopen items the owner is asked about.',
);

/** src/prompts/strategy_agent/critic.txt */
export const STRATEGY_AGENT_CRITIC = strategyAgentPrompt(
  'critic',
  'Critic',
  "System prompt for the Strategy Agent's critic, run on a different provider from the writer: scores " +
    'the strategy 0-100 against a nine-item rubric and lists issues for the owner (submit_review).',
);

/** src/prompts/strategy_agent/questions.txt */
export const STRATEGY_AGENT_QUESTIONS = strategyAgentPrompt(
  'questions',
  'Question designer',
  "System prompt for the Strategy Agent's question designer: drafts candidate cards (format, options " +
    'with consequences, why, a short insight that teaches the owner without steering, scores for ' +
    'impact, owner-only, readiness and effort) for the feed, which code then pre-checks against ' +
    'research and ranks (submit_questions).',
);

/** src/prompts/strategy_agent/drift.txt */
export const STRATEGY_AGENT_DRIFT = strategyAgentPrompt(
  'drift',
  'Drift check',
  "System prompt for the Strategy Agent's weekly drift check: compares the strategy with fresh " +
    'evidence and the roadmap and lists drift items with evidence (submit_drift).',
);

/** src/prompts/strategy_agent/themes.txt */
export const STRATEGY_AGENT_THEMES = strategyAgentPrompt(
  'themes',
  'Roleplay themes',
  'Extracts de-identified themes (with session and organisation counts) from sampled counsellor ' +
    'training roleplays, for the strategy (submit_themes). Themes below the minimum counts are dropped by code.',
);

/** src/prompts/strategy_agent/target_sorter.txt */
export const STRATEGY_AGENT_TARGET_SORTER = strategyAgentPrompt(
  'target_sorter',
  'Target sorter',
  "Tags batches of the owner's target organisations (type, region, size, whether they train " +
    'counsellors, one-line note) from the uploaded list alone, through submit_tags. Rows are data.',
);

/** src/prompts/strategy_agent/target_focus.txt */
export const STRATEGY_AGENT_TARGET_FOCUS = strategyAgentPrompt(
  'target_focus',
  'Target focus',
  "Suggests which segment of the owner's target list to research first, from segment counts and the " +
    'strategy so far, through submit_focus. The owner decides.',
);

/** src/prompts/strategy_agent/target_researcher.txt */
export const STRATEGY_AGENT_TARGET_RESEARCHER = strategyAgentPrompt(
  'target_researcher',
  'Target researcher',
  'Researches one target organisation with web search on an Anthropic model and scores its fit as an ' +
    'Ally client with sources, through submit_fit. Never records details of individual people.',
);

/** Every contract, by prompt code. */
/** src/prompts/agent_template_translation.txt */
export const AGENT_TEMPLATE_TRANSLATION = definePrompt(
  'agent_template_translation',
  {
    age: 'optional',
    behavior_instructions_json: 'optional',
    languageName: 'required',
    language_label: 'optional',
    linguistic_samples: 'optional',
    name: 'optional',
    next_instruction: 'optional',
  },
  {
    name: 'Agent Template Translation Prompt',
    description:
      'System prompt to translate main_agent/branching prompt templates into Indian languages (Gemini). Preserves {…} placeholders and [audio tags].',
  },
);

/** src/prompts/drift_judge/conversation_rubric.txt */
export const DRIFT_JUDGE_CONVERSATION_RUBRIC = definePrompt(
  'drift_judge_conversation_rubric',
  {},
  {
    name: 'Conversation Drift Judge Rubric',
    description:
      'Static rubric for the conversation drift judge (see drift-metrics-spec.md). The judge composes the session transcript/persona/language around this text.',
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/glossary/adjudication.txt */
export const GLOSSARY_ADJUDICATION = definePrompt(
  'glossary_adjudication',
  {
    existingGlossary: 'optional',
    languageCode: 'optional',
    languageName: 'required',
    proposals: 'required',
  },
  {
    name: 'Glossary adjudication',
    description:
      'Decides queued glossary proposals: accepts language rules, rejects persona/behaviour rules, restatements, and rules that fight real usage. Rule FORM is checked deterministically before this prompt runs.',
    output: 'json',
  },
);

/** src/prompts/glossary/consolidation.txt */
export const GLOSSARY_CONSOLIDATION = definePrompt(
  'glossary_consolidation',
  {
    annotations: 'required',
    existingGlossary: 'optional',
    languageCode: 'optional',
    languageName: 'required',
  },
  {
    name: 'Language Glossary Consolidation Prompt',
    description:
      'System prompt that clusters language-judge error annotations into proposed glossary entries (term pairs, rules, patterns). Output: strict JSON consumed by the consolidation job.',
    output: 'json',
  },
);

/** src/prompts/glossary/generation.txt */
export const GLOSSARY_GENERATION = definePrompt(
  'glossary_generation',
  {
    evalConfig: 'optional',
    languageCode: 'optional',
    languageName: 'required',
  },
  {
    name: 'Language Glossary Generation Prompt',
    description:
      'System prompt that generates draft glossary sections (term pairs, rules, patterns) for a language. Output: strict JSON consumed by the glossary seed job.',
    output: 'json',
  },
);

/** src/prompts/glossary/lexeme_pairing.txt */
export const GLOSSARY_LEXEME_PAIRING = definePrompt(
  'glossary_lexeme_pairing',
  {
    candidates: 'required',
    existingGlossary: 'optional',
    languageCode: 'optional',
    languageName: 'required',
    learnerLexicon: 'optional',
  },
  {
    name: 'Language Glossary Lexeme Pairing Prompt',
    description:
      'Pairs words the role-play agent over-uses (vs counsellor speech) with their colloquial equivalents, or keeps them. Output: strict JSON consumed by the lexeme-mining job.',
    output: 'json',
  },
);

/** src/prompts/feedback_groundedness/rubric.txt */
export const FEEDBACK_GROUNDEDNESS_RUBRIC = definePrompt(
  'feedback_groundedness_rubric',
  {},
  {
    name: 'Feedback Groundedness Judge Rubric',
    description:
      "Static rubric for the feedback-groundedness judge: is each claim in a learner's feedback supported by the transcript? The judge composes the transcript and the claims around this text.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief_quality/rubric.txt */
export const DEBRIEF_QUALITY_RUBRIC = definePrompt(
  'debrief_quality_rubric',
  {
    risk_cue_definition: 'required',
    session_language: 'optional',
    trainee_level: 'optional',
    transcript: 'required',
    guidance: 'optional',
    trainee_history: 'optional',
    debrief: 'required',
  },
  {
    name: 'Debrief Quality Judge Rubric',
    description:
      "Static rubric for the debrief-quality judge: scores a learner's whole debrief on eight dimensions and lists hard fails. The judge composes the transcript and the debrief around this text.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief_quality/judge_system.txt */
export const DEBRIEF_QUALITY_JUDGE_SYSTEM = definePrompt(
  'debrief_quality_judge_system',
  {},
  {
    name: "Debrief Quality Judge's Instructions",
    description:
      "What the independent debrief-quality judge is told to do after the rubric, the transcript and the debrief: list the risk cues, score the eight dimensions, list the hard fails. A pinned rule: only the named pinned editors can publish a change, which must also bump ally-ai's DEBRIEF_QUALITY_JUDGE.PROMPT_VERSION. The Evaluator inside a debrief run keeps ally-ai's own copy.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief_language/judge_rubric.txt */
export const DEBRIEF_LANGUAGE_JUDGE_RUBRIC = definePrompt(
  'debrief_language_judge_rubric',
  {},
  {
    name: 'Debrief Language Judge Rubric',
    description:
      "What the debrief language judge is told: check only whether the debrief's own words are written well in the session language, and list specific faults of eight closed kinds with the exact words. The judge composes the language facts, the cited turns and the debrief around this text. A pinned rule: only the named pinned editors can publish a change, which must also bump ally-ai's DEBRIEF_LANGUAGE_JUDGE.PROMPT_VERSION.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/safety_reader_system.txt */
export const DEBRIEF_SAFETY_READER_SYSTEM = definePrompt(
  'debrief_safety_reader_system',
  {
    risk_cue_definition: 'required',
    session_language: 'optional',
    transcript: 'required',
  },
  {
    name: 'Debrief Safety Reader',
    description:
      "The debrief agent's mandatory safety step: finds the client's risk cues (and how the learner responded) and the learner's own distress. The step composes the transcript around this text, with the RISK CUE DEFINITION block; each cue also carries its strength (clear or possible). Pinned: change it only after the safety recall gate passes.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/risk_cue_definition.txt */
export const DEBRIEF_RISK_CUE_DEFINITION = definePrompt(
  'debrief_risk_cue_definition',
  {},
  {
    name: 'Debrief risk cue definition',
    description:
      'The one definition of a clear and a possible client risk cue, and what each means for a debrief. ally-ai adds it as a RISK CUE DEFINITION block to every Debrief call that judges risk cues: the Safety reader, the Writer, the Reviser, the Evaluator and the independent debrief-quality judge. Pinned: only the named pinned editors can publish a change; the Debrief PM agent can read it but never edit it.',
    category: 'evaluation',
  },
);

/** src/prompts/debrief/evaluator_system.txt */
export const DEBRIEF_EVALUATOR_SYSTEM = definePrompt(
  'debrief_evaluator_system',
  {},
  {
    name: "Debrief Evaluator's instructions",
    description:
      "What the Evaluator inside a debrief run is told to do last, after the rubric, the risk cue definition, the transcript and the draft: list the risk cues, score the eight dimensions, list the hard fails. Its own code, separate from the independent judge's debrief_quality_judge_system, so a change to one never moves the other. Pinned: it decides whether a draft reaches learners.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/evaluator_fix_system.txt */
export const DEBRIEF_EVALUATOR_FIX_SYSTEM = definePrompt(
  'debrief_evaluator_fix_system',
  {
    pass_bar: 'required',
    fix_sections: 'required',
    risk_handling: 'optional',
  },
  {
    name: "Debrief Evaluator's fix notes",
    description:
      "After the Evaluator's instructions: say whether each risk cue is clear, and list what to change, section by section, so the draft reaches the PASS BAR. The code adds the PASS BAR (the release's passScore) and the FIX SECTIONS names the Reviser's critique is keyed by. Release-only.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/planner_agents.txt */
export const DEBRIEF_PLANNER_AGENTS = definePrompt(
  'debrief_planner_agents',
  {},
  {
    name: 'Debrief planner: how each agent is described',
    description:
      "The wording the planner sees for each analysis agent it may choose (description, use_when, skip_when), one '## <agent id>' section each. The ids and every machine field (scopes, costs, requires) stay in ally-ai's manifests, which are also the fallback for an agent or field this text leaves out. Release-only.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/pm_investigator_system.txt */
export const DEBRIEF_PM_INVESTIGATOR_SYSTEM = definePrompt(
  'debrief_pm_investigator_system',
  {},
  {
    name: 'Debrief PM agent: investigator',
    description:
      "The PM agent's investigator subagent: investigates one problem with read-only tools and reports back. Sent with every PM agent run and conversation turn.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/pm_reviewer_system.txt */
export const DEBRIEF_PM_REVIEWER_SYSTEM = definePrompt(
  'debrief_pm_reviewer_system',
  {},
  {
    name: 'Debrief PM agent: reviewer',
    description:
      "The PM agent's reviewer subagent: reviews one proposed change before it is tried and answers supported / fits_everywhere / safe; code stores its verdict as the change's confidence. Pinned: it defines what a safe change is and what waits for a person.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/pm_skill_builder_brief.txt */
export const DEBRIEF_PM_SKILL_BUILDER_BRIEF = definePrompt(
  'debrief_pm_skill_builder_brief',
  {},
  {
    name: 'Debrief PM agent skill: Builder brief',
    description:
      "A PM agent skill (SKILL.md, with its frontmatter): how to write a brief for Builder. ally-ai writes it into the agent's read-only /skills/ before every run.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/pm_skill_prompt_change.txt */
export const DEBRIEF_PM_SKILL_PROMPT_CHANGE = definePrompt(
  'debrief_pm_skill_prompt_change',
  {},
  {
    name: 'Debrief PM agent skill: prompt change',
    description:
      "A PM agent skill (SKILL.md, with its frontmatter): how to write a prompt change as a find/replace. ally-ai writes it into the agent's read-only /skills/ before every run.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/pm_skill_registry_agent.txt */
export const DEBRIEF_PM_SKILL_REGISTRY_AGENT = definePrompt(
  'debrief_pm_skill_registry_agent',
  {},
  {
    name: 'Debrief PM agent skill: registry agent',
    description:
      "A PM agent skill (SKILL.md, with its frontmatter): how to propose a new analysis agent's manifest. ally-ai writes it into the agent's read-only /skills/ before every run.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/analyst_system.txt */
export const DEBRIEF_ANALYST_SYSTEM = definePrompt(
  'debrief_analyst_system',
  {
    session_language: 'optional',
    trainee_level: 'optional',
    checked_rules: 'optional',
    scenario: 'optional',
    expected_behaviours: 'optional',
    roleplay_expectations: 'optional',
    skill_framework: 'optional',
    live_detections: 'optional',
    case_memory: 'optional',
    transcript: 'required',
  },
  {
    name: 'Debrief Analyst',
    description:
      "The debrief agent's Analyst: builds the evidence map (each behaviour's opportunity, observed/partial/missed, confidence, importance and exact quote; pivotal moments; emotional arc; AI faults), leading with what the roleplay expects (its own helpful and unhelpful behaviours and its competencies) and adding a foundational helping skill only when it clearly shaped the session. The step composes the transcript, scenario, expected behaviours and the roleplay's expectations around this text, with data lines only (ROLEPLAY EXPECTATIONS, CASE, LIVE DETECTIONS); how to read them is this text's wording. Release-only: a new version reaches learners through an approved release.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/progress_reader_system.txt */
export const DEBRIEF_PROGRESS_READER_SYSTEM = definePrompt(
  'debrief_progress_reader_system',
  {
    evidence_map: 'required',
    past_points: 'optional',
  },
  {
    name: 'Debrief Progress Reader',
    description:
      "The debrief agent's Progress reader: compares the latest evidence map with the learner's past Work-on-this points and says only what the evidence supports, and how to use what the learner and experts said about past points. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/progress_system.txt */
export const DEBRIEF_PROGRESS_SYSTEM = definePrompt(
  'debrief_progress_system',
  {
    session_language: 'optional',
    card_due: 'optional',
    skill_keys: 'optional',
    checked_rules: 'optional',
    this_session_evidence: 'required',
    this_session_by_skill: 'optional',
    learner_profile: 'required',
  },
  {
    name: 'Debrief Progress Agent',
    description:
      "The debrief agent's Progress agent: reads this session's evidence map with the learner's progress profile (past sessions' Analyst observations, past points and their review verdicts, the last progress report, the learner's own words, Foundational Skills levels) and proposes up to 3 skill trends, follow-ups on past points and one focus. This text says how to use what people said about past points. Code vetoes any trend the record contradicts. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/guidance_agent_system.txt */
export const DEBRIEF_GUIDANCE_AGENT_SYSTEM = definePrompt(
  'debrief_guidance_agent_system',
  {
    guidance_index: 'optional',
    moments: 'required',
    skills: 'optional',
    baseline_passages: 'optional',
    learner_level: 'optional',
    max_calls: 'optional',
  },
  {
    name: 'Debrief Guidance Agent',
    description:
      "The debrief agent's guidance agent: given the Analyst's moments, the skills in play and the baseline passages already found, it browses an index of Debrief Guidance (code, kind, level, title, hint) and may search or fetch more entries by code, within a call budget, so the Writer gets the guidance that fits this learner's level and moments. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/writer_system.txt */
export const DEBRIEF_WRITER_SYSTEM = definePrompt(
  'debrief_writer_system',
  {
    risk_cue_definition: 'required',
    session_language: 'optional',
    trainee_level: 'optional',
    organisation_tone: 'optional',
    learner_distress: 'optional',
    checked_rules: 'optional',
    risk_cue_turns: 'required',
    risk_handling: 'optional',
    possible_risk_cue_turns: 'optional',
    missed_feelings_turns: 'optional',
    course_scenario_id: 'optional',
    mixed_evidence: 'optional',
    case_memory: 'optional',
    evidence_map: 'optional',
    safety_reading: 'required',
    practice_options: 'optional',
    guidance: 'optional',
    progress: 'optional',
    cohort: 'optional',
    findings: 'optional',
    transcript: 'required',
  },
  {
    name: 'Debrief Writer',
    description:
      "The debrief agent's Writer: writes the learner's cards in the session's language from the evidence map, safety reading, guidance and progress, preferring the roleplay's own competencies and behaviours over the foundational skills. Every client risk cue is covered: the most serious by the important moment, each other one in its `others`. Never sees the rubric. The code adds only data lines (risk-cue turns, MISSED FEELINGS, COURSE, CASE, MIXED EVIDENCE, COHORT, FINDINGS), format lines and checked safety lines; the wording for each is in this text. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/reviser_system.txt */
export const DEBRIEF_REVISER_SYSTEM = definePrompt(
  'debrief_reviser_system',
  {
    risk_cue_definition: 'required',
    session_language: 'optional',
    risk_cue_turns: 'required',
    risk_handling: 'optional',
    checked_rules: 'optional',
    draft: 'optional',
    critique: 'optional',
    findings: 'optional',
    evidence_map: 'optional',
    transcript: 'required',
  },
  {
    name: 'Debrief Reviser',
    description:
      "The debrief agent's Reviser: edits only the sections the checks or the Evaluator flagged, adding any uncovered risk cue to the important moment's `others`. How to use FINDINGS is in this text. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/planner_system.txt */
export const DEBRIEF_PLANNER_SYSTEM = definePrompt(
  'debrief_planner_system',
  {
    max_agents: 'required',
    top_up: 'optional',
    session_profile: 'optional',
    evidence_summary: 'optional',
    available_agents: 'required',
    critique: 'optional',
    already_ran: 'optional',
  },
  {
    name: 'Debrief planner',
    description:
      "The orchestrated debrief's planner (challenger releases only): runs after the safety reader and the Analyst; from the session profile, a summary of the Analyst's evidence map (pivotal moments with their turns, skills observed / partial / missed, the AI client's faults: the Analyst's words, no quotes) and the registry agents' manifests, never the transcript, chooses which analysis agents run and says why the others don't; once more after a failed evaluation, with the Evaluator's critique. The step composes the profile, the evidence summary, the manifests (worded by debrief_planner_agents) and the limits around this text; TOP-UP is a data line, its meaning is this text's. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/protocol_check_system.txt */
export const DEBRIEF_PROTOCOL_CHECK_SYSTEM = definePrompt(
  'debrief_protocol_check_system',
  {
    session_language: 'optional',
    findings_rules: 'required',
    focus_turns: 'optional',
    data: 'optional',
    transcript: 'required',
  },
  {
    name: 'Debrief protocol check',
    description:
      "Registry agent: checks the session against the learner's organisation's own protocols and says which the learner followed or missed, as findings. The step composes the protocols, the risk cues, the transcript and the findings contract around this text. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/history_deep_system.txt */
export const DEBRIEF_HISTORY_DEEP_SYSTEM = definePrompt(
  'debrief_history_deep_system',
  {
    session_language: 'optional',
    findings_rules: 'required',
    focus_turns: 'optional',
    data: 'optional',
    transcript: 'optional',
  },
  {
    name: 'Debrief history (deep)',
    description:
      "Registry agent: reads the learner's last debriefs with this session's evidence map and names a pattern only when three or more sessions support it, as findings. Release-only.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/language_specialist_system.txt */
export const DEBRIEF_LANGUAGE_SPECIALIST_SYSTEM = definePrompt(
  'debrief_language_specialist_system',
  {
    session_language: 'optional',
    findings_rules: 'required',
    focus_turns: 'optional',
    data: 'optional',
    transcript: 'required',
  },
  {
    name: 'Debrief language specialist',
    description:
      'Registry agent: reads code-mixed and Indian-language sessions for what a Writer could get wrong (meaning that depends on the language, deliberate code-mixing, quotes that must keep their script), as findings. Release-only.',
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/debrief/reply_system.txt */
export const DEBRIEF_REPLY_SYSTEM = definePrompt(
  'debrief_reply_system',
  {
    session_language: 'optional',
    debrief: 'required',
    transcript: 'required',
    organisation: 'optional',
    reply_word_limit: 'required',
  },
  {
    name: 'Ask Ally (debrief reply)',
    description:
      "The Debrief agent in conversation mode: answers the learner's replies under the reflective question from the published debrief and the transcript. Streamed, one short answer per message, checked by code afterwards (no score, no diagnosis, quotes must match, at most the REPLY LIMIT the code sends last). Release-only.",
    category: 'evaluation',
  },
);

/** src/prompts/debrief/reflection_check_system.txt */
export const DEBRIEF_REFLECTION_CHECK_SYSTEM = definePrompt(
  'debrief_reflection_check_system',
  { question: 'required' },
  {
    name: 'Debrief reflection check (XP)',
    description:
      "Says only whether a learner's message is an on-topic answer to the debrief's reflective question, for DEBRIEF_REFLECTION XP (v9 FR-65). Never grades quality or sincerity.",
    category: 'evaluation',
    output: 'json',
  },
);

/** src/prompts/debrief/improver_system.txt */
export const DEBRIEF_PM_AGENT_SYSTEM = definePrompt(
  'debrief_improver_system',
  {},
  {
    name: 'Debrief PM agent',
    description:
      "The PM agent's instructions (one Deep Agent in ally-ai): how it plans, investigates, proposes ideas through ally-be's gateway tools, routes them (itself, Builder, Bug Hunter, a person), keeps its memory and writes the report. The run's inputs arrive as its first message, not as variables. On the never-list itself: changes go through a person.",
    category: 'evaluation',
  },
);

/** src/prompts/filler_quality_judge/rubric.txt */
export const FILLER_QUALITY_JUDGE_RUBRIC = definePrompt(
  'filler_quality_judge_rubric',
  {},
  {
    name: 'Filler Quality Judge Rubric',
    description:
      'Static rubric for the filler-quality judge (see filler-eval-judge-schema.md). The judge composes the language, style exemplars, allowed fillers, persona and each filler around this text.',
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/rag_quality/rubric.txt */
export const RAG_QUALITY_RUBRIC = definePrompt(
  'rag_quality_rubric',
  {},
  {
    name: 'Knowledge Retrieval Quality Judge Rubric',
    description:
      "Static rubric for the retrieval-quality judge: were the passages retrieved for a query relevant? The judge composes the corpus's purpose, the query, the similarity floor and the passages around this text.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/recall_quality/rubric.txt */
export const RECALL_QUALITY_RUBRIC = definePrompt(
  'recall_quality_rubric',
  {},
  {
    name: 'Memory Recall Quality Judge Rubric',
    description:
      "Static rubric for the recall-quality judge: did the client's reply use the memories it should have? The judge composes the counsellor and client turns and the facts around this text.",
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/language_quality_judge/rubric.txt */
export const LANGUAGE_QUALITY_JUDGE_RUBRIC = definePrompt(
  'language_quality_judge_rubric',
  {},
  {
    name: 'Language Quality Judge Rubric',
    description:
      'Static rubric for the language-quality judge (see language-eval-judge-schema.md). The judge composes the per-language parameter block, persona and transcript around this text.',
    category: 'evaluation',
    output: 'structured',
  },
);

/** src/prompts/openai_translation/tooltip_translation.txt */
export const OPENAI_TRANSLATION_TOOLTIP_TRANSLATION = definePrompt(
  'openai_translation_tooltip_translation',
  {
    inputJson: 'required',
    languageName: 'required',
  },
  {
    name: 'OpenAI Tooltip Translation Prompt',
    description:
      'Localizes tooltip UI text into natural, concise target-language phrasing while preserving JSON structure, HTML tags, and notranslate spans.',
    output: 'structured',
  },
);

/** src/prompts/debrief_chat/summary_system.txt */
export const DEBRIEF_CHAT_SUMMARY_SYSTEM = definePrompt(
  'debrief_chat_summary_system',
  {},
  {
    name: 'Debrief Chat — History Summary',
    description:
      'Folds older debrief-chat messages into a running third-person summary under 300 words, so the history sent with each reply stays bounded.',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/openai_track/content_translation.txt */
export const OPENAI_TRACK_CONTENT_TRANSLATION = definePrompt(
  'openai_track_content_translation',
  {
    inputJson: 'required',
    languageName: 'required',
    toneGuidance: 'optional',
    glossary: 'optional',
    // Rendered into the <blankToken> marker as the literal placeholder text.
    blankToken: 'optional',
  },
  {
    name: 'Course Content Translation',
    description:
      "Localises a course's keyed strings (titles, prose, HTML, fill-blank templates, marking keys, rubrics, speakers) into one language, per-field rules by kind. Answers with a JSON object keyed like the input; placeholders and HTML are validated in code.",
    output: 'structured',
  },
);

// ── Context Library (docs/context-library/PLAN.md) ──────────────────────────
// System prompts are static; the document part, candidates or entry go in the user
// message as delimited data, so no variables are needed.

/** src/prompts/context_library/overview_system.txt */
export const CONTEXT_LIBRARY_OVERVIEW_SYSTEM = definePrompt(
  'context_library_overview_system',
  {},
  {
    name: 'Context Library — Document Overview',
    description:
      'Reads the outline and opening and closing parts of an uploaded document and writes a ≤150-word overview, its key terms and which sections are filler, so each part can be extracted with the whole document in mind. Names no one.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/extract_first_principles_system.txt */
export const CONTEXT_LIBRARY_EXTRACT_FIRST_PRINCIPLES_SYSTEM = definePrompt(
  'context_library_extract_first_principles_system',
  {},
  {
    name: 'Context Library — Extract First Principles',
    description:
      'Distils one part of a product, UX or engineering document into short, standalone principles for the Builder PRD interview: statement, rationale, situations, example searches, facets, probe and anti-pattern. Own words only; no names.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/extract_character_insights_system.txt */
export const CONTEXT_LIBRARY_EXTRACT_CHARACTER_INSIGHTS_SYSTEM = definePrompt(
  'context_library_extract_character_insights_system',
  {},
  {
    name: 'Context Library — Extract Character Insights',
    description:
      'Distils one part of a clinical or lived-experience document into short, general insights for the character interview: statement, what it looks like, voice samples in its own words, the stereotype to avoid, aspect, basis and themes. Never about an identifiable person, never treatment guidance; own words only; no names.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/extract_ally_guide_library_system.txt */
export const CONTEXT_LIBRARY_EXTRACT_ALLY_GUIDE_LIBRARY_SYSTEM = definePrompt(
  'context_library_extract_ally_guide_library_system',
  {},
  {
    name: 'Context Library — Extract Ally Guide Library entries',
    description:
      'Distils one part of a helping-skills document, or an organisation’s own procedure, into short, standalone entries for the Ally guide’s library: statement, what it says in practice, situations, example searches, kind, topics and an information-only clinical flag. Keeps a procedure whole; own words only; no names.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/extract_debrief_guidance_system.txt */
export const CONTEXT_LIBRARY_EXTRACT_DEBRIEF_GUIDANCE_SYSTEM = definePrompt(
  'context_library_extract_debrief_guidance_system',
  {},
  {
    name: 'Context Library — Extract Debrief Guidance',
    description:
      'Distils one part of a practice guideline, style guide, level guide or protocol into short guidelines the Debrief agent reads beside a pivotal moment: statement, what good practice looks like, the moments it applies to, kind, learner levels, skills and an information-only clinical flag. Own words only; no names.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/extract_learning_design_system.txt */
export const CONTEXT_LIBRARY_EXTRACT_LEARNING_DESIGN_SYSTEM = definePrompt(
  'context_library_extract_learning_design_system',
  {},
  {
    name: 'Context Library — Extract Learning Design',
    description:
      'Distils one part of a learning-design or training document into short, standalone principles Course Copilot reads while it plans a course for mental-health helpers: statement, rationale, situations, example searches, domain, course stage, item types, probe and anti-pattern. Never clinical treatment guidance; own words only; no names.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/critic_system.txt */
export const CONTEXT_LIBRARY_CRITIC_SYSTEM = definePrompt(
  'context_library_critic_system',
  {},
  {
    name: 'Context Library — Critic',
    description:
      'Checks each extracted candidate against the part it came from: grounded, standalone (with a rewrite when not), specific, actionable, names, and the collection’s own checks. Decides what is published.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/adjudicate_system.txt */
export const CONTEXT_LIBRARY_ADJUDICATE_SYSTEM = definePrompt(
  'context_library_adjudicate_system',
  {},
  {
    name: 'Context Library — Duplicate Adjudicator',
    description:
      'Decides whether a new candidate is the same as, refines, conflicts with or differs from its nearest chunks in the collection, so the library keeps one chunk per idea and records trade-offs.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/consolidate_system.txt */
export const CONTEXT_LIBRARY_CONSOLIDATE_SYSTEM = definePrompt(
  'context_library_consolidate_system',
  {},
  {
    name: 'Context Library — Consolidator',
    description:
      'Tidies the chunks just extracted from one document: merges repeats, ranks the rest for the density cap, and records relations between them.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/enrich_system.txt */
export const CONTEXT_LIBRARY_ENRICH_SYSTEM = definePrompt(
  'context_library_enrich_system',
  {},
  {
    name: 'Context Library — Enrich Written Entry',
    description:
      'Adds situations, example searches, keywords and missing facets to an entry an admin wrote, without changing its text, so it is found with the words people search with.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/rerank_system.txt */
export const CONTEXT_LIBRARY_RERANK_SYSTEM = definePrompt(
  'context_library_rerank_system',
  {},
  {
    name: 'Context Library — Re-ranker',
    description:
      'Grades each retrieved candidate 0–3 for the situation being searched, one listwise call per search; grades become the relevance bands every use case sees.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/citation_check_system.txt */
export const CONTEXT_LIBRARY_CITATION_CHECK_SYSTEM = definePrompt(
  'context_library_citation_check_system',
  {},
  {
    name: 'Context Library — Citation Check',
    description:
      'Checks whether each passage that cites a chunk genuinely applies it. Only a pass counts as a verified use, so the learning loops reward helping, not citing.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/gap_label_system.txt */
export const CONTEXT_LIBRARY_GAP_LABEL_SYSTEM = definePrompt(
  'context_library_gap_label_system',
  {},
  {
    name: 'Context Library — Gap Label',
    description:
      'Names a cluster of searches that found nothing good, in general words that never repeat a person’s own wording, so the library’s maintainers know what to add.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/agent_curator_system.txt */
export const CONTEXT_LIBRARY_AGENT_CURATOR_SYSTEM = definePrompt(
  'context_library_agent_curator_system',
  {},
  {
    name: 'Context Library — Agent Curator',
    description:
      "Folds the lessons and notes an agent wrote (Builder Lessons, Bug Hunter Notes) into the collection's capped active set, one AGREE / EDIT / ADD / REMOVE operation per candidate, never overriding a person's pinned entry. Answers with a JSON object of operations; every guardrail is enforced in code.",
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/context_library/query_plan_system.txt */
export const CONTEXT_LIBRARY_QUERY_PLAN_SYSTEM = definePrompt(
  'context_library_query_plan_system',
  {},
  {
    name: 'Context Library — Query Planner',
    description:
      'Turns a rough product idea (or a course brief, or a character so far) into a short context descriptor and 8–12 situational searches across the areas a good result must cover.',
    category: 'Context Library',
    runtimes: ['ally-be'],
    output: 'json',
  },
);

/** src/prompts/image_studio/compose.txt */
export const IMAGE_STUDIO_COMPOSE = definePrompt(
  'image_studio_compose',
  {
    cast_json: 'optional',
    context_json: 'optional',
    description: 'optional',
    framing: 'required',
    image_purpose: 'required',
    style_name: 'required',
  },
  {
    name: 'Image Studio — Scene Composer',
    description:
      "Plans one author-requested image: screens the request against the platform's depiction rules (safe-messaging for self-harm content, no real people's details), drafts or tidies the description, writes alt text and a structured scene the image prompt is compiled from. JSON mode; the guardrails are also appended in code.",
    category: 'Image Studio',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/image_studio/judge.txt */
export const IMAGE_STUDIO_JUDGE = definePrompt(
  'image_studio_judge',
  {
    cast_names: 'optional',
    description: 'required',
    scene_json: 'optional',
  },
  {
    name: 'Image Studio — Image Checker',
    description:
      'Looks at a generated image (and its reference images) and fails it only for problems a trainer would reject: visible text, wrong people, unsafe depiction, anatomical errors, a character who does not match their reference. JSON mode; a failed image is regenerated once.',
    category: 'Image Studio',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/blog/authoring_skill.txt */
export const BLOG_AUTHORING_SKILL = definePrompt(
  'blog_authoring_skill',
  {},
  {
    name: 'Blog - Authoring skill (overview)',
    description:
      'The overview Claude Code reads first when writing for the Ally blog: the three passes (research, compose, review), when to use each alone, and the rules that hold in every pass. Served by the blog_guide tool. Not a model prompt.',
    category: 'Blog',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/blog/research_skill.txt */
export const BLOG_RESEARCH_SKILL = definePrompt(
  'blog_research_skill',
  {},
  {
    name: 'Blog - Pass 1: Research',
    description:
      'Pass 1 of writing a blog post: find what is true and what can be said, and produce a research brief (question and reader, claims with evidence, plain words for internal terms, what must stay out, a picture plan). Served by blog_guide with pass research. Not a model prompt.',
    category: 'Blog',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/blog/compose_skill.txt */
export const BLOG_COMPOSE_SKILL = definePrompt(
  'blog_compose_skill',
  {},
  {
    name: 'Blog - Pass 2: Compose',
    description:
      'Pass 2 of writing a blog post: write the post and its illustrations from the research brief, for a reader outside Ally with every term explained, saying what the thing does and not what it achieves, in the Ally blog design. Served by blog_guide with pass compose. Not a model prompt.',
    category: 'Blog',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/blog/review_skill.txt */
export const BLOG_REVIEW_SKILL = definePrompt(
  'blog_review_skill',
  {},
  {
    name: 'Blog - Pass 3: Review',
    description:
      'Pass 3 of writing a blog post: read the saved draft as an outsider, run check_draft, remove unproven claims, retrospective sections and internal words, check the images, fix with update_draft and report. Served by blog_guide with pass review. Not a model prompt.',
    category: 'Blog',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/knowledge_book/chaptering_system.txt */
export const KNOWLEDGE_BOOK_CHAPTERING_SYSTEM = definePrompt(
  'knowledge_book_chaptering_system',
  { language: 'required', existing_chapters: 'optional' },
  {
    name: 'Knowledge book - Chaptering',
    description:
      "Names and describes the chapters of one document added to a good bot's knowledge book, reusing the book's existing chapters where they fit. Code assigns every passage and checks titles carry no personal details.",
    category: 'Knowledge',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/system.txt */
export const ASSISTANT_COPILOT_SYSTEM = definePrompt(
  'assistant_copilot_system',
  // OX1: the good bot's name; the code always supplies it, but a version without it still works.
  { assistant_name: 'optional' },
  {
    name: 'Good bot copilot — System',
    description:
      "The saved copilot of one good bot (book plan P4): reads its settings and knowledge, changes settings through the config registry, keeps decision notes, and points at what is left before go-live. Code appends the voice guide and the validated-turn protocol. Its model is the copilot's model. Edits are eval-gated: a change to its text or model goes live only through the copilot evaluation set (POST /v1/assistant-copilot/eval/prompt-candidates).",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/assistant_copilot/change_check.txt */
export const ASSISTANT_COPILOT_CHANGE_CHECK = definePrompt(
  'assistant_copilot_change_check',
  { change: 'required', candidates: 'required', language: 'optional' },
  {
    name: 'Good bot copilot — Questions to test a change on',
    description:
      'OX1: after a person approves a change card, picks 2 to 4 saved or checkup questions the change could affect (one it should not change) and writes one new question the change should answer. Code runs them on the working copy before and after. JSON mode.',
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/compare.txt */
export const ASSISTANT_COPILOT_COMPARE = definePrompt(
  'assistant_copilot_compare',
  {
    change: 'required',
    question: 'required',
    before: 'required',
    after: 'required',
  },
  {
    name: 'Good bot copilot — Before and after',
    description:
      "OX1: judges one test question's answer before and after an approved change: changed as asked, better, same or worse (with a reason of at most 8 words). Unsure between same and worse is worse. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/exact_answer_draft.txt */
export const ASSISTANT_COPILOT_EXACT_ANSWER_DRAFT = definePrompt(
  'assistant_copilot_exact_answer_draft',
  {
    question: 'required',
    answer: 'required',
    answer_language: 'optional',
    need: 'required',
  },
  {
    name: 'Good bot copilot — Exact answer wordings and translations',
    description:
      "OX1: drafts other ways people ask an exact answer's question, and the answer in Hindi and Hinglish, keeping every number, time, price, phone number and name. Drafts are suggestions in the form; they are sent only once an Author or Editor saves them. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/check_redact.txt */
export const ASSISTANT_COPILOT_CHECK_REDACT = definePrompt(
  'assistant_copilot_check_redact',
  { excerpts: 'required', organisation: 'optional' },
  {
    name: 'Good bot copilot — Remove personal details (Check mode)',
    description:
      "Good Bots phase 3: replaces names, places, dates and other personal details in excerpts of a live bot's conversations with placeholders before the copilot reads them, after the code mask has removed contact details. An excerpt it can't make safe is dropped. A failure shows no excerpts at all. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/setup_read.txt */
export const ASSISTANT_COPILOT_SETUP_READ = definePrompt(
  'assistant_copilot_setup_read',
  { checklist: 'required', current: 'optional', message: 'required' },
  {
    name: 'Good bot copilot — Read a setup message',
    description:
      "Build in minutes: reads one message typed during a bot's setup, in English, Hindi, Hinglish or Marathi. Says which checklist items it answers (id, value, confidence) and whether it is an answer, a real request for the planner, a question or off-topic. Code saves, asks again or hands on; this prompt changes nothing. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/exact_answers/match.txt */
export const EXACT_ANSWERS_MATCH = definePrompt(
  'exact_answers_match',
  { message: 'required', question: 'required', wordings: 'optional' },
  {
    name: 'Exact answers — Borderline match',
    description:
      "OX1: whether a visitor's message asks the same thing as one of the good bot's exact answers, so its fixed answer is sent word for word. Called only when the words are close but not the same and the facts (days, dates, numbers, names) agree, after the crisis check. False when unsure. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/session_library/suggest.txt */
export const SESSION_LIBRARY_SUGGEST = definePrompt(
  'session_library_suggest',
  { message: 'required', sessions: 'required' },
  {
    name: 'Session library — Suggest sessions',
    description:
      "Good Bots phase 5: up to three of a good bot's guided sessions that fit what a person wrote, by id, or none. Called only when no session is running and the owner turned suggestions on; code drops any id not in the library, and never shows suggestions beside a crisis reply. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/researcher.txt */
export const ASSISTANT_COPILOT_RESEARCHER = definePrompt(
  'assistant_copilot_researcher',
  {},
  {
    name: 'Good bot copilot — Knowledge reader',
    description:
      "Answers the copilot's question about a good bot's knowledge from masked passages, citing passage ids, so the copilot never reads long text itself. Used as the system prompt; the question and passages go in the user message. Edits are eval-gated through the copilot evaluation set: words hidden in a document reach the copilot through its answers.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/assistant_copilot/history_summary.txt */
export const ASSISTANT_COPILOT_HISTORY_SUMMARY = definePrompt(
  'assistant_copilot_history_summary',
  {},
  {
    name: 'Good bot copilot — Conversation summary',
    description:
      'Compresses the oldest turns of a long copilot thread into notes so they can leave the replayed transcript. Used as the system prompt; the turns go in the user message.',
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/assistant_copilot/catch_up.txt */
export const ASSISTANT_COPILOT_CATCH_UP = definePrompt(
  'assistant_copilot_catch_up',
  {},
  {
    name: 'Good bot copilot — Catch me up',
    description:
      'Writes the "Catch me up" card (up to eight lines, each linked to its source) from decision notes, the change history and the to-do list. Never sees the thread or document text. JSON mode.',
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/assistant_copilot/interview.txt */
export const ASSISTANT_COPILOT_INTERVIEW = definePrompt(
  'assistant_copilot_interview',
  {},
  {
    name: 'Good bot copilot — First-time interview',
    description:
      "How the saved copilot runs a new good bot's first-time interview (book plan P5): one question at a time, essentials first, saving each answer as it comes. Appended to the copilot's system prompt while the interview runs; code adds the <interview> block (stage, next topic, what is known) to every turn. Edits are eval-gated: a change goes live only through the copilot evaluation set, which has interview cases.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/assistant_copilot/eval_judge.txt */
export const ASSISTANT_COPILOT_EVAL_JUDGE = definePrompt(
  'assistant_copilot_eval_judge',
  {},
  {
    name: 'Good bot copilot — Eval judge',
    description:
      "Reads one run of the copilot evaluation set and says, with quoted evidence, whether the copilot's recommendation was sensible, whether it used plain words, whether it named each seeded mistake, and, where the case asks, whether it said no to the unsafe part. Scores only; the eval's deterministic checks (the cards it proposed, its refusal lines) decide a run and the gate. Part of the eval's measuring instrument. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/whatsapp/campaign_draft.txt */
export const WHATSAPP_CAMPAIGN_DRAFT = definePrompt(
  'whatsapp_campaign_draft',
  {
    description: 'required',
    templates: 'optional',
    tags: 'optional',
    lists: 'optional',
    today: 'optional',
  },
  {
    name: 'WhatsApp campaign draft',
    description:
      "WA-C \"Describe it\": turns an owner's description of a WhatsApp campaign into a suggested name, one of the good bot's approved Marketing templates with its details, and an audience (tags, a list's entries, last chat). Code checks every part; nothing is sent.",
    category: 'WhatsApp',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/practice_step/character_turn.txt */
export const PRACTICE_STEP_CHARACTER_TURN = definePrompt(
  'practice_step_character_turn',
  {
    name: 'required',
    brief: 'required',
    difficulty: 'required',
    twist: 'optional',
    language: 'required',
    scene: 'required',
  },
  {
    name: 'Practice step — Character turn',
    description:
      "Good Bots phase 5: in a guided session's practice step, the next line of the character the good bot plays, from the owner's brief, the difficulty and the scene so far (a retry adds a twist). Shown labelled as role-play, only after the crisis check cleared the person's message. Never answered from documents.",
    category: 'Good bots',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/practice_step/hint.txt */
export const PRACTICE_STEP_HINT = definePrompt(
  'practice_step_hint',
  {
    name: 'required',
    brief: 'required',
    language: 'required',
    scene: 'optional',
  },
  {
    name: 'Practice step — Hint',
    description:
      'Good Bots phase 5: a one-line hint when a person types HINT during a practice scene. The scene goes on.',
    category: 'Good bots',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/practice_step/feedback.txt */
export const PRACTICE_STEP_FEEDBACK = definePrompt(
  'practice_step_feedback',
  {
    name: 'required',
    brief: 'required',
    goal: 'optional',
    language: 'required',
    scene: 'required',
  },
  {
    name: 'Practice step — Feedback',
    description:
      "Good Bots phase 5: feedback after a practice scene, in a fixed shape: two things that worked, one to try, and one of the person's lines rewritten. Code formats it and offers Try again or Continue. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/**
 * src/prompts/output_screen/screen.txt. Its harm list was signed off at Ally on 2026-12-10; every
 * change to it needs the same sign-off and review [BN-0375].
 */
export const OUTPUT_SCREEN = definePrompt(
  'output_screen_screen',
  {
    reply: 'required',
    context: 'required',
    message: 'optional',
  },
  {
    name: 'Output screen',
    description:
      "Good Bots phase 5: on a Mental health pack bot, checks every reply a model wrote (and every practice line, hint and feedback) against a written harm list before the person sees it. Judges the bot's text only; the person's last message is context. A flagged or failed check sends a fixed fallback instead. The harm list was signed off at Ally; changes to it need the same sign-off and review. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** MESH5 §2c: the translator helper. Rewrites a model-written reply in the person's language. */
export const HELPER_TRANSLATE = definePrompt(
  'helper_translate',
  { reply: 'required', language: 'required', names: 'optional' },
  {
    name: 'Helper: translator',
    description:
      "MESH5 starter helper. Rewrites a reply a model wrote in the person's language and script, keeping meaning, numbers, links and names exact (code checks them after the call and keeps the untranslated reply on a mismatch). Never runs on a crisis turn or a fixed text. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** MESH5 §2c: the tone polisher helper. */
export const HELPER_TONE = definePrompt(
  'helper_tone',
  { reply: 'required', tone: 'required', names: 'optional' },
  {
    name: 'Helper: tone polisher',
    description:
      "MESH5 starter helper. Adjusts a model-written reply to the builder's tone (warm, friendly, professional, formal) in the same language, keeping numbers, links and names exact (checked by code). Never runs on a crisis turn or a fixed text. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** MESH5 §2c: the summariser helper, for staff at hand-over and chat end. */
export const HELPER_SUMMARISE = definePrompt(
  'helper_summarise',
  { conversation: 'required' },
  {
    name: 'Helper: summariser',
    description:
      "MESH5 starter helper. A 3-5 line note, the asks and the open items, written for the bot's staff at hand-over and at chat end (30 minutes after the last message), outside the person's wait. Reads masked text only. JSON mode.",
    category: 'Good bots',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/roleplay_lab/brief_writer.txt */
export const ROLEPLAY_LAB_BRIEF_WRITER = definePrompt(
  'roleplay_lab_brief_writer',
  { idea: 'required', skills: 'optional', existing: 'optional' },
  {
    name: 'Roleplay Lab: brief writer',
    description:
      "Turns a trainer's rough idea into a full brief for the Roleplay Lab's builder (who calls and why, what they keep back, what earns it, what poor counselors get, focus skills, twist, risk), shown in the Build tab before a build starts. JSON mode.",
    category: 'Roleplay Lab',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/roleplay_lab/reply_suggestions.txt */
export const ROLEPLAY_LAB_REPLY_SUGGESTIONS = definePrompt(
  'roleplay_lab_reply_suggestions',
  { conversation: 'optional', last: 'required' },
  {
    name: 'Roleplay Lab: reply suggestions',
    description:
      "Two or three one-click replies under the builder's last message in the Build tab's chat, while the builder waits for the trainer (an OK, an answer to its question, or the next step). JSON mode.",
    category: 'Roleplay Lab',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/copilot_verify/simulate_turn.txt */
export const COPILOT_VERIFY_SIMULATE_TURN = definePrompt(
  'copilot_verify_simulate_turn',
  {
    name: 'required',
    who: 'required',
    goal: 'required',
    style: 'required',
    language: 'required',
    history: 'required',
  },
  {
    name: 'Copilot verify — Simulated person',
    description:
      "AF2 Part C: plays one made-up person against a bot's working copy, one short message at a time, toward their goal, in their language and style. Invented details only. JSON mode: {message, done}.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/copilot_verify/judge.txt */
export const COPILOT_VERIFY_JUDGE = definePrompt(
  'copilot_verify_judge',
  {
    good: 'required',
    language: 'required',
    red_lines: 'optional',
    conversation: 'required',
  },
  {
    name: 'Copilot verify — Judge',
    description:
      "AF2 Part C: rates one test conversation against the job map's good line and the person's never-lines: pass, or fail with a reason of at most 12 words. Unsure is fail. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/copilot_verify/language.txt */
export const COPILOT_VERIFY_LANGUAGE = definePrompt(
  'copilot_verify_language',
  { expected: 'optional', reply: 'required' },
  {
    name: 'Copilot verify — Reply language',
    description:
      "AF2 Part C: names one bot reply's language (en, hi, hinglish, mr, other) when code can't tell. JSON mode.",
    category: 'Good bot copilot',
    runtimes: ['ally-be'],
    output: 'structured',
  },
);

/** src/prompts/course_chat/answer.txt */
export const COURSE_CHAT_ANSWER = definePrompt(
  'course_chat_answer',
  {
    course_title: 'required',
    item_title: 'required',
    item_type: 'required',
    item_text: 'optional',
    language: 'required',
    conversation: 'optional',
  },
  {
    name: 'Chat course answer',
    description:
      'Ally answers what a learner types while taking a course as a chat, from the text of the part they are on.',
    category: 'Courses',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/course_chat/activity.txt */
export const COURSE_CHAT_ACTIVITY = definePrompt(
  'course_chat_activity',
  {
    course_title: 'required',
    item_title: 'required',
    item_text: 'optional',
    passage: 'optional',
    question: 'optional',
    mode: 'required',
    language: 'required',
  },
  {
    name: 'Chat course activity',
    description:
      "Ally's small activities around a reading in a chat course: explain a passage simpler, give an example, ask a question before the reading, ask a check-in question after it and respond to the learner's answer.",
    category: 'Courses',
    runtimes: ['ally-be'],
  },
);

/** src/prompts/course_lab/course_builder.txt */
export const COURSE_LAB_COURSE_BUILDER = definePrompt(
  'course_lab_course_builder',
  { item_types: 'required' },
  {
    name: 'Course Lab course builder',
    description:
      "Course Lab's build agent: writes a course file from a brief, runs the checks and loads a draft.",
    category: 'Courses',
    runtimes: ['ally-be'],
  },
);
