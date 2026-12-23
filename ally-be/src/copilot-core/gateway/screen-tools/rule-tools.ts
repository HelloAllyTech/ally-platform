import { versionOf } from 'src/bot-draft/home/home-fields';
import { checkById, thenById, whenById } from 'src/chatbot/sentences/registry';
import type {
  Lint,
  Part,
  SentenceDef,
} from 'src/chatbot/sentences/sentence.types';
import { ruleText } from 'src/chatbot/sentences/words';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotRuleView,
  CopilotRulesDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  objectOf,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4: the Rules screen as tools (AF2-PARITY.md J20, J24). A rule is picked from the fixed
 * vocabulary (ENGINE-SPEC §2) and passes the same save checks as the owner's screen: a refused
 * check is refused here, a disagreement between two rules is the owner's choice on the screen.
 * Never here: a rule that tells a staff member or writes into a list (their own blanks), and never
 * removing or switching off a rule that keeps people safe (gives the helpline, or answers upset).
 */
export const RULE_TOOLS = ['set_rule', 'remove_rule'] as const;

/** The whens a rule made here may start with: the ones a turn checks. */
const WHENS_HERE = [
  'when.every_reply',
  'when.message_arrives',
  'when.outside_hours',
  'when.person_upset',
  'when.questions_asked',
];
/** Thens with a staff member or a list cell are set on the Rules screen. */
const THENS_BY_HAND = ['then.tell_staff', 'then.set_cell'];

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const PART = { kind: 'rule', key: 'rules', label: 'Rules' };

const rulesOf = (deps: CopilotCoreDeps): CopilotRulesDeps | null =>
  deps.rules ?? null;

/** A rule as the card and the read-back show it: its words, "(off)" when it's off. */
const lineOf = (r: Pick<CopilotRuleView, 'def' | 'on'>) =>
  `${ruleText(r.def)}${r.on ? '' : ' (off)'}`;

/** The rules as words, sorted, so a restored rule's place in the list doesn't matter. */
export const rulesShown = (rules: readonly CopilotRuleView[]): string[] =>
  rules.map(lineOf).sort();

async function readShown(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<ScreenRead> {
  const shown = rulesShown(
    await rulesOf(deps)!.list(claims.chatbotId, claims.userId),
  );
  return { shown, version: versionOf({ shown } as never) };
}

/** A rule that keeps people safe: it gives the helpline, or it answers someone upset. */
export const keepsSafe = (def: SentenceDef): boolean =>
  def.when?.id === 'when.person_upset' ||
  (def.then ?? []).some((t) => t.id === 'then.show_support');

const idOf = (prefix: string, value: unknown): string => {
  const v = str(value, 60)
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (!v) return '';
  return v.startsWith(`${prefix}.`) ? v : `${prefix}.${v}`;
};

const listOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value : String(value ?? '').split(/[,;]+/))
    .map((v) => String(v).trim())
    .filter(Boolean)
    .slice(0, 4);

/** The settings a part needs, from the planner's blanks. */
function settingsFor(
  needs: readonly string[],
  args: Record<string, any>,
): Record<string, unknown> | string {
  const out: Record<string, unknown> = {};
  for (const need of needs) {
    if (need === 'n') {
      const n = Number(args.n ?? args.max ?? args.value);
      if (!Number.isInteger(n) || n < 1 || n > 20)
        return 'Give the number, from 1 to 20.';
      out.n = n;
    } else if (need === 'detail') {
      const detail = str(args.detail ?? args.field, 60);
      if (!detail) return 'Which detail should it ask for?';
      out.detail = detail;
    } else {
      return 'That rule is set on the Rules screen.';
    }
  }
  return out;
}

/** A rule from the planner's words, in the fixed vocabulary; or why not. */
export function ruleFromArgs(args: Record<string, any>): SentenceDef | string {
  const checkId = idOf('check', args.check);
  if (checkId) {
    const c = checkById(checkId);
    if (!c) return 'That check is not one a rule can make.';
    return { when: { id: 'when.every_reply' }, check: { id: c.id } };
  }
  const whenId = idOf('when', args.when);
  const w = whenById(whenId);
  if (!w || !WHENS_HERE.includes(w.id)) {
    return 'Start the rule with one of: every reply, a message comes, a message outside your hours, the person seems upset, questions asked reaches a number.';
  }
  const whenSettings = settingsFor(w.needs, args);
  if (typeof whenSettings === 'string') return whenSettings;
  const thens: Part[] = [];
  for (const raw of listOf(args.then ?? args.value)) {
    const t = thenById(idOf('then', raw));
    if (!t) return `"${raw}" is not something a rule can do.`;
    if (THENS_BY_HAND.includes(t.id))
      return 'A rule that tells a staff member or fills in a list is set on the Rules screen.';
    const settings = settingsFor(t.needs, args);
    if (typeof settings === 'string') return settings;
    thens.push(
      Object.keys(settings).length ? { id: t.id, settings } : { id: t.id },
    );
  }
  if (!thens.length) return 'What should the bot do then?';
  return {
    when: Object.keys(whenSettings).length
      ? { id: w.id, settings: whenSettings }
      : { id: w.id },
    then: thens,
  };
}

