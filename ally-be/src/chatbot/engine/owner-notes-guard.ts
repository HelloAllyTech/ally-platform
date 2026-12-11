/**
 * TE1 findings (5a): the owner's own setup notes (what it's for, `purposeNote`; who it serves,
 * `persona.audience`) go into the run's prompt to guide it (`knowledge-request.ts` sends them as
 * `purpose_note` and `audience`; ally-ai fences them into the system prompt in `format_purpose` and
 * `format_audience`). They are for the model, never for the visitor, but a run asked about itself
 * ("what next in the session?") read one out: "This session is for young adults in Lucknow who are
 * scared to call a helpline, and the link is shared on Instagram".
 *
 * This drops, from a reply the run wrote, every sentence that repeats a run of at least
 * `SHINGLE` words from one of those notes, word for word. A reply that only uses the notes in its
 * own words is untouched.
 */

/** A run of this many words in a row, shared with a note, is a quote of it. */
const SHINGLE = 7;

const wordsOf = (text: string): string[] =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

const shinglesOf = (words: string[]): string[] => {
  const out: string[] = [];
  for (let i = 0; i + SHINGLE <= words.length; i += 1) {
    out.push(words.slice(i, i + SHINGLE).join(' '));
  }
  return out;
};

/** Sentences, each with the space or line break that followed it, so the reply keeps its shape. */
const SENTENCE = /[^.!?।\n]*(?:[.!?।]+|\n|$)\s*/gu;

export function withoutOwnerNotes(
  reply: string,
  notes: (string | null | undefined)[],
): string {
  const known = new Set(
    notes.flatMap((note) => shinglesOf(wordsOf(note ?? ''))),
  );
  if (!known.size || !reply) return reply;
  const sentences = reply.match(SENTENCE) ?? [reply];
  const kept = sentences.filter(
    (sentence) =>
      !shinglesOf(wordsOf(sentence)).some((shingle) => known.has(shingle)),
  );
  if (kept.length === sentences.length) return reply;
  return kept.join('').trim();
}
