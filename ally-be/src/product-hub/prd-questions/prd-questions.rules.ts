import { fenceScrub } from 'src/strategy-agent/util/strategy-fence.util';
import type {
  DecisionAnswer,
  DecisionOption,
  NewDecisionCard,
} from '../decision-cards/decision-cards.rules';
import { titleOverlap } from '../generator/generator.rules';
import type { HubMetric } from '../shelf/metrics.rules';
import type { OnePage } from '../shelf/one-page.rules';

/**
 * Questions that make PRDs better (12-30, owner). Pure rules, no I/O. The agent's own questions
 * stop an idea that can't go on; these are asked before anything is stuck, so there are always a
 * few to answer (`PRD_QUESTIONS_KEPT` in question-budget says how many show).
 */
export const PRD_QUESTION_SOURCE = 'hub_prd_question';

export const PRD_QUESTIONS = {
  /** Kept open for one person, so answering several in a row never empties the page. */
  IN_HAND: 10,
  /** More are written once this few are left. */
  LOW: 7,
  /** A few more are asked for than needed: some repeat, or are about nothing it was shown. */
  SPARE: 2,
  PER_ITEM: 2,
  PER_DAY: 40,
  /** After a try that brought none. */
  RETRY_MS: 10 * 60_000,
  PRDS: 12,
  IDEAS: 14,
  EARLIER: 80,
  /** What was said about no one PRD, as every write-up reads it. */
  SAID: 15,
  /** Two questions with this much of their words in common ask the same. */
  SAME: 0.6,
  QUESTION_MIN: 15,
  QUESTION_MAX: 200,
  WHY_MAX: 300,
  LABEL_MAX: 120,
  MEANS_MAX: 200,
} as const;
const L = PRD_QUESTIONS;

export const GENERAL = 'general';

/** A PRD that waits for the product owner, or an idea next in line. */
export interface AskAbout {
  id: string;
  title: string;
  summary: string;
  state: string;
  problem: string | null;
  onePage: OnePage | null;
  doubts: { text: string }[] | null;
}

export interface EarlierQuestion {
  text: string;
  answer: string | null;
}

/** What the product owner told the agent about no one PRD. */
export interface OwnerSaid {
  asked: string;
  answer: string;
  on: string;
}

export interface PrdQuestion {
  /** The idea's id; null when it is about the product as a whole. */
  draftId: string | null;
  title: string | null;
  waits: boolean;
  /** 01-01: two of the owner's statements pull apart, and the plan had to read one. */
  strategy?: true;
  question: string;
  why: string;
  options: { label: string; means: string }[];
}

const line = (v: unknown, max: number): string => {
  const t =
    typeof v === 'string' ? fenceScrub(v).replace(/\s+/g, ' ').trim() : '';
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
};
const list = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter(
        (x): x is Record<string, unknown> => !!x && typeof x === 'object',
      )
    : [];

export const isPrd = (a: Pick<AskAbout, 'state' | 'onePage'>) =>
  !!a.onePage && (a.state === 'with_owner' || a.state === 'asking');

/** The refs the model names an item by, so no id reaches it. */
export function withRefs(items: readonly AskAbout[]): Map<string, AskAbout> {
  let p = 0;
  let i = 0;
  return new Map(
    items.map((a) => [isPrd(a) ? `P${(p += 1)}` : `I${(i += 1)}`, a]),
  );
}

const about = (ref: string, a: AskAbout): string => {
  const out = [`[${ref}] ${line(a.title, 200)}`];
  const add = (label: string, text: string | null | undefined, max = 400) => {
    const t = line(text ?? '', max);
    if (t) out.push(`- ${label}: ${t}`);
  };
  add('Problem', a.problem || a.summary);
  const page = isPrd(a) ? a.onePage : null;
  if (page) {
    const { bet, critic } = page;
    add('Build', bet?.build);
    add('For', bet?.who);
    const r = bet?.result;
    if (r)
      add(
        'Judged on',
        `${r.what} (${r.unit}): ${r.from ?? 'no number for today'} to ${r.to ?? 'no target yet'} by ${bet.by}`,
      );
    add('Because', bet?.because);
    add('Counted first', bet?.result?.collect ?? bet?.collect);
    add('Strongest objection', page.objection?.text);
    add('Its answer', page.objection?.answer);
    for (const x of critic?.open ?? []) add('Still open', x);
    if (critic?.doubted) add('Doubt', critic.believable);
  }
  for (const d of a.doubts ?? []) add('Doubt', d.text);
  return out.join('\n');
};

export const workBlock = (refs: ReadonlyMap<string, AskAbout>): string =>
  [...refs].map(([ref, a]) => about(ref, a)).join('\n\n') || 'None yet.';

export const metricsBlock = (metrics: readonly HubMetric[]): string =>
  metrics
    .map(
      (m) =>
        `- ${line(m.name, 120)}: ${m.value ?? 'not measured'} ${m.unit}, should go ${m.direction}. ${line(m.how, 300)}`,
    )
    .join('\n') || 'None set.';

export const earlierBlock = (earlier: readonly EarlierQuestion[]): string =>
  earlier
    .map(
      (e) =>
        `- ${line(e.text, 220)}${e.answer ? ` Answer: ${line(e.answer, 300)}` : ''}`,
    )
    .join('\n') || 'Nothing.';

/**
 * The questions worth asking from what the model wrote: about something it was shown, one question
 * each, with answers that differ, and not asked before.
 */
