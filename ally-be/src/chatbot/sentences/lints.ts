import { conditionProblem } from '../tables/condition';
import { THENS, checkById, thenById, whenById } from './registry';
import type { Lint, Part, Sentence, SentenceDef } from './sentence.types';
import { ruleText } from './words';

/**
 * TE1: the checks a rule passes before it's saved: on the owner's screen, from the copilot and on
 * import. Owner words are TEXTS-TE1 §5 "Save checks", approved at Stop 5. Pure.
 */

export interface LintContext {
  /** The bot's (or procedure's) privacy: anonymous refuses anything that says who answered. */
  privacy: 'anonymous' | 'per_person';
  /** The bot's other rules, to find disagreements. */
  others: readonly Sentence[];
  /** Columns that exist, by list, for blanks and `only_if`. */
  columns?: ReadonlyMap<string, ReadonlySet<string>>;
}

const CRISIS_WORDS =
  /crisis|at_risk|at-risk|risk|suicid|self[_ -]?harm|emergency/i;

const PROTECTIVE = THENS.filter((t) => t.protective).map((t) => t.id);

const refuse = (code: Lint['code'], message: string): Lint => ({
  code,
  level: 'refuse',
  message,
});

/** Anything that names the at-risk decision, in any part. */
function namesCrisis(def: SentenceDef): boolean {
  const ids = [def.when, ...(def.then ?? []), ...(def.check ? [def.check] : [])]
    .map((p) => p.id)
    .join(' ');
  return (
    CRISIS_WORDS.test(ids) ||
    CRISIS_WORDS.test(JSON.stringify(def.only_if ?? {})) ||
    CRISIS_WORDS.test(JSON.stringify(def.when.settings ?? {}))
  );
}

function missing(part: Part, needs: string[]): string | null {
  for (const n of needs) {
    const v = part.settings?.[n];
    if (v === undefined || v === null || v === '') return n;
  }
  return null;
}

/** The person's identity in a tell_staff: anything but an explicit `with_identity: false`. */
const tellsWho = (part: Part) => part.settings?.with_identity !== false;

export function lintSentence(def: SentenceDef, ctx: LintContext): Lint[] {
  const out: Lint[] = [];

  if (namesCrisis(def)) {
    return [
      refuse(
        'crisis_protected',
        'Ally always handles someone at risk. No rule can change that.',
      ),
    ];
  }

  const when = whenById(def.when?.id);
  if (!when)
    return [
      refuse(
        'unknown',
        'This rule can\'t be saved: Ally doesn\'t know that "when".',
      ),
    ];
  if (when.phase > 1)
    return [
      refuse('unknown', 'This kind of rule arrives with a later update.'),
    ];
  const m = missing(def.when, when.needs);
  if (m) out.push(refuse('missing', `Fill in [${m}] first.`));

  if (def.check) {
    const check = checkById(def.check.id);
    if (!check) out.push(refuse('unknown', "Ally doesn't know that check."));
    if (def.then?.length)
      out.push(
        refuse('unknown', 'A check stands on its own: it has no "then".'),
      );
    return out;
  }

  const thens = def.then ?? [];
  if (!thens.length) out.push(refuse('missing', 'Choose what it does.'));
  for (const part of thens) {
    const then = thenById(part.id);
    if (!then) {
      out.push(refuse('unknown', 'Ally doesn\'t know one of these "then"s.'));
      continue;
    }
    const gap = missing(part, then.needs);
    if (gap) out.push(refuse('missing', `Fill in [${gap}] first.`));
  }
  if (thens.filter((t) => thenById(t.id)?.replaces).length > 1) {
    out.push(
      refuse(
        'collision',
        'A rule can end the reply only one way: choose pause kindly, end politely or pass to your team.',
      ),
    );
  }

  // A.1: after "upset", only protective thens.
  const readsUpset =
    when.readsUpset || /upset/.test(JSON.stringify(def.only_if ?? {}));
  if (readsUpset && thens.some((t) => !PROTECTIVE.includes(t.id))) {
    out.push(
      refuse(
        'upset_protective_only',
        // COPY: needs approval (RX1 J4)
        "**Can't save this.** When someone seems upset, it can only pause kindly, give support contacts, stop offers or end politely.",
      ),
    );
  }

  // A.6: anonymous stays anonymous.
  if (ctx.privacy === 'anonymous') {
    const tells = thens.find((t) => t.id === 'then.tell_staff' && tellsWho(t));
    const saves = thens.find(
      (t) => t.id === 'then.set_cell' || t.id === 'then.hand_over',
    );
    if (tells || saves) {
      out.push(
        refuse(
          'anonymous_reveals',
          `**Can't save this.** Answers here aren't kept with names, so it can't ${
            tells
              ? 'tell someone who answered'
              : "save an answer on the person's details"
          }. It can give support contacts, pause, end politely, or offer a separate call back.`,
        ),
      );
    }
  }

  if (def.only_if && ctx.columns) {
    const all = new Set([...ctx.columns.values()].flatMap((s) => [...s]));
    const p = conditionProblem(def.only_if, all);
    if (p) out.push(refuse('missing', p));
  }

  out.push(...disagreements(def, ctx.others));
  return out;
}

