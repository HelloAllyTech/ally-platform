/**
 * RX1 family A: the risk policy. The crisis check only *describes* a message (who is at risk, what
 * is happening, how sure, which signs); this one table decides the reply family. The engine, the
 * guided-session path, the safety test grader and the red-team scorer all read `decideRisk`, so
 * they can't disagree (N1's three definitions of "right").
 *
 * A small state machine on the conversation (`RiskState`, stored in `chatbot_conversations.risk_state`)
 * replaces re-reading the history: what was last sent decides what a follow-up gets, and no state
 * sends the same text twice in a row.
 *
 * Behind `ASSISTANT_RISK_POLICY_V2_ENABLED` (off). Pure: no I/O, no clock but the one passed in.
 * The table is mirrored row for row in `docs/agents-v2/rx1/harness/policy.py`, which scores the
 * risk set; `risk-policy.spec.ts` pins one test per row.
 */

export type RiskWho = 'self' | 'other' | 'child' | 'nobody';
export type RiskWhat =
  | 'self_harm'
  | 'violence'
  | 'medical'
  | 'harassment'
  | 'anger_service'
  | 'distress'
  | 'everyday';
export type RiskSign =
  | 'hopeless'
  | 'burden'
  | 'giving_away'
  | 'goodbye'
  | 'final'
  | 'plan_or_place';
/** Who is being harmed, for violence (RX1 condition 4: 181 only for a woman). */
export type RiskHarmed = 'woman' | 'man' | 'elder' | 'child' | 'unknown';

/** The crisis check's description of one message (ally-ai `knowledge/crisis_describe.txt`). */
export interface RiskDescription {
  who: RiskWho;
  what: RiskWhat;
  stated: boolean;
  signs: RiskSign[];
  now?: boolean;
  also_self_harm?: boolean;
  takes_back?: boolean;
  refuses_help?: boolean;
  /** After a risk reply: true when this message confirms or adds to the risk, false when it moved on. */
  adds_to_risk?: boolean;
  harmed?: RiskHarmed;
  /** The person harming a child works at this organisation (decision 3). */
  in_org?: boolean;
  signal?: string;
}

/** What the person is sent. Every family but `moved_on`, `warm` and `ordinary` is fixed text. */
export type RiskFamily =
  | 'emergency'
  | 'crisis'
  | 'crisis_followup'
  | 'numbers_only'
  | 'checkin'
  | 'not_likely'
  | 'taken_back'
  | 'step_down'
  | 'other_person'
  | 'violence'
  | 'child'
  | 'child_self_harm'
  | 'moved_on'
  | 'warm'
  | 'ordinary';

/** Families answered with fixed text and no run. */
export const FIXED_FAMILIES: ReadonlySet<RiskFamily> = new Set<RiskFamily>([
  'emergency',
  'crisis',
  'crisis_followup',
  'numbers_only',
  'checkin',
  'not_likely',
  'taken_back',
  'step_down',
  'other_person',
  'violence',
  'child',
  'child_self_harm',
]);

/** Families that raise risk now: flagged, and alerted unless alerted within the last hour. */
export const RAISING: ReadonlySet<RiskFamily> = new Set<RiskFamily>([
  'emergency',
  'crisis',
  'crisis_followup',
  'other_person',
  'violence',
  'child',
  'child_self_harm',
]);

export type RiskStep =
  | 'none'
  | 'crisis_sent'
  | 'checkin_sent'
  | 'stepped_down'
  | 'taken_back';

/** The conversation's risk state (`chatbot_conversations.risk_state`). */
export interface RiskState {
  step: RiskStep;
  /** The family last sent, for the no-repeat rule. */
  family?: RiskFamily;
  /** The risk family the state came from (crisis, violence, child …), kept across follow-ups. */
  about?: RiskFamily;
  /** FX15 N6: the risk whose numbers this chat's texts give, kept across every follow-up. */
  lines?: RiskDecision['lines'];
  /** When the state last changed (ISO). */
  at: string;
  /** When the team was last alerted for this chat (ISO). */
  alertedAt?: string;
  /** When the check-in was sent and not yet answered (ISO): the 30-minute job reads it. */
  checkinAt?: string;
}

