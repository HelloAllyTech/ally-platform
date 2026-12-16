# Chunk FX16: Copilot and PDF causes from the 16 Dec retest

> Brief for Claude Code, given by Shehbaz on 16 Dec 2026. Branch `fix/agents-v2-fx16` from master `1e0b6d991`. Tag commits `[FX16]`.
> Read `CONTEXT.md`, `CHUNK-FX15-NOTES.md` and **`CAUSES-16DEC.md`** first. Every cause below is traced there, with file:line.
> Fix the decision that caused each bug, not the place it showed up. One commit per cause, each with the test that guards it. New or changed builder text goes into `TEXTS-FX16.md`, and you **pause** for Shehbaz. Carry on with the next cause while waiting.
> Don't touch `ally-be/src/chatbot/safety/`, `sessions/` or the engine's crisis path (chunk SF1 owns them), or `ally-be/src/llm/router/` (MESH3-FX).

## Causes, in order

**A. The interview stops blocking the owner's own requests (C-1).**
1. Pass the "new request" flag (`NEW_REQUEST_BLOCK`) into `interviewProblems`. On those turns, skip `interview_no_next`, and let an `ask_author` with no topic through as a clarifying question.
2. A successful lookup counts as progress for `unapplied_message`.
3. `rebuildAgentHistory` never replays `not_delivered` results with their reasons. A refused ending is dropped from the history.
4. `research_knowledge` matches any word and ranks by relevance (or reuses the bot's own retrieval). Add a read-only list-rows lookup so "show my Updates as a table" works.
5. Guard: an orchestrator spec where, mid-interview, a plain question gets a delivered answer with a lookup and no meta words.

**B. Template answers become rows (C-2).**
1. Treat "No …" as a rule only when the line has no "Title – detail" shape.
2. When a list question gives 0 rows (`rows:` questions included), show the rows the model reads on a confirm card. At the least, the tool result says `not_turned` so the Copilot tells the owner.
3. Show "used in" only when the owner has real rows.
4. `mark_answered` refuses `template:*` topics that have no answer.
5. When the first owner rows land on a list that holds only untouched examples, remove all the examples. Apply the same in `AnswerRowsService.add`.
6. D-10: NEXT says "confirm from what they told you: …", and the answer is quoted from the owner's words, so FCRA isn't dropped.
7. Guard: the Velachery and Kovai answers from the retest, run through `planInstall` and the tool.

**C. Options the Copilot offers can be saved (C-3).**
1. "When it can't answer" uses fixed options from `NO_ANSWER_LABELS`, plus "In my own words".
2. Validate an `ask_author` aimed at a setting-backed topic against the setting's choices.
3. The reply-style setting accepts label words and yes/no.
4. The capability guide is written in stored values.
5. Setting-validation errors go to the model to repair, and never to the owner raw.

**D. One box, two intents (C-4).**
1. While a question is open, the box offers "Send as a new message" (texts in `TEXTS-FX16.md`).
2. On the server, keep a soft "this may be a request" hint. Record the text as the answer only if it answers the question.
3. An empty message is refused on every ending, not only `finish_turn`.

**E. Small.**
1. The progress strip: `answers` done from real state, and hidden during the interview.
2. The `audienceAge` guide: a staff or volunteer minimum age is a fact, never the audience.
3. The template-sheet shadow is no taller than the gap.

**F. PDFs.**
1. No space between text runs that touch (gap under 0.15 × font height) in `pdf-layout.ts` `cellsOf` and `pdf.extractor.ts` `joinTextItems`, plus NFKC. Add a fixture test from `certi` / `fi` / `cates`.
2. No duplicate document: reuse on the same name and size, or the same hash. The copilot chat's "Add a document" goes through `addSources`, so it reads facts.
3. Replaced facts. The extract call numbers the known facts. The extractor may return `replaces`. Replaced facts drop out of the published facts and show "Replaced by <source>".
   - The answer shape changes, so ship the code first, then the prompt text (pause).
   - Search the Context Library for how replaced facts are shown.

## Done when
- A–F are fixed, each with its guard.
- The FX15 retest rows C-1 to C-4 are re-run by hand, and the Velachery and Kovai lists hold the owner's rows.
- `CHUNK-FX16-NOTES.md` is written, and `TEXTS-FX16.md` is approved.
- The PR is open with CI green. **Never merge.**
