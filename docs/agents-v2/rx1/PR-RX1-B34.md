# PR RX1 family B, B3 and B4: owner answers searchable, presearch in every language

Follow-up to `PR-RX1-B.md` (B3 and B4 were left for a decision there). The user approved both, including reversing the Q4 presearch decision for B4. Each fix started with a test that fails on the family-B branch.

**Retrieval changes alter answers. Run the answer suites before merge** (see "Needs approval / gate").

## What changes

### B3. The owner's exact answers are searchable (route a)
- New internal document **"Your answers"** (`bot-draft/service/owner-answers-document.ts`, `ownerAnswersText`): one line per answer that is on, `Q: <question> (Also asked: <up to 4 approved wordings>) A: <English answer>.` Each line ends in a full stop, so the pasted-text reader never takes it for a heading.
- One passage per answer: the document is tagged `owner-answers` (`knowledge-base/constants/owner-answers.ts`), and `kb-ingest.service.ts` `linePerFact()` now cuts it a line at a time, as it already did for Owner notes (both ingest paths: first read and "read again").
- Written wherever the exact answers reach the chatbot, by `BotDraftPublishService.ownerAnswers(draft, config)`:
  - at publish and at the checkup's `stage` (beside the existing `exactAnswersOf`);
  - at Publish changes on a live bot (`WorkingCopyService.write`, field `exactAnswers`).
  Its id is kept in `draft.source.answersDocumentId` (jsonb; no migration). Publishing again updates the same document; unchanged text doesn't re-index. When no answer is on, the document is archived and the id cleared. A document removed meanwhile is written again as a new one. A draft that never had exact answers leaves it alone.
