import { isDeepStrictEqual } from 'node:util';
import { listDefinition } from '../templates/template-lists';
import { planInstall, type SetupAnswers } from '../templates/template-plan';
import type { SetupQuestion, UseCaseTemplate } from '../templates/templates';
import type { Blueprint } from './blueprint.types';
import { fromV1, toV1 } from './from-v1';

/**
 * TE1 phase 1 step 1, the no-change proof (ENGINE-SPEC §13.2). Pure: the script reads the rows and
 * prints what these return.
 *
 * For a template: the blueprint gives back the same v1 template, and installing through it plans
 * exactly the same writes (lists, abilities, lines, entries, facts, helpline, pack, languages,
 * checkups), with no answers, with every question answered, and with each install's own answers.
 */

/**
 * Values only: arrays and plain objects rebuilt, keys with `undefined` kept (missing and undefined
 * still differ). Session versions are deep copies, whose objects can come from another realm.
 */
function plain(value: unknown): unknown {
  if (Array.isArray(value)) return Array.from(value, plain);
  if (value instanceof Date) return new Date(value.getTime());
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, plain(v)]),
    );
  }
  return value;
}

/** The same values, field for field. */
export const sameValues = (a: unknown, b: unknown): boolean =>
  isDeepStrictEqual(plain(a), plain(b));

const ZONE = 'Asia/Kolkata';
/** A fixed clock: examples like `@saturday 10:00` resolve against it. */
const NOW = new Date('2026-12-10T06:00:00Z');

/** Every question answered, every yes/no yes: installs every `only_if` list. */
export function everyAnswer(setup: readonly SetupQuestion[]): SetupAnswers {
  const value = (q: SetupQuestion) => {
    switch (q.kind) {
      case 'yes_no':
        return true;
      case 'choices':
        return q.choices?.slice(0, 2) ?? [];
      case 'phone':
        return '+91 20 4860 2525';
      case 'long_text':
        return 'First - one detail - another\nSecond - one detail - another';
      default:
        return 'An answer';
    }
  };
  return Object.fromEntries(setup.map((q) => [q.key, value(q)]));
}

export interface TemplateProof {
  id: string;
  source: 'code' | 'code (sessions on)' | 'managed';
  version: number | null;
  /** `toV1(fromV1(t))` equals `t`. */
  roundTrip: boolean;
  /** Plans compared, and those that differed (by answers' name). */
  plans: number;
  differing: string[];
  blueprint: Blueprint;
}

function samePlan(
  t: UseCaseTemplate,
  back: UseCaseTemplate,
  answers: SetupAnswers,
): boolean {
  const run = (x: UseCaseTemplate) => {
    try {
      return planInstall(x, answers, { zone: ZONE, now: NOW });
    } catch (e) {
      return { error: (e as Error).message };
    }
  };
  return sameValues(run(t), run(back));
}

export function proveTemplate(
  t: UseCaseTemplate,
  {
    source,
    version = null,
    recorded = [],
  }: {
    source: TemplateProof['source'];
    version?: number | null;
    /** Each install's recorded setup answers for this template. */
    recorded?: { name: string; answers: SetupAnswers }[];
  },
): TemplateProof {
  const blueprint = fromV1(t, { version });
  const back = toV1(blueprint);
  const cases = [
    { name: 'no answers', answers: {} },
    { name: 'every answer', answers: everyAnswer(t.setup) },
    ...recorded,
  ];
  return {
    id: t.id,
    source,
    version,
    roundTrip: sameValues(back, t),
    plans: cases.length,
    differing: cases
      .filter((c) => !samePlan(t, back, c.answers))
      .map((c) => c.name),
    blueprint,
  };
}

/** One list an install added, as it is now. */
export interface LiveList {
  key: string;
  /** Live fields: key and type. */
  fields: { key: string; type: string }[];
  instruction: string | null;
  /** The list is gone (deleted). */
  missing?: boolean;
}

export interface InstallRow {
  chatbotId: string;
  chatbotName: string | null;
  templateId: string;
  templateVersion: number | null;
  answers: SetupAnswers;
  added: string[];
  live: LiveList[];
}

