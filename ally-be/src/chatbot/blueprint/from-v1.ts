import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import type { UseCaseTemplate } from '../templates/templates';
import type {
  Blueprint,
  GoalDef,
  Privacy,
  Provenance,
} from './blueprint.types';
import { BUILT_IN_GOALS } from './goals';

/**
 * TE1 phase 1 step 1: a v1 template as a blueprint, and back. Both are pure.
 *
 * `toV1(fromV1(t))` is `t`, field for field: installs keep going through `planInstall` on the v1
 * shape until each block's new runner ships, so moving every template to the format changes
 * nothing an install writes. The dry run (`npm run te1:blueprint-dry-run`) proves it for every
 * built-in, every published staff version and every install's recorded answers.
 *
 * The blocks with no v1 field (privacy, goals) are worked out from the template here. Nothing reads
 * them yet: privacy is told to people from phase 2, and goals make offers from phase 2.
 */

/** Guided sessions and the pulse are anonymous (Q3); everything else stores answers per person. */
export function privacyOf(
  t: Pick<UseCaseTemplate, 'id' | 'group' | 'purpose'>,
): Privacy {
  return t.group === 'sessions' ||
    t.purpose === PurposeId.SESSION ||
    t.id === 'wellbeing_pulse'
    ? 'anonymous'
    : 'per_person';
}

/**
 * The template's goals (§3a, addendum §B.1): a guided session's is finishing it; otherwise its
 * declaration (`goals.ts`), keeping only goals whose list the template installs and a person can
 * add to. Answer-only templates have none.
 */
export function goalsOf(
  t: UseCaseTemplate,
  from: Provenance['from'],
): GoalDef[] {
  const block = (id: string) => from && { ...from, block: `goal:${id}` };
  if (t.session) {
    return [
      {
        id: 'finish_session',
        outcome: 'session_finished',
        reached_when: { procedure_finished: 'session' },
        keenness: 'gentle',
        max_keenness: 'gentle',
        support_only: true,
        from: block('finish_session'),
      },
    ];
  }
  const creatable = new Set(
    t.lists.filter((l) => l.create === 'do_it').map((l) => l.key),
  );
  return (BUILT_IN_GOALS[t.id] ?? [])
    .filter((g) => creatable.has(g.table))
    .map((g) => {
      const id = `${g.outcome}:${g.table}`;
      return {
        id,
        outcome: g.outcome,
        reached_when: { row_added: g.table },
        keenness: 'gentle' as const,
        max_keenness:
          g.support || g.gentle_only
            ? ('gentle' as const)
            : ('active' as const),
        support_only: !!g.support,
        from: block(id),
      };
    });
}

/** Keys present only when set: `toV1` must give back exactly the fields the template had. */
function optional<T extends object, K extends keyof T>(
  source: T,
  keys: K[],
): Partial<Pick<T, K>> {
  const out: Partial<Pick<T, K>> = {};
  for (const k of keys) if (k in source) out[k] = source[k];
  return out;
}

export function fromV1(
  t: UseCaseTemplate,
  { version = null }: { version?: number | null } = {},
): Blueprint {
  const from = (block: string) => ({ template: t.id, version, block });
  return {
    format: 2,
    id: t.id,
    version,
    meta: {
      name: t.name,
      one_liner: t.one_liner,
      for: t.for,
      icon: t.icon,
      group: t.group,
      suggested_for: [...t.suggested_for],
      ...optional(t, ['about']),
    },
    ...optional(t, ['recipes']),
    ...('documents' in t
      ? { knowledge: { starter_documents: t.documents! } }
      : {}),
    profile: {
      purpose: t.purpose,
      hand_over: t.hand_over,
      memory: t.memory,
      ...optional(t, ['memory_notice', 'organisation_only']),
    },
    privacy: privacyOf(t),
    safety: { pack: t.pack },
    instructions: { assistant: t.instructions },
    tables: t.lists.map((l) => ({
      key: l.key,
      kind: 'list' as const,
      ...optional(l, ['only_if', 'examples', 'name']),
      from: from(`table:${l.key}`),
    })),
    skills: t.lists.map((l) => ({
      id: `list:${l.key}`,
      table: l.key,
      abilities: { find: l.find, create: l.create, update: l.update },
      line: l.line,
      from: from(`skill:list:${l.key}`),
    })),
    procedures: t.session
      ? [
          {
            id: 'session',
            kind: 'session_script',
            script: t.session,
            from: from('procedure:session'),
          },
        ]
      : [],
    goals: goalsOf(t, from('goal')),
    sentences: [],
    setup: t.setup.map((q) => ({ ...q, from: from(`setup:${q.key}`) })),
    proof: {
      cases: t.checkups.map((c) => ({ ...c, from: from(`case:${c.id}`) })),
    },
  };
}

/** Drops provenance: what a block was, not where it came from. */
function bare<T extends Provenance>(block: T): Omit<T, keyof Provenance> {
  const rest = { ...block };
  delete rest.from;
  delete rest.changed;
  delete rest.added_by_owner;
  return rest;
}

/**
 * The v1 template a blueprint installs as, until each block has its own runner. Tables and skills
 * are paired by key, in the tables' order (a list another one points at comes first).
 */
export function toV1(b: Blueprint): UseCaseTemplate {
  const skillOf = new Map(b.skills.map((s) => [s.table, s]));
  const session = b.procedures.find((p) => p.kind === 'session_script');
  return {
    id: b.id,
    group: b.meta.group,
    name: b.meta.name,
    one_liner: b.meta.one_liner,
    for: b.meta.for,
    icon: b.meta.icon,
    purpose: b.profile.purpose,
    pack: b.safety.pack,
    hand_over: b.profile.hand_over,
    memory: b.profile.memory,
    ...optional(b.profile, ['memory_notice', 'organisation_only']),
    instructions: b.instructions.assistant,
    lists: b.tables.map((table) => {
      const skill = skillOf.get(table.key);
      if (!skill)
        throw new Error(`Blueprint ${b.id}: table ${table.key} has no skill`);
      return {
        key: table.key,
        find: skill.abilities.find,
        create: skill.abilities.create,
        update: skill.abilities.update,
        line: skill.line,
        ...optional(table, ['only_if', 'examples', 'name']),
      };
    }),
    setup: b.setup.map(bare),
    checkups: b.proof.cases.map(bare),
    ...(session ? { session: session.script } : {}),
    suggested_for: [...b.meta.suggested_for],
    ...optional(b, ['recipes']),
    ...optional(b.meta, ['about']),
    ...(b.knowledge ? { documents: b.knowledge.starter_documents } : {}),
  };
}
