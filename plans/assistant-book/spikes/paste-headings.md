# Should the paste heading heuristic require blank lines? (P7)

**Decision: no. Keep today's heuristic for every assistant, book or not.** The book cut already
solves the problem the question came from (headings standing alone), and requiring blank lines
would change most pasted documents' passages without evidence that answers improve.

`extractPastedText` (`ally-be/src/knowledge-base/extractor/index.ts`) takes any short (≤ 80
characters, ≤ 10 words), unpunctuated line starting with a capital or digit as a heading. Its
comment said "blank-line-separated", but the code never checked for blank lines; the comment now
says what the code does.

## Measured

`paste-headings.ts` re-cuts every pasted document in the integration database (230, mostly crawled
pages) in memory, read only, with three heading tests, for the pre-book cut and the book cut
(`headingsWithPassage`). Run it from `ally-be` (it imports the chunker).

| Cut | Heading test | Headings | Passages | Under 40 chars | Heading alone | Documents cut differently from today |
|---|---|---|---|---|---|---|
| pre-book | today | 4703 | 5343 | 2870 | 3125 | 0 of 230 |
| pre-book | blank line before | 3183 | 3918 | 1648 | 1632 | 144 of 230 |
| pre-book | blank lines around | 2077 | 3040 | 1097 | 1176 | 166 of 230 |
| book | today | 4703 | 2224 | 44 | 3 | 0 of 230 |
| book | blank line before | 3183 | 2283 | 203 | 0 | 130 of 230 |
| book | blank lines around | 2077 | 1861 | 92 | 0 | 160 of 230 |

## Reading it

- **Pre-book:** blank lines would cut the short-passage count roughly in half, but it changes 144
  to 166 of 230 documents. Every pre-book assistant would get different passages on its next
  re-index, against thresholds and answers tuned on today's. That is the regression the brief
  warned about, so it stays off for pre-book assistants.
- **Book:** the heading-with-passage join already takes heading-alone passages from 3,125 to 3.
  Requiring blank lines on top leaves *more* passages under 40 characters (92 or 203 against 44),
  because a line no longer taken for a heading stays where it is instead of joining the passage
  after it. No retrieval run supports a change, so the book keeps today's test too.
- If the remaining 44 short book passages matter, the lever is the join in `chunker.ts`, not the
  heading test.
