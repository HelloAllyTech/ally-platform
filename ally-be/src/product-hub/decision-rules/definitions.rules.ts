import {
  cleanText,
  ProductHubRuleError,
} from '../service/product-hub-settings.rules';

/**
 * Settings › How things get decided › Definitions (12-23), as pure rules: what the Hub's five words
 * mean and what makes an opportunity good. Every Hub agent is given this same text, so a prompt
 * never carries its own version of it. It is meaning only: the checks confirm nothing is missing,
 * and evidence, duplicates, spending and the product owner's decision stay in code.
 */
export const HUB_WORDS = [
  'note',
  'theme',
  'idea',
  'opportunity',
  'bug',
] as const;
export type HubWord = (typeof HUB_WORDS)[number];

export interface HubExample {
  text: string;
  good: boolean;
  why: string;
}

export interface HubDefinitions {
  words: Record<HubWord, { is: string; isNot: string }>;
  /** What makes an opportunity good, most important first. */
  good: string[];
  tooBig: string;
  tooSmall: string;
  examples: HubExample[];
}

export const DEFINITION_LIMITS = {
  TEXT_MAX: 1000,
  POINTS_MAX: 15,
  EXAMPLES_MAX: 12,
} as const;

/** Where the page starts. Only the wording: Settings holds what is used. */
export const DEFAULT_DEFINITIONS: HubDefinitions = {
  words: {
    note: {
      is: 'Something a person noticed, in their own words. It can be rough or incomplete.',
      isNot:
        'A request to build something. One note alone is never an opportunity.',
    },
    theme: {
      is: 'Several notes or other signals about the same user problem.',
      isNot: 'A group of notes that only share a word, a feature or an author.',
    },
    idea: {
      is: "One person's view that something is worth changing. An interview helps make it clear.",
      isNot: 'A decision to build it.',
    },
    opportunity: {
      is: "A real problem or gain for a named group of Ally's users, clear enough for a product owner to accept or reject.",
      isNot:
        'A feature, a task or a solution looking for a problem ("add a dashboard", "use AI here"). Naming a possible solution is fine: take it away, and it must still say what we want to achieve.',
    },
    bug: {
      is: 'Something that used to work, or should work, and is broken now.',
      isNot:
        "Something that works but could be better, or that doesn't exist yet. That is an idea.",
    },
  },
  good: [
    'It matters to the people it names. It says which users (counsellors, learners partway through a track, the admins of one organisation), not "users" in general. They lose time, money, confidence or quality of care today, or would clearly gain it.',
    'We have a reason to believe it. Someone saw it happen, or our own data shows it. Our opinion alone is a guess, and should say so.',
    'It moves Ally forward. It serves a current goal or bet, and goes against nothing we decided not to do. "It would be nice" is not a fit. If it serves none, it says so plainly and explains why it is still worth doing.',
    'It is worth doing now. It is clear what we lose by waiting, or what doing it unlocks, sharply enough to weigh it against other work. A broad reason is fine. A theme or a feeling with no reason is not.',
    "Something changes for them. They can do something, stop losing something or gain something they can't today. A feature shipping is not the change.",
    'We could tell whether it worked. There is a number, a behaviour or a before and after to look at, and we know where to look. "Users like it more" is not a sign.',
    'It is one problem. One team could finish it, and it is clear enough what is in and what is out to size it.',
  ],
  tooBig:
    'It covers more than one user group or more than one problem, or its parts could ship separately and each be useful.',
  tooSmall:
    'Nobody would notice if we never did it, or it is a quick fix that needs no decision.',
  examples: [],
};

const fail = (message: string): never => {
  throw new ProductHubRuleError(message);
};

const WORD_NAMES: Record<HubWord, string> = {
  note: 'Note',
  theme: 'Theme',
  idea: 'Idea',
  opportunity: 'Opportunity',
  bug: 'Bug',
};

