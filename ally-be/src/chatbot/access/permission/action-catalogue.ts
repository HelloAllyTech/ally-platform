import { ChatbotCapability } from '../../enum/chatbot.enum';

/**
 * AF1 §7b: one catalogue of actions, for the buttons, the route guards and the Copilot's tool
 * list. Each rule names what the existing access code already checks (the capability from the
 * member's roles, and the creator and cost-lock rules of the config registry); nothing new is
 * decided here. The org-scoped rule (FX20's `mayActInOwnOrg`) is still pending: `orgScoped` is
 * recorded but not yet read.
 */
export type ActionId =
  | 'bot.read'
  | 'field.write'
  | 'cost.write'
  | 'safety.tighten'
  | 'safety.loosen'
  | 'limit.set'
  | 'recipe.write'
  | 'team.manage'
  | 'usage.read'
  | 'publish'
  | 'terms.accept';

export type ActionExtra =
  | 'owner_only'
  | 'creator_only'
  | 'cost_lock'
  | 'by_hand';

export interface ActionRule {
  capability: ChatbotCapability;
  orgScoped: boolean;
  extra?: readonly ActionExtra[];
}

export const ACTION_CATALOGUE: Readonly<Record<ActionId, ActionRule>> = {
  'bot.read': { capability: ChatbotCapability.VIEW, orgScoped: true },
  'usage.read': { capability: ChatbotCapability.VIEW, orgScoped: true },
  'field.write': { capability: ChatbotCapability.BUILD, orgScoped: true },
  // Model and cost parts: an owner may lock them against editors.
  'cost.write': {
    capability: ChatbotCapability.BUILD,
    orgScoped: true,
    extra: ['cost_lock'],
  },
  'safety.tighten': { capability: ChatbotCapability.BUILD, orgScoped: true },
  // Loosening a safety part is an owner's (the registry's `author_only_loosen`).
  'safety.loosen': {
    capability: ChatbotCapability.MANAGE_PEOPLE,
    orgScoped: true,
  },
  // A bot's money: its creator only (wallet fields, MESH2).
  'limit.set': {
    capability: ChatbotCapability.BUILD,
    orgScoped: true,
    extra: ['creator_only'],
  },
  'recipe.write': {
    capability: ChatbotCapability.BUILD,
    orgScoped: true,
    extra: ['creator_only'],
  },
  'team.manage': {
    capability: ChatbotCapability.MANAGE_PEOPLE,
    orgScoped: true,
  },
  // Going live and accepting the terms are a person's own steps on the screen.
  publish: {
    capability: ChatbotCapability.MANAGE_PEOPLE,
    orgScoped: true,
    extra: ['by_hand'],
  },
  'terms.accept': {
    capability: ChatbotCapability.MANAGE_PEOPLE,
    orgScoped: true,
    extra: ['by_hand'],
  },
};

