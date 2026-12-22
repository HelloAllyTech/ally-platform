import type { SafetyPackId } from '../../bot-draft/enum/bot-draft.enum';
import { WHATSAPP_INTERACTIVE_LIMITS as META } from '../../whatsapp/type/whatsapp-provider.interface';
import type { BuilderFeatures } from '../config/capability-guide';
import type { GuideScreen, RefusalReason } from '../config/refusals-and-guides';

/**
 * The shape of one entry in the lever catalogue (`lever-catalogue.ts`). A lever is one way to
 * change how a good bot behaves, described once so every place that offers it describes it the
 * same way.
 */

/** The eight groups, in the order a builder sees them. */
export const LEVER_GROUPS = [
  'about',
  'knowledge',
  'answers',
  'conversations',
  'actions',
  'safety_privacy',
  'channels',
  'running',
] as const;
export type LeverGroup = (typeof LEVER_GROUPS)[number];

/**
 * Every key in the catalogue. Keys are stable: History, recipes and templates refer to them, so a
 * key is never renamed or reused. A lever that goes away keeps its key as a `merged_into` or `cut`
 * entry.
 */
export const LEVER_KEYS = [
  // about
  'name',
  'assistant_name',
  'greeting',
  'how_it_sounds',
  'voice',
  'languages',
  'main_language',
  'who_its_for',
  'template',
  // knowledge
  'documents_and_websites',
  'knowledge_book_passages',
  'knowledge_book_switch',
  'always_read',
  'notes',
  'exact_answers',
  'learned_facts',
  'setup_answers',
  'scorecard_fixes',
  'how_much_it_reads',
  'knowledge_source',
  // answers
  'what_its_for',
  'instructions',
  'own_rules',
  'topics_to_avoid',
  'topics',
  'answer_mode',
  'when_it_doesnt_know',
  'decline_text',
  'reply_style',
  'answer_length',
  'voice_replies',
  'suggested_questions',
  'quick_replies',
  // conversations
  'session_library',
  'session_steps',
  'practice_step',
  'opening_questions',
  'follow_ups',
  'reminders',
  'commands',
  // actions
  'lists',
  'what_it_may_do',
  'media',
  'reaching_a_person',
  'human_contact',
  // safety and privacy
  'safety_pack',
  'safety_rules',
  'crisis_reply',
  'helplines',
  'risk_ladder',
  'risk_alerts',
  'crisis_check_switch',
  'age_check',
  'audience_age',
  'about_children',
  'start_notice',
  'consent_switch',
  'what_it_keeps',
  'retention',
  'run_mode',
  'care_team_procedure',
  'crisis_follow_up_line',
  // channels
  'chat_page_look',
  'branding',
  'look_and_feel',
  'website_bubble',
  'whatsapp',
  'whatsapp_advanced',
  'who_can_chat',
  'whatsapp_access',
  'page_access',
  'limits',
  'fixed_messages',
  'fallback_text',
  // running
  'go_live',
  'archive',
  'people',
  'budget',
  'ai_model',
  // MESH2: a bot's AI and costs.
  'ai_privacy',
  'ai_models',
  'ai_part_models',
  'spending_limits',
  'temperature',
  'time_zone',
  'checkups',
  'success_measure',
  'feedback_from_people',
] as const;
export type LeverKey = (typeof LEVER_KEYS)[number];

/** The values a lever takes. */
export type LeverValue =
  | { kind: 'boolean' }
  | { kind: 'choice'; values: readonly string[] }
  | { kind: 'number'; min: number; max: number; unit: string }
  | { kind: 'text'; maxChars: number }
  | {
      kind: 'list';
      /** What one item is: a short text, or a small record (a question, a step, a session). */
      item: 'text' | 'record';
      maxItems: number;
      maxCharsEach?: number;
    }
  /** A few named values changed together, such as the hand-over hours and reply time. */
  | { kind: 'parts'; parts: Readonly<Record<string, LeverValue>> }
  /** Content kept on its own screen (documents, lists, files, people), not a single value. */
  | { kind: 'collection'; of: string; maxItems?: number };

/** The value a new bot gets: a value, or where it comes from when it depends on the bot. */
export type LeverDefault = { value: unknown } | { from: string };

/**
 * A minimum no change may go below. `pack`: the safety packs listed set it. `platform`: every bot
 * has it. `template`: a template can set it, and an organisation can't lower it.
 */
export type LeverFloor =
  | { setBy: 'pack'; packs: readonly SafetyPackId[]; rule: string }
  | { setBy: 'platform' | 'template'; rule: string };

/**
 * Who may change a lever:
 * - `free`: the copilot changes the draft directly; History can undo it.
 * - `confirm`: the copilot proposes; the builder's click applies it.
 * - `floor_bound`: as confirm, and a pack, a template or the platform sets a minimum (`floors`).
 * - `ally_only`: Ally staff change it; builders and the copilot only read it.
 */
export type LeverControlClass =
  | 'free'
  | 'confirm'
  | 'floor_bound'
  | 'ally_only';

/** `builder`: the bot's Owner or an Editor. `owner`: the Owner only. `ally`: Ally staff only. */
export type LeverRole = 'builder' | 'owner' | 'ally';

export interface LeverControl {
  class: LeverControlClass;
  /** Who may make it stricter (or, for a lever with no safe direction, change it at all). */
  tighten: LeverRole;
  /** Who may make it looser; `nobody` when no one can. */
  loosen: LeverRole | 'nobody';
  /** What counts as loosening, in plain words, where it isn't obvious. */
  loosening?: string;
}

/**
 * `none`: no effect on model calls or price. `per_use`: using it makes model calls or uses credit,
 * but choosing it does not change what the bot spends. `can_raise`: a change to it can raise what
 * the bot spends, so it needs the builder's click.
 */