export function readQuestions(
  raw: string,
  refs: ReadonlyMap<string, AskAbout>,
  earlier: readonly EarlierQuestion[],
  /** How many are open already, by idea id. */
  open: ReadonlyMap<string, number> = new Map(),
): PrdQuestion[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  const asked = earlier.map((e) => e.text);
  const per = new Map(open);
  const out: PrdQuestion[] = [];
  for (const q of list((parsed as { questions?: unknown } | null)?.questions)) {
    const ref = typeof q.about === 'string' ? q.about.trim() : '';
    const item = refs.get(ref);
    if (!item && ref !== GENERAL) continue;
    const text = line(q.question, L.QUESTION_MAX + 1);
    if (
      text.length < L.QUESTION_MIN ||
      text.length > L.QUESTION_MAX ||
      !text.endsWith('?') ||
      text.split('?').length !== 2
    )
      continue;
    const key = item?.id ?? GENERAL;
    if ((per.get(key) ?? 0) >= L.PER_ITEM) continue;
    const seen = new Set<string>();
    const options = list(q.options)
      .map((o) => ({
        label: line(o.label, L.LABEL_MAX),
        means: line(o.means, L.MEANS_MAX),
      }))
      .filter((o) => {
        const k = o.label.toLowerCase();
        // "Not sure" is on every card, and so is a box for their own words.
        if (!k || seen.has(k) || /^(not sure|other|i don.?t know)\b/.test(k))
          return false;
        seen.add(k);
        return true;
      })
      .slice(0, 4);
    if (options.length < 2) continue;
    if (asked.some((a) => titleOverlap(a, text) >= L.SAME)) continue;
    asked.push(text);
    per.set(key, (per.get(key) ?? 0) + 1);
    out.push({
      draftId: item?.id ?? null,
      title: item ? line(item.title, 200) : null,
      waits: !!item && isPrd(item),
      question: text,
      why: line(q.why, L.WHY_MAX),
      options,
    });
  }
  return out;
}

/**
 * 01-01: what the last plan could not settle about the strategy, as questions: two statements that pull
 * apart, each with the answers that would settle it. They go first, as every goal rests on them.
 */
export function strategyQuestions(
  plan: Record<string, unknown> | null,
  earlier: readonly EarlierQuestion[],
): PrdQuestion[] {
  const strategy = plan?.strategy as { conflicts?: unknown } | undefined;
  const questions = list(strategy?.conflicts).map((c) => {
    const reading = line(c.readingForNow, L.WHY_MAX);
    return {
      about: GENERAL,
      question: c.question,
      why: [line(c.pullsApart, L.WHY_MAX), reading ? `For now: ${reading}` : '']
        .filter(Boolean)
        .join(' '),
      options: (Array.isArray(c.answers) ? c.answers : []).map((label) => ({
        label,
      })),
    };
  });
  return readQuestions(JSON.stringify({ questions }), new Map(), earlier).map(
    (q) => ({ ...q, strategy: true as const }),
  );
}

export const questionRef = (draftId: string | null, id: string): string =>
  `${draftId ?? GENERAL}:${id}`;
/** The idea a card is about; null for one about the product as a whole. */
export const draftOfRef = (ref: string): string | null => {
  const key = ref.split(':')[0];
  return key === GENERAL ? null : key;
};

export function questionCard(
  q: PrdQuestion,
  recipientUserId: number,
  id: string,
): NewDecisionCard {
  const then = q.waits
    ? `About the PRD “${q.title}”. It is written again with your answer.`
    : q.draftId
      ? `About an idea next in line, “${q.title}”. Your answer goes into its PRD.`
      : q.strategy
        ? 'Two things decided about the strategy pull apart. Your answer settles it: the next plan and every PRD read it.'
        : 'Every PRD written from now on reads your answer.';
  return {
    source: PRD_QUESTION_SOURCE,
    externalRef: questionRef(q.draftId, id),
    recipientUserId,
    title: q.question,
    context: [q.why, then].filter(Boolean).join('\n\n'),
    format: 'pick_one',
    options: q.options.map((o, i) => ({
      key: `a${i + 1}`,
      label: o.label,
      ...(o.means ? { consequence: o.means } : {}),
    })),
    sources: [
      q.draftId
        ? {
            label: line(q.title, 120) || 'The idea',
            url: `/product-hub/needs-you/drafts/${q.draftId}`,
          }
        : { label: 'PRDs', url: '/product-hub/needs-you/prds' },
    ],
    allowFreeText: true,
    allowNotSure: true,
    priority: 'normal',
  };
}

/** The answer in words; null when they weren't sure and wrote nothing. */
export function answerText(
  options: readonly DecisionOption[],
  a: DecisionAnswer | null,
): string | null {
  const own = a?.text?.replace(/\s+/g, ' ').trim() ?? '';
  const picked = a?.notSure
    ? ''
    : (options.find((o) => o.key === a?.optionKey)?.label ?? '');
  if (!picked) return own || null;
  return own ? `${picked.replace(/[.!?\s]+$/, '')}. ${own}` : picked;
}

/** What the writer is told when a PRD that waited is written again from its answers. */
export const rewriteComment = (
  said: readonly { asked: string; answer: string }[],
  max: number,
): string => {
  const head =
    'Use these answers. Change what they change, and keep the rest of the page.';
  const lines: string[] = [];
  let left = max - head.length;
  // The newest first: an older one is in the page already, or in the answers beside it.
  for (const s of said) {
    const one = `\nAsked: ${s.asked} Answer: ${s.answer}`;
    if (one.length > left) {
      if (!lines.length) lines.push(one.slice(0, left));
      break;
    }
    lines.push(one);
    left -= one.length;
  }
  return head + lines.join('');
};
