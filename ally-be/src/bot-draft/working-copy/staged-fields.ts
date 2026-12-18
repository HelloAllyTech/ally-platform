import { versionOf } from '../home/home-fields';
import { recipeEnabled } from '../../llm/router/recipe/recipe-switch';
import { parseRecipe } from '../../llm/router/recipe/recipe.types';
import type { BotDraft } from '../type/bot-draft.type';
import { packRulesOf } from '../safety-pack/owner-rules';
import { pendingPartsOf } from '../../shelf/pending-parts';
import { BotDraftStatus } from '../enum/bot-draft.enum';
import { ChatbotStatus } from '../../chatbot/enum/chatbot.enum';
import {
  type ExactAnswer,
  parseExactAnswers,
} from '../../chatbot/exact-answers/exact-answer';

/**
 * A chatbot whose working copy waits for Publish changes: it has gone live once (stage 3, R3).
 * Pure, so services the working copy itself depends on can ask it too (OX1 D4).
 */
export function isLiveDraft(
  draft: { liveAt?: Date | string | null; status?: string | null },
  chatbot: { status?: string | null },
): boolean {
  return (
    Boolean(draft.liveAt) ||
    draft.status === BotDraftStatus.PUBLISHED ||
    chatbot.status !== ChatbotStatus.DRAFT
  );
}

/**
 * MESH3: the part of a recipe a builder stages (parts and the bot's limits), as both sides read
 * it; null while the recipe is off or nothing is set, so it is never a pending change then.
 * Safety, embedding and conversion are never staged: Apply keeps the live bot's.
 */
export function builderRecipeOf(
  value: unknown,
): Record<string, unknown> | null {
  if (!recipeEnabled() || value == null) return null;
  const recipe = parseRecipe(value);
  const parts = Object.fromEntries(
    Object.entries(recipe.parts).filter(([ref]) => !ref.startsWith('safety')),
  );
  return {
    parts,
    ...(recipe.bot ? { bot: recipe.bot } : {}),
    ...(recipe.helpers?.length ? { helpers: recipe.helpers } : {}),
  };
}

/** Exact answers as the live side reads them; an unreadable list reads as none. */
export function exactAnswersOf(value: unknown): ExactAnswer[] {
  try {
    return parseExactAnswers(value ?? []);
  } catch {
    return [];
  }
}

/**
 * Stage 3, "What Apply covers" (plan section 3): the fields that shape answers. On a chatbot that
 * has gone live they live in the working copy and reach customers only on Apply. Operational
 * controls (access list, people, budgets, status, archive, retention) are never part of the working
 * copy: they change the live chatbot at once through their own routes.
 *
 * Quick replies are staged in the plan too; they are still per-chatbot templates written by their
 * own screen, and move into the working copy with D6 (stage 5).
 */
export const STAGED_FIELDS = [
  'name',
  'assistantName',
  'introduction',
  'tone',
  'instructions',
  'languages',
  'suggestedQuestions',
  'declineText',
  'extraNever',
  'ownerNotes',
  // OX1 §3: answers sent word for word. Safety-relevant: they skip the reply's own rules.
  'exactAnswers',
  // GR1: the owner's changes to the pack's rules (Settings → Safety rules).
  'packRules',
  // CP1: the chat page's look (Share → Chat page → Look). Not safety-relevant: no check, no cost.
  'pageLook',
  // MESH3: each part's model, when it runs and its steps, and the bot's reply time (the parts' AI
  // and cost blocks; creator only). Null while MESH_RECIPE_ENABLED is off, so never pending then.
  'recipe',
  // MESH5 decision 1: shelf and designed parts (lists, rules, steps) added to a live bot, waiting
  // for Publish. Always empty while MESH_SHELF_ENABLED is off, so never pending then.
  'pendingParts',
] as const;
export type StagedField = (typeof STAGED_FIELDS)[number];

/** The pseudo-field for documents and addresses added to a live chatbot, waiting for Apply. */
export const SOURCES_FIELD = 'sources';

/**
 * MM1: the pseudo-field for the media library's changes ("What it can send"), waiting for Apply.
 * Not safety-relevant: a file is never offered with a safety reply, and its line is data.
 */
export const MEDIA_FIELD = 'media';

/**
 * "Apply and AI cost": only these change what the assistant may say or how, so only they run the
 * safety check on Apply, and only they are refused at $0. Name, greeting and suggested questions
 * apply with no model call.
 */
export const SAFETY_RELEVANT: ReadonlySet<string> = new Set<string>([
  'assistantName',
  'tone',
  'instructions',
  'languages',
  'declineText',
  'extraNever',
  'ownerNotes',
  'exactAnswers',
  'packRules',
  SOURCES_FIELD,
]);

