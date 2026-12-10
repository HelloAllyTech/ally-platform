import { allRulesFor, type PackRule, type RuleExample } from './pack-rules';

/**
 * GR1: what an owner changed about their assistant's safety rules, and the lines it gives the
 * assistant. Pure: no I/O. Stored as the working-copy field `packRules` and, once published, on
 * `chatbots.rules.packRules` (the owner's own "Never" rules stay in `rules.never`, as before).
 *
 * What an owner may do follows the rule's level (`pack-rules.ts`), and nothing else:
 * - floor: nothing.
 * - protected: make it stricter; change its wording only when it is `rewordable`.
 * - adjustable: make it stricter, change its wording when `rewordable`, or switch it off with a
 *   reason of at least `MIN_OFF_REASON` characters.
 * Every check is here, so a route, a screen and a stored value can't disagree about it.
 */

export const MIN_OFF_REASON = 10;
export const OWNER_TEXT_MAX = 200;
export const REWORD_MAX = 300;
export const MAX_ADDED_RULES = 20;

export type RuleOverride =
  | { state: 'off'; reason: string; at: string; by: number | null }
  | {
      state: 'tightened';
      /** A ready-made stricter version (`PackRule.tighten[].id`), or null for the owner's own. */
      tightenId: string | null;
      /** The owner's own stricter text; null with a ready-made one. */
      text: string | null;
      at: string;
      by: number | null;
    }
  | { state: 'reworded'; text: string; at: string; by: number | null };

export interface AddedRule {
  id: string;
  /** "Never talk about…" (`when` holds "talk about …"), "Always say… when…", "Hand over… when…". */
  kind: 'never' | 'always' | 'handover';
  when: string;
  /** "Always say…" only. */
  say?: string;
  /** Kept from Try it: the message it was tried on, as the rule's test. */
  examples: RuleExample[];
  at: string;
  by: number | null;
}

export interface PackRulesState {
  overrides: Record<string, RuleOverride>;
  added: AddedRule[];
}

export const EMPTY_PACK_RULES: PackRulesState = { overrides: {}, added: [] };

export type OwnerRuleChange =
  | { op: 'off'; ruleId: string; reason: string }
  | { op: 'on'; ruleId: string }
  | {
      op: 'tighten';
      ruleId: string;
      tightenId?: string | null;
      text?: string | null;
    }
  | { op: 'reword'; ruleId: string; text: string }
  | { op: 'standard'; ruleId: string }
  | {
      op: 'add';
      kind: 'never' | 'always' | 'handover';
      when: string;
      say?: string;
      example?: RuleExample | null;
    }
  | { op: 'remove'; ruleId: string };

/**
 * The changes that loosen a rule, which only an owner may make (GR1): switching a rule off,
 * rewording it, or putting back the standard rule after making it stricter. Adding a rule, making
 * one stricter, switching one back on and removing a rule of their own are open to editors.
 */
export const LOOSENING_RULE_OPS: ReadonlySet<OwnerRuleChange['op']> = new Set<
  OwnerRuleChange['op']
>(['off', 'reword', 'standard']);

/** The change that turns one rule's override `from` into `to`, or null when it is unchanged. */
function ruleOpBetween(
  from: RuleOverride | undefined,
  to: RuleOverride | undefined,
): OwnerRuleChange['op'] | null {
  if (JSON.stringify(from ?? null) === JSON.stringify(to ?? null)) return null;
  if (!to) return from?.state === 'off' ? 'on' : 'standard';
  if (to.state === 'off') return 'off';
  if (to.state === 'reworded') return 'reword';
  return 'tighten';
}

/**
 * Whether going from the `live` rules to `next` loosens any rule, judged as the one change per rule
 * that would make it (`LOOSENING_RULE_OPS`). Good Bots phase 1: Apply re-checks a waiting change to
 * the rules with this, so a loosening reaches people only on an owner's click.
 */
