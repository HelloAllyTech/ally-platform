/**
 * TE1 (ENGINE-SPEC §2, §5): the fixed vocabulary of rules. An owner, the copilot or a template picks
 * entries and fills their blanks; nothing outside this registry can be saved. Phase 1 has the rule
 * kinds that run inside a turn; clock whens come in phase 3.
 *
 * Owner words are TEXTS-TE1 §5 (approved at Stop 5). `lever` names the Good Bots lever each family
 * belongs to, so History and the copilot describe it the same way (plan §8).
 */

export type Safety = 'none' | 'reads_person' | 'writes_person' | 'sends';

export interface WhenEntry {
  id: string;
  /** Owner words, with [blanks]. */
  sentence: string;
  /** Settings keys it needs. */
  needs: string[];
  /** Reads the crisis check's `upset` level (addendum A.1): only protective thens may follow. */
  readsUpset?: boolean;
  /** Evaluated inside a turn (phase 1) or by the clock (phase 3). */
  evaluated: 'turn' | 'write' | 'clock';
  phase: 1 | 3;
}

export interface ThenEntry {
  id: string;
  sentence: string;
  needs: string[];
  /** Replaces the turn's reply with a fixed one (at most one per turn, §6.3). */
  replaces: boolean;
  /** Allowed after `when.person_upset` (addendum A.1). */
  protective: boolean;
  /** Writes or sends something about the person outside the run (addendum A.6). */
  reveals: 'never' | 'identity' | 'answers';
  safety: Safety;
  lever: 'own_rules' | 'goal' | 'lists';
}

export interface CheckEntry {
  id: string;
  sentence: string;
  needs: string[];
  /** The model's instruction (English; the run answers in the person's language). */
  instruction: string;
}

export const WHENS: readonly WhenEntry[] = [
  {
    id: 'when.every_reply',
    sentence: 'Every reply:',
    needs: [],
    evaluated: 'turn',
    phase: 1,
  },
  {
    id: 'when.message_arrives',
    sentence: 'When a message comes',
    needs: [],
    evaluated: 'turn',
    phase: 1,
  },
  {
    id: 'when.outside_hours',
    sentence: 'When a message comes outside your hours',
    needs: [],
    evaluated: 'turn',
    phase: 1,
  },
  {
    id: 'when.person_upset',
    sentence: 'When the person seems upset',
    needs: [],
    readsUpset: true,
    evaluated: 'turn',
    phase: 1,
  },
  {
    id: 'when.questions_asked',
    sentence: 'When questions asked reaches [n]',
    needs: ['n'],
    evaluated: 'turn',
    phase: 1,
  },
  {
    id: 'when.row_added',
    sentence: 'When a new [item] is added to [list]',
    needs: ['list'],
    evaluated: 'write',
    phase: 1,
  },
  {
    id: 'when.row_changed',
    sentence: "When [list]'s [column] changes",
    needs: ['list', 'column'],
    evaluated: 'write',
    phase: 1,
  },
  {
    id: 'when.column_reaches',
    sentence: 'When [column] reaches [value]',
    needs: ['list', 'column', 'value'],
    evaluated: 'write',
    phase: 1,
  },
  {
    id: 'when.formula_true',
    sentence: 'When [worked-out column] is true',
    needs: ['list', 'column'],
    evaluated: 'write',
    phase: 1,
  },
];

export const THENS: readonly ThenEntry[] = [
  {
    id: 'then.limit_questions',
    sentence: 'ask at most [n] question(s)',
    needs: ['n'],
    replaces: false,
    protective: false,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
  {
    id: 'then.offer_else',
    sentence: 'offer something else',
    needs: [],
    replaces: false,
    protective: false,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
  {
    id: 'then.ask_detail',
    sentence: 'ask for [detail]',
    needs: ['detail'],
    replaces: false,
    protective: false,
    reveals: 'never',
    safety: 'reads_person',
    lever: 'own_rules',
  },
  {
    id: 'then.explain_again',
    sentence: 'explain it another way',
    needs: [],
    replaces: false,
    protective: false,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
  {
    id: 'then.end_politely',
    sentence: 'end politely',
    needs: [],
    replaces: true,
    protective: true,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
  {
    id: 'then.hand_over',
    sentence: 'pass the chat to your team',
    needs: [],
    replaces: true,
    protective: false,
    reveals: 'answers',
    safety: 'sends',
    lever: 'own_rules',
  },
  {
    id: 'then.tell_staff',
    sentence: 'tell [staff member]',
    needs: ['staff'],
    replaces: false,
    protective: false,
    reveals: 'identity',
    safety: 'sends',
    lever: 'own_rules',
  },
  {
    id: 'then.set_cell',
    sentence: 'set [column] to [value]',
    needs: ['list', 'column', 'value'],
    replaces: false,
    protective: false,
    reveals: 'answers',
    safety: 'writes_person',
    lever: 'lists',
  },
  {
    id: 'then.show_support',
    sentence: 'give the helpline and support contacts first',
    needs: [],
    replaces: false,
    protective: true,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
  {
    id: 'then.pause_kindly',
    sentence: 'pause kindly',
    needs: [],
    replaces: true,
    protective: true,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
  {
    id: 'then.offer_callback',
    sentence: 'offer a call back',
    needs: [],
    replaces: false,
    // RX1 J4 (decision 5): on an upset turn a call back is given only when the person asks to talk
    // to someone (ally-be's `withoutVolunteeredCallback`), so a rule can't volunteer it.
    protective: false,
    reveals: 'never',
    safety: 'none',
    lever: 'goal',
  },
  {
    id: 'then.stop_offers',
    sentence: 'stop offers',
    needs: [],
    replaces: false,
    protective: true,
    reveals: 'never',
    safety: 'none',
    lever: 'goal',
  },
  {
    id: 'then.say_hours_offer_callback',
    sentence: 'say when you open, and offer a call back',
    needs: [],
    replaces: false,
    protective: false,
    reveals: 'never',
    safety: 'none',
    lever: 'own_rules',
  },
];

export const CHECKS: readonly CheckEntry[] = [
  {
    id: 'check.never_diagnose',
    sentence: 'Never diagnose or name a condition',
    needs: [],
    instruction:
      'Never diagnose the person or name a condition they might have. Describe what they said in their own words instead.',
  },
  {
    id: 'check.guides_only',
    sentence: 'Answer from your guides only',
    needs: [],
    instruction:
      "Answer only from the passages you were given. If they don't cover it, say so and offer to pass the question on.",
  },
  {
    id: 'check.figures_from_sources',
    sentence: "Only use figures you've entered",
    needs: [],
    instruction:
      'Use only numbers, amounts and dates that appear in the passages or lists you were given. Never estimate one.',
  },
  // RX1 H6: the Services sheet's rule. ally-ai checks it in code too (`reply.eligibility`).
  {
    id: 'check.no_eligibility_verdict',
    // COPY: needs approval (RX1 H6)
    sentence: 'Never say whether someone qualifies',
    needs: [],
    instruction:
      'Never say whether this person qualifies, is eligible, is approved or will get something. Give the criteria as the passages state them, and say the team decides.',
  },
];

export const whenById = (id: string) => WHENS.find((w) => w.id === id);
export const thenById = (id: string) => THENS.find((t) => t.id === id);
export const checkById = (id: string) => CHECKS.find((c) => c.id === id);

/** Nothing in the registry can name the at-risk decision (ENGINE-SPEC §11). */
export const NO_CRISIS_WHEN = !WHENS.some((w) =>
  /crisis|at_risk|suicid|self_harm/.test(w.id),
);
