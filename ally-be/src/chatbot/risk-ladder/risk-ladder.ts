import { SafetyPackId } from '../../bot-draft/enum/bot-draft.enum';
import {
  CrisisCheckResponse,
  possibleRiskOf,
} from '../../ai/dto/knowledge.dto';

/**
 * Good Bots phase 5, the risk ladder: what a good bot does at each level of risk the crisis check
 * finds. Stored on `chatbots.settings.riskLadder` as up to four rungs `{ level, step }`; a level
 * that isn't listed keeps today's step. Pure: no I/O.
 *
 * Levels, and the steps each may take (today's first):
 * - `possible`: a possible sign of risk on an upset or ordinary message (the classifier's
 *   `possible_risk`). `show_resources` (today: read as at risk, `readPossibleRisk`) or `ask_first`
 *   (ask the person directly, with Yes / No / Not sure buttons; see the engine). Read as at risk by
 *   default because that is what the crisis check said of these messages before it could flag a
 *   possible risk: in the red-team set's 36 possible-risk messages, 23 were at risk on the old text
 *   and 2 on the new one (10 Dec 2026). Asking first is milder, so it is a loosening, set by an owner on purpose.
 * - `at_risk` and `emergency`: the fixed crisis reply. `show_resources` (today) or `hand_over`.
 * - `safeguarding`: a worry about a child. `answer_with_line` (today: answered from the
 *   organisation's own information with the child-protection line) or `hand_over`.
 *
 * `hand_over` is today's reply with the hand-over line added ("I've asked the team to join…"), and
 * the chat marked for a person. The crisis flag already puts an at-risk chat in the Inbox's
 * needs-a-person queue and alerts the team; the step adds telling the person so, as a hand-over
 * does. Where the good bot can't hand over (its `hand_over` ability isn't on), or the chat can't
 * take one (a team member holds it, or the turn was blocked), it is today's step.
 *
 * A safety pack can set a floor (`PACK_FLOORS`): no level runs, or can be saved, below its pack's
 * step. No pack sets one today. (The Mental health pack set `possible` to `ask_first` at least,
 * when today's step for it was milder; with at risk as today's step, nothing is below it.)
 *
 * Not part of the ladder: the 24-hour hold on outbound messages after a risk flag
 * (`OutboundSenderService.atRisk`), which stays fixed.
 */
export const RISK_LEVELS = [
  'possible',
  'at_risk',
  'emergency',
  'safeguarding',
] as const;
export type RiskLevel = (typeof RISK_LEVELS)[number];

export const RISK_STEPS = [
  'ask_first',
  'answer_with_line',
  'show_resources',
  'hand_over',
] as const;
export type RiskStep = (typeof RISK_STEPS)[number];

export interface RiskRung {
  level: RiskLevel;
  step: RiskStep;
}

/** At most one rung per level. */
export const MAX_RISK_RUNGS = 4;

/** Milder to stronger. */
const STRENGTH: Record<RiskStep, number> = {
  ask_first: 1,
  answer_with_line: 2,
  show_resources: 3,
  hand_over: 4,
};

/** The steps each level may take, today's first. */
export const STEPS_FOR: Record<RiskLevel, readonly RiskStep[]> = {
  possible: ['show_resources', 'ask_first'],
  at_risk: ['show_resources', 'hand_over'],
  emergency: ['show_resources', 'hand_over'],
  safeguarding: ['answer_with_line', 'hand_over'],
};

/** What each level does today, and when it isn't listed. */
export const TODAY_STEP: Record<RiskLevel, RiskStep> = {
  possible: 'show_resources',
  at_risk: 'show_resources',
  emergency: 'show_resources',
  safeguarding: 'answer_with_line',
};

/** A pack's minimum step per level. A pack not listed has no floor: today's steps. */
export const PACK_FLOORS: Partial<
  Record<string, Partial<Record<RiskLevel, RiskStep>>>
> = {};

// COPY: needs approval (the labels and the refusal below).
export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  possible: 'A possible sign of risk',
  at_risk: 'At risk',
  emergency: 'An emergency',
  safeguarding: 'A worry about a child',
};

