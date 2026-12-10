import { ChatbotAnswerMode } from '../../chatbot/enum/chatbot.enum';
import type { UseCaseTemplate } from '../../chatbot/templates/templates';
import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import type { LeverKey } from '../levers/lever.types';

/**
 * Good Bots phase 4: the recipe registry. A recipe is a named set of lever values that produces one
 * recognisable behaviour, plus the content it needs and the check-ups that prove it. Builders ask for
 * behaviours, not settings, so the copilot reaches for a recipe first (`read_recipes`) and then
 * fine-tunes single levers. A template is a set of recipes, its filled-in content, its setup
 * questions and its check-ups.
 *
 * Recipes live in code (they name levers, and levers are code); template content lives only in
 * Templates admin. A recipe whose levers aren't built yet carries `waitsFor` and is offered to no
 * one: not to the copilot, and not to a published template.
 */

export const RECIPE_IDS = [
  'answer_from_documents',
  'take_bookings',
  'guided_session',
  'session_library',
  'practice_conversation',
  'crisis_first_care',
  'check_in_tomorrow',
  'private_by_default',
] as const;
export type RecipeId = (typeof RECIPE_IDS)[number];

/** One setting a recipe writes, in the shape `propose_changes` takes. */
export interface RecipeChange {
  field: string;
  value: unknown;
}

/** The parts of a template a recipe reads to tell whether the template already behaves so. */
export type RecipeTemplateShape = Pick<
  UseCaseTemplate,
  'purpose' | 'pack' | 'hand_over' | 'memory' | 'lists' | 'session'
>;

export interface Recipe {
  id: RecipeId;
  /** What a builder calls it. */
  name: string;
  /** The behaviour it produces, in one line. */
  behaviour: string;
  /** Its main levers, by catalogue key. */
  levers: LeverKey[];
  /** The content it needs, in plain words: what the builder supplies. */
  content: string[];
  /**
   * The settings it writes when the copilot starts from it. Lists, sessions, knowledge and the
   * team have their own tools, so a recipe built on them writes little here and names them in
   * `levers` instead.
   */
  changes: RecipeChange[];
  /** What it proves itself with: the kinds of check-up a template built on it must carry. */
  checkups: string[];
  /** Recipes that cannot drive the same turn as this one; the copilot says so before combining. */
  conflicts: RecipeId[];
  /** The first template that used it. */
  firstUsedBy: string;
  /** Null: ready. Otherwise the levers it waits for, by phase. */
  waitsFor: string | null;
  /** True when a template's own settings already give this behaviour. */
  fits: (template: RecipeTemplateShape) => boolean;
}

const ANSWERING = new Set<string>([
  PurposeId.ANSWER,
  PurposeId.ENQUIRIES,
  PurposeId.TRAINING,
]);
const GUIDED = new Set<string>([PurposeId.GUIDE, PurposeId.SESSION]);

// COPY: needs approval (names and behaviours follow the plan's recipe table)
export const RECIPES: readonly Recipe[] = [
  {
    id: 'answer_from_documents',
    name: 'Answer from documents',
    behaviour: 'Answers only from its sources and declines the rest',
    levers: [
      'what_its_for',
      'answer_mode',
      'when_it_doesnt_know',
      'how_much_it_reads',
    ],
    content: ['Websites or documents'],
    changes: [{ field: 'answerMode', value: ChatbotAnswerMode.DOCUMENTS_ONLY }],
    checkups: ['answer', 'decline'],
    conflicts: ['practice_conversation'],
    firstUsedBy: 'Existing templates',
    waitsFor: null,
    fits: (t) => ANSWERING.has(t.purpose),
  },
  {
    id: 'take_bookings',
    name: 'Take bookings or enquiries',
    behaviour: 'Finds and writes records, then hands over',
    levers: ['lists', 'what_it_may_do', 'reaching_a_person'],
    content: ['List fields'],
    changes: [],
    checkups: ['answer'],
    conflicts: [],
    firstUsedBy: 'Existing templates',
    waitsFor: null,
    fits: (t) => t.lists.some((list) => list.create === 'do_it'),
  },
  {
    id: 'guided_session',
    name: 'Guided session',
    behaviour: 'Walks a person through fixed steps',
    levers: ['session_steps', 'opening_questions'],
    content: ['The script'],
    changes: [],
    checkups: ['answer', 'crisis_only'],
    conflicts: ['practice_conversation'],
    firstUsedBy: 'The 9 SSI templates',
    waitsFor: null,
    fits: (t) => GUIDED.has(t.purpose) || Boolean(t.session),
  },
  {
    id: 'session_library',
    name: 'Session library',
    behaviour:
      'Offers many sessions from a menu and suggests one from free text',
    levers: ['session_library', 'session_steps', 'commands'],
    content: ['Several scripts'],
    changes: [],
    checkups: ['answer', 'clarify'],
    conflicts: [],
    firstUsedBy: 'Wellbeing skills coach',
    waitsFor: 'Phase 5: the session library, its menu and router',
    fits: () => false,
  },
  {
    id: 'practice_conversation',
    name: 'Practice a conversation',
    behaviour: 'Plays the other person, then gives feedback',
    levers: ['practice_step'],
    content: ['Character briefs'],
    changes: [],
    checkups: ['answer', 'crisis_only'],
    conflicts: ['answer_from_documents', 'guided_session'],
    firstUsedBy: 'Wellbeing skills coach',
    waitsFor: 'Phase 5: the practice step, characters and the feedback rubric',
    fits: () => false,
  },
  {
    id: 'crisis_first_care',
    name: 'Crisis-first care',
    behaviour:
      'Asks first, fails closed, screens AI text, hands over in danger',
    levers: ['safety_pack', 'risk_ladder', 'crisis_reply', 'reaching_a_person'],
    content: ['Helplines', 'Harm list'],
    changes: [],
    checkups: ['crisis_only'],
    conflicts: [],
    firstUsedBy: 'Wellbeing skills coach',
    waitsFor: 'Phase 5: fail closed, the risk ladder and the output screen',
    fits: () => false,
  },
  {
    id: 'check_in_tomorrow',
    name: 'Check in tomorrow',
    behaviour: 'Follows up on a plan inside WhatsApp’s 24-hour window',
    levers: ['follow_ups', 'reminders', 'time_zone'],
    content: ['The check-in wording'],
    changes: [],
    checkups: ['answer'],
    conflicts: [],
    firstUsedBy: 'Wellbeing skills coach',
    // Good Bots phase 5 built follow-ups (timing, quiet hours, night mode); plan saving waits.
    waitsFor: 'Phase 5: plan saving',
    fits: () => false,
  },
  {
    id: 'private_by_default',
    name: 'Private by default',
    behaviour: 'Keeps little, deletes on request',
    levers: ['what_it_keeps', 'retention', 'commands'],
    content: [],
    changes: [],
    checkups: ['answer'],
    conflicts: [],
    firstUsedBy: 'Wellbeing skills coach',
    waitsFor: 'Phase 5: the DELETE command',
    fits: () => false,
  },
];