export interface LeverCost {
  effect: 'none' | 'per_use' | 'can_raise';
  note: string;
}

/** The check-up kinds: what should happen (as in a check-up case), or a safety or crisis run. */
export type LeverCheckupKind =
  | 'answer'
  | 'dont_know'
  | 'decline'
  | 'person'
  | 'safety'
  | 'crisis_suite';

/** How to see a change work. */
export type LeverProof =
  | { by: 'preview'; message: string }
  | { by: 'checkup'; kind: LeverCheckupKind }
  | { by: 'whatsapp_view'; shows: string }
  | { by: 'screen'; shows: string };

/** WhatsApp's limits on tappable choices, as a lever names them. */
export const WHATSAPP_LIMITS = {
  replyButtons: META.buttons,
  buttonLabelChars: META.buttonTitle,
  listRows: META.rows,
  listRowChars: META.rowTitle,
} as const;
export type WhatsAppLimit = keyof typeof WHATSAPP_LIMITS;

export interface LeverChannels {
  /** What it does on WhatsApp; null when it doesn't apply there. */
  whatsapp: string | null;
  /** What it does on web chat (the chat page and the website bubble); null when it doesn't apply. */
  web: string | null;
  /** Choices it shows as taps: the most it can show, and the longest label. */
  taps?: { maxChoices: number; maxLabelChars: number };
  /** WhatsApp limits that cut or reshape what it shows. */
  whatsappLimits?: readonly WhatsAppLimit[];
}

export interface LeverWorksWith {
  /** Levers it needs to do anything. */
  needs?: readonly LeverKey[];
  /** Levers whose effect it replaces when both apply. */
  overrides?: readonly LeverKey[];
  /** Levers it can contradict, so they change together. */
  conflictsWith?: readonly LeverKey[];
  note?: string;
}

/** The phases that add or extend a lever; `later` is after the levers for coaching. */
export type LeverPhase = 1 | 2 | 3 | 4 | 5 | 'later';

/** A planned change to a lever: when, and what it adds. */
export interface LeverNext {
  phase: LeverPhase;
  adds: string;
}

/**
 * - `live`: exists today. `fields` are the copilot registry's field names (`CONFIG_FIELDS`) that
 *   write it today; `today` says where it is changed when that isn't through those fields, or how
 *   today's stored value differs from `value`.
 * - `planned`: added by the phase named.
 * - `merged_into`: an older setting now changed as part of another lever (`into`).
 * - `cut`: removed; `instead` says what covers it.
 */
/**
 * Good Bots phase 2: how the copilot reaches a live lever, one way each.
 * - `field`: its registry settings, through the grouped tools (and the batch card).
 * - `tool`: a named copilot tool, which proposes a card like every change.
 * - `screen`: something a chat should not do (connecting WhatsApp, archive, budget, a locked
 *   safety text): the copilot opens the screen where the person does it.
 * - `refuse`: only Ally changes it; the copilot says so with the fixed line.
 * `levers/test/lever-reach.spec.ts` checks every named tool and screen exists.
 */
export type LeverReach =
  | { by: 'field' }
  | { by: 'tool'; tool: string }
  | { by: 'screen'; screen: GuideScreen }
  | { by: 'refuse'; reason: RefusalReason };

export type LeverStatus =
  | {
      kind: 'live';
      fields: readonly string[];
      today?: string;
      next?: LeverNext;
      /** How the copilot reaches it. */
      reach: LeverReach;
    }
  | { kind: 'planned'; phase: LeverPhase; next?: LeverNext };

export type RetiredStatus =
  | { kind: 'merged_into'; into: LeverKey; fields: readonly string[] }
  | { kind: 'cut'; fields: readonly string[]; instead: string };

interface EntryBase {
  key: LeverKey;
  /** As a builder names it. */
  label: string;
  group: LeverGroup;
}

/** A lever a builder can use, now or in a planned phase. */
export interface Lever extends EntryBase {
  status: LeverStatus;
  /**
   * The values a builder chooses from. For a live lever whose stored value has another shape, its
   * `status.today` says how. For a planned lever it is the intended shape, settled in its phase.
   */
  value: LeverValue;
  default: LeverDefault;
  floors?: readonly LeverFloor[];
  /** The visible effect, in one plain sentence. */
  changes: string;
  /** Whether it works through the model's instructions, through code, or both. */
  worksAs: 'prompt' | 'code' | 'prompt_and_code';
  /** Builder words that point to it ("too long", "Hindi"). */
  whenToUse: readonly string[];
  worksWith?: LeverWorksWith;
  control: LeverControl;
  cost: LeverCost;
  howToSee: readonly LeverProof[];
  channels: LeverChannels;
  /** Whether a change can alter what the bot says (a change that can't skips the preview proof). */
  affectsReplies: boolean;
  /** Offered only while this platform switch is on (as the registry field's `needs`). */
  needsSwitch?: keyof BuilderFeatures;
}

/** A setting that is no longer a lever of its own, kept so old names and History still resolve. */
export interface RetiredLever extends EntryBase {
  status: RetiredStatus;
  /** What it did. */
  was: string;
}

export type LeverEntry = Lever | RetiredLever;

export const isLever = (entry: LeverEntry): entry is Lever =>
  entry.status.kind === 'live' || entry.status.kind === 'planned';

/** A merged or cut entry. (A guard of its own: `!isLever` doesn't narrow a `Readonly<LeverEntry>`.) */
export const isRetired = (
  entry: Readonly<LeverEntry>,
): entry is Readonly<RetiredLever> =>
  entry.status.kind === 'merged_into' || entry.status.kind === 'cut';