/** What a save may hold: the five words, both halves each, at least one point, whole examples. */
export function cleanDefinitions(input: HubDefinitions): HubDefinitions {
  const max = DEFINITION_LIMITS.TEXT_MAX;
  const words = Object.fromEntries(
    HUB_WORDS.map((w) => [
      w,
      {
        is: cleanText(input.words?.[w]?.is, `What ${WORD_NAMES[w]} is`, max),
        isNot: cleanText(
          input.words?.[w]?.isNot,
          `What ${WORD_NAMES[w]} is not`,
          max,
        ),
      },
    ]),
  ) as HubDefinitions['words'];
  const good = (input.good ?? []).filter((x) => x?.trim());
  if (!good.length)
    fail('Say at least one thing that makes an opportunity good.');
  if (good.length > DEFINITION_LIMITS.POINTS_MAX)
    fail(
      `What makes an opportunity good can have at most ${DEFINITION_LIMITS.POINTS_MAX} points.`,
    );
  const examples = input.examples ?? [];
  if (examples.length > DEFINITION_LIMITS.EXAMPLES_MAX)
    fail(`Keep to ${DEFINITION_LIMITS.EXAMPLES_MAX} examples or fewer.`);
  return {
    words,
    good: good.map((x) => cleanText(x, 'A point', max)),
    tooBig: cleanText(input.tooBig, 'Too big when', max),
    tooSmall: cleanText(input.tooSmall, 'Too small when', max),
    examples: examples.map((e) => ({
      text: cleanText(e.text, 'An example', max),
      good: e.good === true,
      why: cleanText(e.why, 'The reason for an example', max),
    })),
  };
}

/** Read from a saved version in one fixed key order, so two can be compared as text. */
export const definitionsKey = (d: HubDefinitions | null): string =>
  JSON.stringify(
    d && [
      HUB_WORDS.map((w) => [d.words[w].is, d.words[w].isNot]),
      d.good,
      d.tooBig,
      d.tooSmall,
      d.examples.map((e) => [e.text, e.good, e.why]),
    ],
  );

/** Which part an agent is given: only what its job needs. */
export type DefinitionsFor = 'words' | 'opportunity' | 'all';

/** The definitions as an agent reads them. */
export function definitionsText(
  d: HubDefinitions,
  part: DefinitionsFor,
): string {
  const words = part === 'opportunity' ? (['opportunity'] as const) : HUB_WORDS;
  const lines = [
    "Ally's definitions, set by its product owner. Judge by these wherever they apply; they say what we look for, not how to answer:",
    ...words.map(
      (w) =>
        `- ${WORD_NAMES[w]}: ${d.words[w].is} It is not: ${d.words[w].isNot}`,
    ),
  ];
  if (part === 'words') return lines.join('\n');
  lines.push(
    '',
    'What makes an opportunity good, most important first:',
    ...d.good.map((x, i) => `${i + 1}. ${x}`),
    `Too big when: ${d.tooBig}`,
    `Too small when: ${d.tooSmall}`,
  );
  if (d.examples.length)
    lines.push(
      '',
      'Examples:',
      ...d.examples.map(
        (e) => `- ${e.good ? 'Good' : 'Not good'}: "${e.text}" Why: ${e.why}`,
      ),
    );
  return lines.join('\n');
}

/** An agent's instructions with the definitions in front of them. */
export const withDefinitions = (text: string | null, system: string): string =>
  text ? `${text}\n\n---\n\n${system}` : system;

/** How an idea a person raised doesn't fit. It never holds the idea: its product owner reads it. */
export const FIT_LEADS = {
  too_big: 'This looks too big',
  too_small: 'This looks too small',
  not_opportunity: "This doesn't look like an opportunity yet",
} as const;
export type HubMisfit = keyof typeof FIT_LEADS;

/** The remark as people read it, or null when it fits or no reason was given. */
export function fitRemark(fit: unknown, why: unknown): string | null {
  if (typeof fit !== 'string' || !Object.keys(FIT_LEADS).includes(fit))
    return null;
  const reason = typeof why === 'string' ? why.replace(/\s+/g, ' ').trim() : '';
  if (!reason) return null;
  const said = reason.replace(/^because\s+/i, '').slice(0, 500);
  return `${FIT_LEADS[fit as HubMisfit]}, because ${said.charAt(0).toLowerCase()}${said.slice(1)}`;
}