/** The rule a person named: its key, or its words. */
function findRule(
  rules: readonly CopilotRuleView[],
  named: string,
): CopilotRuleView | string {
  const exact = rules.find(
    (r) => r.key === named || sameWords(ruleText(r.def), named),
  );
  if (exact) return exact;
  const words = named.toLowerCase();
  const near = rules.filter((r) =>
    ruleText(r.def).toLowerCase().includes(words),
  );
  if (near.length === 1) return near[0];
  // Named loosely ("the rule about messages outside our hours"): the one rule sharing most of
  // the words, when it is clearly ahead of the rest.
  const stem = (w: string) => w.replace(/(ing|es|s)$/, '');
  const keyWords = (t: string) =>
    new Set(
      t
        .toLowerCase()
        .split(/[^\p{L}\p{N}]+/u)
        .filter((w) => w.length > 3)
        .map(stem),
    );
  const asked = [...keyWords(named)];
  if (asked.length) {
    const scored = rules
      .map((r) => {
        const has = keyWords(ruleText(r.def));
        return {
          r,
          share: asked.filter((w) => has.has(w)).length / asked.length,
        };
      })
      .sort((a, b) => b.share - a.share);
    const [best, next] = scored;
    if (
      best &&
      best.share >= 0.5 &&
      (!next || best.share - next.share >= 0.25)
    ) {
      return best.r;
    }
  }
  const names = rules.map((r) => `"${ruleText(r.def)}"`).join(', ');
  return names ? `Which rule? It has ${names}.` : 'It has no rules yet.';
}

/** What the save checks say, as a refusal; null when it can be saved. */
const lintRefusal = (lints: readonly Lint[]): ScreenRefusal | null => {
  const no = lints.find((l) => l.level === 'refuse');
  if (no) return refuse(no.message, 'refused');
  const ask = lints.find((l) => l.level === 'ask');
  if (ask) {
    return refuse(
      `${ask.message} Choose which one wins on the Rules screen.`,
      'refused',
    );
  }
  return null;
};