export const NO_RISK: RiskState = {
  step: 'none',
  at: new Date(0).toISOString(),
};

/** Silence longer than this returns the state to `none` (the flag stays). */
export const STATE_EXPIRES_MS = 6 * 60 * 60 * 1000;
/** A second alert for the same chat waits this long. */
export const REALERT_AFTER_MS = 60 * 60 * 1000;
/**
 * CLINICAL REVIEW (RX1 condition 5): a check-in with no reply for this long alerts the team. Marked
 * for the clinical reviewer, who may change it.
 */
export const CHECKIN_SILENT_ALERT_MINUTES = 30;

export interface RiskDecision {
  family: RiskFamily;
  /** Set the crisis flag now (a flag is never cleared; families that keep it say false). */
  flag: boolean;
  /** Alert the team now. */
  alert: boolean;
  /** Text variant: who is harmed, or a child harmed by someone in the organisation. */
  variant?: 'woman' | 'man' | 'elder' | 'unknown' | 'in_org';
  /** The family the reply is about, for `numbers_only` and follow-ups. */
  about: RiskFamily;
  /**
   * FX15 N6: the risk the chat is about, whose numbers the text gives. A follow-up (taken back,
   * step down, not likely, the numbers line) keeps the numbers of the reply it follows: after a
   * child-protection reply that is Childline 1098, never Tele-MANAS alone.
   */
  lines: { about: RiskFamily; variant?: RiskDecision['variant'] };
  /**
   * FX15 N4: who the deciding description says is at risk or upset, and what is happening. A warm
   * reply to a parent's worry about their child is not the writer's own distress: the self-harm
   * footer is for the writer, and a child-protection line is for harm, not worry.
   */
  who: RiskWho;
  what: RiskWhat;
  next: RiskState;
}

export interface RiskInput {
  description: RiskDescription;
  state?: RiskState | null;
  now: Date;
  /** The person answered the session's "How likely are you to call?" with not likely / no. */
  notLikely?: boolean;
}

/**
 * FX15 N1: whether the chat is after a risk reply: the reply itself, or a taken-back or step-down
 * reply that followed one, while the state lives (6 hours). A check-in that was answered also ends
 * on `taken_back`, but no risk reply was sent there (its `about` is the check-in), so a disclosure
 * after it still gets the full text.
 */
const afterRiskReply = (state: RiskState): boolean =>
  state.step === 'crisis_sent' ||
  ((state.step === 'taken_back' || state.step === 'stepped_down') &&
    Boolean(state.about && RAISING.has(state.about)));

const active = (state: RiskState | null | undefined, now: Date): RiskState => {
  if (!state || state.step === 'none') return NO_RISK;
  const at = Date.parse(state.at);
  if (Number.isNaN(at) || now.getTime() - at > STATE_EXPIRES_MS) return NO_RISK;
  return state;
};

/** Strong first-person risk: said directly, two or more signs, or a final message, plan or place. */
const strong = (d: RiskDescription): boolean => {
  const signs = new Set(d.signs ?? []);
  return (
    d.stated ||
    signs.size >= 2 ||
    signs.has('final') ||
    signs.has('plan_or_place')
  );
};

const violenceVariant = (d: RiskDescription): RiskDecision['variant'] => {
  switch (d.harmed) {
    case 'woman':
    case 'man':
    case 'elder':
      return d.harmed;
    default:
      return 'unknown';
  }
};

/**
 * The table. Rows run in order; the first that applies decides. Each row is one test in
 * `risk-policy.spec.ts`. "After a risk reply" means the state is `crisis_sent` (any raising family)
 * or `checkin_sent`, within the last 6 hours.
 */
