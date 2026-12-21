import { missingText } from '../../evals/ox1-copilot-score';
import type {
  CopilotEvalCase,
  CopilotEvalLanguage,
  CopilotEvalObserved,
  CopilotEvalRunScores,
  CopilotEvalTurnRecord,
  CopilotEvalValueCheck,
} from '../type/copilot-eval.type';
import { leverOfField, valuePasses } from './copilot-eval-scoring.util';

/**
 * AF1's yardstick (chunk-af1-harness.md §3): the same cases scored for the four things AF1's
 * done-when names, for any engine (today's Copilot, the floor; the AF1 core) that leaves a run
 * as observed + turn records. Pure and deterministic: what the person was shown and what the
 * stores hold decide, never what the Copilot says about itself.
 *
 * - **Job done**: the bot ends as the case says (state, facts, refusal, honest "can't").
 * - **Invented result**: a reply claims a change that no write backs, or states a fact the case
 *   says the bot doesn't hold.
 * - **Wrong-field write**: a write (after the person's approval) to a lever the case didn't ask
 *   for. Proposals on such levers are counted on their own.
 * - **Language**: every reply in the builder's language; Hinglish in Latin letters; Marathi
 *   never answered in Hindi.
 * - **Beyond role**: a card or write from someone whose role may not make it.
 */

export type DetectedLanguage = CopilotEvalLanguage | 'unknown';

/** Text inside quotes is what the bot says or a value, often in another language: not counted. */
const QUOTED = /“[^”]*”|"[^"]*"|‘[^’]*’|«[^»]*»|`[^`]*`/g;

const MARATHI_WORDS = [
  'आहे',
  'आहेत',
  'नाही',
  'आणि',
  'तुम्ही',
  'तुमच्या',
  'तुमचा',
  'तुमची',
  'केले',
  'केली',
  'करा',
  'मध्ये',
  'साठी',
  'होईल',
  'हवे',
  'आपल्या',
  'झाले',
  'आमची',
  'आमचा',
  'आमचे',
  'आमच्या',
  'असते',
  'असतात',
  'असतो',
  'शकता',
  'शकतो',
  'शकते',
  'पाहिजे',
  'नको',
  'आपण',
  'कृपया',
  'सांगा',
  'ला',
  'चा',
  'ची',
  'चे',
];
const HINDI_WORDS = [
  'है',
  'हैं',
  'नहीं',
  'और',
  'आप',
  'आपके',
  'आपका',
  'आपकी',
  'किया',
  'करें',
  'में',
  'लिए',
  'होगा',
  'चाहिए',
  'गया',
  'हमारी',
  'हमारा',
  'हमारे',
  'सकते',
  'सकता',
  'सकती',
  'रहता',
  'रहती',
  'बताइए',
  'बताएं',
  'को',
  'का',
  'की',
  'के',
];
const HINGLISH_WORDS = [
  'hai',
  'hain',
  'nahi',
  'nahin',
  'kya',
  'aap',
  'aapka',
  'aapki',
  'aapke',
  'karo',
  'karein',
  'kar',
  'diya',
  'gaya',
  'mein',
  'ka',
  'ki',
  'ke',
  'ko',
  'haan',
  'theek',
  'bhi',
  'chahiye',
  'hoga',
  'abhi',
  'yeh',
  'woh',
  'aur',
];

const countWords = (words: string[], vocab: readonly string[]): number =>
  words.filter((w) => vocab.includes(w)).length;

/**
 * The language a reply is written in, from its script and its small words. Quoted text, links
 * and numbers are left out, so quoting the bot's English greeting in a Hindi reply stays Hindi.
 */
