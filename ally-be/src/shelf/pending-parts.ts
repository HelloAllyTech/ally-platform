import { KEY_SLUG } from '../chatbot/lists/list-fields';
import { ListFieldType } from '../chatbot/enum/list.enum';
import { normalise } from '../chatbot/exact-answers/exact-answer';
import type { ExactAnswer } from '../chatbot/exact-answers/exact-answer';
import type {
  Sentence,
  SentenceDef,
} from '../chatbot/sentences/sentence.types';
import { isHard } from '../chatbot/sentences/sentences.service';
import type { ShelfPart } from './part-format';
import { shelfEnabled } from './shelf-switch';

/**
 * MESH5 decision 1: a shelf or designed part added to a live bot waits in the working copy
 * (`draftConfig.pendingParts`) until Publish, and Try it and the before/after test see it first.
 * On a draft bot it is written at once. Pure: the shape, the clash check and renaming.
 */

export interface PendingPart {
  /** `shelf_part_uses.id`, so Publish marks the use live. Null for a designed part. */
  useId: string | null;
  partId: string | null;
  version: number | null;
  /** The part with the builder's choices already applied (renamed keys, skipped items). */
  part: ShelfPart;
  addedAt: string;
}

/** The staged value, normalised; always empty while the shelf is off, so never a pending change. */
export function pendingPartsOf(value: unknown): PendingPart[] {
  if (!shelfEnabled() || !Array.isArray(value)) return [];
  return value.filter(
    (p): p is PendingPart =>
      !!p && typeof p === 'object' && !!(p as PendingPart).part?.body,
  );
}

/** What already exists on the bot, for clashes. */
export interface BotHas {
  lists: ReadonlySet<string>;
  rules: ReadonlySet<string>;
  session: boolean;
  /** Exact answer questions, normalised. */
  questions: ReadonlySet<string>;
}

export type Clash =
  | { kind: 'list'; key: string; name: string; suggested: string }
  | { kind: 'rule'; key: string; suggested: string }
  | { kind: 'session'; title: string }
  | { kind: 'exact_answer'; question: string };

/** The builder's choice per clash: never a silent merge (§2a). */
export type ClashChoice =
  | { kind: 'list'; key: string; as: string }
  | { kind: 'rule'; key: string; as: string }
  | { kind: 'session'; replace: true }
  | { kind: 'exact_answer'; question: string; skip: true };