/**
 * The working-copy fields an owner may edit one at a time (per-field versions). Everything the
 * owner could already patch on the draft except `access`, which is an operational control.
 */
export const EDITABLE_FIELDS = [
  // MESH5: `pendingParts` is staged but never edited by hand or by the copilot (the shelf only).
  ...(STAGED_FIELDS.filter((f) => f !== 'pendingParts') as Exclude<
    StagedField,
    'pendingParts'
  >[]),
  'topics',
  'prechat',
  'branding',
  'design',
  'purpose',
  'purposeNote',
  // Book plan D1: who it serves, an interview essential.
  'audience',
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

export const isEditableField = (field: string): field is EditableField =>
  (EDITABLE_FIELDS as readonly string[]).includes(field);

/** A field's version: a hash of its value (the same scheme as the assistant home). */
export const fieldVersion = (value: unknown): string => versionOf(value);

/** A staged field's value in the working copy, normalised as the live side reads it. */
export function workingValue(config: BotDraft, field: StagedField): unknown {
  // GR1: read as the engine reads it, so "no changes" and an empty state are the same value.
  if (field === 'packRules') return packRulesOf(config.packRules);
  if (field === 'pageLook') return config.pageLook ?? null;
  if (field === 'recipe') return builderRecipeOf(config.recipe);
  if (field === 'exactAnswers') return exactAnswersOf(config.exactAnswers);
  if (field === 'pendingParts') return pendingPartsOf(config.pendingParts);
  const value = config[field];
  if (typeof value === 'string') return value.trim();
  if (Array.isArray(value)) return [...value];
  return value ?? null;
}

export function workingValues(config: BotDraft): Record<StagedField, unknown> {
  const out = {} as Record<StagedField, unknown>;
  for (const field of STAGED_FIELDS) out[field] = workingValue(config, field);
  return out;
}

/**
 * The settings hash a test reply carries, so the pane can mark a reply made on older settings
 * without the draft's version: every staged value, the safety pack and the documents it answers
 * from (attached and staged).
 */
export function settingsHash(
  config: BotDraft,
  pendingDocumentIds: string[] = [],
): string {
  return versionOf({
    fields: workingValues(config),
    pack: config.safetyPackId,
    documents: [...(config.knowledgeDocumentIds ?? [])].sort(),
    pending: [...pendingDocumentIds].sort(),
  });
}

/** One row of the pending diff. */
export interface PendingChange {
  field: StagedField | typeof SOURCES_FIELD | typeof MEDIA_FIELD;
  live: unknown;
  working: unknown;
  liveVersion: string;
  workingVersion: string;
  /** Runs the safety check on Apply, and is refused at $0. */
  safetyRelevant: boolean;
  /** The live value also changed elsewhere since the working copy last agreed with it. */
  liveChangedElsewhere: boolean;
}

/**
 * The three-way merge between the working copy and the live chatbot, per field. `base` is the hash
 * of the live value the working copy last agreed with:
 * - no base yet (an older draft, or a chatbot made by hand): the working copy adopts the live value;
 * - working unchanged since base, live changed elsewhere (the old home screen): adopt live;
 * - working equals live: in step, the base moves to it;
 * - otherwise the field is pending, and Apply writes the working value.
 */
export function mergeWithLive(
  working: Record<StagedField, unknown>,
  live: Record<StagedField, unknown>,
  base: Record<string, string>,
): {
  adopt: Partial<Record<StagedField, unknown>>;
  base: Record<string, string>;
  pending: StagedField[];
  conflicted: StagedField[];
} {
  const adopt: Partial<Record<StagedField, unknown>> = {};
  const nextBase: Record<string, string> = { ...base };
  const pending: StagedField[] = [];
  const conflicted: StagedField[] = [];
  for (const field of STAGED_FIELDS) {
    const w = fieldVersion(working[field]);
    const l = fieldVersion(live[field]);
    const b = base[field];
    // TE1 findings (#10): a look never set in the working copy (null) is no change: it follows the
    // live look. Read as a change, it failed every Publish with `The look's "preset" isn't valid`.
    if (
      (field === 'pageLook' || field === 'recipe') &&
      working[field] == null
    ) {
      nextBase[field] = l;
      continue;
    }
    if (w === l) {
      nextBase[field] = l;
    } else if (b === undefined || w === b) {
      adopt[field] = live[field];
      nextBase[field] = l;
    } else {
      pending.push(field);
      if (l !== b) conflicted.push(field);
    }
  }
  return { adopt, base: nextBase, pending, conflicted };
}
