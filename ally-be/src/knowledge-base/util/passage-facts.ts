import { encode } from 'gpt-tokenizer';

/**
 * RX1 B2: a passage the copilot adds, cut into its facts, so each is found on its own.
 *
 * A paste of seven facts as one passage is one vector, mostly about something else for any one
 * question: "when is the next camp?" scored 0.18 against the whole Haq passage and 0.51 against its
 * own sentence (family-B.md, B2). The cut is deterministic: each line, then each sentence of a long
 * line, is a fact. A fact stays with the one before it when it is too short to stand alone, or
 * when it starts by pointing back ("It is free.", "Wahan…"), so no piece loses what it is about.
 */

/** A line this long or shorter is one fact, whatever its sentences. */
const LINE_FACT_TOKENS = 40;
/** A piece of fewer words ("Fees:", a title) joins the fact after or before it. */
const MIN_FACT_WORDS = 3;
/** A piece starting with one of these points back at the one before it. */
const POINTS_BACK =
  /^(?:it|its|it's|this|that|these|those|they|their|them|there|here|he|she|also|then|but|and|or|so|yeh|ye|woh|wo|wahan|yahan|isme|usme|iske|uske|inke|unke|aur|lekin|phir|ये|यह|वह|वहाँ|यहाँ|इसके|उसके|और|लेकिन)(?=[\s,.!?।:]|$)/i;
/** A sentence ends at . ! ? or the danda, before a space. */
const SENTENCE_END = /(?<=[.!?।])\s+/u;

const tokens = (text: string) => encode(text).length;
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

function sentencesOf(line: string): string[] {
  return line
    .split(SENTENCE_END)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** The facts of a passage, in order; the passage itself when it has only one. */
export function passageFacts(text: string): string[] {
  const units = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) =>
      tokens(line) <= LINE_FACT_TOKENS ? [line] : sentencesOf(line),
    );

  const facts: string[] = [];
  for (const unit of units) {
    const last = facts.length - 1;
    const joins =
      last >= 0 &&
      (POINTS_BACK.test(unit) ||
        words(facts[last]) < MIN_FACT_WORDS ||
        words(unit) < MIN_FACT_WORDS);
    if (joins) {
      facts[last] = `${facts[last]} ${unit}`;
    } else {
      facts.push(unit);
    }
  }
  return facts.length > 1 ? facts : [text.trim()];
}
