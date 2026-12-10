import {
  TEMPLATES,
  type UseCaseTemplate,
} from '../../../chatbot/templates/templates';
import { withSessionTemplates } from '../../../chatbot/templates/session-templates';
import { validateTemplate } from '../../../chatbot/templates/template-validation';
import { configField } from '../../config/config-fields';
import { parseValue } from '../../service/config-registry.service';
import { LEVER_KEYS } from '../../levers/lever.types';
import { leverEntry } from '../../levers/lever-catalogue';
import {
  RECIPES,
  RECIPE_IDS,
  readyRecipes,
  recipeConflicts,
  recipeIssues,
  templateRecipes,
} from '../recipes';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const errorsOf = (m: unknown) =>
  validateTemplate(m)
    .filter((i) => i.severity === 'error')
    .map((i) => `${i.path}: ${i.message}`);

/** Every built-in template, the guided-session versions included. */
const BUILT_IN: UseCaseTemplate[] = [
  ...TEMPLATES,
  ...withSessionTemplates(TEMPLATES).filter((t) => !TEMPLATES.includes(t)),
];

describe('the recipe registry (Good Bots phase 4)', () => {
  it('has one entry per id, each naming catalogue levers', () => {
    expect(RECIPES.map((r) => r.id)).toEqual([...RECIPE_IDS]);
    for (const recipe of RECIPES) {
      expect(recipe.levers.length).toBeGreaterThan(0);
      for (const lever of recipe.levers) expect(LEVER_KEYS).toContain(lever);
      for (const other of recipe.conflicts) expect(RECIPE_IDS).toContain(other);
    }
  });

  it('builds a ready recipe only on live levers', () => {
    for (const recipe of readyRecipes()) {
      for (const lever of recipe.levers) {
        expect([lever, leverEntry(lever)?.status.kind]).toEqual([
          lever,
          'live',
        ]);
      }
    }
  });

  it('writes only values the registry accepts, through fields the copilot may write', () => {
    for (const recipe of readyRecipes()) {
      for (const change of recipe.changes) {
        const field = configField(change.field);
        expect(field).not.toBeNull();
        expect(field?.copilotNever).toBeFalsy();
        expect(() => parseValue(field!, change.value)).not.toThrow();
      }
    }
  });

  it('declares conflicts both ways when either side names one', () => {
    expect(
      recipeConflicts(['answer_from_documents', 'practice_conversation']),
    ).toEqual([['answer_from_documents', 'practice_conversation']]);
    expect(
      recipeConflicts(['practice_conversation', 'answer_from_documents']),
    ).toHaveLength(1);
    expect(recipeConflicts(['answer_from_documents', 'take_bookings'])).toEqual(
      [],
    );
  });

  it('offers only recipes whose levers are built', () => {
    expect(readyRecipes().map((r) => r.id)).toEqual([
      'answer_from_documents',
      'take_bookings',
      'guided_session',
    ]);
    for (const r of RECIPES.filter((x) => x.waitsFor)) {
      expect(r.waitsFor).toMatch(/^Phase 5/);
    }
  });
});

describe('gate: every built-in template, re-expressed as recipes, passes its own checks unchanged', () => {
  it.each(BUILT_IN.map((t) => [t.id, t] as const))('%s', (_id, template) => {
    const recipes = templateRecipes(template);
    // It is built from at least one recipe, and none of them conflict.
    expect(recipes.length).toBeGreaterThan(0);
    expect(recipeConflicts(recipes)).toEqual([]);
    // Declaring them changes nothing a check sees: the same errors (none) as before.
    const declared = { ...clone(template), recipes };
    expect(errorsOf(declared)).toEqual(errorsOf(clone(template)));
    expect(
      recipeIssues(declared).filter((i) => i.severity === 'error'),
    ).toEqual([]);
    // Nothing a template does changes: content and check-ups are untouched by the re-expression.
    const rest: Partial<typeof declared> = { ...declared };
    delete rest.recipes;
    expect(rest).toEqual(clone(template));
  });

  it('reads a template’s recipes from its settings', () => {
    const byId = (id: string) =>
      templateRecipes(BUILT_IN.find((t) => t.id === id)!);
    expect(byId('helpline')).toEqual([
      'answer_from_documents',
      'take_bookings',
    ]);
    expect(byId('handbook')).toEqual(['answer_from_documents']);
    expect(byId('ssi_small_steps')).toContain('guided_session');
  });
});

describe('recipe checks on a template (Templates admin → publish)', () => {
  const base = () => clone(TEMPLATES.find((t) => t.id === 'helpline')!);

  it('refuses an unknown recipe, one not built yet, and two that conflict', () => {
    expect(errorsOf({ ...base(), recipes: ['nope'] }).join()).toMatch(
      /no recipe called “nope”/,
    );
    expect(
      errorsOf({ ...base(), recipes: ['practice_conversation'] }).join(),
    ).toMatch(/isn’t ready yet \(Phase 5/);
    const both = recipeIssues({
      ...base(),
      recipes: ['answer_from_documents', 'practice_conversation'],
    });
    expect(both.map((i) => i.message).join()).toMatch(
      /can’t both drive the same turn/,
    );
  });

  it('refuses a recipe the settings don’t give', () => {
    const t = { ...base(), lists: [], recipes: ['take_bookings'] };
    expect(errorsOf(t).join()).toMatch(
      /The settings don’t give “Take bookings or enquiries”/,
    );
  });

  it('warns, without blocking, when no check-up proves a recipe', () => {
    const t = {
      ...base(),
      checkups: base().checkups.filter((c) => c.expect !== 'decline'),
      recipes: ['answer_from_documents'],
    };
    expect(
      validateTemplate(t)
        .map((i) => i.message)
        .join(),
    ).toMatch(/no decline check-up to prove it/);
  });

  it('refuses a recipes value that isn’t a list of names', () => {
    expect(
      errorsOf({ ...base(), recipes: 'answer_from_documents' }).join(),
    ).toMatch(/Recipes are a list of recipe names/);
  });
});
