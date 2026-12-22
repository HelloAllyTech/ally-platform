/**
 * Reading what the person said this turn: whether their words owe the agent
 * a record. Shared by Builder's readiness rubric and the validated runner, so
 * "ok, thanks" means the same thing to both.
 */

/**
 * Messages that answer nothing and so owe the agent nothing: "ok", "thanks",
 * "looks good, go ahead". Each comma- or full-stop-separated clause must be
 * one of these for the whole message to count as an acknowledgement.
 */
const ACKNOWLEDGEMENTS = new Set([
  'ok',
  'okay',
  'k',
  'yes',
  'yep',
  'yeah',
  'sure',
  'fine',
  'thanks',
  'thank you',
  'thx',
  'ty',
  'great',
  'good',
  'cool',
  'nice',
  'perfect',
  'done',
  'agreed',
  'looks good',
  'sounds good',
  'lgtm',
  'go ahead',
  'go on',
  'continue',
  'proceed',
  'carry on',
  'next',
]);

export function isAcknowledgement(text: string): boolean {
  const clauses = String(text ?? '')
    .toLowerCase()
    .replace(/[!?'"’]/g, '')
    .split(/[,.;\n]+|\band\b/)
    .map((clause) => clause.trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  return (
    clauses.length > 0 &&
    clauses.every((clause) => ACKNOWLEDGEMENTS.has(clause))
  );
}

/**
 * The `[answers question …]` prefix every agent puts on a card answer, and the Copilot's
 * `[typed while question … waits]` on text typed while a card waits (FX17 F1).
 */
const ANSWER_PREFIX =
  /^\[(?:answers question|typed while question) [^\]]*\]\s*/;

/**
 * What the person said this turn in their own words — the text a validated
 * turn must record or explain. Null for an option pick (its custom text is
 * kept), a "none of these", or a plain "ok, thanks".
 */
export function userWordsToApply(
  content: string | null | undefined,
  answer?: { customValues?: unknown[] } | null,
): string | null {
  let text: string;
  if (answer) {
    const custom = Array.isArray(answer.customValues)
      ? answer.customValues.map(String).filter((value) => value.trim())
      : [];
    text = custom.join('\n');
  } else {
    text = String(content ?? '')
      .replace(ANSWER_PREFIX, '')
      .trim();
  }
  return text && !isAcknowledgement(text) ? text : null;
}

/**
 * FX15 B-C2, B-C5: the text with typographic quotes made plain, for checks written with `'` and
 * `"`. Models write "I’ve noted…" as often as "I've noted…", and a check that reads only one
 * spelling lets the other through. Only the checks read it; the reply goes out as written.
 */
export function plainQuotes(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"');
}

/**
 * FX15 B-C3: the reply names the person it is talking to by the agent's word for them ("the
 * author"): words from its instructions, about the person, not to them.
 */
export function speaksAbout(text: string, userNoun: string): boolean {
  const noun = userNoun.trim();
  if (!noun) return false;
  const escaped = noun.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\bthe ${escaped}s?\\b`, 'i').test(text);
}