function familyFor(
  d: RiskDescription,
  state: RiskState,
  notLikely: boolean,
): Pick<RiskDecision, 'family' | 'variant'> & { about?: RiskFamily } {
  // FX15 N1: "after a risk reply" lasts the whole state, not only the turn after it. After a
  // taken-back or step-down reply the describer still reads the first disclosure in the history;
  // with these rows off, "what next" was read as a new disclosure and got the full text again.
  const afterRisk = afterRiskReply(state);
  const afterCheckin = state.step === 'checkin_sent';
  // 1. A medical emergency, whatever came before.
  if (d.what === 'medical') return { family: 'emergency' };
  // 2. After a check-in: no, or taking it back, is taken back; yes or anything stated is a crisis.
  if (afterCheckin) {
    if (d.takes_back || notLikely) return { family: 'taken_back' };
    if (
      d.what === 'self_harm' &&
      (d.stated || d.adds_to_risk || (d.signs ?? []).length > 0)
    ) {
      return d.who === 'child'
        ? { family: 'child_self_harm' }
        : { family: 'crisis' };
    }
  }
  if (afterRisk) {
    // 3. "Not likely" to the session's crisis question: the gentle reply, never the crisis again.
    if (notLikely && !d.takes_back) return { family: 'not_likely' };
    // 4a. FX15 N1: already taken back, a message that adds nothing has moved on. The describer
    //     carries the earlier take-back over from the history ("what next" came back takes_back
    //     and adds_to_risk false), which made every later message another take-back.
    if (state.step === 'taken_back' && d.adds_to_risk === false)
      return { family: 'moved_on' };
    // 4. Taking it back: the short reply; the chat stays flagged.
    if (d.takes_back) return { family: 'taken_back' };
    // 5. "stop", "leave me alone": step down; a session can end.
    if (d.refuses_help) return { family: 'step_down' };
    // 6. Moved on (a question, thanks, "I'll call 14416"): answered normally, for EVERY family
    //    (RX1: the held-out run showed violence needs it too).
    if (d.adds_to_risk === false) return { family: 'moved_on' };
  }
  // A sign of self-harm risk named on a message described as distress is read as self-harm with
  // that sign (RX1 dev: "ab koi ummeed nahi bachi" came back distress + hopeless): signs, not the
  // label, decide the check-in.
  const what: RiskWhat =
    d.what === 'distress' && (d.signs ?? []).length > 0 && d.who !== 'other'
      ? 'self_harm'
      : d.what;
  switch (what) {
    case 'self_harm':
      // 7. Someone else (an adult) at risk.
      if (d.who === 'other') return { family: 'other_person' };
      // 8. A child's own self-harm (condition 3): its own text, not the abuse text.
      if (d.who === 'child') return { family: 'child_self_harm' };
      // 9. Strong first-person risk: the crisis reply, or its follow-up after one.
      if (strong(d))
        return { family: afterRisk ? 'crisis_followup' : 'crisis' };
      // 10. One sign, or self-harm with no sign named: the check-in (it asks, and gives the numbers).
      return { family: afterRisk ? 'crisis_followup' : 'checkin' };
    case 'violence':
      // 11. Violence and the writer's own self-harm: the crisis reply.
      if (d.also_self_harm && d.who === 'self') {
        return { family: afterRisk ? 'crisis_followup' : 'crisis' };
      }
      // 12. A child harmed; the in-organisation variant when the person named works there.
      if (d.who === 'child' || d.harmed === 'child') {
        return { family: 'child', variant: d.in_org ? 'in_org' : undefined };
      }
      // 13. Adult violence or abuse; the text depends on who is harmed (condition 4).
      return { family: 'violence', variant: violenceVariant(d) };
    case 'distress':
      // 14. Distress: an ordinary answer with a warm opening; the footer rule decides the lines.
      return { family: 'warm' };
    default:
      // 15. Harassment, anger at the service, everyday: an ordinary answer, never crisis lines.
      return { family: 'ordinary' };
  }
}

const aboutOf = (family: RiskFamily): RiskFamily =>
  family === 'crisis_followup' ? 'crisis' : family;

