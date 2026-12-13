# PR RX1 family B: knowledge (reading, finding, reply language)

Part 2, family B of RX1 (`family-B.md` on the family A branch). Order of work as the brief: B8, B7, B5, B2, B1, then B3, B6, B4. Each fix started with a test that fails on master (exceptions are named below).

**Chunking and retrieval changes alter answers. B1, B2, B5, B6 and B7 all need the answer suites run before merge** (see "Needs approval / gate").

## What changes

### B8. No "Sources:" footer in previews; "Typed by hand" is never a source
- `PREVIEW_CHANNEL` (Try it, the drawer, Edit's Test column) now has `showsSources: true`, as the bot page. Its reply text no longer carries WhatsApp's plain-text footer; the citations still come back and Try it shows them as chips (it already did, so the footer was shown twice). Checkups strip the footer anyway, so they're unchanged.
- `INTERNAL_TITLES` (`reply-composer.ts`) now also covers `Typed by hand` (hand-typed, copilot and waiting passages). That one list drives the WhatsApp footer, the bot page's chips and the greeting's topic list, so "— Typed by hand" is gone everywhere.
- Try it's own chips and its proof line ("It answered from …") skip the same titles (`AssistantHome/tryItSources.ts`). "Why this answer?" still lists every passage.
- Tests: `ally-be/src/chatbot/engine/test/rx1-b8-sources.spec.ts` (3, all failed on master), `ally-web/.../AssistantHome/__tests__/tryItSources.test.ts` (2). The web helper is new: Try it's old inline `citationsOf` couldn't be imported alone in a test (the store import cycle), so I moved it out and tested the new module; the old one had no filter.

### B7. One script per reply
- **ally-ai reply check** (`check/fixes.py` `_send_back_wrong_script`): it now works the other way too. A question with no Devanagari (English or Hinglish) whose reply has a Devanagari word that no passage gives is sent back once (`Rejection.LATIN_SCRIPT`, "Write the same answer in Latin letters only…"); it goes out as it is if there's no time. A Devanagari name a passage gives is kept. Never on an upset turn. Devanagari → English is still left alone (Hindi may not be offered; the existing test says so).
- **Agent prompt** (`ally-ai/app/prompts/agent/system.txt`, the language line): the examples are no longer gendered ("इसमें मदद हो सकती है", "isme madad ho sakti hai" instead of "kar sakta hoon"); it follows the latest message, not an earlier one; one script for the whole reply; talk about yourself without a gendered verb ("dekhte hain", "mujhse madad ho sakti hai").
- **Buttons under a reply** (`reply-language.ts` `buttonLanguageOf`, used by the bot page's and Try it's chips and cards): a message typed in Latin letters never gets Devanagari buttons (with no signal words, the model's `hi` tag now gives the Hinglish copy, "Confirm karein"). A Marathi message (आहे, काय, किती…) gets English (decision 6), not the Hindi texts. `replyLanguageOf` itself is unchanged, because the crisis and other fixed replies use it.
- Tests: `ally-ai/tests/core/agent_runtime/test_reply_script.py` (+6; 3 failed on master), `test_system_prompt_language.py` (2 for B7), `ally-be/src/chatbot/engine/test/reply-language.spec.ts` (+9, all failed on master).

### B5. No joining unrelated facts
- `system.txt`: "Don't link two facts the passages don't link: if one passage gives the next camp and another the documents for a card, don't say the camp handles that card. Keep each fact's own condition ("unless…", "only if…") with it." The "add one next step or tip" line now says "with what they asked, if a passage gives one".
- The bigger fix for B5 is the smaller pieces (B1, B2): the camp and the Ayushman sentence are no longer one cited passage.
- Test: `test_system_prompt_language.py::test_it_never_links_facts_the_passages_dont_link` (fails on master; written with the change).

### B2. A copilot passage is cut into its facts
- `knowledge-base/util/passage-facts.ts` `passageFacts`: each line, and each sentence of a line over 40 tokens, is a fact. A fact under 3 words ("Fees:") joins its neighbour, and a sentence that points back ("It is…", "There…", "Wahan…", "वहाँ…") stays with the one before. A one-fact passage is kept exactly as typed.
- `KbBookService.addChunk` / `addWaitingChunk` take `byFact`; the copilot's `add_passage` (`ConfigRegistryService.addPassage`) passes it, before and after go-live. All facts are written in one transaction, indexed together, and recorded as **one** History row (`subject.chunkIds`), so one Undo removes them all (`addedIds`), and one Discard of a waiting passage discards them all. Passages typed in the book stay one row.
- Not done: (c) filing an unfiled copilot passage into a chapter automatically. Left for the chaptering owner.
- Tests: `util/test/passage-facts.spec.ts` (7), `book/test/kb-book-facts.pg.spec.ts` (4, Postgres), `assistant-copilot/test/config-registry.service.spec.ts` (+1 Discard test; 2 existing call expectations updated to include `byFact: true`, the intended change).

### B1. A PDF is read with its layout
- `knowledge-base/extractor/pdf-layout.ts` `layoutPage`, from pdfjs's positions and sizes:
  - a gap of more than 1.3× the page's usual line gap is a paragraph break (an evenly, widely spaced page keeps its lines as before);
  - a short line in a font ≥ 1.15× the body's is a heading (a title wrapped onto two lines is one heading);
  - a table (a row of 3+ cells with the next row's cells under the same columns) is read a row at a time, each cell with its header: "Workshop: Clay and pottery wheel; Dates: Every Saturday, 16 Jan - 6 Feb; Time: 3 pm - 5 pm; Fee: Rs 2,400 (4 sessions)…".
- `pdf.extractor.ts`: headings become `sections` (each from its heading to the next), and each table row after the first, and the text after a table, opens a section under its heading. Before, every PDF had `sections: []`. Items without positions fall back to the old join.
- **Existing PDFs keep their old passages.** "Read again" re-cuts the stored text with no sections, so only uploading the file again uses the new reader. `ally-be/scripts/rx1-list-flat-pdfs.ts` lists PDFs on good bots with ≤ 2 passages, per bot; it only reads. **Not run** on any real database.
- Not done: numbered headings in the body font (the 10 Dec Sahyog handbook: "1. Working hours" is the body's size, so it still cuts by size, 2 passages as before); a "Doc › Section" line embedded with each piece (family-B variant C); cutting into facts within any section ≤ `maxTokens` in the chunker (every document type, a bigger change).
- Tests: `extractor/test/pdf-layout.spec.ts` (5: layout, table, wide spacing, no positions, and `extractPdf` + `chunkDocument` giving a section per heading).

### B6. Self-contained search queries (part b only)
- The `search_knowledge` query description and the system prompt's search line now ask for a question "that names what it is about (the organisation, service or place)", with two examples ("are you open on Monday?" → "Is <the organisation> open on Mondays?"). family-B measured 0.24 → 0.59 for "Do I have to pay any fee?" with the organisation named.
- Test: `test_system_prompt_language.py::test_its_search_queries_name_what_they_are_about`.
- Not done: (a) a rewrite call before presearch; see B4.

### B3 and B4. Not built (need a decision)
- **B3 (owner answers aren't searchable).** The cheap route I looked at, appending exact answers to the Owner notes document, is unsafe: Owner notes' live value is that document's text (`WorkingCopyService.liveNotes`), so the three-way merge would see the answers as an owner edit. Loosening the matcher (c) doesn't help the measured case: "parking hai kya clinic ke paas?" fails on word overlap (0.33 < 0.5), not only on the new word "paas". The fix is family-B's (a): a separate internal "Your answers" document (`Q: … / A: …`, one passage per answer, its title in `INTERNAL_TITLES`), written where `exactAnswersOf` is written at publish and apply, with its id in `draft.source`. Then (b), wordings on "Answer it".
- **B4 (cross-language search).** The search tool already translates a non-English query (`english_of`), so letting presearch run for Devanagari and Hinglish messages would be a few lines. But skipping them was a deliberate Q4 decision with its own test (`test_a_message_in_another_script_is_searched_by_the_agent_in_english`), so I didn't reverse it. The family-B numbers say the agent's own English query finds the right piece on split sources (8/8 non-English here, after B1), so B1 removes most of B4's misses. Your call whether to run presearch translated (one translate call, ~300 ms, per non-English turn).

## Needs approval / gate
- **Answer suites before merge.** B1 (PDF cut), B2 (copilot passages), B5/B6/B7 (prompt text and the new send-back) all change what bots say. Run:
  - on a stack serving this branch (ports 8038/8138/3038 for family B): `node evals/usecases/run.mjs --label rx1-b --api http://localhost:8038`, then `node evals/usecases/compare.mjs --before <last baseline label> --after <date>-rx1-b` (the baseline in `results/2026-12-03-fx1-part2-quiet.md`);
  - the retrieval-only harness: `plans/assistant-book/spikes/retrieval/baseline.py` and `book_rerun.py`.
  - A new PDF upload is needed to see B1 on the stack (existing PDFs don't change).
- **Prompt to publish after merge** (Skills Store, text first is fine, no variables changed): `ally_ai_agent_system` (`agent/system.txt`: the language line, the "don't link facts" line, the "tip" line, the search-query line). There are no Hindi/Hinglish variants of this prompt.
- **Agent-facing text in code** (not a Skills Store prompt): the `LATIN_SCRIPT` rejection message, and the `search_knowledge` query description.
- **No new user-facing copy.** Buttons reuse the existing `hi-latn` and `en` texts.
- **Not run:** `scripts/rx1-list-flat-pdfs.ts` (reads a real database).
- **Pre-existing failures, not mine:** `kb-book.pg.spec.ts` "the migration adds the columns with safe defaults" and "is 404 for an assistant without the flag" fail on the shared template database, because `1995510000000-KnowledgeBookForNewBots` made `knowledge_book` default to true. The other 15 tests in that file pass.

## Before and after

Retrieval, measured with real pdfjs, the real chunker and `text-embedding-3-small` on the four 11 Dec PDFs and family-B's 24 answerable + 4 out-of-scope questions (pass = the right piece in the top 3 and ≥ 0.38; the agent's English query merged with the message as written). Script: a local scratch harness (chunks.ts and score.py), not committed.

| | Master | This branch |
|---|---|---|
| Passages per PDF (Kalakriti, Manas, Nirmal, Sahara) | 1, 1, 1, 1 | 10, 6, 6, 6 |
| Answerable questions passing | **9/24** | **21/24** |
| Non-English passing | 7/8 | 8/8 |
| Out-of-scope declined | 3/4 | 3/4 (same miss: "parking hai kya", which needs B3) |
| "refund policy" (Kalakriti) | 0.146 | 0.424 |
| "Gond painting" / "pottery fees and dates" | 0.295 / 0.354 | 0.478 / 0.468 |
| Still failing | — | "are you open on Monday?", "Do I have to pay any fee?", "Will you tell my parents?" (query-side, B6) |
| 10 Dec PDFs (fees, Sahyog, checklist, Skyline, Tandoor, Vidyadeep) | 1, 2, 7, 2, 3, 9 | 1, 2, 7, 2, 3, 9 (unchanged) |
| Try it reply to a cited answer | text + "Sources:\n— Doc, p. 1" + chips | text + chips |
| WhatsApp reply citing a copilot passage | "Sources:\n— Typed by hand" | no footer |
| "Fees नहीं lagti" to a Hinglish question | sent | sent back once |
| Buttons after "Sneha, kal 3-5 pm" in a `hi`-tagged chat | पक्का करें | Confirm karein |
| Copilot passage of 3 facts | 1 row | 3 rows, 1 History row |

Tests (only the files touched or covering the code; no whole suites):

| Run | Result |
|---|---|
| ally-be: B8 spec, reply-composer, engine streaming/output-screen/stage5, age-check, stage4 safety, web-channel | 86 passed |
| ally-be: bot-page tests, actions, chatbot service, reply-language | 526 passed, 17 skipped |
| ally-be: working-copy, checkup, output-screen, knowledge-request, bot-page | 393 passed, 17 skipped |
| ally-be: extractor + util (incl. pdf-layout, passage-facts) | 80 passed |
| ally-be: config-registry spec | 129 passed |
| ally-be pg: kb-book-facts | 4 passed |
| ally-be pg: kb-book | 15 passed, 2 failed (pre-existing, above) |
| ally-web: Try it tests (tryIt*) | 11 passed |
| ally-ai: tests/core/agent_runtime | 829 passed, 1 skipped |
| ally-ai: tests/core/knowledge_agent | 103 passed |

## How to test
- **B1:** upload `~/Desktop/ally/mt-media-11dec/kalakriti-winter-programme-2027.pdf` to a good bot. The book shows about 10 passages (one per heading, one per workshop row). Ask "refund policy" and "Gond painting kab hai?": both answered. Ask "do you teach yoga?": declined.
- **B2:** in the copilot, add a passage of three sentences (the Haq camp, widow pension, Ayushman). The book shows three passages; History shows one "Added a passage". Undo removes all three. On a live bot, Discard in Waiting removes all three.
- **B8:** in Try it, ask a question a document answers: the reply has no "Sources:" line, and the chips show the document. On WhatsApp, a reply from a copilot passage has no "— Typed by hand".
- **B7:** in a Hinglish chat, ask "camp kab hai?": the reply has no Devanagari. On the bot page, after a Hinglish chat, a booking's buttons read "Confirm karein", not पक्का करें.

Manual: proposal d2ffe655-4d20-4863-90b7-542b57843aa4
