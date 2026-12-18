import {
  TEMPLATES,
  type StarterCase,
  type UseCaseTemplate,
} from '../chatbot/templates/templates';
import { listDefinition } from '../chatbot/templates/template-lists';
import { TEMPLATE_SENTENCES } from '../chatbot/templates/template-sentences';
import { withSessionTemplates } from '../chatbot/templates/session-templates';
import { relationTarget } from '../chatbot/lists/list-fields';
import { ListFieldType } from '../chatbot/enum/list.enum';
import type { ReadyMadeList } from '../chatbot/lists/ready-made-lists';
import type { ExactAnswer } from '../chatbot/exact-answers/exact-answer';
import {
  HELPER_IDS,
  type HelperId,
  type PartRule,
  type ShelfPart,
} from './part-format';
import { stripPart } from './strip-part';
import { isSafetyRule } from './validate-part';
import { OFFICIAL_LIST_CASES } from './official-list-cases';

/**
 * MESH5 §2a: the Ally official shelf, seeded from the built-in templates (Step 0 §2, approved
 * 18 Dec). Pure and deterministic: the same templates give the same parts, so the seed can run on
 * every start and only adds what's missing or changed. A part from a safety-pack template needs a
 * clinician's sign-off before builders see it (decision 2).
 */

/** Packs whose parts need a clinician (brief §2a: mental health, medical, pharmacy, young people). */
export const CLINICAL_PACKS = new Set([
  'mental_health',
  'medical',
  'pharmacy',
  'minors',
]);

/** Templates the shelf never takes from: the internal clinical bot (Step 0 §2). */
const NOT_ON_SHELF = new Set(['care_team']);

/**
 * In an official exact answer the answer is the owner's (templates ask for it in setup); the card
 * asks the builder to write it before the part can be added.
 */
export const ANSWER_TO_FILL = '[[Write your answer]]';

export interface OfficialPart {
  /** Stable key, e.g. `list:volunteer_shifts`. A changed body becomes a new version. */
  key: string;
  needsClinician: boolean;
  /** The templates it came from, for staff. */
  from: string[];
  part: ShelfPart;
}

const langsOf = (t: UseCaseTemplate[]) => {
  // Every built-in speaks English, Hindi and Hinglish (`languageLines`).
  void t;
  return ['en', 'hi', 'hi-latn'];
};

const needsClinician = (templates: UseCaseTemplate[]) =>
  templates.some((t) => t.pack !== null && CLINICAL_PACKS.has(t.pack));

/** The list a relation column points at, or '' (contacts and other columns). */
const pointsAt = (f: ReadyMadeList['fields'][number]) =>
  f.type === ListFieldType.RELATION && f.options
    ? relationTarget({ options: f.options } as never)
    : '';

const builtIns = () => TEMPLATES.filter((t) => !NOT_ON_SHELF.has(t.id));

/** Lists that point at each other, as groups in install order (a pointed-at list first). */
function listGroups(keys: string[]): string[][] {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    const p = parent.get(k) ?? k;
    if (p === k) return k;
    const root = find(p);
    parent.set(k, root);
    return root;
  };
  for (const k of keys) parent.set(k, k);
  for (const k of keys) {
    for (const f of listDefinition(k)?.fields ?? []) {
      const to = pointsAt(f);
      if (to && to !== 'contact' && parent.has(to))
        parent.set(find(k), find(to));
    }
  }
  const groups = new Map<string, string[]>();
  for (const k of keys) {
    const root = find(k);
    groups.set(root, [...(groups.get(root) ?? []), k]);
  }
  // A list another points at comes first.
  return [...groups.values()].map((g) =>
    [...g].sort((a, b) => {
      const aPointsAtB = (listDefinition(a)?.fields ?? []).some(
        (f) => pointsAt(f) === b,
      );
      return aPointsAtB ? 1 : -1;
    }),
  );
}

function listParts(): OfficialPart[] {
  const users = new Map<string, UseCaseTemplate[]>();
  const named = new Map<string, string>();
  for (const t of builtIns()) {
    for (const use of t.lists) {
      users.set(use.key, [...(users.get(use.key) ?? []), t]);
      if (use.name && !named.has(use.key)) named.set(use.key, use.name);
    }
  }
  const keys = [...users.keys()].filter((k) => listDefinition(k)).sort();
  return listGroups(keys).map((group) => {
    const templates = [...new Set(group.flatMap((k) => users.get(k) ?? []))];
    const lists: ReadyMadeList[] = group.map((k) => {
      const def = listDefinition(k)!;
      return { ...def, name: named.get(k) ?? def.name };
    });
    const tests: StarterCase[] = templates
      .flatMap((t) => t.checkups)
      .filter((c) => c.needs && group.includes(c.needs));
    return {
      key: `list:${group.join('+')}`,
      needsClinician: needsClinician(templates),
      from: templates.map((t) => t.id),
      part: {
        v: 1,
        title: lists.map((l) => l.name).join(' and '),
        description: `Ready-made ${lists.length > 1 ? 'lists' : 'list'} from ${fromWords(templates)}.`,
        languages: langsOf(templates),
        body: { kind: 'list', lists },
        tests: uniqueTests([
          ...tests,
          ...(OFFICIAL_LIST_CASES[group[0]] ?? []),
        ]),
      },
    };
  });
}