const freshKey = (key: string, taken: ReadonlySet<string>): string => {
  for (let n = 2; n < 100; n += 1) {
    const candidate = `${key.slice(0, 36)}_${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${key.slice(0, 30)}_${Date.now().toString(36).slice(-6)}`;
};

/** Everything in the part that is already on the bot. */
export function clashesOf(part: ShelfPart, has: BotHas): Clash[] {
  const body = part.body;
  const out: Clash[] = [];
  if (body.kind === 'list') {
    const taken = new Set([...has.lists, ...body.lists.map((l) => l.key)]);
    for (const l of body.lists) {
      if (has.lists.has(l.key)) {
        out.push({
          kind: 'list',
          key: l.key,
          name: l.name,
          suggested: freshKey(l.key, taken),
        });
      }
    }
  }
  const rules =
    body.kind === 'rule'
      ? body.rules
      : body.kind === 'list'
        ? (body.rules ?? []).map((r) => r.rule)
        : [];
  const takenRules = new Set([...has.rules, ...rules.map((r) => r.key)]);
  for (const r of rules) {
    if (has.rules.has(r.key)) {
      out.push({
        kind: 'rule',
        key: r.key,
        suggested: freshKey(r.key, takenRules),
      });
    }
  }
  if (body.kind === 'steps' && has.session) {
    out.push({ kind: 'session', title: body.script.title });
  }
  if (body.kind === 'exact_answers') {
    for (const a of body.answers) {
      if (has.questions.has(normalise(a.question))) {
        out.push({ kind: 'exact_answer', question: a.question });
      }
    }
  }
  return out;
}

export class ClashUnresolved extends Error {
  constructor(readonly clashes: Clash[]) {
    super('Some of this part is already on the bot.');
    this.name = 'ClashUnresolved';
  }
}

/**
 * The part with the builder's choices applied: a clashing list or rule renamed (every reference
 * follows: relations, list rules' scope, rule settings), a clashing exact answer skipped, a
 * session replaced. Throws `ClashUnresolved` if any clash has no choice.
 */
export function applyChoices(
  part: ShelfPart,
  has: BotHas,
  choices: ClashChoice[],
): ShelfPart {
  let next: ShelfPart = structuredClone(part);
  const open: Clash[] = [];
  for (const clash of clashesOf(part, has)) {
    const choice = choices.find(
      (c) =>
        c.kind === clash.kind &&
        (('key' in c && 'key' in clash && c.key === clash.key) ||
          ('question' in c &&
            'question' in clash &&
            c.question === clash.question) ||
          (c.kind === 'session' && clash.kind === 'session')),
    );
    if (!choice) {
      open.push(clash);
      continue;
    }
    if (choice.kind === 'list')
      next = renameList(next, choice.key, choice.as, has);
    if (choice.kind === 'rule')
      next = renameRule(next, choice.key, choice.as, has);
    if (choice.kind === 'exact_answer' && next.body.kind === 'exact_answers') {
      const skip = normalise(choice.question);
      next.body.answers = next.body.answers.filter(
        (a: ExactAnswer) => normalise(a.question) !== skip,
      );
    }
  }
  if (open.length) throw new ClashUnresolved(open);
  return next;
}

function assertKey(key: string, taken: ReadonlySet<string>) {
  if (!KEY_SLUG.test(key) || key.startsWith('_') || taken.has(key)) {
    throw new ClashUnresolved([]);
  }
}

/** Renames a list in a part, and every reference to it. */
export function renameList(
  part: ShelfPart,
  from: string,
  to: string,
  has: BotHas,
): ShelfPart {
  if (part.body.kind !== 'list') return part;
  assertKey(to, new Set([...has.lists, ...part.body.lists.map((l) => l.key)]));
  const next = structuredClone(part);
  if (next.body.kind !== 'list') return next;
  for (const list of next.body.lists) {
    if (list.key === from) list.key = to;
    for (const f of list.fields) {
      if (
        f.type === ListFieldType.RELATION &&
        (f.options as { to?: string })?.to === from
      ) {
        f.options = { ...f.options, to };
      }
    }
  }
  next.body.rules = (next.body.rules ?? []).map((r) => ({
    list: r.list === from ? to : r.list,
    rule: { ...r.rule, def: retargetList(r.rule.def, from, to) },
  }));
  return next;
}

function retargetList(def: SentenceDef, from: string, to: string): SentenceDef {
  const fix = <T extends { settings?: Record<string, unknown> }>(p: T): T =>
    p.settings?.list === from
      ? { ...p, settings: { ...p.settings, list: to } }
      : p;
  return {
    ...def,
    when: fix(def.when),
    ...(def.then ? { then: def.then.map(fix) } : {}),
    ...(def.check ? { check: fix(def.check) } : {}),
  };
}

export function renameRule(
  part: ShelfPart,
  from: string,
  to: string,
  has: BotHas,
): ShelfPart {
  assertKey(to, has.rules);
  const next = structuredClone(part);
  if (next.body.kind === 'rule') {
    next.body.rules = next.body.rules.map((r) =>
      r.key === from ? { ...r, key: to } : r,
    );
  }
  if (next.body.kind === 'list') {
    next.body.rules = (next.body.rules ?? []).map((r) =>
      r.rule.key === from ? { ...r, rule: { ...r.rule, key: to } } : r,
    );
  }
  return next;
}

/**
 * What Try it and the before/after test read from the waiting parts: their rules (bot rules, and
 * rules scoped to a waiting list) and a waiting session script, the newest if more than one.
 * Lists add nothing here: a new list starts empty and the bot can't write to it until Publish.
 */
export function previewOf(parts: PendingPart[]): {
  rules: Sentence[];
  session: unknown;
} {
  const rules: Sentence[] = [];
  let session: unknown;
  for (const { part } of parts) {
    const body = part.body;
    const add = (key: string, def: SentenceDef, scope: Sentence['scope']) =>
      rules.push({
        key,
        scope,
        def,
        hard: isHard(def),
        on: true,
        position: 10_000 + rules.length,
        mode: 'live',
        origin: null,
      });
    if (body.kind === 'rule') {
      for (const r of body.rules) add(r.key, r.def, { bot: true });
    } else if (body.kind === 'list') {
      for (const r of body.rules ?? [])
        add(r.rule.key, r.rule.def, { list: r.list });
    } else if (body.kind === 'steps') {
      session = body.script;
    }
  }
  return { rules, session };
}