- **Owner notes are not touched.** Their text is the working copy's three-way-merge live value, so answers written there would look like an owner edit. The test asserts it.
- Never a source: `INTERNAL_TITLES` (ally-be `reply-composer.ts`: WhatsApp footer, bot page chips, the greeting's topic list) and both ally-web `INTERNAL_SOURCE_TITLES` (Try it chips; the Sources list and Pages count) now include `Your answers`. Only that exact title matches, so an owner's own upload called "Your answers to FAQs" is still a source.
- Try it waits for the answers document to be searchable, as it does for Owner notes and What we learned (`bot-draft-preview.service.ts` `waitForEdits`).
- The word-for-word match (`matchStep`) still runs first and is unchanged.
- Tests: `ally-be/src/bot-draft/test/owner-answers-document.spec.ts` (5: text, full stop, empty, one passage per answer through the real extractor and chunker, internal title), `bot-draft-publish.service.spec.ts` (+5 in "RX1 B3"; 4 failed before the change, the fifth guards "no exact answers leaves it alone"), `working-copy.service.spec.ts` (+1: Publish changes writes the document and keeps its id, Owner notes untouched; failed before), `ally-web/.../tryItSources.test.ts` (+1, failed before), `ally-web/.../Onboarding/__tests__/buildLogic.test.ts` (+1).
- **The measured case.** family-B measured "parking hai kya clinic ke paas?" at **0.69** against the owner's parking answer indexed as a passage (decline gate 0.42; the true negative "Is there an elevator?" at 0.28). This change indexes that same question-and-answer text as its own passage. **I did not re-measure** it: there is no OpenAI key in this worktree, and I didn't read another worktree's. It belongs in the answer-suite run (family-B rows 24–26).
- Test-double change: the working-copy spec's `publisher` fake gains `ownerAnswers` (the old harness, run against the new code, fails only on `this.publisher.ownerAnswers is not a function` in the existing "Publish changes runs the safety check on the answers" test).

### B3 (b). Wordings on "Answer it": not built
- family-B's (b) is to generate 4–8 wordings and the hi/Hinglish answers when the owner taps "Answer it". Saving model-drafted wordings onto the answer would break an approved rule: OX1 (Stop 3, change 1, and E9) makes a **certain**, word-for-word match only on the owner's question or wordings the owner approved, and a drafted text reaches people only once an Author or Editor saves it. Drafting wordings for the owner to approve already exists on the Exact answers screen (P4, `exact-answer-draft.service.ts`, "Suggest more").
- With (a) in, the search finds paraphrases and other languages without wordings (the measured case has none). Approved wordings, when an owner adds them, are put into the passage too.
- If wanted later: on "Answer it", open P4's drafts for approval instead of saving at once. That is new UI and copy, so it needs its own approval.

### B4. Presearch runs for Devanagari and Hinglish messages, in English
- `ally-ai/app/core/agent_runtime/nodes/presearch.py`: `presearch_wanted` no longer skips a mostly-non-Latin or Hinglish message. In the node, such a message is translated with the search tool's own `english_of` (the `prepare_query` translate prompt and model) and presearch searches the English text. `search_knowledge` also searches the message as written (`as_written`), and the English query needs no second translation, so it's **one translate call per non-English turn**.
- Fails open: if the translation fails, comes back empty or the same, or takes over `TRANSLATE_TIMEOUT_S` (3 s), presearch is skipped and the agent writes its own English query, as before.
- The greeting rule (TF1 round 2, Saathi B-1) also applies to the English text, so "हाय, मैं आशा हूँ" is still not searched.
- **Q4 reversed (approved):** `test_a_message_in_another_script_is_searched_by_the_agent_in_english` is replaced by `test_a_message_in_another_script_is_searched_first_in_english`, which asserts the opposite: one translate call, English and written-script searches, answered in one model call. `test_hinglish_is_left_to_the_agents_english_query` is renamed `test_hinglish_is_told_from_english` (same assertions; the old name described the Q4 behaviour).
- Tests: `ally-ai/tests/core/agent_runtime/test_presearch.py` (11 → 17). Failed before the change: Devanagari and Hinglish searched first in English, the failed-translation skip, and the slow-translation skip (the slow one failed on the missing timeout setting). Also new: English costs no translation, an empty translation skips, and a Hindi introduction isn't searched.
- Cost: about 300 ms and one gpt-4o-mini call per non-English turn that reaches presearch (family-B's estimate, not re-measured).

## Needs approval / gate
- **Answer suites before merge.** B3 adds a passage per owner answer that competes with documents in search, and B4 puts passages into the first model call for non-English messages. Both change what bots say. Run the usecase suite and the retrieval harness, as listed in `PR-RX1-B.md`, and family-B's suite rows 24–26 (parking Hinglish, parking Devanagari, elevator true negative).
- **Existing bots get the document at their next publish, checkup stage or Publish changes** that includes the exact answers. No backfill script was written or run.
- **Not built:** ranking the owner's answer above documents when both match (family-B's "owner's kept item wins"). An answer and a document now compete on similarity.
- **Prompt defaults: none changed.** No `.txt` changed, so no `prompt-default-refresh` label.
- **No new user-facing copy.** "Your answers" is a document title that is never shown as a source. It may still appear where every one of a bot's own documents is listed unfiltered, as Owner notes and What we learned do today (for example the knowledge book).
- No crisis prompts, keyword rules, policy table, crisis texts or risk model touched.

## After merge
- Nothing to publish to the Skills Store.

## Before and after

| | Before (family-B branch) | This branch |
|---|---|---|
| "parking hai kya clinic ke paas?" with the owner's parking answer | matcher `none`; the answer isn't indexed, so declined | the answer is its own passage (family-B: 0.69 vs gate 0.42); not re-measured here |
| Owner answers in search | none | one passage per answer that is on, in "Your answers" |
| Owner notes text after adding an answer | unchanged | unchanged |
| "डिलीवरी में कितने दिन लगते हैं?" first model call | no passages (presearch skipped) | passages from the English and written searches |
| Translate calls per non-English turn at presearch | 0 (the agent's later search may make 1) | 1 |
| Translation down or slow | — | presearch skipped, as before |

Tests (touched or covering files only):

| Run | Before | After |
|---|---|---|
| ally-ai `tests/core/agent_runtime/test_presearch.py` | 11 passed | 17 passed |
| ally-ai `test_session.py`, `test_tools.py` | — | 32 passed |
| ally-be `owner-answers-document.spec.ts`, `bot-draft-publish.service.spec.ts`, `working-copy.service.spec.ts` | 89 (publish + working copy) | 100 passed |
| ally-be `bot-draft-preview.service.spec.ts`, `reply-composer.spec.ts`, `rx1-b8-sources.spec.ts`, `knowledge-base/util/test` | — | 90 passed |
| ally-be `knowledge-base/service/test/kb-ingest*`, `learned-facts-document.spec.ts`, `bot-draft/checkup` | — | 19 passed |
| ally-web `tryItSources.test.ts`, `Onboarding/__tests__/buildLogic.test.ts` | 21 | 23 passed |

After `git merge origin/master` (one conflict, `ally-ai/.../check/rejections.py`: family-B's `LATIN_SCRIPT` and master's `FIND_FREE` enum values side by side, both kept), re-run:

| Run | Result |
|---|---|
| ally-ai `test_presearch.py`, `test_session.py`, `test_tools.py`, `test_reply_script.py` | 59 passed |
| ally-be the 12 suites above (owner-answers-document, publish, working-copy, preview, reply-composer, rx1-b8-sources, knowledge-base/util/test, kb-ingest*, learned-facts-document, checkup) | 209 passed |
| ally-web the 2 files above | 23 passed |

No raw SQL was added, so no pg spec. **The full ally-be `tsc --noEmit` wasn't run** (the shared lock queue was hours long). ts-jest type-checked every changed ally-be file through the specs above.

## How to test
- **B3:** on a good bot, answer a skipped question with "Answer it" ("Is there parking near the clinic?" → "Yes. Two-wheelers park free in the lane behind the clinic."). Publish (or Publish changes on a live bot). In Try it ask "parking hai kya clinic ke paas?" and "गाड़ी कहाँ खड़ी करें?": both answered from the owner's answer, with no source chip. Ask "Is there an elevator?": declined. Owner notes are unchanged. Turn the answer off and publish: the parking questions are declined again.
- **B4:** in Try it, ask "डिलीवरी में कितने दिन लगते हैं?" against an English document that says it. "Why this answer?" shows the search ran before the first reply step (one model call, not a search step first).

Manual: proposal 76087cd6-f674-4c7c-a935-05d76637166b
