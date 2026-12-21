/**
 * MESH4 (brief §0, row 1; Stop 1 approved 17 Dec): the one registry of the Copilot's tools. Every
 * tool `AssistantCopilotToolsService.definitions()` can offer has exactly one entry here (a spec
 * checks both ways), with:
 *
 * - `plain`: its plain name, as a builder or Ally staff would say it;
 * - `level`: the four action levels: `look` (reads, changes nothing), `change_draft` (proposes a
 *   card on the working copy; live only on Publish), `reaches_money` (a budget or cap: its own
 *   confirm, never batched), or `turn` (the turn's own plumbing: asking, finishing, refusing);
 * - `change`: where its change sentence comes from (History), or null when it changes nothing;
 * - `undo`: how a change it made is undone, or null;
 * - `aiTask`: its row in the AI task registry, for a tool that makes model calls of its own; null
 *   when it runs inside the Copilot turn's own call (`assistant-copilot-turn`).
 *
 * The manager (AF1) takes this registry over later. The handlers stay where they are.
 */
export type ToolLevel = 'look' | 'change_draft' | 'reaches_money' | 'turn';

export interface ToolEntry {
  plain: string;
  level: ToolLevel;
  change: string | null;
  undo: string | null;
  aiTask: string | null;
  /** A field of a grouped tool whose level is higher than the tool's (a budget or cap). */
  fieldLevels?: Readonly<Record<string, ToolLevel>>;
}

/** History's sentence for a registry field (`history/change-sentence.ts`, `changeWords`). */
const FIELD_SENTENCE = 'History: the field’s own sentence (changeWords)';
/** History's Undo of a registry write (`ConfigRegistryService.undo`; a waiting edit steps back). */
const FIELD_UNDO = 'History → Undo (ConfigRegistryService.undo / stepBack)';
const SCREEN_UNDO = 'Undo on the screen that owns it';

const look = (plain: string, aiTask: string | null = null): ToolEntry => ({
  plain,
  level: 'look',
  change: null,
  undo: null,
  aiTask,
});
const turn = (plain: string): ToolEntry => ({
  plain,
  level: 'turn',
  change: null,
  undo: null,
  aiTask: null,
});
const draft = (
  plain: string,
  change = FIELD_SENTENCE,
  undo = FIELD_UNDO,
): ToolEntry => ({ plain, level: 'change_draft', change, undo, aiTask: null });

export const TOOL_REGISTRY: Readonly<Record<string, ToolEntry>> = {
  // ── reading ──
  read_config: look('Read the settings'),
  list_knowledge: look('List what it knows'),
  read_knowledge: look('Read a passage'),
  research_knowledge: look(
    'Look something up in what it knows',
    'assistant-copilot-researcher',
  ),
  read_decision_notes: look('Read the decisions'),
  read_go_live_checklist: look('Read the go-live list'),
  read_recipes: look('Read the recipes'),
  read_mistakes: look('Check for common mistakes'),
  read_conversations: look('See how it did this week'),
  read_history: look('Read the history'),
  catch_up: look('Catch me up', 'assistant-copilot-catch-up'),
  explain_builder: look('Explain the builder'),
  check_session: look('Check a session script'),
  check_upgrade: look('Check for a template upgrade'),
  list_chapters: look('List the chapters'),

  // ── MESH4: model and cost ──
  see_model_options: look('See model options for a part'),
  see_costs: look('See cost by part and job'),
  preview_cost: look('Preview the cost of a change'),
  // Look: nothing changes. It spends credits, so the card shows the cost first (Stop 1).
  test_on_past_chats: look(
    'Test a change on past chats',
    'assistant-copilot-compare',
  ),
  compare_models: look(
    'Compare two models head to head',
    'assistant-copilot-compare',
  ),
  roll_back_ai: draft(
    'Roll back AI and cost settings',
    'Put back the published AI and cost settings. (TEXTS-MESH4 M-C1), then the recipe’s part sentences',
  ),

  // ── changing settings (cards on the working copy) ──
  change_setting: draft('Change a setting (interview)'),
  set_profile: draft('Change who it is'),
  set_answer_style: draft('Change how it answers'),
  set_hours_and_contact: draft('Change hours and contact'),
  set_topics_and_rules: draft('Change topics and rules'),
  set_chat_page: draft('Change the chat page'),
  set_access: draft('Change who can chat'),
  set_safety_settings: draft('Change safety settings'),
  edit_knowledge: draft('Change its notes'),
  // MESH4: "Change a model or limit" is this tool's `recipe` field; "Set a budget or cap" its
  // two limits (MESH2 `ownCard`: always their own confirm card, never on a batch).
  set_ai_and_costs: {
    ...draft('Change a model or limit'),
    fieldLevels: {
      botMonthlyCap: 'reaches_money',
      conversationCap: 'reaches_money',
    },
  },
  propose_changes: draft('Propose several settings on one card'),
  set_exact_answer: draft('Add or change an exact answer'),
  set_status: draft('Pause or resume'),
  record_decision: draft(
    'Keep a decision',
    'History: “Decision note added”',
    'Delete the note on Decisions',
  ),
  mark_answered: draft(
    'Mark an interview topic answered',
    'none: the interview’s own progress',
    'none',
  ),
  answer_template_question: draft('Answer a template question'),
  add_passage: draft('Add a passage'),
  move_passage: draft('Move a passage'),
  edit_passage: draft('Change a passage’s words'),
  delete_passages: draft('Delete passages'),
  archive_source: draft(
    'Archive a source',
    FIELD_SENTENCE,
    'none: archiving a source can’t be undone (TEXTS-OX1 F4)',
  ),
  set_list: draft(
    'Change a list’s rules',
    'History: the list’s change',
    SCREEN_UNDO,
  ),
  set_test_questions: draft(
    'Change test questions',
    'History: the checkup change',
    SCREEN_UNDO,
  ),
  manage_team: draft(
    'Invite or change a team member',
    'History: the team change',
    SCREEN_UNDO,
  ),
  set_quick_replies: draft('Change quick replies'),
  fix_learned_fact: draft('Fix a learned fact'),
  set_media_when: draft(
    'Change when media is sent',
    'History: the media change',
    SCREEN_UNDO,
  ),
  set_helplines: draft('Change the helplines'),
  // MESH5 §2b: a designed part waits in the working copy; Take back removes it before Publish.
  design_part: draft(
    'Design a new part',
    'History: the part added from the designer',
    'Take it back from Waiting for Publish',
  ),

  // ── the turn itself ──
  offer_try_it: turn('Offer a question to try'),
  open_go_live_step: turn('Open a go-live step'),
  open_screen: turn('Open a screen'),
  refuse: turn('Say it can’t be done'),
  ask_author: turn('Ask the builder one question'),
  finish_turn: turn('End the turn with a reply'),
};

/** The level a call works at: a budget or cap on set_ai_and_costs reaches money. */
export function levelOf(
  name: string,
  input?: { changes?: Record<string, unknown> },
): ToolLevel | undefined {
  const entry = TOOL_REGISTRY[name];
  if (!entry) return undefined;
  const fields = Object.keys(input?.changes ?? {});
  return fields.some((f) => entry.fieldLevels?.[f] === 'reaches_money')
    ? 'reaches_money'
    : entry.level;
}