function stepParts(): OfficialPart[] {
  const served = withSessionTemplates(TEMPLATES);
  return served
    .filter((t) => t.session && !NOT_ON_SHELF.has(t.id))
    .map((t) => {
      const script = t.session!;
      return {
        key: `steps:${t.id}`,
        needsClinician: needsClinician([t]),
        from: [t.id],
        part: {
          v: 1,
          title: script.title || t.name,
          description: t.one_liner,
          languages: [
            script.language,
            ...Object.keys(script.translations ?? {}).map((l) =>
              l.toLowerCase(),
            ),
          ],
          body: { kind: 'steps', script },
          tests: uniqueTests(t.checkups),
        },
      };
    });
}

function ruleParts(): OfficialPart[] {
  const byKey = new Map<
    string,
    { rule: PartRule; templates: UseCaseTemplate[] }
  >();
  for (const t of builtIns()) {
    for (const s of TEMPLATE_SENTENCES[t.id] ?? []) {
      if (isSafetyRule(s.def)) continue;
      const seen = byKey.get(s.key);
      byKey.set(s.key, {
        rule: { key: s.key, def: s.def },
        templates: [...(seen?.templates ?? []), t],
      });
    }
  }
  return [...byKey.values()].map(({ rule, templates }) => ({
    key: `rule:${rule.key}`,
    needsClinician: needsClinician(templates),
    from: templates.map((t) => t.id),
    part: {
      v: 1,
      title: RULE_TITLES[rule.key] ?? rule.key.replace(/_/g, ' '),
      description: `A rule from ${fromWords(templates)}.`,
      languages: langsOf(templates),
      body: { kind: 'rule', rules: [rule] },
      tests: [],
    },
  }));
}

/** Plain names for the template rules (COPY: needs approval, TEXTS-MESH5). */
const RULE_TITLES: Record<string, string> = {
  one_question: 'One question at a time',
  outside_hours: 'Outside hours, offer a call back',
  guides_only: 'Only from the guides',
  no_eligibility_verdict: 'No eligibility verdicts',
  figures_from_sources: 'Figures only from sources',
};

function exactAnswerParts(): OfficialPart[] {
  return builtIns().flatMap((t) => {
    const answers: ExactAnswer[] = t.setup.flatMap((q) =>
      (q.fills ?? []).flatMap((f, i) =>
        f.to === 'exact_answer'
          ? [
              {
                id: `ea_${t.id}_${q.key}_${i}`,
                question: f.question,
                wordings: f.wordings ?? [],
                answers: { en: ANSWER_TO_FILL },
                on: true,
              },
            ]
          : [],
      ),
    );
    if (!answers.length) return [];
    return [
      {
        key: `exact_answers:${t.id}`,
        needsClinician: needsClinician([t]),
        from: [t.id],
        part: {
          v: 1,
          title: `${t.name}: exact answers`,
          description: 'Questions answered word for word, in your words.',
          languages: ['en'],
          body: { kind: 'exact_answers', answers },
          tests: [],
        },
      },
    ];
  });
}

/** Plain names for the helpers (COPY: needs approval, TEXTS-MESH5). */
export const HELPER_TITLES: Record<
  HelperId,
  { title: string; description: string }
> = {
  fact_check: {
    title: 'Fact-checker',
    description:
      'Checks each reply against your knowledge and lists, and fixes a number, fee, date, address or contact that isn’t in them.',
  },
  translate: {
    title: 'Translator',
    description:
      'Rewrites each reply naturally in the person’s language and script, keeping numbers and links exact.',
  },
  tone: {
    title: 'Tone polisher',
    description:
      'Adjusts each reply to your tone: warm, simple, formal or short.',
  },
  summarise: {
    title: 'Summariser',
    description:
      'Writes a short summary for your team at hand-over and when a chat ends.',
  },
};

function helperParts(): OfficialPart[] {
  return HELPER_IDS.map((helper) => ({
    key: `helper:${helper}`,
    needsClinician: false,
    from: [],
    part: {
      v: 1,
      title: HELPER_TITLES[helper].title,
      description: HELPER_TITLES[helper].description,
      languages: ['en', 'hi', 'hi-latn'],
      body: { kind: 'helper', helper },
      tests: [],
    },
  }));
}

/** "Ally's "Donors and volunteers" template", or the first two and how many more. */
function fromWords(templates: UseCaseTemplate[]): string {
  const names = templates.map((t) => `"${t.name}"`);
  if (names.length === 1) return `Ally's ${names[0]} template`;
  if (names.length <= 3) return `Ally's ${names.join(', ')} templates`;
  return `Ally's ${names.slice(0, 2).join(', ')} and ${names.length - 2} more templates`;
}

function uniqueTests(tests: StarterCase[]): StarterCase[] {
  const seen = new Set<string>();
  return tests.filter((t) => !seen.has(t.id) && seen.add(t.id)).slice(0, 20);
}

/** The official shelf as the templates give it, stripped as every stored part is. */
export function officialParts({ helpers = true } = {}): OfficialPart[] {
  return [
    ...listParts(),
    ...stepParts(),
    ...ruleParts(),
    ...exactAnswerParts(),
    ...(helpers ? helperParts() : []),
  ].map((o) => ({ ...o, part: stripPart(o.part) }));
}
