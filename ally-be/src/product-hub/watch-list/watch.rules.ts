import { sameLesson } from '../generator/agent-lessons.rules';

/** 12-30 (owner): the watch list, the outside organisations and places the agent keeps up with. Pure. */

export const WATCH_KINDS = [
  'competitor',
  'partner',
  'target',
  'place',
] as const;
export type WatchKind = (typeof WATCH_KINDS)[number];

export const WATCH = {
  NAME_MAX: 120,
  URL_MAX: 300,
  WHY_MAX: 300,
  QUESTION_MAX: 300,
  CHANGE_MAX: 300,
  DIVE_MAX: 4000,
  /** On the list at once. The agent stops adding before that, so people always have room. */
  ITEMS_MAX: 40,
  AGENT_ADDS_UNTIL: 25,
  AGENT_ADDS_AT_ONCE: 3,
  SUGGEST_DAYS: 30,
  CHECK_DAYS: 7,
  /** After a check that failed. */
  RETRY_DAYS: 1,
  /** A check that never came back is free again after this. */
  CLAIM_MINUTES: 30,
  CHECKS_PER_TICK: 2,
  FIRST_LOOK_DAYS: 90,
  /** Each check looks this far behind the last one: a search can miss what the next one finds. */
  OVERLAP_DAYS: 14,
  CHANGES_PER_CHECK: 5,
  /** Big changes the agent looks closer at by itself, across the whole list. */
  OWN_DIVES_PER_WEEK: 1,
  SOURCES_MAX: 8,
  CHANGES_SHOWN: 10,
  DIVES_SHOWN: 5,
  /** Below this, nothing is searched. */
  MIN_LEFT_USD: 0.5,
} as const;

/** What Ally does, for a search outside. Public words only: strategy and Hub text never go here. */
export const WATCH_TOPIC =
  'AI practice and training for counsellors, crisis lines and care workers, and tools for mental health non-profits';

/** The two places the owner named, there from the agent's first look. */
export const FIRST_PLACES = [
  {
    name: 'Y Combinator',
    kind: 'place' as const,
    url: 'https://www.ycombinator.com/companies',
    why: 'New companies working on the same problems.',
  },
  {
    name: 'Product Hunt',
    kind: 'place' as const,
    url: 'https://www.producthunt.com',
    why: 'New products working on the same problems.',
  },
];

export class WatchRuleError extends Error {}

export interface WatchInput {
  name?: string;
  kind?: string;
  url?: string | null;
  why?: string;
}
export interface NewWatchItem {
  name: string;
  kind: WatchKind;
  url: string | null;
  why: string;
}

const words = (v: unknown, max: number) =>
  (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, max);

/** A web address as it is kept, or null when it isn't one. "ally.org" is taken as https. */
export function cleanUrl(raw: unknown): string | null {
  const text = words(raw, 2000);
  if (!text) return null;
  try {
    const url = new URL(/^[a-z]+:/i.test(text) ? text : `https://${text}`);
    if (!/^https?:$/.test(url.protocol) || !url.hostname.includes('.'))
      return null;
    url.username = '';
    url.password = '';
    const out = url.toString();
    return out.length <= WATCH.URL_MAX ? out : null;
  } catch {
    return null;
  }
}

export function cleanWatchItem(input: WatchInput): NewWatchItem {
  const name = words(input.name, WATCH.NAME_MAX);
  if (!name) throw new WatchRuleError('Give it a name.');
  const kind = WATCH_KINDS.find((k) => k === input.kind);
  if (!kind) throw new WatchRuleError('Choose what it is.');
  const url = cleanUrl(input.url);
  if (words(input.url, 2000) && !url)
    throw new WatchRuleError("That web address doesn't look right.");
  return { name, kind, url, why: words(input.why, WATCH.WHY_MAX) };
}

/** The same organisation: "Acme, Inc." and "acme". */
export const nameKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\b(?:inc|ltd|llc|corp|limited|the)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** From which day a check looks. */
export const lookFrom = (checkedAt: Date | null, now: Date): string =>
  dayOf(
    new Date(
      (checkedAt?.getTime() ??
        now.getTime() -
          (WATCH.FIRST_LOOK_DAYS - WATCH.OVERLAP_DAYS) * 86_400_000) -
        WATCH.OVERLAP_DAYS * 86_400_000,
    ),
  );

const site = (i: { url: string | null }) => (i.url ? ` (${i.url})` : '');

export const changesQuestion = (
  i: { name: string; kind: WatchKind; url: string | null },
  from: string,
): string =>
  i.kind === 'place'
    ? `What new products and companies about ${WATCH_TOPIC} appeared on ${i.name}${site(i)} since ${from}? Give the date of each.`
    : `What has ${i.name}${site(i)} launched, changed, announced or published since ${from}: products and features, prices, partnerships, funding, results? Give the date of each.`;