/** The Copilot core's tools, by the action each needs. A token carries only allowed ones. */
export const COPILOT_TOOL_ACTIONS: Readonly<Record<string, ActionId>> = {
  read_bot: 'bot.read',
  get_allowed_actions: 'bot.read',
  read_history: 'bot.read',
  get_readiness: 'bot.read',
  get_usage: 'usage.read',
  read_memory: 'bot.read',
  search_knowledge: 'bot.read',
  find_fact: 'bot.read',
  check_rules: 'bot.read',
  find_shelf_parts: 'bot.read',
  run_test: 'field.write',
  run_checkup: 'field.write',
  check_session: 'bot.read',
  set_field: 'field.write',
  undo_change: 'field.write',
  // AF2 step 3: History's Restore, the Knowledge screen's edits, and where a by-hand job is done.
  restore_change: 'field.write',
  edit_passage: 'field.write',
  add_passage: 'field.write',
  remove_passage: 'field.write',
  open_screen: 'bot.read',
  // AF2 step 4: the Lists screen (an editor's own changes there).
  create_list: 'field.write',
  set_list: 'field.write',
  set_list_field: 'field.write',
  set_list_rule: 'field.write',
  set_list_abilities: 'field.write',
  // AF2 step 4: Share → Chat page (its look, start cards and invite list).
  set_chat_page: 'field.write',
  set_start_cards: 'field.write',
  set_access: 'field.write',
  set_rule: 'field.write',
  add_shelf_part: 'field.write',
  remove_shelf_part: 'field.write',
  save_part: 'field.write',
  write_note: 'field.write',
  // AF3-R: the person's own reports and watches, posted only into their thread: reading is enough.
  needs_you: 'bot.read',
  unanswered_questions: 'bot.read',
  my_reports: 'bot.read',
  schedule_report: 'bot.read',
  watch_for: 'bot.read',
  stop_report: 'bot.read',
  // AF3-L: the diff and roll back act as Apply does (an editor). SV3-6: no publish_changes.
  check_changes: 'field.write',
  my_releases: 'bot.read',
  roll_back: 'field.write',
  edit_checkup: 'field.write',
  mark_checklist: 'field.write',
  set_quick_replies: 'field.write',
  add_source: 'field.write',
  remove_source: 'field.write',
  reread_source: 'field.write',
  regroup_book: 'field.write',
  set_answer: 'field.write',
  settle_gap: 'field.write',
  create_bot: 'field.write',
  use_template: 'field.write',
  set_media: 'field.write',
  test_bot: 'field.write',
  read_evidence: 'bot.read',
  // AF3-X: code over the bot's masked datasets in the sandbox; nothing is written.
  analyze: 'bot.read',
  my_bots: 'bot.read',
  action_log: 'bot.read',
  plan_bot: 'field.write',
  load_skill: 'bot.read',
  read_bot_files: 'bot.read',
  edit_list_rows: 'field.write',
  // AF3-X step 5: a spreadsheet's rows into a list, on a card.
  import_rows: 'field.write',
  // Approved 23 Dec: stricter only; loosening stays on the Safety screen.
  set_safety_pack: 'safety.tighten',
  set_safety_rule: 'safety.tighten',
  run_safety_check: 'field.write',
  remove_rule: 'field.write',
};

export type DeniedReason =
  | 'role'
  | 'owner_only'
  | 'creator_only'
  | 'cost_locked'
  | 'by_hand';

export interface AllowedActions {
  role: 'owner' | 'editor' | 'responder' | 'viewer' | null;
  allowed: ActionId[];
  denied: Partial<Record<ActionId, { reason: DeniedReason; who?: string }>>;
}

export interface PermissionFacts {
  capabilities: readonly ChatbotCapability[];
  role: AllowedActions['role'];
  isCreator: boolean;
  costLocked: boolean;
}

/** Pure: what these facts allow, with a reason and who can for each refusal. */
export function allowedActionsOf(facts: PermissionFacts): AllowedActions {
  const allowed: ActionId[] = [];
  const denied: AllowedActions['denied'] = {};
  for (const [id, rule] of Object.entries(ACTION_CATALOGUE) as [
    ActionId,
    ActionRule,
  ][]) {
    const extra = rule.extra ?? [];
    if (!facts.capabilities.includes(rule.capability)) {
      denied[id] = {
        reason: 'role',
        who:
          rule.capability === ChatbotCapability.MANAGE_PEOPLE
            ? 'owner'
            : 'owner or editor',
      };
    } else if (extra.includes('creator_only') && !facts.isCreator) {
      denied[id] = { reason: 'creator_only', who: 'creator' };
    } else if (extra.includes('by_hand')) {
      denied[id] = { reason: 'by_hand', who: 'owner' };
    } else if (
      extra.includes('cost_lock') &&
      facts.costLocked &&
      facts.role !== 'owner'
    ) {
      denied[id] = { reason: 'cost_locked', who: 'owner' };
    } else {
      allowed.push(id);
    }
  }
  return { role: facts.role, allowed, denied };
}

/** The tools whose action is allowed. */
export function toolsAllowed(
  tools: readonly string[],
  allowed: AllowedActions,
): string[] {
  return tools.filter((tool) => {
    const action = COPILOT_TOOL_ACTIONS[tool];
    return action != null && allowed.allowed.includes(action);
  });
}