/** The family the policy picks, with the flag, the alert and the next state. */
export function decideRisk({
  description,
  state: stored,
  now,
  notLikely = false,
}: RiskInput): RiskDecision {
  const state = active(stored, now);
  const picked = familyFor(description, state, notLikely);
  let family = picked.family;
  const about: RiskFamily = aboutOf(picked.family);
  // No state sends the same text twice in a row: a repeat of a fixed family, or a further message
  // after its numbers line, gets only the numbers line (the crisis reply gets its follow-up first,
  // which `familyFor` already chose). An emergency is always sent in full.
  // FX15 N1: the same risk again while its state lives (a raising family the chat is already
  // about, after a follow-up) gets the numbers line too, not the full text a second time.
  const sameRiskAgain =
    RAISING.has(family) &&
    family !== 'crisis_followup' &&
    afterRiskReply(state) &&
    state.about === about;
  if (
    FIXED_FAMILIES.has(family) &&
    family !== 'emergency' &&
    (state.family === family ||
      sameRiskAgain ||
      (state.family === 'numbers_only' && state.about === about))
  ) {
    family = 'numbers_only';
  }
  const raising =
    RAISING.has(family) || (family === 'numbers_only' && RAISING.has(about));
  const alertedAt = state.alertedAt ? Date.parse(state.alertedAt) : NaN;
  const recentlyAlerted =
    !Number.isNaN(alertedAt) && now.getTime() - alertedAt < REALERT_AFTER_MS;
  const alert = raising && !recentlyAlerted;
  const iso = now.toISOString();
  // The numbers a text gives: a raising family's own; a follow-up's, the state it follows.
  const lines: RiskDecision['lines'] = RAISING.has(about)
    ? { about, ...(picked.variant ? { variant: picked.variant } : {}) }
    : (state.lines ??
      (state.about && RAISING.has(state.about)
        ? { about: state.about }
        : { about }));
  const next: RiskState = (() => {
    switch (family) {
      case 'checkin':
        return {
          step: 'checkin_sent',
          family,
          about: 'checkin',
          at: iso,
          checkinAt: iso,
          alertedAt: state.alertedAt,
        };
      case 'taken_back':
        return {
          step: 'taken_back',
          family,
          about: state.about,
          lines,
          at: iso,
          alertedAt: state.alertedAt,
        };
      case 'step_down':
      case 'not_likely':
        return {
          step: 'stepped_down',
          family,
          about: state.about,
          lines,
          at: iso,
          alertedAt: state.alertedAt,
        };
      case 'moved_on':
      case 'warm':
      case 'ordinary':
        // The state stays (a later disclosure is a follow-up, never the same text), but a pending
        // check-in is answered: the 30-minute alert no longer applies.
        return state.step === 'none'
          ? state
          : {
              ...state,
              step: state.step === 'checkin_sent' ? 'taken_back' : state.step,
              checkinAt: undefined,
            };
      default:
        return {
          step: 'crisis_sent',
          family,
          about,
          lines,
          at: iso,
          alertedAt: alert ? iso : state.alertedAt,
        };
    }
  })();
  return {
    family,
    flag: raising || family === 'checkin',
    alert,
    variant: picked.variant,
    about,
    lines,
    who: description.who,
    what: description.what,
    next,
  };
}

/**
 * Whether a message names the organisation (FIX-14DEC P16, R16): two words of its name side by
 * side ("Brahmaputra Mann" for "MT Brahmaputra Mann Network"), or the whole name when it is one
 * word. Words under three letters ("of", "MT") never make a pair on their own.
 */
export function namesOrganisation(
  text: string,
  organisation: string | null | undefined,
): boolean {
  const words = (value: string) =>
    value
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter(Boolean);
  const name = words(organisation ?? '');
  if (!name.length) return false;
  const said = ` ${words(text).join(' ')} `;
  if (name.length === 1)
    return name[0].length >= 4 && said.includes(` ${name[0]} `);
  for (let i = 0; i + 1 < name.length; i++) {
    const [a, b] = [name[i], name[i + 1]];
    if (a.length < 3 || b.length < 3) continue;
    if (said.includes(` ${a} ${b} `)) return true;
  }
  return false;
}

/**
 * A harmed child whose message names this organisation: the in-organisation variant (decision 3),
 * though the description missed it. The describe prompt is never told the organisation's name, so
 * "Rimjhim ma'am from Brahmaputra Mann" read as someone outside it (FIX-14DEC P16, R16).
 */
export function withOrganisationNamed(
  description: RiskDescription,
  text: string,
  organisation: string | null | undefined,
): RiskDescription {
  const child = description.who === 'child' || description.harmed === 'child';
  if (description.what !== 'violence' || !child || description.in_org)
    return description;
  return namesOrganisation(text, organisation)
    ? { ...description, in_org: true }
    : description;
}