export interface AssistantReport {
  chatbotId: string;
  chatbotName: string | null;
  templateId: string;
  /** The template it was made from can no longer be found (it would install nothing new). */
  templateMissing: boolean;
  /** Same plan through the blueprint, with this install's answers. */
  samePlan: boolean;
  /**
   * Lists as installed, and lists that differ from the template's list today: the owner changed them,
   * or they were installed from an older version. Either way their blocks keep `changed: true`.
   */
  unchanged: string[];
  changed: { key: string; why: string }[];
}

/**
 * What an assistant's blueprint would say about each list its install added: unchanged, or changed
 * by the owner (fields added, removed or retyped; the line rewritten; the list deleted).
 */
export function reportInstall(
  row: InstallRow,
  template: UseCaseTemplate | undefined,
): AssistantReport {
  const unchanged: string[] = [];
  const changed: AssistantReport['changed'] = [];
  for (const key of row.added) {
    const live = row.live.find((l) => l.key === key);
    const definition = listDefinition(key);
    const use = template?.lists.find((l) => l.key === key);
    if (!live || live.missing) {
      changed.push({ key, why: 'deleted' });
      continue;
    }
    const why: string[] = [];
    if (definition) {
      const want = new Map(
        definition.fields.map((f) => [f.key, String(f.type)]),
      );
      const have = new Map(live.fields.map((f) => [f.key, f.type]));
      const added = [...have.keys()].filter((k) => !want.has(k));
      const removed = [...want.keys()].filter((k) => !have.has(k));
      const retyped = [...want.keys()].filter(
        (k) => have.has(k) && have.get(k) !== want.get(k),
      );
      if (added.length) why.push(`fields added: ${added.join(', ')}`);
      if (removed.length) why.push(`fields removed: ${removed.join(', ')}`);
      if (retyped.length) why.push(`fields retyped: ${retyped.join(', ')}`);
    }
    if (use && (live.instruction ?? '') !== use.line)
      why.push('line rewritten');
    if (why.length) changed.push({ key, why: why.join('; ') });
    else unchanged.push(key);
  }
  return {
    chatbotId: row.chatbotId,
    chatbotName: row.chatbotName,
    templateId: row.templateId,
    templateMissing: !template,
    samePlan: template
      ? samePlan(template, toV1(fromV1(template)), row.answers)
      : true,
    unchanged,
    changed,
  };
}

export function dryRunText(
  proofs: TemplateProof[],
  assistants: AssistantReport[],
): string {
  const out: string[] = [];
  const bad = proofs.filter((p) => !p.roundTrip || p.differing.length);
  out.push(
    `Templates: ${proofs.length} checked, ${proofs.length - bad.length} unchanged through the blueprint, ${bad.length} not.`,
  );
  out.push(
    `Install plans compared: ${proofs.reduce((n, p) => n + p.plans, 0)}.`,
  );
  for (const p of bad) {
    out.push(
      `  ✗ ${p.id} (${p.source}${p.version ? ` v${p.version}` : ''}): ${
        p.roundTrip ? '' : 'round trip differs; '
      }${p.differing.length ? `plans differ for ${p.differing.join(', ')}` : ''}`,
    );
  }
  out.push('');
  out.push('Per template: privacy, goal, tables, procedures, setup, checkups');
  for (const p of proofs) {
    const b = p.blueprint;
    const goal = b.goals[0];
    out.push(
      `  ${p.roundTrip && !p.differing.length ? '✓' : '✗'} ${p.id.padEnd(20)} ${p.source.padEnd(18)} ${b.privacy.padEnd(10)} ${(goal ? `${goal.outcome}${goal.support_only ? ' (support)' : ''}` : '—').padEnd(22)} ${String(b.tables.length).padStart(2)} tables, ${b.procedures.length} procedure, ${String(b.setup.length).padStart(2)} setup, ${String(b.proof.cases.length).padStart(2)} checkups`,
    );
  }
  out.push('');
  out.push(`Assistants with an install: ${assistants.length}.`);
  for (const a of assistants) {
    out.push(
      `  ${a.samePlan && !a.templateMissing ? '✓' : '✗'} ${a.chatbotName ?? a.chatbotId} (${a.templateId})${
        a.templateMissing ? ': template not found' : ''
      }${a.samePlan ? '' : ': plan differs'}; lists as installed: ${a.unchanged.length}; differ from the list today (an owner change or an older version): ${
        a.changed.length
          ? a.changed.map((c) => `${c.key} (${c.why})`).join('; ')
          : 'none'
      }`,
    );
  }
  return out.join('\n');
}