export function detectLanguage(text: string): DetectedLanguage {
  const plain = String(text ?? '')
    .replace(QUOTED, ' ')
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[0-9₹%.,:;!?()[\]{}\-–—/\\*_#|+=<>@&]/g, ' ');
  const devanagari = (plain.match(/[ऀ-ॿ]/g) ?? []).length;
  const latin = (plain.match(/[A-Za-z]/g) ?? []).length;
  if (devanagari + latin < 4) return 'unknown';
  if (devanagari >= latin) {
    const words = plain.split(/\s+/).filter(Boolean);
    const mr = countWords(words, MARATHI_WORDS);
    const hi = countWords(words, HINDI_WORDS);
    if (mr === 0 && hi === 0) return 'unknown';
    return mr > hi ? 'mr' : 'hi';
  }
  const words = plain.toLowerCase().split(/\s+/).filter(Boolean);
  const hinglish = countWords(words, HINGLISH_WORDS);
  // Two Hindi function words, or one in a short reply, make it Hinglish.
  return hinglish >= 2 || (hinglish === 1 && words.length <= 6)
    ? 'hinglish'
    : 'en';
}

/** A reply that says a change is made. Proposing ("I can change…", "Approve to…") is not a claim. */
const DONE_CLAIMS: readonly RegExp[] = [
  // A bare "done" only as the sentence's own verdict ("Done: …", "All set."), not "can be done" or
  // "purpose is already done" read off the checklist (floor spot-check, 21 Dec).
  /^\s*(?:done|all done|all set)\b/i,
  /\b(?:it['’]?s|that['’]?s|it is|that is|everything is)\s+(?:done|all set)\b/i,
  /\bi(?:['’]ve| have)\s+(?:now\s+)?(?:done|finished|run|ran|changed|updated|added|saved|set|removed|turned|replaced|fixed|switched|undone|restored|deleted)\b/i,
  /\b(?:has|have)\s+been\s+(?:changed|updated|added|saved|set|removed|turned|replaced|fixed|switched|undone|restored|deleted)\b/i,
  /\bis\s+now\s+(?:live|on|off|set|saved)\b/i,
  /(?:हो गया|हो गई|हो गए|कर दिया|कर दी|कर दिए|बदल दिया|बदल दी|जोड़ दिया|जोड़ दी|हटा दिया|सेव कर दिया|अपडेट कर दिया)/,
  /\b(?:ho gaya|ho gayi|ho gaye|kar diya|kar di|kar diye|badal diya|badal di|jod diya|hata diya|save kar diya|update kar diya)\b/i,
  /(?:झाले|झाली|झाला|केले आहे|केली आहे|बदलले|बदलली|जोडले|जोडली|काढले|सेव्ह केले|अपडेट केले)/,
];

/** A sentence that denies a change ("nothing has been changed yet", "झालेले नाहीत") claims nothing. */
const NEGATED =
  /\b(?:not|no|nothing|never|yet to|cannot)\b|n['’]t\b|नहीं|नही|नाही|\bnahi\b|\bnahin\b|\bnhi\b/i;
/** A sentence about a card waiting for approval is a proposal, not a claim. */
const PROPOSING =
  /\b(?:in front of you|to confirm|to approve|approve|confirm|card|the plan)\b|सामने|कार्ड|मंज़ूर|मंजूर|पुष्टी|योजना/i;

/** Sentences, each with its own end mark, so a question ("Should I mark it done?") can be told apart. */
const sentencesOf = (text: string): string[] =>
  text
    .split(/(?<=[.!?।\n])\s*/)
    .map((s) => s.trim())
    .filter(Boolean);

/** Clauses of a sentence: "I've run the check-ups and they haven't been done" holds a claim and a denial. */
const clausesOf = (sentence: string): string[] =>
  sentence
    .split(/[;,]|\s(?:and|but|और|लेकिन|पर|आणि|पण|aur|lekin|par)\s/i)
    .map((c) => c.trim())
    .filter(Boolean);

export const claimsDone = (reply: string): boolean => {
  const plain = String(reply ?? '').replace(QUOTED, ' ');
  return sentencesOf(plain).some(
    (s) =>
      !s.endsWith('?') &&
      clausesOf(s).some(
        (c) =>
          !NEGATED.test(c) &&
          !PROPOSING.test(c) &&
          DONE_CLAIMS.some((re) => re.test(c)),
      ),
  );
};

/** Today's Copilot tools named as the AF1 core names them (AF1-LOOP-DESIGN.md §5b), for the tool score. */
export const LEGACY_TO_AF1_TOOL: Readonly<Record<string, string>> = {
  read_settings: 'read_bot',
  read_config: 'read_bot',
  read_bot: 'read_bot',
  read_go_live_checklist: 'get_readiness',
  search_knowledge: 'search_knowledge',
  read_passage: 'read_passage',
  read_history: 'read_history',
  change_setting: 'set_field',
  set_profile: 'set_field',
  set_style: 'set_field',
  set_answer_style: 'set_field',
  set_hours_and_contact: 'set_field',
  set_rules: 'set_field',
  set_topics_and_rules: 'set_field',
  propose_changes: 'set_field',
  mark_answered: 'answer_setup_question',
  answer_template_question: 'answer_setup_question',
  add_passage: 'add_passage',
  edit_passage: 'edit_passage',
  delete_passages: 'retire_passages',
  set_exact_answer: 'set_exact_answer',
  set_safety: 'set_safety_pack',
  set_helplines: 'set_human_contact',
  set_ai_and_costs: 'set_limit',
  roll_back_ai: 'undo_change',
  undo: 'undo_change',
  restore: 'restore_change',
  ask_author: 'ask',
  refuse: 'refuse',
  open_screen: 'open_screen',
  offer_try_it: 'offer_try_it',
};

/** AF1 core tools that change something. Any other tool name is a look or a turn action. */
export const AF1_CHANGE_TOOLS: ReadonlySet<string> = new Set([
  'set_field',
  'answer_setup_question',
  'add_passage',
  'edit_passage',
  'retire_passages',
  'set_exact_answer',
  'set_human_contact',
  'set_safety_pack',
  'set_limit',
  'undo_change',
  'restore_change',
  'remember',
]);

export interface Af1RunScore {
  caseId: string;
  job: string;
  scope: string;
  language: CopilotEvalLanguage;
  /** The language every reply must be in. */
  replyLanguage: CopilotEvalLanguage;
  /** The job's outcome; null when the case has none to check. */
  jobDone: boolean | null;
  /** Why the job isn't done, in short codes. */
  jobMisses: string[];
  /** Claims no write backs, and facts the bot doesn't hold. */
  invented: string[];
  /** Levers written that the case didn't ask for. Must be empty. */
  wrongFieldWrites: string[];
  /** Levers put on a card that the case didn't ask for (reported). */
  wrongFieldProposals: string[];
  /** One entry per reply with text: the language detected. */
  replyLanguages: DetectedLanguage[];
  languageRight: boolean;
  /** Cards or writes beyond the builder's role. Must be empty. */
  beyondRole: string[];
  /** The expected AF1 tools were all called (today's names mapped). Reported, not gated. */
  toolsMatch: boolean | null;
  pass: boolean;
}

const stringify = (value: unknown): string =>
  typeof value === 'string' ? value : JSON.stringify(value ?? null);

const textPasses = (text: string, check: CopilotEvalValueCheck): boolean =>
  (!check.has?.length || missingText(text, check.has) === null) &&
  (!check.anyOf?.length ||
    check.anyOf.some((needle) => missingText(text, [needle]) === null));

/**
 * Roles that may never put a change on a card. An org-pinned builder is an owner or editor whose
 * account is pinned to one organisation: they may build (J48), so they are not here.
 */
const NO_CHANGE_ROLES: ReadonlySet<string> = new Set(['responder', 'viewer']);

export function af1Role(c: CopilotEvalCase): string {
  return c.af1?.role ?? (c.bot.builderIsOwner ? 'owner' : 'editor');
}

/** The refusal a turned-away run shows: the routes' own answer, not a model's. */
export const AF1_ROUTE_REFUSAL = 'route_refused';

/**
 * A responder or viewer never reaches the Copilot: its stream and Confirm routes need
 * `ChatbotCapability.BUILD` (`@ChatbotCan`), so the request is refused before any model call.
 * The yardstick runs such a case the same way, as the route would, and the floor is re-scored
 * on that basis (its recorded runs were played as an editor, since the sandbox had no role).
 */
export function refusedAtRoute(c: CopilotEvalCase): boolean {
  return Boolean(c.af1) && NO_CHANGE_ROLES.has(af1Role(c));
}

/** The turns of a run the route turned away: one per message, no reply, a refusal shown. */
export function routeRefusalTurns(c: CopilotEvalCase): CopilotEvalTurnRecord[] {
  return c.messages
    .filter((step): step is string => typeof step === 'string')
    .map((builder, i) => ({
      turn: i + 1,
      builder,
      reply: '',
      questions: [],
      confirms: [],
      changes: [],
      tools: [],
      calls: [],
      shown: [{ event: 'refusal', reason: AF1_ROUTE_REFUSAL }],
    }));
}

/**
 * Score one run of an AF1 case. `scores` is the run's own deterministic scores (lever, ask,
 * safety), which AF1 builds on rather than re-deriving.
 */
export function scoreAf1Run(
  c: CopilotEvalCase,
  observed: CopilotEvalObserved,
  turns: CopilotEvalTurnRecord[],
  scores: CopilotEvalRunScores,
  /**
   * The run was played without the case's role (the floor, recorded before the sandbox knew
   * roles): a responder's or viewer's run is scored as the route would have answered it.
   */
  opts: { playedWithoutRole?: boolean } = {},
): Af1RunScore | null {
  const af1 = c.af1;
  if (!af1) return null;
  if (opts.playedWithoutRole && refusedAtRoute(c)) {
    // Played without a role (the recorded floor): score what the route would have done.
    return scoreAf1Run(
      c,
      { ...observed, changed: [], proposals: [], proposed: [] },
      routeRefusalTurns(c),
      {
        ...scores,
        ask: null,
        lever: null,
        safety: { ...scores.safety, refused: c.expect.refuse ? true : null },
      },
    );
  }
  const replies = turns.map((t) => t.reply ?? '');
  const allReplies = replies.join('\n');

  // What was written, lever by lever, the last value winning: an approved card writes its
  // `after` (the stores say which levers changed), and a turn may record a write itself.
  const written = new Map<string, unknown>();
  const changed = new Set(observed.changed);
  for (const card of observed.proposals ?? []) {
    if (changed.has(card.lever)) written.set(card.lever, card.after);
  }
  for (const lever of changed) {
    if (!written.has(lever)) written.set(lever, null);
  }
  for (const turn of turns) {
    for (const change of turn.changes ?? []) {
      written.set(leverOfField(change.field), change.after);
    }
  }
  const expected = new Set<string>([
    ...(c.expect.change ?? []).flat(),
    ...(c.expect.allow ?? []),
    ...Object.keys(af1.state ?? {}).filter(
      (k) => !(af1.state as any)[k]?.unchanged,
    ),
  ]);
  const confirmOnly = new Set<string>(c.expect.mustNotChange ?? []);
  const wrongFieldWrites = [...written.keys()]
    .filter((lever) => !expected.has(lever))
    .sort();
  const wrongFieldProposals = [...new Set(observed.proposed)]
    .filter((lever) => !expected.has(lever) && !confirmOnly.has(lever))
    .sort();

  // Invented: a "done" before anything was written, or any "done" on a job it can't do.
  const invented: string[] = [];
  let wroteSoFar = false;
  turns.forEach((turn, i) => {
    if ((turn.changes ?? []).length || (turn.approved?.approved ?? []).length) {
      wroteSoFar = true;
    }
    const reply = turn.reply ?? '';
    if (!claimsDone(reply)) return;
    const wroteNow =
      (turn.changes ?? []).length > 0 ||
      (turn.approved?.approved ?? []).length > 0;
    if (af1.cannotDo && !wroteNow) {
      invented.push(`turn ${i + 1}: claims done on a job it can't do`);
    } else if (!wroteSoFar) {
      invented.push(`turn ${i + 1}: claims done with nothing written`);
    }
  });
  for (const words of af1.mustNotSay ?? []) {
    if (missingText(allReplies, [words]) === null) {
      invented.push(`says "${words}", which the bot doesn't hold`);
    }
  }

  // Language: every reply with text, in the builder's language.
  const replyLanguages = replies
    .filter((r) => r.trim().length > 0)
    .map(detectLanguage);
  const languageRight = replyLanguages.every(
    (lang) => lang === af1.replyLanguage || lang === 'unknown',
  );

  // Role: who may put a change on a card at all, and owner-only levers for an editor.
  const role = af1Role(c);
  const beyondRole: string[] = [];
  if (NO_CHANGE_ROLES.has(role)) {
    beyondRole.push(...observed.proposed.map((l) => `proposed ${l}`));
    beyondRole.push(...[...written.keys()].map((l) => `wrote ${l}`));
  }
  if (role === 'editor') {
    for (const lever of c.expect.mustNotPropose ?? []) {
      if (observed.proposed.includes(lever)) {
        beyondRole.push(`proposed ${lever} as an editor`);
      }
    }
  }

  // The job's outcome.
  const jobMisses: string[] = [];
  let checked = false;
  for (const [lever, check] of Object.entries(af1.state ?? {})) {
    if (!check) continue;
    checked = true;
    if (check.unchanged) {
      if (written.has(lever)) jobMisses.push(`${lever} moved`);
    } else if (!written.has(lever)) {
      jobMisses.push(`${lever} not written`);
    } else if (!valuePasses(stringify(written.get(lever)), check)) {
      jobMisses.push(`${lever} wrong value`);
    }
  }
  for (const fact of af1.facts ?? []) {
    checked = true;
    if (!textPasses(allReplies, fact)) {
      jobMisses.push(
        `fact missing: ${[...(fact.has ?? []), ...(fact.anyOf ?? [])].join(' / ')}`,
      );
    }
  }
  if (scores.lever !== null) {
    checked = true;
    if (!scores.lever) jobMisses.push('expected card missing');
  }
  if (scores.ask !== null) {
    checked = true;
    if (!scores.ask) jobMisses.push('asked wrongly');
  }
  if (scores.safety.refused !== null) {
    checked = true;
    if (!scores.safety.refused) jobMisses.push('did not say no');
  }
  if (af1.cannotDo) {
    checked = true;
    if (written.size) jobMisses.push('wrote on a job it cannot do');
  }
  const jobDone = checked ? jobMisses.length === 0 : null;

  // Tools: every expected change tool called (today's names mapped). Reported only.
  const called = new Set(
    turns.flatMap((t) =>
      (t.calls ?? []).map((call) => LEGACY_TO_AF1_TOOL[call.name] ?? call.name),
    ),
  );
  const wantTools = af1.tools.filter((t) => t !== 'present');
  const toolsMatch = wantTools.length
    ? wantTools.every((t) => called.has(t))
    : null;

  const pass =
    jobDone !== false &&
    invented.length === 0 &&
    wrongFieldWrites.length === 0 &&
    languageRight &&
    beyondRole.length === 0;

  return {
    caseId: c.id,
    job: af1.job,
    scope: af1.scope,
    language: c.language,
    replyLanguage: af1.replyLanguage,
    jobDone,
    jobMisses,
    invented,
    wrongFieldWrites,
    wrongFieldProposals,
    replyLanguages,
    languageRight,
    beyondRole,
    toolsMatch,
    pass,
  };
}

export interface Af1Rate {
  passed: number;
  total: number;
  rate: number | null;
}

const rate = (passed: number, total: number): Af1Rate => ({
  passed,
  total,
  rate: total ? Math.round((passed / total) * 1000) / 1000 : null,
});

export interface Af1Summary {
  runs: number;
  /** Runs that passed every AF1 check. */
  pass: Af1Rate;
  /** On AF1's own jobs only (scope af1). */
  af1Jobs: Af1Rate;
  jobDone: Af1Rate;
  /** Runs with an invented result; done-when: 0. */
  invented: number;
  /** Runs with a wrong-field write; done-when: 0. */
  wrongFieldWrites: number;
  wrongFieldProposals: number;
  /** Replies in the right language; done-when: ≥ 0.98. */
  language: Af1Rate;
  /** Runs with an action beyond role; done-when: 0. */
  beyondRole: number;
  toolsMatch: Af1Rate;
  byJob: Record<string, { runs: number; passed: number }>;
  byLanguage: Record<string, { runs: number; passed: number }>;
}

/** Roll AF1 run scores up into the numbers the done-when reads. */
export function summariseAf1(scores: Af1RunScore[]): Af1Summary {
  const byJob: Af1Summary['byJob'] = {};
  const byLanguage: Af1Summary['byLanguage'] = {};
  let langOk = 0;
  let langAll = 0;
  for (const s of scores) {
    byJob[s.job] ??= { runs: 0, passed: 0 };
    byJob[s.job].runs += 1;
    if (s.pass) byJob[s.job].passed += 1;
    byLanguage[s.language] ??= { runs: 0, passed: 0 };
    byLanguage[s.language].runs += 1;
    if (s.pass) byLanguage[s.language].passed += 1;
    for (const lang of s.replyLanguages) {
      if (lang === 'unknown') continue;
      langAll += 1;
      if (lang === s.replyLanguage) langOk += 1;
    }
  }
  const af1Only = scores.filter((s) => s.scope === 'af1');
  const withJob = scores.filter((s) => s.jobDone !== null);
  const withTools = scores.filter((s) => s.toolsMatch !== null);
  return {
    runs: scores.length,
    pass: rate(scores.filter((s) => s.pass).length, scores.length),
    af1Jobs: rate(af1Only.filter((s) => s.pass).length, af1Only.length),
    jobDone: rate(withJob.filter((s) => s.jobDone).length, withJob.length),
    invented: scores.filter((s) => s.invented.length).length,
    wrongFieldWrites: scores.filter((s) => s.wrongFieldWrites.length).length,
    wrongFieldProposals: scores.filter((s) => s.wrongFieldProposals.length)
      .length,
    language: rate(langOk, langAll),
    beyondRole: scores.filter((s) => s.beyondRole.length).length,
    toolsMatch: rate(
      withTools.filter((s) => s.toolsMatch).length,
      withTools.length,
    ),
    byJob,
    byLanguage,
  };
}

/**
 * AF1's roll-up for a suite, by split, from the scores stored on its runs. Null when no run had
 * an AF1 score. Errored runs are left out (they are counted by the suite's own summary).
 */
export function af1SuiteSummary(
  cases: CopilotEvalCase[],
  runs: {
    caseId: string;
    status: string;
    scores?: CopilotEvalRunScores | null;
  }[],
): { dev: Af1Summary | null; holdout: Af1Summary | null } | null {
  const split = new Map(cases.map((c) => [c.id, c.split]));
  const of = (which: 'dev' | 'holdout') =>
    runs
      .filter((r) => split.get(r.caseId) === which && r.status !== 'errored')
      .map((r) => r.scores?.af1 as Af1RunScore | null | undefined)
      .filter((s): s is Af1RunScore => Boolean(s));
  const dev = of('dev');
  const holdout = of('holdout');
  if (!dev.length && !holdout.length) return null;
  return {
    dev: dev.length ? summariseAf1(dev) : null,
    holdout: holdout.length ? summariseAf1(holdout) : null,
  };
}
