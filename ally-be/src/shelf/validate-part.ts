import { listPurpose } from '../chatbot/lists/list-purpose';
import {
  KEY_SLUG,
  RESERVED_FIELD_KEYS,
  normaliseOptions,
  relationTarget,
} from '../chatbot/lists/list-fields';
import { ListRefusalException } from '../chatbot/lists/list-refusals';
import { ListConstraintKind, ListFieldType } from '../chatbot/enum/list.enum';
import { sessionScriptProblems } from '../chatbot/sessions/session-script';
import { lintSentence } from '../chatbot/sentences/lints';
import { checkById, thenById, whenById } from '../chatbot/sentences/registry';
import type {
  Sentence,
  SentenceDef,
} from '../chatbot/sentences/sentence.types';
import {
  ExactAnswersInvalid,
  parseExactAnswers,
} from '../chatbot/exact-answers/exact-answer';
import {
  DESIGNABLE_KINDS,
  HELPER_IDS,
  SHELF_PART_KINDS,
  SHELF_PART_LIMITS,
  type PartRule,
  type ShelfPart,
} from './part-format';

/**
 * MESH5: one check for every shelf part, whoever made it (a template seed, "Save this part", the
 * designer). It runs the checks each kind already has (the list key and field rules, `lintSentence`
 * with the columns, `sessionScriptProblems`, `parseExactAnswers`) and the shelf's own gates:
 * never a safety rule, never anything that sends a message or calls outside. Pure; a part with any
 * problem is never stored and never shown as a change card.
 *
 * Two checks need the database and run where the part is added, not here: a list key that clashes
 * with the bot's (shown in the card) and an exact answer the crisis check calls a crisis
 * (`ExactAnswersService.crisisQuestion`).
 */

export interface PartProblem {
  /** Where, e.g. `lists[0].fields[2].key`. */
  path: string;
  /** Owner words, for the card and the Copilot. */
  message: string;
  /** A forbidden kind (§2b): the designer explains what it can make instead. */
  forbidden?: 'safety_rule' | 'sends' | 'kind';
}

export interface ValidateContext {
  /** Who made it: the designer may draft only `DESIGNABLE_KINDS`. */
  by: 'designer' | 'builder' | 'ally';
  /** The bot's existing lists and their columns, for relation targets and rule blanks. */
  columns?: ReadonlyMap<string, ReadonlySet<string>>;
  /** The bot's rules, so a clash with one is a lint. */
  rules?: readonly Sentence[];
  privacy?: 'anonymous' | 'per_person';
}

const FIELD_TYPES = new Set<string>(Object.values(ListFieldType));
const RULE_KINDS = new Set<string>(Object.values(ListConstraintKind));

/** Safety checks a template applies; a part never carries one (Step 0 §1). */
export const SAFETY_CHECKS: ReadonlySet<string> = new Set([
  'check.never_diagnose',
]);

/**
 * Whether a rule is a safety rule: it reads upset, follows with a protective step, or applies a
 * safety check. These stay with the pack and Ally (MESH5 never-relaxed rule 3).
 */
export function isSafetyRule(def: SentenceDef): boolean {
  if (whenById(def.when?.id)?.readsUpset) return true;
  if (def.check && SAFETY_CHECKS.has(def.check.id)) return true;
  return (def.then ?? []).some((p) => thenById(p.id)?.protective);
}

/** Whether a rule sends a message to someone (hand over, tell staff). */
export function sendsMessage(def: SentenceDef): boolean {
  return (def.then ?? []).some((p) => thenById(p.id)?.safety === 'sends');
}

function ruleProblems(
  rule: PartRule,
  path: string,
  ctx: ValidateContext,
  columns: ReadonlyMap<string, ReadonlySet<string>>,
): PartProblem[] {
  const out: PartProblem[] = [];
  // A drafted part is the model's JSON: a missing rule is a problem to send back, never a crash.
  if (!rule || typeof rule !== 'object') {
    return [{ path, message: 'A rule needs a short key and a "when".' }];
  }
  if (!KEY_SLUG.test(rule.key ?? '')) {
    out.push({ path: `${path}.key`, message: 'A rule needs a short key.' });
  }
  const def = rule.def;
  if (!def?.when?.id) {
    return [...out, { path, message: 'A rule needs a "when".' }];
  }
  if (isSafetyRule(def)) {
    out.push({
      path,
      message:
        'Safety rules stay with Ally and your safety settings; a part can’t carry one.',
      forbidden: 'safety_rule',
    });
    return out;
  }
  if (sendsMessage(def)) {
    out.push({
      path,
      message:
        'A part can’t send messages to anyone; hand-over stays in your People settings.',
      forbidden: 'sends',
    });
    return out;
  }
  if (def.check && !checkById(def.check.id)) {
    out.push({ path, message: "Ally doesn't know that check." });
  }
  for (const lint of lintSentence(def, {
    privacy: ctx.privacy ?? 'per_person',
    others: ctx.rules ?? [],
    columns,
  })) {
    if (lint.level === 'refuse') out.push({ path, message: lint.message });
  }
  return out;
}

