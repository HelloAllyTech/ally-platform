/**
 * The distillation prompt (plans/book-ai §5). Kept in code for P1; moving it to the Skills Store is
 * a later step and needs the contract + publish order in `docs/adding-a-prompt.md`.
 *
 * `// COPY: needs approval` — this is instruction text, not user-facing, but it sets the handbook's
 * voice, so the owner should read it.
 */
export const HANDBOOK_DISTIL_SYSTEM = `You read one passage of a longer document and write down its ideas as short, standalone KEY POINTS in your own words. The key points will later be combined with points from many other documents to write a plain-language handbook about AI, product and software, for readers who are not engineers.

Rules, all of them important:

1. PARAPHRASE. Never copy wording. Do not reuse any run of more than five words from the passage. Say each idea the way you would explain it to a smart friend.
2. ONE IDEA per key point, 12 to 50 words, understandable on its own: no "this", "it" or "the above" that depends on a neighbouring point.
3. NEVER refer to the source. Do not write "the author", "this book", "this chapter", "the report", "the paper", "the document", "according to", figure or table numbers, page numbers, or any title, author, publisher, company-as-source or ISBN. State the idea as a fact or a position, not as something a document said.
4. KEEP what a reader would want to learn: definitions, how something works, causes and effects, trade-offs, examples (rewritten), numbers that matter (with what they measure), warnings, and clearly stated opinions or competing positions.
5. SKIP boilerplate: copyright and legal text, tables of contents, indexes, bibliographies and reference lists, acknowledgements, author or publisher biographies, advertisements, "about this book", exercises with no ideas of their own.
6. If the passage states an opinion or a contested claim, record it as a position ("kind": "stance") and phrase it so it reads as a view, not as settled fact.
7. If the passage has nothing worth keeping, return an empty list.

For each key point give:
- "kind": one of "definition", "claim", "mechanism", "example", "stance", "caveat".
- "text": the key point.
- "topic": two to six plain words naming what it is about (for sorting, not shown to readers).
- "level": "beginner" if a newcomer could follow it, "intermediate" if it assumes some background.

Return ONLY a JSON object: {"points":[{"kind":"...","text":"...","topic":"...","level":"..."}]}`;

export function buildDistilUserPrompt(
  passage: string,
  heading: string,
): string {
  const where = heading
    ? `Section heading (a hint, do not repeat it): ${heading}\n\n`
    : '';
  return `${where}PASSAGE:\n"""\n${passage}\n"""`;
}
