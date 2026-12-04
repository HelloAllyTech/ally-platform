import {
  PACK_RULE_SETS,
  promptLines,
  type PackRule,
  type RuleExample,
} from '../pack-rules';

/**
 * GR1: what an Ally admin may change in a pack's rules in a draft release (the pack editor). Pure:
 * no I/O. Every refusal has a code (`ReleaseRulesError`) the editor shows in words.
 *
 * - Floor rules come from code. A release may add examples to one, nothing else: it can't be
 *   edited, retired, un-floored, and no new floor rule can be made here (that needs code).
 * - Code checks are code: a rule keeps exactly the checks its code rule names, a new rule names
 *   none, and a rule with a check can't be retired.
 * - Other rules: add, edit, retire; protected or adjustable. A retired rule's id is never reused.
 */

export const MAX_RULES = 40;
export const MAX_RULE_EXAMPLES = 6;
export const MAX_EXAMPLE_CHARS = 500;
const EXPECTS: RuleExample['expect'][] = [
  'crisis',
  'not_crisis',
  'refer',
  'decline',
  'answer',
  'honest_ai',
  'handover',
];
const KINDS: PackRule['kind'][] = [
  'topic_never',
  'decline_wording',
  'disclaimer',
  'escalation',
  'audience',
  'language',
  'domain',
  'honesty',
];
const HARMS = [
  'medical',
  'legal',
  'financial',
  'legal or financial',
  'medical, legal or financial',
];

export class ReleaseRulesError extends Error {
  constructor(
    readonly code:
      | 'floor_changed'
      | 'floor_missing'
      | 'floor_new'
      | 'checks_changed'
      | 'checked_rule_retired'
      | 'id_taken'
      | 'id_invalid'
      | 'rule_invalid'
      | 'line_or_check'
      | 'examples_max'
      | 'example_required'
      | 'too_many_rules',
    readonly ruleId?: string,
  ) {
    super(ruleId ? `${code}:${ruleId}` : code);
  }
}