function listProblems(
  part: ShelfPart,
  ctx: ValidateContext,
): { problems: PartProblem[]; columns: Map<string, Set<string>> } {
  const problems: PartProblem[] = [];
  const columns = new Map<string, Set<string>>(
    [...(ctx.columns ?? new Map())].map(([k, v]) => [k, new Set(v)]),
  );
  if (part.body.kind !== 'list') return { problems, columns };
  const lists = part.body.lists ?? [];
  if (!lists.length || lists.length > SHELF_PART_LIMITS.lists) {
    problems.push({
      path: 'lists',
      message: `A list part holds 1 to ${SHELF_PART_LIMITS.lists} lists.`,
    });
  }
  const ownKeys = new Set<string>();
  lists.forEach((list, i) => {
    const at = `lists[${i}]`;
    if (!KEY_SLUG.test(list.key ?? '') || list.key.startsWith('_')) {
      problems.push({
        path: `${at}.key`,
        message:
          'A list key uses lower case letters, digits and _, at most 40 characters.',
      });
    }
    if (ownKeys.has(list.key)) {
      problems.push({ path: `${at}.key`, message: 'Two lists share a key.' });
    }
    ownKeys.add(list.key);
    if (!list.name?.trim()) {
      problems.push({ path: `${at}.name`, message: 'A list needs a name.' });
    }
    const fields = new Set<string>();
    (list.fields ?? []).forEach((f, j) => {
      const fat = `${at}.fields[${j}]`;
      if (!KEY_SLUG.test(f.key ?? '') || RESERVED_FIELD_KEYS.has(f.key)) {
        problems.push({
          path: `${fat}.key`,
          message: 'A column key uses lower case letters, digits and _.',
        });
      }
      if (fields.has(f.key)) {
        problems.push({
          path: `${fat}.key`,
          message: 'Two columns share a key.',
        });
      }
      fields.add(f.key);
      if (!f.label?.trim()) {
        problems.push({
          path: `${fat}.label`,
          message: 'A column needs a name.',
        });
      }
      if (!FIELD_TYPES.has(f.type)) {
        problems.push({
          path: `${fat}.type`,
          message: "Ally doesn't know that kind of column.",
        });
        return;
      }
      // The list engine's own check on a column's options (a choice's values, a relation's
      // target), so a part that passes here is one Approve can add (MESH5 browser check).
      try {
        normaliseOptions(f.key, f.label ?? f.key, f.type, f.options);
      } catch (error) {
        if (!(error instanceof ListRefusalException)) throw error;
        problems.push({
          path: `${fat}.options`,
          message: error.refusal.message,
        });
      }
    });
    if (!fields.size) {
      problems.push({
        path: `${at}.fields`,
        message: 'A list needs a column.',
      });
    }
    columns.set(list.key, fields);
    // FX20 D2 (T20-6): a list the bot fills says whose entry it is: `settings.person_field` names
    // a column that points at the contact. Without it the bot can add a crop-loss report but not
    // say whose, and "my reports" finds nothing.
    if (listPurpose(list) === 'fills' && !personFieldOf(list)) {
      problems.push({
        path: `${at}.settings.person_field`,
        message: PERSON_FIELD_MISSING,
      });
    }
  });
  // Relations point inside the part or at a list the bot already has (lists move together).
  lists.forEach((list, i) =>
    (list.fields ?? []).forEach((f, j) => {
      if (f.type !== ListFieldType.RELATION) return;
      const key = relationTarget({ options: f.options ?? {} } as never);
      if (!key || key === 'contact') return;
      if (!columns.has(key)) {
        problems.push({
          path: `lists[${i}].fields[${j}]`,
          message: `This column points at a list called "${key}" that isn't in the part or the bot.`,
        });
      }
    }),
  );
  lists.forEach((list, i) =>
    (list.rules ?? []).forEach((rule, j) => {
      const at = `lists[${i}].rules[${j}]`;
      if (!RULE_KINDS.has(rule?.kind)) {
        problems.push({
          path: at,
          message: "Ally doesn't know that list rule.",
        });
        return;
      }
      const cfg = (rule.config ?? {}) as {
        field?: string;
        fields?: string[];
        where?: { field?: string };
      };
      const named = [cfg.field, ...(cfg.fields ?? []), cfg.where?.field].filter(
        (k): k is string => typeof k === 'string',
      );
      for (const k of named) {
        if (!columns.get(list.key)?.has(k)) {
          problems.push({
            path: at,
            message: `This rule names a column "${k}" the list doesn't have.`,
          });
        }
      }
    }),
  );
  (part.body.rules ?? []).forEach((entry, i) => {
    const at = `rules[${i}]`;
    const { list, rule } = (entry ?? {}) as Partial<typeof entry>;
    if (!rule) {
      problems.push({
        path: at,
        message:
          'In a list part a rule is { list, rule: { key, def } }, about one of its lists.',
      });
      return;
    }
    if (!ownKeys.has(list ?? '')) {
      problems.push({
        path: at,
        message: 'A rule in a list part must be about one of its lists.',
      });
    }
    problems.push(...ruleProblems(rule, at, ctx, columns));
  });
  return { problems, columns };
}