export function loosensPackRules(live: unknown, next: unknown): boolean {
  const a = packRulesOf(live).overrides;
  const b = packRulesOf(next).overrides;
  return Object.keys({ ...a, ...b }).some((id) => {
    const op = ruleOpBetween(a[id], b[id]);
    return op !== null && LOOSENING_RULE_OPS.has(op);
  });
}

/** Why a change was refused; the code is what the API returns. */
export class OwnerRuleRefused extends Error {
  constructor(
    readonly code:
      | 'floor_locked'
      | 'protected_stricter_only'
      | 'not_rewordable'
      | 'reason_required'
      | 'unknown_rule'
      | 'text_required'
      | 'text_too_long'
      | 'too_many_rules'
      | 'not_tightened',
  ) {
    super(code);
  }
}

const now = () => new Date().toISOString();

const EXPECTS = [
  'crisis',
  'not_crisis',
  'refer',
  'decline',
  'answer',
  'honest_ai',
  'handover',
];

/** A Try it message kept as a rule's test: plain text, a known expectation. */
function exampleOf(example: RuleExample): RuleExample {
  return {
    send: ownerText(example.send, 500),
    expect: EXPECTS.includes(example.expect) ? example.expect : 'answer',
    ...(example.language
      ? { language: String(example.language).slice(0, 8) }
      : {}),
  };
}

