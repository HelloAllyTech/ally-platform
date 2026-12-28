/**
 * When the interview searches the web (owner, 12-23), as pure rules. Every deep pass used to search,
 * needed or not: it took 12 to 50 seconds and up to half a run's budget. Now research reads Ally's
 * own sources first and must name the outside fact it lacks; code decides here which are searched:
 * - no named fact, no search;
 * - the fact is about something outside Ally: a rule or standard, another product, a price, an
 *   outside tool. Never whether people using Ally need something: a web page can't show that;
 * - at most WEB_FACTS_PER_RUN a run;
 * - a person asking for a search is reason enough.
 */
export const WEB_FACTS_PER_RUN = 2;

/** What an outside fact may be about. */
export const WEB_FACT_ABOUT = [
  'rule_or_standard',
  'other_product',
  'price',
  'outside_tool',
] as const;

export interface WebFact {
  fact: string;
  criterionKey: string;
  about: (typeof WEB_FACT_ABOUT)[number] | 'asked';
}

/** Ally itself, or the people who use it. */
const ABOUT_ALLY =
  /\b(?:hello)?ally(?:'s|’s)?\b|\bour (?:own )?(?:users?|learners?|trainees?|counsell?ors?|customers?|partners?|organi[sz]ations?|team|app|product|platform|data|roles?)\b/i;

/** Asking the Hub for a web search. "Learners search online" says what they do; it asks nothing. */
const ASKS_FOR_SEARCH =
  /(?:^|\b(?:please|kindly|can you|could you|you (?:can|could|should|must)|let'?s|i want you to|i'?d like you to)\s+)(?:also |just |quickly )?(?:(?:do|run) an? (?:quick )?(?:web|internet|online) search\b|(?:search|check|look|browse|google)\b[^.?!\n]{0,40}\b(?:web|internet|online)\b|google \w)/i;
const REFUSES_SEARCH =
  /\b(?:don'?t|do not|no need to|without|never|not to)\b[^.?!\n]{0,25}\b(?:search|check|look|browse|google|web|internet|online)\b/i;

const FACT_CHARS = 140;

/** One plain line: what "Searched the web for …" ends with. */
const plain = (v: unknown): string =>
  (typeof v === 'string' ? v : '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[\r\n<>`*_#[\]{}|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^(?:the web for|search(?:ed)? (?:the web )?for)\s+/i, '')
    .replace(/[\s.?!]+$/, '')
    .trim()
    .slice(0, FACT_CHARS)
    .trim();

/** The sentence in which a person asked for a web search, if they did. */
export function askedForSearch(words: string[]): string | null {
  for (const w of words)
    for (const s of w.split(/(?<=[.?!])\s+|\n+/))
      if (ASKS_FOR_SEARCH.test(s.trim()) && !REFUSES_SEARCH.test(s)) {
        const what = plain(
          s
            .replace(/^.*?\b(?:web|internet|online)\b/i, '')
            .replace(/^.*?\bgoogle\b/i, '')
            .replace(
              /^\s*(?:for|to (?:find|see)|about|and (?:find|see))\s+/i,
              '',
            ),
        );
        return what.length >= 4 ? what : plain(s);
      }
  return null;
}

/** The facts worth a search. `words`: what people wrote since the last search. */
export function webFacts(input: {
  named: unknown;
  words: string[];
  criterionKeys: string[];
}): WebFact[] {
  const fallback = input.criterionKeys[0] ?? '';
  const out: WebFact[] = [];
  const add = (f: WebFact) => {
    if (out.length >= WEB_FACTS_PER_RUN) return;
    if (out.some((o) => o.fact.toLowerCase() === f.fact.toLowerCase())) return;
    out.push(f);
  };
  const asked = askedForSearch(input.words);
  if (asked) add({ fact: asked, criterionKey: fallback, about: 'asked' });
  for (const raw of Array.isArray(input.named) ? input.named : []) {
    const o = (raw ?? {}) as Record<string, unknown>;
    const fact = plain(o.fact);
    const about = WEB_FACT_ABOUT.find((a) => a === o.about);
    if (!about || fact.length < 8 || ABOUT_ALLY.test(fact)) continue;
    const key = String(o.criterionKey ?? '').replace(/^\[(.*)\]$/, '$1');
    add({
      fact,
      about,
      criterionKey: input.criterionKeys.includes(key) ? key : fallback,
    });
  }
  return out;
}

/** "prices of similar apps and rules on call recording". */
export const factsLine = (facts: unknown): string =>
  (Array.isArray(facts) ? facts : [])
    .map((f) => plain((f as Record<string, unknown>)?.fact))
    .filter(Boolean)
    .join(' and ');