/** Every problem with a part; empty means it can be stored and offered. */
export function validatePart(
  part: unknown,
  ctx: ValidateContext,
): PartProblem[] {
  const p = part as ShelfPart;
  if (!p || typeof p !== 'object' || p.v !== 1 || !p.body) {
    return [{ path: '', message: 'This isn’t a part Ally can read.' }];
  }
  const kind = p.body.kind;
  if (!SHELF_PART_KINDS.includes(kind)) {
    return [
      {
        path: 'body.kind',
        message: 'Ally doesn’t know that kind of part.',
        forbidden: 'kind',
      },
    ];
  }
  if (ctx.by === 'designer' && !DESIGNABLE_KINDS.includes(kind)) {
    return [
      {
        path: 'body.kind',
        message:
          'I can make steps, lists, rules and exact answers. Helpers come from Ally’s shelf.',
        forbidden: 'kind',
      },
    ];
  }
  const out: PartProblem[] = [];
  if (!p.title?.trim() || p.title.length > SHELF_PART_LIMITS.titleChars) {
    out.push({ path: 'title', message: 'A part needs a short name.' });
  }
  if ((p.description ?? '').length > SHELF_PART_LIMITS.descriptionChars) {
    out.push({ path: 'description', message: 'The description is too long.' });
  }
  if (!Array.isArray(p.languages) || !p.languages.length) {
    out.push({ path: 'languages', message: 'Say which languages it’s in.' });
  }
  if (!Array.isArray(p.tests) || p.tests.length > SHELF_PART_LIMITS.tests) {
    out.push({
      path: 'tests',
      message: `A part has up to ${SHELF_PART_LIMITS.tests} tests.`,
    });
  } else {
    p.tests.forEach((t, i) => {
      if (!t?.send?.trim() || !t.expect) {
        out.push({
          path: `tests[${i}]`,
          message: 'A test needs a message and what a good reply does.',
        });
      }
    });
  }

  switch (p.body.kind) {
    case 'list':
      out.push(...listProblems(p, ctx).problems);
      break;
    case 'rule': {
      const rules = p.body.rules ?? [];
      if (!rules.length || rules.length > SHELF_PART_LIMITS.rules) {
        out.push({
          path: 'rules',
          message: `A rule part holds 1 to ${SHELF_PART_LIMITS.rules} rules.`,
        });
      }
      const columns = new Map<string, Set<string>>(
        [...(ctx.columns ?? new Map<string, ReadonlySet<string>>())].map(
          ([k, v]) => [k, new Set(v)],
        ),
      );
      rules.forEach((r, i) =>
        out.push(...ruleProblems(r, `rules[${i}]`, ctx, columns)),
      );
      break;
    }
    case 'steps':
      for (const problem of sessionScriptProblems(p.body.script)) {
        out.push({ path: `script.${problem.path}`, message: problem.message });
      }
      break;
    case 'exact_answers':
      try {
        if (!parseExactAnswers(p.body.answers).length) {
          out.push({ path: 'answers', message: 'Add at least one answer.' });
        }
      } catch (e) {
        if (!(e instanceof ExactAnswersInvalid)) throw e;
        out.push({ path: 'answers', message: e.message });
      }
      break;
    case 'helper':
      if (!HELPER_IDS.includes(p.body.helper)) {
        out.push({ path: 'helper', message: 'Ally doesn’t know that helper.' });
      }
      break;
  }
  return out;
}

// COPY: proposed (TEXTS-FX20 D2)
const PERSON_FIELD_MISSING =
  'A list the bot fills needs a column for the person it’s about (linked to their contact).';

/** The list's person column, if it names one that points at the contact. */
function personFieldOf(list: {
  settings?: { person_field?: unknown } | null;
  fields?: ReadonlyArray<{ key: string; type: string; options?: unknown }>;
}): string | null {
  const key = list.settings?.person_field;
  if (typeof key !== 'string') return null;
  const field = (list.fields ?? []).find((f) => f.key === key);
  if (!field || field.type !== ListFieldType.RELATION) return null;
  return relationTarget({ options: field.options ?? {} } as never) === 'contact'
    ? key
    : null;
}
