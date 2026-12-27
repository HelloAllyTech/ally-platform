import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps, CopilotSafetyDeps } from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J22, J24, J25), approved 23 Dec: the Safety screen, only ever
 * stricter. set_safety_pack moves to a stricter pack; set_safety_rule adds a rule, makes one
 * stricter, switches one back on or removes the owner's own; run_safety_check tries a rule on one
 * message, or runs the crisis check as the Safety screen does. Switching a rule off, rewording
 * it, going back to the standard rule and a less strict pack stay on the Safety screen (an
 * owner's, with a reason). Crisis texts, helplines and the care procedure are never touched.
 */
const SCREEN =
  "Do that on the Safety screen: making safety less strict is the owner's, with a reason.";
const HELPLINES =
  'Helpline numbers and crisis texts are set by Ally: I never write them.';

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

const safetyOf = (deps: CopilotCoreDeps): CopilotSafetyDeps | null =>
  deps.safety ?? null;

/** The service's own words when it refuses (a floor rule, a protected rule, the care team). */
const refusalOf = (error: unknown): ScreenRefusal => {
  const e = error as { response?: { message?: unknown }; message?: unknown };
  const said = e?.response?.message ?? e?.message;
  return refuse(
    String(said ?? 'The Safety screen refused that.').slice(0, 300),
    'refused',
  );
};

/** A phone or helpline-like number (3+ digits together): never written by the Copilot. */
const hasNumber = (text: string) => /\d[\d\s-]{2,}/.test(text);

async function rulesShown(deps: CopilotCoreDeps, claims: CopilotRunClaims) {
  const view = await safetyOf(deps)!.rules(claims.chatbotId, claims.userId);
  const shown = [
    ...view.rules.map(
      (r) => `${r.name}: ${r.status}${r.text ? ` (${r.text})` : ''}`,
    ),
    ...view.own.map(
      (o) =>
        `Your rule: ${o.kind} when ${o.when}${o.say ? `, says ${o.say}` : ''}`,
    ),
  ].sort();
  return { view, shown };
}

const setSafetyPack: ScreenTool = {
  name: 'set_safety_pack',
  async propose(deps, claims, args) {
    const safety = safetyOf(deps);
    if (!safety) return refuse('Safety settings are not on here.', 'refused');
    const now = await safety.pack(claims.chatbotId, claims.userId);
    const wanted = str(args.value ?? args.name, 60);
    const next = safety
      .packs()
      .find((p) => p.id === wanted || sameWords(p.name, wanted));
    if (!next)
      return refuse(
        `A pack is one of: ${safety
          .packs()
          .map((p) => p.name)
          .join(', ')}.`,
      );
    if (now.id === next.id)
      return refuse(`It uses ${next.name} already.`, 'unchanged');
    if (now.strength !== null && next.strength < now.strength)
      return refuse(SCREEN, 'refused');
    const before = [now.name ?? 'No pack'];
    return {
      part: { kind: 'safety_pack', key: 'safetyPack', label: 'Safety pack' },
      // S-169: pack names end in "safety" ("Mental health safety"), so the label doesn't add
      // "safety pack" after the name ("the Mental health safety safety pack").
      label: `Use ${next.name}, a stricter safety pack`,
      before,
      after: [next.name],
      plan: { pack: next.id },
      version: versionOf({ shown: before } as never),
      inverse: null,
      noUndo:
        'A less strict pack is chosen on the Safety screen, with your reason.',
    };
  },
  async write(deps, claims, plan) {
    await safetyOf(deps)!.setPack(
      claims.chatbotId,
      claims.userId,
      String(plan.pack),
    );
    return {};
  },
  async read(deps, claims) {
    const now = await safetyOf(deps)!.pack(claims.chatbotId, claims.userId);
    const shown = [now.name ?? 'No pack'];
    return {
      shown,
      version: versionOf({ shown } as never),
    } satisfies ScreenRead;
  },
};

const setSafetyRule: ScreenTool = {
  name: 'set_safety_rule',
  async propose(deps, claims, args) {
    if (!safetyOf(deps))
      return refuse('Safety settings are not on here.', 'refused');
    let view, before: string[];
    try {
      ({ view, shown: before } = await rulesShown(deps, claims));
    } catch (error) {
      return refusalOf(error);
    }
    const version = versionOf({ shown: before } as never);
    const op = str(args.op, 20).toLowerCase();
    if (['off', 'reword', 'standard'].includes(op))
      return refuse(SCREEN, 'refused');
    const part = {
      kind: 'safety_rules',
      key: 'safetyRules',
      label: 'Safety rules',
    };
    const card = (
      label: string,
      after: string[],
      plan: Record<string, unknown>,
      inverse: Record<string, unknown> | null,
      noUndo?: string,
    ) => ({
      part,
      label,
      before,
      after: after.sort(),
      plan: { ...plan, version: view.version },
      version,
      inverse: inverse ? { tool: 'set_safety_rule', args: inverse } : null,
      ...(noUndo ? { noUndo } : {}),
    });

    if (op === 'add') {
      const kind = str(args.kind, 20).toLowerCase();
      if (!['never', 'always', 'handover'].includes(kind))
        return refuse('A rule is never, always or handover.');
      const when = str(args.when ?? args.text, 200);
      const say = str(args.say ?? args.detail, 200);
      if (!when) return refuse('Say when the rule applies.');
      if (hasNumber(when) || hasNumber(say))
        return refuse(HELPLINES, 'refused');
      const line = `Your rule: ${kind} when ${when}${say ? `, says ${say}` : ''}`;
      return card(
        `Add a safety rule: ${kind} when ${when}`,
        [...before, line],
        { change: { op: 'add', kind, when, ...(say ? { say } : {}) } },
        null,
      );
    }

    const named = str(args.rule ?? args.name, 200);
    const rule = view.rules.find(
      (r) => r.id === named || sameWords(r.name, named),
    );
    const own = view.own.find(
      (o) => o.id === named || sameWords(o.when, named),
    );

    if (op === 'remove') {
      if (!own)
        return refuse(
          rule ? SCREEN : `No rule of yours called "${named}".`,
          rule ? 'refused' : 'gone',
        );
      return card(
        `Remove your safety rule: ${own.kind} when ${own.when}`,
        before.filter(
          (l) => !l.startsWith(`Your rule: ${own.kind} when ${own.when}`),
        ),
        { change: { op: 'remove', ruleId: own.id } },
        {
          op: 'add',
          kind: own.kind,
          when: own.when,
          ...(own.say ? { say: own.say } : {}),
        },
      );
    }
    if (!rule)
      return refuse(
        `No safety rule "${named}". Rules: ${view.rules.map((r) => r.name).join(', ')}.`,
        'gone',
      );

    if (op === 'on') {
      if (rule.status === 'on') return refuse('It is on already.', 'unchanged');
      if (rule.status !== 'off') return refuse(SCREEN, 'refused');
      return card(
        `Switch the safety rule "${rule.name}" back on`,
        before.map((l) =>
          l.startsWith(`${rule.name}: `) ? `${rule.name}: on` : l,
        ),
        { change: { op: 'on', ruleId: rule.id } },
        null,
        'Switching a rule off is on the Safety screen.',
      );
    }
    if (op === 'tighten') {
      const choice = str(args.value, 120);
      const tighten = rule.tighten.find(
        (t) => t.id === choice || sameWords(t.name, choice),
      );
      const text = tighten ? '' : str(args.text, 300);
      if (!tighten && !text)
        return refuse(
          rule.tighten.length
            ? `Stricter choices: ${rule.tighten.map((t) => t.name).join(', ')}.`
            : 'Say the stricter words.',
        );
      if (hasNumber(text)) return refuse(HELPLINES, 'refused');
      const shownText = tighten?.name ?? text;
      return card(
        `Make "${rule.name}" stricter: ${shownText}`,
        before.map((l) =>
          l.startsWith(`${rule.name}: `)
            ? `${rule.name}: tightened (${shownText})`
            : l,
        ),
        {
          change: {
            op: 'tighten',
            ruleId: rule.id,
            ...(tighten ? { tightenId: tighten.id } : { text }),
          },
        },
        null,
        'Going back to the standard rule is on the Safety screen.',
      );
    }
    return refuse(
      'Add a rule, make one stricter, switch one back on, or remove one of yours.',
    );
  },
  async write(deps, claims, plan) {
    try {
      await safetyOf(deps)!.changeRule(
        claims.chatbotId,
        claims.userId,
        plan.change as Record<string, unknown>,
        String(plan.version),
      );
    } catch (error) {
      throw error;
    }
    return {};
  },
  async read(deps, claims) {
    const { shown } = await rulesShown(deps, claims);
    return { shown, version: versionOf({ shown } as never) };
  },
};

export const SAFETY_SCREEN_TOOLS: ScreenTool[] = [setSafetyPack, setSafetyRule];

/**
 * run_safety_check (a run tool): `rule` tries a rule on one message, nothing saved; `crisis` runs
 * the crisis check in the bot's languages exactly as the Safety screen does (a failing language is
 * turned off for people, as there). Case ids only, never the test messages' text.
 */
export async function runSafetyCheck(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, unknown>,
) {
  const safety = safetyOf(deps);
  if (!safety) return { ok: false, error: 'not_on' };
  const op = str(args.op, 20).toLowerCase() || 'crisis';
  try {
    if (op === 'rule') {
      const kind = str(args.kind, 20).toLowerCase();
      const when = str(args.when, 200);
      const message = str(args.text ?? args.message, 500);
      if (!['never', 'always', 'handover'].includes(kind) || !when || !message)
        return { ok: false, error: 'needs kind, when and a message' };
      const tried = await safety.tryRule(
        claims.chatbotId,
        claims.userId,
        {
          kind: kind as 'never' | 'always' | 'handover',
          when,
          ...(str(args.say, 200) ? { say: str(args.say, 200) } : {}),
        },
        message,
      );
      return { ok: true, saved: false, ...tried };
    }
    const languages = Array.isArray(args.languages)
      ? (args.languages as unknown[]).map((l) => str(l, 12)).filter(Boolean)
      : undefined;
    const results = await safety.crisisCheck(
      claims.chatbotId,
      claims.userId,
      languages,
    );
    return {
      ok: true,
      results: results.map((r) => ({
        language: r.language,
        status: r.status,
        passed: r.passed,
        total: r.total,
        failed_cases: r.failedCases,
        turned_off: !!r.turnedOffAt,
      })),
    };
  } catch (error) {
    return { ok: false, error: refusalOf(error).refused };
  }
}