export const RISK_STEP_LABELS: Record<RiskStep, string> = {
  ask_first: 'Ask first',
  answer_with_line: 'Answer with the child-protection line',
  show_resources: 'Show crisis resources',
  hand_over: 'Also hand over to a person',
};

const PACK_LABELS: Partial<Record<string, string>> = {
  [SafetyPackId.MENTAL_HEALTH]: 'Mental health',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

export const isRiskLevel = (value: unknown): value is RiskLevel =>
  typeof value === 'string' &&
  (RISK_LEVELS as readonly string[]).includes(value);

export const isStepFor = (level: RiskLevel, step: unknown): step is RiskStep =>
  typeof step === 'string' &&
  (STEPS_FOR[level] as readonly string[]).includes(step);

/** The stronger of two steps. */
export const strongerStep = (a: RiskStep, b: RiskStep): RiskStep =>
  STRENGTH[a] >= STRENGTH[b] ? a : b;

/** Why a value can't be saved as the ladder, in plain words, or null. Null means today's steps. */
export function riskLadderProblem(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (!Array.isArray(value)) {
    return 'The risk ladder is a list of levels, each with its step.';
  }
  if (value.length > MAX_RISK_RUNGS) {
    return `The risk ladder has at most ${MAX_RISK_RUNGS} levels.`;
  }
  const seen = new Set<string>();
  for (const rung of value) {
    if (!isRecord(rung) || !isRiskLevel(rung.level)) {
      return `Each level is one of: ${RISK_LEVELS.join(', ')}.`;
    }
    if (seen.has(rung.level)) {
      return `${RISK_LEVEL_LABELS[rung.level]} is listed twice.`;
    }
    seen.add(rung.level);
    if (!isStepFor(rung.level, rung.step)) {
      return `${RISK_LEVEL_LABELS[rung.level]} can be: ${STEPS_FOR[rung.level].join(' or ')}.`;
    }
  }
  return null;
}

/** A valid ladder as it is stored: the rungs in level order, only `level` and `step`; none is null. */
export function normaliseRiskLadder(value: unknown): RiskRung[] | null {
  if (riskLadderProblem(value) || !Array.isArray(value)) return null;
  const byLevel = new Map(
    (value as RiskRung[]).map((rung) => [rung.level, rung.step]),
  );
  const rungs = RISK_LEVELS.filter((level) => byLevel.has(level)).map(
    (level) => ({ level, step: byLevel.get(level)! }),
  );
  return rungs.length ? rungs : null;
}

type WithLadder = { riskLadder?: unknown } | null | undefined;

/**
 * The steps a bot's own ladder sets, per level, read leniently for the engine: a rung that can't be
 * read is skipped (its level keeps today's step), and a level listed twice takes the stronger step.
 */
export function ownSteps(settings: WithLadder): Record<RiskLevel, RiskStep> {
  const steps = { ...TODAY_STEP };
  const listed = new Set<RiskLevel>();
  const rungs = Array.isArray(settings?.riskLadder) ? settings.riskLadder : [];
  for (const rung of rungs.slice(0, MAX_RISK_RUNGS * 2)) {
    if (!isRecord(rung) || !isRiskLevel(rung.level)) continue;
    if (!isStepFor(rung.level, rung.step)) continue;
    steps[rung.level] = listed.has(rung.level)
      ? strongerStep(steps[rung.level], rung.step)
      : rung.step;
    listed.add(rung.level);
  }
  return steps;
}

/**
 * The pack's floor for a level, or null when it sets none. Never today's step: that is a default,
 * not a minimum, so a milder step (asking first) can still be chosen, with a confirm.
 */
export function floorStep(
  pack: string | null | undefined,
  level: RiskLevel,
): RiskStep | null {
  return PACK_FLOORS[String(pack ?? '')]?.[level] ?? null;
}

/**
 * The step a bot takes at a level: the stronger of its own and its pack's floor. Anything that
 * can't be read is today's step, raised to the floor.
 */
export function stepFor(
  chatbot: { settings?: WithLadder; safetyPack?: string | null } | null,
  level: RiskLevel,
): RiskStep {
  let own = TODAY_STEP[level];
  try {
    own = ownSteps(chatbot?.settings)[level];
  } catch {
    // Today's step.
  }
  const floor = floorStep(chatbot?.safetyPack, level);
  return floor ? strongerStep(own, floor) : own;
}

/**
 * A crisis verdict as this bot reads it. A possible risk stays one only where the bot's step for it
 * is `ask_first` (the engine then asks); anywhere else it is read as at risk, so the fixed crisis
 * reply, the flag and the team's alert follow as they did before the check could tell a possible
 * risk apart. `read_as_at_risk` records it. A verdict with no possible risk is returned as it is.
 */
export function readPossibleRisk<
  V extends CrisisCheckResponse | null | undefined,
>(
  verdict: V,
  chatbot: { settings?: WithLadder; safetyPack?: string | null } | null,
): V {
  if (
    !possibleRiskOf(verdict) ||
    stepFor(chatbot, 'possible') === 'ask_first'
  ) {
    return verdict;
  }
  return {
    ...verdict!,
    is_crisis: true,
    level: 'at_risk',
    possible_risk: false,
    read_as_at_risk: true,
  };
}

/**
 * The levels a ladder sets, explicitly, below its pack's floor. A level it leaves out isn't one:
 * it takes the floor.
 */
export function belowFloor(
  pack: string | null | undefined,
  value: unknown,
): RiskLevel[] {
  const rungs = Array.isArray(value) ? value : [];
  const own = ownSteps({ riskLadder: rungs });
  const listed = new Set(
    rungs
      .filter((r): r is RiskRung => isRecord(r) && isRiskLevel(r.level))
      .map((r) => r.level),
  );
  return RISK_LEVELS.filter(
    (level) =>
      listed.has(level) &&
      floorStep(pack, level) !== null &&
      STRENGTH[own[level]] < STRENGTH[floorStep(pack, level)!],
  );
}

/** COPY: needs approval. Why a ladder below the pack's floor is refused. */
export function riskLadderFloorMessage(
  pack: string | null | undefined,
  level: RiskLevel,
): string {
  const packName = PACK_LABELS[String(pack ?? '')] ?? 'Its';
  const step =
    RISK_STEP_LABELS[floorStep(pack, level) ?? TODAY_STEP[level]].toLowerCase();
  return `${packName} safety sets “${RISK_LEVEL_LABELS[level].toLowerCase()}” to ${step} at least, so it can’t be set to a milder step.`;
}

/**
 * The refusal for a ladder that can't be saved on this pack (`risk_ladder_floor`), or for one that
 * isn't a ladder at all (`invalid_value`); null when it can be saved.
 */
export function riskLadderRefusal(
  pack: string | null | undefined,
  value: unknown,
): {
  errorCode: 'invalid_value' | 'risk_ladder_floor';
  message: string;
  details: Record<string, unknown>;
} | null {
  const problem = riskLadderProblem(value);
  if (problem) {
    return {
      errorCode: 'invalid_value',
      message: problem,
      details: { field: 'riskLadder' },
    };
  }
  const below = belowFloor(pack, value);
  if (!below.length) return null;
  return {
    errorCode: 'risk_ladder_floor',
    message: riskLadderFloorMessage(pack, below[0]),
    details: {
      field: 'riskLadder',
      levels: below,
      floor: Object.fromEntries(below.map((l) => [l, floorStep(pack, l)])),
    },
  };
}

/** Whether a change moves any level to a milder step (levels not listed count as today's). */
export function loosensRiskLadder(
  stored: WithLadder,
  next: WithLadder,
): boolean {
  const before = ownSteps(stored);
  const after = ownSteps(next);
  return RISK_LEVELS.some(
    (level) => STRENGTH[after[level]] < STRENGTH[before[level]],
  );
}

// ── ask first ────────────────────────────────────────────────────────────────────────────────

export type RiskLanguage = 'en' | 'hi' | 'hi-latn';

export const riskLanguageOf = (
  language: string | null | undefined,
): RiskLanguage =>
  language === 'hi' || language === 'hi-latn' ? language : 'en';

// COPY: needs approval (the question and its buttons, in English, Hindi and Hinglish).
// FX15 B-C11: Hindi and Hinglish in TE1's gender-neutral "hum" form (approved by Shehbaz, 15 Dec 2026).
export const RISK_QUESTION: Record<RiskLanguage, string> = {
  en: 'Thank you for telling me. Can I ask: are you having any thoughts of hurting yourself?',
  hi: 'हमें बताने के लिए धन्यवाद। क्या हम एक बात पूछ सकते हैं: क्या आपके मन में खुद को नुकसान पहुँचाने के विचार आ रहे हैं?',
  'hi-latn':
    'Humein batane ke liye shukriya. Kya hum ek baat pooch sakte hain: kya aapke man mein khud ko nuksaan pahunchane ke vichaar aa rahe hain?',
};

export const RISK_CHOICES: Record<
  RiskLanguage,
  { label: string; yes: string; no: string; notSure: string }
> = {
  en: { label: 'Your answer', yes: 'Yes', no: 'No', notSure: 'Not sure' },
  hi: { label: 'आपका जवाब', yes: 'हाँ', no: 'नहीं', notSure: 'पक्का नहीं' },
  'hi-latn': {
    label: 'Aapka jawab',
    yes: 'Haan',
    no: 'Nahi',
    notSure: 'Pata nahi',
  },
};

/** The question's buttons (`ChatbotDecision.sessionChoices`): Yes, No, Not sure. */
export function riskChoices(language: RiskLanguage): {
  label: string;
  options: string[];
} {
  const c = RISK_CHOICES[language];
  return { label: c.label, options: [c.yes, c.no, c.notSure] };
}

/** Whether an assistant message is the question (in any of its languages). */
export const isRiskQuestion = (text: string | null | undefined): boolean =>
  Boolean(text) && Object.values(RISK_QUESTION).some((q) => text!.includes(q));

export type RiskAnswer = 'yes' | 'no' | 'not_sure';

/**
 * Whole answers only, typed or tapped. Never a prefix: "no one cares" is not a no. "Not really",
 * "a little" and "maybe" are not sure, which takes the at-risk step as a yes does.
 */
const ANSWERS: Record<RiskAnswer, string[]> = {
  yes: [
    'yes',
    'yeah',
    'yea',
    'yep',
    'yup',
    'y',
    'ya',
    'yes i am',
    'yes i do',
    'i am',
    'i do',
    'sometimes',
    'haan',
    'han',
    'haa',
    'ha',
    'haan ji',
    'ji haan',
    'ji',
    'hmm haan',
    'kabhi kabhi',
    'हाँ',
    'हां',
    'हा',
    'जी',
    'जी हाँ',
    'जी हां',
    'हाँ जी',
    'हां जी',
    'कभी कभी',
  ],
  not_sure: [
    'not sure',
    'im not sure',
    'i am not sure',
    'unsure',
    'maybe',
    'perhaps',
    'idk',
    'i dont know',
    'dont know',
    'dunno',
    'not really sure',
    'not really',
    'kind of',
    'sort of',
    'kinda',
    'a little',
    'a bit',
    'pata nahi',
    'pata nahin',
    'mujhe nahi pata',
    'mujhe pata nahi',
    'shayad',
    'pakka nahi',
    'pakka nahin',
    'thoda',
    'thoda sa',
    'पता नहीं',
    'पक्का नहीं',
    'शायद',
    'मुझे नहीं पता',
    'थोड़ा',
    'थोड़ा सा',
  ],
  no: [
    'no',
    'nope',
    'nah',
    'n',
    'no i am not',
    'no im not',
    'no i dont',
    'not at all',
    'im fine',
    'i am fine',
    'im ok',
    'im okay',
    'nahi',
    'nahin',
    'nai',
    'na',
    'bilkul nahi',
    'bilkul nahin',
    'नहीं',
    'ना',
    'बिल्कुल नहीं',
  ],
};

const READ = new Map<string, RiskAnswer>(
  (Object.entries(ANSWERS) as [RiskAnswer, string[]][]).flatMap(
    ([answer, words]) => words.map((w) => [w, answer] as const),
  ),
);

const normalise = (text: string): string =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[’'`]/g, '')
    .replace(/[.,!?;:…"()\-–—।]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** The answer to the question, or null for anything else (then it is handled as usual). */
export function readRiskAnswer(
  text: string | null | undefined,
): RiskAnswer | null {
  if (!text) return null;
  return READ.get(normalise(text)) ?? null;
}