export const diveQuestion = (
  i: { name: string; url: string | null },
  question: string,
): string => `About ${i.name}${site(i)}: ${question}`;

export const DEFAULT_DIVE =
  'What do they offer now, who uses it and what do those people say about it, what does it cost, and what can it not do?';

const BIG =
  ' What is it exactly, who is it for, and what do people say about it?';
/** What the agent looks into by itself after a big change. */
export const bigQuestion = (change: string): string =>
  change.slice(0, WATCH.QUESTION_MAX - BIG.length) + BIG;

export const suggestQuestion = (known: string[]): string =>
  `Which organisations offer, or would use, ${WATCH_TOPIC}? Name up to ten that are active today, each with what it does and its website.` +
  (known.length ? ` Leave out: ${known.join(', ')}.` : '');

const MONTHS = [
  'jan',
  'feb',
  'mar',
  'apr',
  'may',
  'jun',
  'jul',
  'aug',
  'sep',
  'oct',
  'nov',
  'dec',
];

/**
 * Whether a passage itself says this day. A model reading several passages can give one the date of
 * another, so a date nobody can point at is not kept.
 */
export function saysDay(passage: string, day: string): boolean {
  const [y, m, d] = day.split('-').map(Number);
  const text = passage.toLowerCase();
  if (text.includes(day)) return true;
  const month = new RegExp(`\\b${MONTHS[m - 1]}[a-z]*\\b`);
  if (!month.test(text)) return false;
  // The first of the month also stands for "in June".
  const named = new RegExp(`\\b0?${d}(?:st|nd|rd|th)?\\b`).test(text);
  if (!named && d !== 1) return false;
  const years: string[] = text.match(/\b20\d\d\b/g) ?? [];
  return !years.length || years.includes(String(y));
}

export interface WatchPassage {
  text: string;
  url: string;
  title: string;
}
export interface WatchChange {
  day: string;
  big: boolean;
  text: string;
  source: { url: string; title: string };
}

const list = (raw: unknown, key: string): Record<string, unknown>[] => {
  const v = (raw as Record<string, unknown> | null)?.[key];
  return Array.isArray(v)
    ? v.filter(
        (x): x is Record<string, unknown> => !!x && typeof x === 'object',
      )
    : [];
};

/** The changes a check found that hold up: sourced, dated by their source, in time and new. */
export function changesOf(
  raw: unknown,
  passages: WatchPassage[],
  o: { from: string; now: Date; known: string[] },
): WatchChange[] {
  const out: WatchChange[] = [];
  for (const c of list(raw, 'changes')) {
    if (out.length >= WATCH.CHANGES_PER_CHECK) break;
    const passage = passages[Number(c.passage) - 1];
    const day = words(c.day, 10);
    const text = words(c.what, WATCH.CHANGE_MAX);
    if (!passage || !text || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    const at = new Date(`${day}T00:00:00Z`);
    if (Number.isNaN(+at) || dayOf(at) !== day) continue;
    if (day < o.from || day > dayOf(o.now)) continue;
    if (!saysDay(passage.text, day)) continue;
    if (
      [...o.known, ...out.map((x) => x.text)].some((k) => sameLesson(k, text))
    )
      continue;
    out.push({
      day,
      big: c.big === true,
      text,
      source: { url: passage.url, title: passage.title },
    });
  }
  return out;
}

/** The organisations worth adding: named by a source, and never one that is or was on the list. */
export function suggestionsOf(
  raw: unknown,
  passages: WatchPassage[],
  known: string[],
  room: number,
): NewWatchItem[] {
  const seen = new Set(known.map(nameKey));
  const out: NewWatchItem[] = [];
  for (const o of list(raw, 'organisations')) {
    if (out.length >= Math.min(room, WATCH.AGENT_ADDS_AT_ONCE)) break;
    const passage = passages[Number(o.passage) - 1];
    const name = words(o.name, WATCH.NAME_MAX);
    const key = nameKey(name);
    if (!passage || !key || seen.has(key)) continue;
    if (!nameKey(passage.text).includes(key)) continue;
    const kind = WATCH_KINDS.find((k) => k === o.kind);
    if (!kind || kind === 'place') continue;
    seen.add(key);
    out.push({
      name,
      kind,
      url: cleanUrl(o.website),
      why: words(o.why, WATCH.WHY_MAX),
    });
  }
  return out;
}

/** A closer look's answer as it is kept: plain paragraphs. */
export const cleanDive = (text: string): string =>
  text
    .replace(/\*\*|__|^#+\s*/gm, '')
    .replace(/^[*•]\s+/gm, '- ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, WATCH.DIVE_MAX);