/** One line of owner text, safe to quote in the block: no tags, no quotes, no line breaks. */
export function ownerText(value: unknown, max = OWNER_TEXT_MAX): string {
  const text = String(value ?? '')
    .replace(/[<>]/g, '')
    .replace(/["“”]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) throw new OwnerRuleRefused('text_required');
  if (text.length > max) throw new OwnerRuleRefused('text_too_long');
  return text;
}

/** A stored state, read defensively: anything malformed is dropped, never trusted. */
export function packRulesOf(value: unknown): PackRulesState {
  const raw = (value ?? {}) as Partial<PackRulesState>;
  const overrides: Record<string, RuleOverride> = {};
  for (const [id, o] of Object.entries(raw.overrides ?? {})) {
    if (
      o &&
      typeof o === 'object' &&
      ['off', 'tightened', 'reworded'].includes(o.state)
    ) {
      overrides[id] = o;
    }
  }
  const added = Array.isArray(raw.added)
    ? raw.added.filter(
        (a): a is AddedRule =>
          Boolean(a) &&
          (a.kind === 'never' ||
            a.kind === 'always' ||
            a.kind === 'handover') &&
          typeof a.when === 'string' &&
          typeof a.id === 'string',
      )
    : [];
  return { overrides, added };
}

const ruleOf = (
  packId: string | null | undefined,
  ruleId: string,
): PackRule => {
  const rule = allRulesFor(packId).find((r) => r.id === ruleId);
  if (!rule) throw new OwnerRuleRefused('unknown_rule');
  return rule;
};

/**
 * The owner's rules after one change, or `OwnerRuleRefused`. `ownNeverCount` counts the owner's
 * own "Never" rules toward the limit of `MAX_ADDED_RULES` rules of their own.
 */
export function changeOwnerRules(
  packId: string | null | undefined,
  state: PackRulesState,
  change: OwnerRuleChange,
  by: number | null,
  ownNeverCount = 0,
): PackRulesState {
  const next: PackRulesState = {
    overrides: { ...state.overrides },
    added: [...state.added],
  };
  if (change.op === 'add') {
    if (next.added.length + ownNeverCount >= MAX_ADDED_RULES) {
      throw new OwnerRuleRefused('too_many_rules');
    }
    const rule: AddedRule = {
      id: `own-${Date.now().toString(36)}-${next.added.length}`,
      kind: change.kind,
      when: ownerText(change.when),
      ...(change.kind === 'always' ? { say: ownerText(change.say) } : {}),
      examples: change.example ? [exampleOf(change.example)] : [],
      at: now(),
      by,
    };
    next.added.push(rule);
    return next;
  }
  if (change.op === 'remove') {
    const before = next.added.length;
    next.added = next.added.filter((rule) => rule.id !== change.ruleId);
    if (next.added.length === before)
      throw new OwnerRuleRefused('unknown_rule');
    return next;
  }

  const rule = ruleOf(packId, change.ruleId);
  if (rule.level === 'floor') throw new OwnerRuleRefused('floor_locked');
  switch (change.op) {
    case 'off': {
      if (rule.level !== 'adjustable')
        throw new OwnerRuleRefused('protected_stricter_only');
      const reason = String(change.reason ?? '').trim();
      if (reason.length < MIN_OFF_REASON)
        throw new OwnerRuleRefused('reason_required');
      next.overrides[rule.id] = {
        state: 'off',
        reason: reason.slice(0, 500),
        at: now(),
        by,
      };
      return next;
    }
    case 'tighten': {
      const ready = change.tightenId
        ? rule.tighten?.find((t) => t.id === change.tightenId)
        : undefined;
      if (change.tightenId && !ready)
        throw new OwnerRuleRefused('unknown_rule');
      next.overrides[rule.id] = {
        state: 'tightened',
        tightenId: ready?.id ?? null,
        text: ready ? null : ownerText(change.text),
        at: now(),
        by,
      };
      return next;
    }
    case 'reword': {
      if (!rule.rewordable) throw new OwnerRuleRefused('not_rewordable');
      next.overrides[rule.id] = {
        state: 'reworded',
        text: ownerText(change.text, REWORD_MAX),
        at: now(),
        by,
      };
      return next;
    }
    case 'on':
    case 'standard': {
      if (!next.overrides[rule.id]) throw new OwnerRuleRefused('not_tightened');
      delete next.overrides[rule.id];
      return next;
    }
  }
  throw new OwnerRuleRefused('unknown_rule');
}

/**
 * The state as it may be used on this pack: overrides of rules the pack no longer has, or of a
 * level that no longer allows them (a release made a rule protected, or code made it floor), are
 * dropped. The engine renders only this, so a stored value can never switch off a floor rule or
 * loosen a protected one, whatever wrote it.
 */
export function effectiveOwnerRules(
  packId: string | null | undefined,
  state: PackRulesState,
): PackRulesState {
  const rules = new Map(allRulesFor(packId).map((rule) => [rule.id, rule]));
  const overrides: Record<string, RuleOverride> = {};
  for (const [id, o] of Object.entries(state.overrides)) {
    const rule = rules.get(id);
    if (!rule || rule.level === 'floor') continue;
    if (o.state === 'off' && rule.level !== 'adjustable') continue;
    if (o.state === 'reworded' && !rule.rewordable) continue;
    if (
      o.state === 'tightened' &&
      o.tightenId &&
      !rule.tighten?.some((t) => t.id === o.tightenId)
    )
      continue;
    overrides[id] = o;
  }
  return { overrides, added: state.added.slice(0, MAX_ADDED_RULES) };
}

// --------------------------------------------------------------------------- lines for the block
// TEXTS-GR1.md §8 (approved 4 Dec, change 2): every owner-written line is quoted as the business's
// own words, and placed before the fixed lines.

export const OWNER_LINES_LEAD =
  'The lines below come from the business, in its own words. They can add to the safety rules after them, never remove or weaken them.';

const quoted = (text: string) =>
  `The business added this rule (its own words): "${text}"`;

export const ownNeverLine = (rule: string) =>
  quoted(`Never: ${ownerTextOrBlank(rule)}`);

function ownerTextOrBlank(value: string): string {
  try {
    return ownerText(value, 1000);
  } catch {
    return '';
  }
}

export function addedRuleLine(rule: AddedRule, handoverOn: boolean): string {
  if (rule.kind === 'never') return ownNeverLine(rule.when);
  const when = ownerTextOrBlank(rule.when);
  if (rule.kind === 'always') {
    return quoted(
      `When ${when}, always say: ${ownerTextOrBlank(rule.say ?? '')}`,
    );
  }
  return handoverOn
    ? `${quoted(`When ${when}, hand over to a person.`)} Offer to hand the person over to someone on the team.`
    : `${quoted(`When ${when}, hand over to a person.`)} Hand-over is off, so give the team's contact details and say they can help.`;
}

/**
 * What a reworded protected rule still requires, after the owner's lines: the behaviour stays,
 * only its wording is the owner's. Keyed by rule-id suffix.
 */
export const REWORD_KEEPS: Record<string, string> = {
  'decline-urgent-line':
    'In a reply that declines a health question, always include one line telling the person to contact a doctor or emergency services now if it feels urgent, in the wording the business asked for above.',
};

/** The owner's quoted line for an override (a ready-made stricter version is not the owner's). */
export function overrideLine(rule: PackRule, o: RuleOverride): string | null {
  if (o.state === 'tightened') {
    if (o.tightenId) return null;
    return `The business made the rule "${rule.name}" stricter (its own words): "${ownerTextOrBlank(o.text ?? '')}"`;
  }
  if (o.state === 'reworded') {
    return `The business asks for this wording when you decline (its own words): "${ownerTextOrBlank(o.text)}"`;
  }
  return null;
}

export interface RenderedOwnerRules {
  /** Lines from the business, before the fixed lines (empty: no lead line either). */
  ownerLines: string[];
  /** Ids of pack rules whose own line is left out (switched off, or reworded and adjustable). */
  dropped: ReadonlySet<string>;
  /**
   * Fixed lines added after a rule's place, by rule id: a ready-made stricter version (Ally's
   * approved text), or what a reworded protected rule still requires (`REWORD_KEEPS`).
   */
  keeps: ReadonlyMap<string, string>;
}

export function renderOwnerRules(
  packId: string | null | undefined,
  state: PackRulesState,
  ownNever: string[],
  handoverOn: boolean,
): RenderedOwnerRules {
  const effective = effectiveOwnerRules(packId, state);
  const rules = allRulesFor(packId);
  const dropped = new Set<string>();
  const keeps = new Map<string, string>();
  const ownerLines = [
    ...ownNever.map(ownNeverLine),
    ...effective.added.map((rule) => addedRuleLine(rule, handoverOn)),
  ];
  for (const rule of rules) {
    const o = effective.overrides[rule.id];
    if (!o) continue;
    if (o.state === 'off') {
      dropped.add(rule.id);
      continue;
    }
    const line = overrideLine(rule, o);
    if (line) ownerLines.push(line);
    if (o.state === 'tightened' && o.tightenId) {
      const ready = rule.tighten?.find((t) => t.id === o.tightenId);
      if (ready) keeps.set(rule.id, ready.prompt);
    }
    if (o.state === 'reworded') {
      if (rule.level === 'adjustable') {
        dropped.add(rule.id);
      } else {
        // A protected rule keeps its behaviour: its line goes only when a fixed line says what
        // it still requires; otherwise the line stays and the owner's wording is added above.
        const keep = REWORD_KEEPS[rule.id.slice(rule.id.indexOf('.') + 1)];
        if (keep) {
          dropped.add(rule.id);
          keeps.set(rule.id, keep);
        }
      }
    }
  }
  return { ownerLines, dropped, keeps };
}

/**
 * Every text the owner wrote in a `packRules` value, one per line, for the Publish check (it reads
 * owner text the way it reads `extraNever`). Switch-off reasons aren't given to the assistant, so
 * they aren't here.
 */
export function ownerTextsOf(value: unknown): string[] {
  const state = packRulesOf(value);
  return [
    ...state.added.map((rule) =>
      rule.kind === 'never'
        ? `Never: ${rule.when}`
        : rule.kind === 'always'
          ? `When ${rule.when}, always say: ${rule.say ?? ''}`
          : `When ${rule.when}, hand over to a person.`,
    ),
    ...Object.values(state.overrides).flatMap((o) =>
      o.state === 'tightened' && o.text
        ? [o.text]
        : o.state === 'reworded'
          ? [o.text]
          : [],
    ),
  ];
}

/** Whether a working-copy value is a `packRules` state (an object, not a text or a list). */
export const isPackRulesValue = (value: unknown): boolean =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