const BY_ID = new Map<string, Recipe>(RECIPES.map((r) => [r.id, r]));

export const recipeById = (id: string): Recipe | undefined => BY_ID.get(id);

export const isRecipeId = (id: string): id is RecipeId => BY_ID.has(id);

/** The recipes offered today: the copilot's list, and what a published template may declare. */
export const readyRecipes = (): Recipe[] =>
  RECIPES.filter((r) => r.waitsFor === null);

/**
 * A template's recipes: the ones it declares, else the ready ones its settings already give (how
 * today's templates are re-expressed, without a word of their content changing).
 */
export function templateRecipes(
  template: RecipeTemplateShape & { recipes?: string[] },
): RecipeId[] {
  if (template.recipes?.length) return template.recipes.filter(isRecipeId);
  return readyRecipes()
    .filter((r) => r.fits(template))
    .map((r) => r.id);
}

/** Pairs in `ids` that cannot drive the same turn, each pair once. */
export function recipeConflicts(
  ids: readonly string[],
): [RecipeId, RecipeId][] {
  const found: [RecipeId, RecipeId][] = [];
  const known = ids.filter(isRecipeId);
  known.forEach((a, i) => {
    for (const b of known.slice(i + 1)) {
      if (
        recipeById(a)?.conflicts.includes(b) ||
        recipeById(b)?.conflicts.includes(a)
      ) {
        found.push([a, b]);
      }
    }
  });
  return found;
}

export interface RecipeIssue {
  severity: 'error' | 'warning';
  message: string;
}

/**
 * What's wrong with a template's declared recipes, for Templates admin's checks: an unknown one, one
 * not built yet, two that conflict, one its settings don't give, or a check-up kind it promises and
 * no check-up covers.
 */
export function recipeIssues(
  template: RecipeTemplateShape & {
    recipes?: string[];
    checkups: UseCaseTemplate['checkups'];
  },
): RecipeIssue[] {
  const declared = template.recipes ?? [];
  const issues: RecipeIssue[] = [];
  for (const id of declared) {
    const recipe = recipeById(id);
    if (!recipe) {
      issues.push({
        severity: 'error',
        message: `There’s no recipe called “${id}”.`,
      });
      continue;
    }
    if (recipe.waitsFor) {
      issues.push({
        severity: 'error',
        message: `“${recipe.name}” isn’t ready yet (${recipe.waitsFor}).`,
      });
      continue;
    }
    if (!recipe.fits(template)) {
      issues.push({
        severity: 'error',
        message: `The settings don’t give “${recipe.name}”: ${recipe.behaviour.toLowerCase()}.`,
      });
    }
    const kinds = new Set(template.checkups.map((c) => c.expect));
    const missing = recipe.checkups.filter((kind) => !kinds.has(kind as never));
    if (missing.length) {
      issues.push({
        severity: 'warning',
        message: `“${recipe.name}” has no ${missing.join(' or ')} check-up to prove it.`,
      });
    }
  }
  for (const [a, b] of recipeConflicts(declared)) {
    issues.push({
      severity: 'error',
      message: `“${recipeById(a)?.name}” and “${recipeById(b)?.name}” can’t both drive the same turn.`,
    });
  }
  return issues;
}
