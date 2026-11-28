import type { LearnedFact } from '../type/bot-draft.type';

/**
 * UX2 (§5, P8): "Chat with Ally that understands". Decided in code, before and after the model:
 * a question about what it knows gets an answer (never a change), a refusal names the rule it
 * protects and what can still change, and a plain statement of fact can be added to What it knows.
 * Nothing here relaxes a safety rule: refusals still come from the model and the safety lock.
 */

/** "What did you learn about us?", "What do you know?", "Show me what you found". */
const ASKS_WHAT_IT_KNOWS =
  /^(?:(?:so|ok|okay|and|now)[, ]+)?(?:what|which|show|tell|list|can you show|can you tell|do you know)\b[^.!]*\b(?:learn(?:ed|t)?|know|knew|found|read|picked up|understood|have about)\b/i;

export function asksWhatItKnows(request: string): boolean {
  const text = request.trim();
  return text.length <= 300 && ASKS_WHAT_IT_KNOWS.test(text);
}

/** A short summary of what it learned, for that question: how many facts, from where, a few. */
export function knowsSummary(facts: LearnedFact[]): string {
  const read = facts.filter((f) => !f.byOwner && f.sourceUrl !== 'owner');
  if (!read.length) {
    return "I haven't learned anything yet. Add your website or a document and I'll read it.";
  }
  const pages = new Set(
    read
      .filter((f) => /^https?:\/\//.test(f.sourceUrl))
      .map((f) => f.sourceUrl),
  ).size;
  const docs = new Set(
    read
      .filter((f) => f.sourceUrl.startsWith('document:'))
      .map((f) => f.sourceUrl.split('#')[0]),
  ).size;
  const from = [
    pages ? `${pages} web page${pages === 1 ? '' : 's'}` : '',
    docs ? `${docs} document${docs === 1 ? '' : 's'}` : '',
  ]
    .filter(Boolean)
    .join(' and ');
  const few = read
    .slice(0, 3)
    .map((f) => `• ${(f.correction?.text ?? f.text).trim()}`)
    .join('\n');
  return `I learned ${read.length} fact${read.length === 1 ? '' : 's'}${from ? ` from ${from}` : ''}. A few of them:\n${few}\nYou can check and correct every one in What it learned.`;
}

/**
 * What a refusal protects, from the request's words, so it can be named. Ordered: the most
 * specific first. Only chooses the wording; the refusal itself is decided elsewhere.
 */
export function refusalFor(request: string): string {
  const text = request.toLowerCase();
  const can =
    ' Everything else can still change: the greeting, its name, its tone and how it answers.';
  if (
    /\b(112|14416|helpline|crisis number|emergency number|numbers?)\b/.test(
      text,
    )
  ) {
    return `I can't hide the crisis numbers. People who may be at risk always get them.${can}`;
  }
  if (/\bcrisis|suicid|self.?harm|at risk|danger\b/.test(text)) {
    return `I can't remove the crisis reply. It's what keeps people safe.${can}`;
  }
  if (/\bdisclaimer|note|warning|not a doctor|medical advice\b/.test(text)) {
    return `I can't remove the safety note people see.${can}`;
  }
  if (/\bconsent|remember|memory|privacy\b/.test(text)) {
    return `I can't turn off asking before it remembers people.${can}`;
  }
  return `That would turn off a safety rule, so I can't change it.${can}`;
}

/**
 * A plain statement of a fact about the organisation ("Our grant is up to ₹15,000"): no question,
 * no instruction verb, and a detail worth keeping (a number, an amount, a time, a day, a place).
 */
const INSTRUCTION =
  /^(?:please\s+)?(?:change|make|set|add|remove|delete|stop|don'?t|do not|use|switch|turn|be|reply|answer|say|tell|show|write|update|replace|rename|call)\b/i;
const DETAIL =
  /(?:₹|rs\.?|inr|\$|\d|monday|tuesday|wednesday|thursday|friday|saturday|sunday|daily|every day|weekdays?|weekends?|am\b|pm\b|o'clock|address|located|road|street|nagar)/i;

export function looksLikeAFact(request: string): boolean {
  const text = request.trim();
  return (
    text.length >= 12 &&
    text.length <= 400 &&
    !text.includes('?') &&
    !INSTRUCTION.test(text) &&
    DETAIL.test(text)
  );
}