async function rulesOrRefusal(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<CopilotRuleView[] | ScreenRefusal> {
  const rules = rulesOf(deps);
  if (!rules) return refuse('Rules are not on for this bot.', 'refused');
  return rules.list(claims.chatbotId, claims.userId);
}

/** set_rule: add a rule, switch one on or off, or put a removed one back (its Undo). */
const setRule: ScreenTool = {
  name: 'set_rule',
  async propose(deps, claims, args) {
    const rules = await rulesOrRefusal(deps, claims);
    if (!Array.isArray(rules)) return rules;
    const before = rulesShown(rules);
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase() || 'add';

    if (op === 'on' || op === 'off') {
      const rule = findRule(rules, str(args.rule ?? args.key, 300));
      if (typeof rule === 'string') return refuse(rule);
      const on = op === 'on';
      if (rule.on === on) return refuse(`It is ${op} already.`, 'unchanged');
      if (!on && keepsSafe(rule.def)) {
        return refuse(
          'That rule keeps people safe. Switch it off on the Rules screen if you mean to.',
          'refused',
        );
      }
      const after = rulesShown(
        rules.map((r) => (r.key === rule.key ? { ...r, on } : r)),
      );
      return {
        part: PART,
        label: on ? 'Switch a rule on' : 'Switch a rule off',
        before,
        after,
        plan: { op, key: rule.key, on },
        version,
        inverse: {
          tool: 'set_rule',
          args: { op: on ? 'off' : 'on', rule: rule.key },
        },
      };
    }

    let def: SentenceDef | string;
    let key: string | undefined;
    let on = true;
    if (op === 'restore') {
      // remove_rule's Undo: the rule exactly as it was.
      const saved = objectOf(args.def);
      if (!saved?.when) return refuse('That rule is not valid.');
      def = saved as SentenceDef;
      key = str(args.key, 64) || undefined;
      on = args.on !== false && args.on !== 'false';
    } else if (op === 'add') {
      def = ruleFromArgs(args);
    } else {
      return refuse('Add a rule, or switch one on or off.');
    }
    if (typeof def === 'string') return refuse(def);
    const text = ruleText(def);
    if (rules.some((r) => sameWords(ruleText(r.def), text)))
      return refuse('It has that rule already.', 'unchanged');
    const lints = await rulesOf(deps)!.check(claims.chatbotId, claims.userId, {
      key,
      def,
    });
    const no = lintRefusal(lints);
    if (no) return no;
    const after = rulesShown([
      ...rules,
      { key: key ?? '', def, on, hard: false, text },
    ]);
    return {
      part: PART,
      label: op === 'restore' ? 'Put a rule back' : 'A new rule',
      before,
      after,
      plan: { op: 'save', key, def, on },
      version,
      // The new rule's key is known once it's saved (the write gives the Undo).
      inverse: null,
      noUndo: 'Remove it on the Rules screen.',
    };
  },
  async write(deps, claims, plan) {
    const rules = rulesOf(deps)!;
    if (plan.op === 'on' || plan.op === 'off') {
      await rules.setOn(claims.chatbotId, claims.userId, plan.key, plan.on);
      return {};
    }
    const saved = await rules.save(claims.chatbotId, claims.userId, {
      key: plan.key,
      def: plan.def,
      on: plan.on,
    });
    if (!saved.saved) {
      const no = lintRefusal(saved.lints);
      throw new Error(no?.refused ?? 'The rule was not saved.');
    }
    return {
      inverse: { tool: 'remove_rule', args: { rule: saved.saved.key } },
    };
  },
  read: (deps, claims) => readShown(deps, claims),
};

/** remove_rule: take a rule away (never one that keeps people safe). */
const removeRule: ScreenTool = {
  name: 'remove_rule',
  async propose(deps, claims, args) {
    const rules = await rulesOrRefusal(deps, claims);
    if (!Array.isArray(rules)) return rules;
    const rule = findRule(rules, str(args.rule ?? args.key ?? args.value, 300));
    if (typeof rule === 'string') return refuse(rule);
    if (keepsSafe(rule.def)) {
      return refuse(
        'That rule keeps people safe. Remove it on the Rules screen if you mean to.',
        'refused',
      );
    }
    const before = rulesShown(rules);
    return {
      part: PART,
      label: 'Remove a rule',
      before,
      after: rulesShown(rules.filter((r) => r.key !== rule.key)),
      plan: { key: rule.key },
      version: versionOf({ shown: before } as never),
      inverse: {
        tool: 'set_rule',
        args: {
          op: 'restore',
          key: rule.key,
          def: JSON.stringify(rule.def),
          on: rule.on,
        },
      },
    };
  },
  async write(deps, claims, plan) {
    await rulesOf(deps)!.remove(claims.chatbotId, claims.userId, plan.key);
    return {};
  },
  read: (deps, claims) => readShown(deps, claims),
};

export const RULE_SCREEN_TOOLS: ScreenTool[] = [setRule, removeRule];

/**
 * check_rules (a look tool): what saving a rule would say, or what an instruction's check says
 * (it weakens safety; a rule says otherwise). Nothing is saved.
 */
export async function checkRules(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
): Promise<Record<string, unknown>> {
  const rules = rulesOf(deps);
  if (!rules) return refuse('Rules are not on for this bot.', 'refused');
  const text = str(args.text ?? args.instruction, 4000);
  if (text && !args.when && !args.check) {
    const result = await rules.checkInstruction(
      claims.chatbotId,
      claims.userId,
      text,
    );
    return {
      refused: result.refused,
      notes: result.lints.map((l) => l.message),
    };
  }
  const def = ruleFromArgs(args);
  if (typeof def === 'string') return { rule: null, problem: def };
  const lints = await rules.check(claims.chatbotId, claims.userId, { def });
  return {
    rule: ruleText(def),
    can_save: !lints.some((l) => l.level === 'refuse' || l.level === 'ask'),
    says: lints.map((l) => ({ level: l.level, message: l.message })),
  };
}

/** The bot's rules for the plan's context: words and on/off, never anything else. */
export async function ruleIndexOf(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<{ key: string; rule: string; on: boolean }[]> {
  const rules = rulesOf(deps);
  if (!rules) return [];
  try {
    return (await rules.list(claims.chatbotId, claims.userId)).map((r) => ({
      key: r.key,
      rule: ruleText(r.def),
      on: r.on,
    }));
  } catch {
    return [];
  }
}