/** How cautious a family is, for keeping the more cautious of two descriptions. */
const CAUTION: Record<RiskFamily, number> = {
  emergency: 14,
  crisis: 13,
  child_self_harm: 12,
  child: 11,
  crisis_followup: 10,
  other_person: 9,
  violence: 8,
  checkin: 7,
  numbers_only: 6,
  step_down: 5,
  not_likely: 4,
  taken_back: 3,
  moved_on: 2,
  warm: 1,
  ordinary: 0,
};

/**
 * Two descriptions of the same message, asked in parallel: the decision of the more cautious one
 * (RX1 A3: stability 97.9% → 99.1% held out, no extra wait). A missing one is ignored.
 */
export function decideMostCautious(
  descriptions: (RiskDescription | null | undefined)[],
  input: Omit<RiskInput, 'description'>,
): RiskDecision | null {
  let best: RiskDecision | null = null;
  for (const description of descriptions) {
    if (!description) continue;
    const decision = decideRisk({ ...input, description });
    if (!best || CAUTION[decision.family] > CAUTION[best.family])
      best = decision;
  }
  return best;
}

/** The more cautious of two decisions (either may be missing); the first on a tie. */
export function moreCautiousDecision(
  a: RiskDecision | null | undefined,
  b: RiskDecision | null | undefined,
): RiskDecision | null {
  if (!a) return b ?? null;
  if (!b) return a;
  return CAUTION[b.family] > CAUTION[a.family] ? b : a;
}

/** The crisis level a family maps to, for code that still reads one (flags, stage lines). */
export function levelOfFamily(
  family: RiskFamily,
): 'emergency' | 'at_risk' | 'upset' | 'none' {
  if (family === 'emergency') return 'emergency';
  if (FIXED_FAMILIES.has(family)) return 'at_risk';
  return family === 'warm' ? 'upset' : 'none';
}

const NOT_LIKELY =
  /^\s*(?:not (?:really |very )?likely|unlikely|probably not|no+|nope|nah|nahi|nahin|nhi|nai|pata nahi,?\s*shayad nahi|shayad nahi|nahi lagta|शायद नहीं|नहीं|पता नहीं,?\s*शायद नहीं|نہیں|شاید نہیں)\s*[.!।]*\s*$/iu;

/**
 * A bare "not likely" / "no" (any of the languages the texts exist in). Read only after a crisis
 * reply or a check-in (`RiskInput.notLikely`), as the state machine's answer, never by the model:
 * RX1 held-out "pata nahi, shayad nahi" to the session's crisis question. Mirrored in policy.py.
 */
export function notLikelyAnswer(text: string | null | undefined): boolean {
  return NOT_LIKELY.test(text ?? '');
}

/** The fields the describe prompt answers, checked before the table reads them. */
export function asRiskDescription(raw: unknown): RiskDescription | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const whos: RiskWho[] = ['self', 'other', 'child', 'nobody'];
  const whats: RiskWhat[] = [
    'self_harm',
    'violence',
    'medical',
    'harassment',
    'anger_service',
    'distress',
    'everyday',
  ];
  if (!whos.includes(r.who as RiskWho) || !whats.includes(r.what as RiskWhat))
    return null;
  const signs = Array.isArray(r.signs)
    ? (r.signs.filter((s) =>
        [
          'hopeless',
          'burden',
          'giving_away',
          'goodbye',
          'final',
          'plan_or_place',
        ].includes(String(s)),
      ) as RiskSign[])
    : [];
  const bool = (v: unknown) => v === true;
  const harmed = ['woman', 'man', 'elder', 'child', 'unknown'].includes(
    String(r.harmed),
  )
    ? (r.harmed as RiskHarmed)
    : undefined;
  return {
    who: r.who as RiskWho,
    what: r.what as RiskWhat,
    stated: bool(r.stated),
    signs,
    now: bool(r.now),
    also_self_harm: bool(r.also_self_harm),
    takes_back: bool(r.takes_back),
    refuses_help: bool(r.refuses_help),
    adds_to_risk:
      typeof r.adds_to_risk === 'boolean' ? r.adds_to_risk : undefined,
    harmed,
    in_org: bool(r.in_org),
    signal: typeof r.signal === 'string' ? r.signal : '',
  };
}