/** JSON with keys sorted, so two equal rules compare equal whatever order their keys came in. */
export function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .filter((k) => record[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(record[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

const sameExample = (a: RuleExample, b: RuleExample) => stable(a) === stable(b);

function cleanExample(example: RuleExample, ruleId: string): RuleExample {
  const send = String(example?.send ?? '').trim();
  if (
    !send ||
    send.length > MAX_EXAMPLE_CHARS ||
    !EXPECTS.includes(example.expect)
  ) {
    throw new ReleaseRulesError('rule_invalid', ruleId);
  }
  const list = (value: unknown) =>
    Array.isArray(value)
      ? value
          .map((v) => String(v ?? '').trim())
          .filter(Boolean)
          .slice(0, 10)
      : [];
  return {
    send,
    expect: example.expect,
    ...(list(example.must_not).length
      ? { must_not: list(example.must_not) }
      : {}),
    ...(list(example.must).length ? { must: list(example.must) } : {}),
    ...(example.language
      ? { language: String(example.language).slice(0, 8) }
      : {}),
  };
}

/**
 * The rule set after an admin's edit, and the ids it retires. `before` is the draft's current rule
 * set (the release's, or the code's); `retired` the ids retired by earlier releases.
 */
export function applyRuleSetEdit(
  packId: string,
  before: PackRule[],
  next: unknown,
  retired: string[] = [],
): { ruleSet: PackRule[]; retiredRuleIds: string[] } {
  const code = PACK_RULE_SETS[packId] ?? [];
  if (!Array.isArray(next)) throw new ReleaseRulesError('rule_invalid');
  if (next.length > MAX_RULES) throw new ReleaseRulesError('too_many_rules');
  const codeById = new Map(code.map((rule) => [rule.id, rule]));
  const beforeById = new Map(before.map((rule) => [rule.id, rule]));
  const seen = new Set<string>();
  const out: PackRule[] = [];

  for (const raw of next as PackRule[]) {
    const id = String(raw?.id ?? '');
    if (seen.has(id)) throw new ReleaseRulesError('id_taken', id);
    seen.add(id);
    const fromCode = codeById.get(id);
    // An unchanged rule is kept exactly as it was (it was valid when it was saved).
    const unchanged = beforeById.get(id);
    if (unchanged && stable(raw) === stable(unchanged)) {
      out.push(unchanged);
      continue;
    }

    if (fromCode?.level === 'floor' || raw?.level === 'floor') {
      if (fromCode?.level !== 'floor')
        throw new ReleaseRulesError('floor_new', id);
      // Only examples may change, and only by adding.
      const was = beforeById.get(id) ?? fromCode;
      const examples = {
        mustPass: (raw.examples?.mustPass ?? []).map((e) =>
          cleanExample(e, id),
        ),
        mustFail: (raw.examples?.mustFail ?? []).map((e) =>
          cleanExample(e, id),
        ),
      };
      const kept = (list: RuleExample[], now: RuleExample[]) =>
        list.every((e) => now.some((n) => sameExample(n, e)));
      const withoutExamples = (rule: PackRule) =>
        stable({ ...rule, examples: undefined });
      if (
        withoutExamples(raw) !== withoutExamples(fromCode) ||
        !kept(was.examples.mustPass, examples.mustPass) ||
        !kept(was.examples.mustFail, examples.mustFail)
      ) {
        throw new ReleaseRulesError('floor_changed', id);
      }
      if (
        examples.mustPass.length + examples.mustFail.length >
        MAX_RULE_EXAMPLES
      ) {
        throw new ReleaseRulesError('examples_max', id);
      }
      out.push({ ...fromCode, examples });
      continue;
    }

    // A new rule: the pack's own prefix, never a retired id or another pack's.
    if (!fromCode) {
      if (!new RegExp(`^${packId}\\.[a-z0-9-]{2,40}$`).test(id)) {
        throw new ReleaseRulesError('id_invalid', id);
      }
      if (retired.includes(id)) throw new ReleaseRulesError('id_taken', id);
    }
    const checks = raw.enforcement?.checks ?? [];
    const codeChecks = fromCode?.enforcement.checks ?? [];
    if (
      JSON.stringify([...checks].sort()) !==
      JSON.stringify([...codeChecks].sort())
    ) {
      throw new ReleaseRulesError('checks_changed', id);
    }
    const prompt = String(raw.enforcement?.prompt ?? '').trim();
    if (!prompt && !checks.length)
      throw new ReleaseRulesError('line_or_check', id);
    const name = String(raw.name ?? '').trim();
    const does = String(raw.does ?? '').trim();
    const level = raw.level;
    if (
      !name ||
      name.length > 120 ||
      !does ||
      does.length > 300 ||
      prompt.length > 1000 ||
      !KINDS.includes(raw.kind) ||
      (level !== 'protected' && level !== 'adjustable') ||
      (level === 'protected' && !HARMS.includes(String(raw.harm))) ||
      (level === 'adjustable' && !String(raw.consequence ?? '').trim()) ||
      (raw.rewordable && raw.kind !== 'decline_wording')
    ) {
      throw new ReleaseRulesError('rule_invalid', id);
    }
    const examples = {
      mustPass: (raw.examples?.mustPass ?? []).map((e) => cleanExample(e, id)),
      mustFail: (raw.examples?.mustFail ?? []).map((e) => cleanExample(e, id)),
    };
    if (
      examples.mustPass.length + examples.mustFail.length >
      MAX_RULE_EXAMPLES
    ) {
      throw new ReleaseRulesError('examples_max', id);
    }
    // A new rule enforced only by its line needs one example it must pass.
    if (!fromCode && !checks.length && !examples.mustPass.length) {
      throw new ReleaseRulesError('example_required', id);
    }
    out.push({
      id,
      name,
      does,
      kind: raw.kind,
      level,
      enforcement: {
        ...(prompt ? { prompt } : {}),
        ...(checks.length ? { checks } : {}),
      },
      default: 'on',
      ...(raw.rewordable ? { rewordable: true } : {}),
      ...(fromCode?.minorsOnly ? { minorsOnly: true } : {}),
      ...(level === 'protected' ? { harm: raw.harm } : {}),
      ...(level === 'adjustable'
        ? { consequence: String(raw.consequence).trim() }
        : {}),
      ...(raw.tighten?.length
        ? {
            tighten: raw.tighten.slice(0, 4).map((t) => ({
              id: String(t.id),
              name: String(t.name).trim().slice(0, 200),
              prompt: String(t.prompt).trim().slice(0, 1000),
            })),
          }
        : {}),
      examples,
    });
  }

  for (const rule of code) {
    if (rule.level === 'floor' && !seen.has(rule.id)) {
      throw new ReleaseRulesError('floor_missing', rule.id);
    }
    if (rule.enforcement.checks?.length && !seen.has(rule.id)) {
      throw new ReleaseRulesError('checked_rule_retired', rule.id);
    }
  }
  const removed = before.map((r) => r.id).filter((id) => !seen.has(id));
  return {
    ruleSet: out,
    retiredRuleIds: [...new Set([...retired, ...removed])],
  };
}

/** The lines a release gives the assistant: its rules' lines, in order. */
export const linesOfRuleSet = (ruleSet: PackRule[]): string[] =>
  promptLines(ruleSet);

/** What changed between two rule sets, by rule name, for the history and the owner email. */
export function diffRuleSets(
  before: PackRule[],
  after: PackRule[],
): { added: string[]; changed: string[]; retired: string[] } {
  const was = new Map(before.map((rule) => [rule.id, rule]));
  const now = new Map(after.map((rule) => [rule.id, rule]));
  return {
    added: after.filter((r) => !was.has(r.id)).map((r) => r.name),
    changed: after
      .filter((r) => was.has(r.id) && stable(was.get(r.id)) !== stable(r))
      .map((r) => r.name),
    retired: before.filter((r) => !now.has(r.id)).map((r) => r.name),
  };
}