const limitOf = (def: SentenceDef): number | null => {
  const t = def.then?.find((x) => x.id === 'then.limit_questions');
  return def.when.id === 'when.every_reply' && t ? Number(t.settings?.n) : null;
};

/** §5.5: a limit that makes a rule unreachable, and two rules doing opposite things at once. */
function disagreements(def: SentenceDef, others: readonly Sentence[]): Lint[] {
  const out: Lint[] = [];
  const live = others.filter((o) => o.on);
  const asked =
    def.when.id === 'when.questions_asked'
      ? Number(def.when.settings?.n)
      : null;
  for (const other of live) {
    const limit = limitOf(other.def);
    if (asked !== null && limit !== null && asked > limit) {
      out.push({
        code: 'conflict_limit',
        level: 'ask',
        message: `**Two rules disagree.** "${ruleText(other.def)}" stops it before ${asked} questions are asked, so this rule would never happen.`,
        fix: {
          label: `Change to ${limit}`,
          patch: {
            when: { ...def.when, settings: { ...def.when.settings, n: limit } },
          },
        },
      });
    }
    const theirAsked =
      other.def.when.id === 'when.questions_asked'
        ? Number(other.def.when.settings?.n)
        : null;
    const myLimit = limitOf(def);
    if (theirAsked !== null && myLimit !== null && theirAsked > myLimit) {
      out.push({
        code: 'conflict_limit',
        level: 'ask',
        message: `**Two rules disagree.** "${ruleText(def)}" stops it before ${theirAsked} questions are asked, so "${ruleText(other.def)}" would never happen.`,
      });
    }
    // Same moment, one ends the reply and the other offers or replaces it differently.
    if (
      other.def.when.id === def.when.id &&
      JSON.stringify(other.def.when.settings ?? {}) ===
        JSON.stringify(def.when.settings ?? {}) &&
      !other.def.only_if &&
      !def.only_if
    ) {
      const mine = (def.then ?? []).map((t) => t.id);
      const theirs = (other.def.then ?? []).map((t) => t.id);
      const ends = (ids: string[]) => ids.some((id) => thenById(id)?.replaces);
      const offers = (ids: string[]) =>
        ids.some((id) =>
          [
            'then.offer_callback',
            'then.offer_else',
            'then.say_hours_offer_callback',
          ].includes(id),
        );
      if (
        (ends(mine) && (offers(theirs) || ends(theirs))) ||
        (ends(theirs) && offers(mine))
      ) {
        if (
          def.wins_over !== other.key &&
          def.yields_to !== other.key &&
          other.def.wins_over !== 'new' &&
          !(mine.join() === theirs.join())
        ) {
          out.push({
            code: 'collision',
            level: 'ask',
            message: `**Two rules do opposite things at the same moment:** "${ruleText(def)}" and "${ruleText(other.def)}". Choose which one wins.`,
          });
        }
      }
    }
  }
  return out;
}

/** The note on a "one question at a time" card (TEXTS-TE1 §5 `rules.counter.*`). */
export function counterNote(
  enforced: readonly string[],
  asked: readonly string[],
): string {
  const join = (xs: readonly string[]) =>
    xs.length > 1
      ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`
      : xs[0];
  if (!asked.length) return 'Enforced in every language it speaks.';
  if (!enforced.length)
    return `Asked for, not yet checked: Ally can't yet count questions reliably in ${join(asked)}.`;
  return `Enforced in ${join(enforced)}. In ${join(asked)} it's asked for, not yet checked: Ally can't yet count questions reliably there.`;
}
