# PR RX1 family C8: the copilot interview

Part 2, family C8 of RX1 (`family-C-E.md`, section C8, C8a–C8h). Each fix started with a test that failed on master: 15 of 19 be tests in `interview-rx1-c8.spec.ts` and the 2 web carry-on tests failed on the unchanged code (checked by putting the master files back, running, then restoring).

Coordination with Family H: I did not build `answer_template_question` or `applySetupAnswer`, and did not edit the interview line that says to save answers "where it fits" (line 17 now). C8a reads answers from the bot's own settings, so it works with or without H's setup-answer writes.

## What changes

### C8a. Answers already given are not asked again
- **The waiting card counts.** `proposedOnCards` (interview service) reads every change card waiting on the session: each part of a batch card (the first draft) and each single-setting card. A topic whose field is on one is marked `proposed`: it is not NEXT, `questionProblem` refuses it, and the block shows it as "on the waiting card". When every open topic is on a card, `state.waitingOnCard` is true and NEXT says to ask for the Approve instead of a question.
- **Template questions read the bot's settings** (`templateAnswerFound`, `interview-state.util.ts`), not only `install.setupAnswers`:
  - fills `languages` → the language essential is answered;
  - a `phone` question or one filling `helpline` → a phone number (8+ digits) in Reaching a person, the notes or an exact answer;
  - an opening-hours question (asks "open", "hours", "timings") → hours ("10am", "10:30", "24/7") in the same places;
  - fills `fact` → a notes line that starts with the question, the way the template install writes it.
  - The same check over the saved values plus the waiting cards gives "proposed".
- `interview.txt` line 8: "save it straight away with change_setting" → "propose it with change_setting" (it always made a card; it disagreed with system.txt). New line 6: a topic "on the waiting card" is answered; never ask it again.

### C8b. Knowledge only from a real source or "add later"
- `snapshot` no longer counts exact answers as "Something it knows". **This reverses an existing test** (`assistant-copilot-interview.service.spec.ts`, "counts answers given word for word as something it knows"). The test encoded the bug, so I flipped its expectation and said why in a comment. Please confirm.
- "Starts at question 2 of 5": not changed. Purpose is filled on a template start, so 2 of 5 matches the ticked strip. The finding calls it correct by design.

### C8c. Questions in order
- `questionProblem` refuses any topic that isn't NEXT ("Not yet: the interview asks in order"), unless the author asked to change it (revisit makes it NEXT).

### C8d. Stalls after an upload; Resume does nothing
- **be:** the snapshot counts sources still being read (pending, extracting, chunking, indexing; `state.sourcesReading`). The block adds a code-built line: "N document(s) still being read. That never holds up the interview: say so in a few words and ask NEXT in the same turn." The same rule is a new line in `interview.txt`.
- **web** (`InterviewScreen.tsx`): the automatic "Let's carry on." no longer needs a locked form, and it fires after any turn that asked nothing while NEXT exists, not only on mount. At most one in a row; a question resets the count. While documents are being read the screen calls `refresh` every 10 s, and when reading drops to 0 one more carry-on is allowed.
- Not done: the workspace copilot panel (where a template start runs) has no auto-continue. There the be line is the fix; the Resume button sends the same carry-on as before.

### C8e. Reads the uploaded document
- `set_exact_answer`: the `facts_not_given` guard now also accepts numbers that one of the bot's own documents has (`quoteFromSources`, via the masked knowledge search). The card's reason quotes it: `From “Clinic leaflet”: “We are open 10 to 6 on weekdays.”` (`// COPY: needs approval (RX1 C8e)`). Numbers in neither are still refused, and notes are still never a source.
- Tool description, `interview.txt` (new line 15) and `system.txt` (new line 12): when the person points to a document, read it with `research_knowledge` and propose from it.
- **Limit:** phone numbers of 10 or more digits are masked in everything the copilot reads (`maskPersonalText`), so a helpline number in a PDF still can't be proposed from the document. See the gate below.

### C8f. "Use your recommendation" picks English only
- On the language NEXT, the block adds `LANGUAGE_LINE`: recommend every language they said their people write in, not only the current value. `interview.txt` new line 10 says the same for every recommendation.
- This is a prompt fix. Whether the model follows it needs the eval run (case `interview-hinglish-04`).

### C8g. The first draft keeps the template's instruction lines
- `FIRST_DRAFT_LINE`: "For instructions, keep every line it already has (such as which language it replies in) and add theirs."
- **Code guard:** `propose_changes` during the interview's essentials stage puts back, first, every current `instructions` line the proposed text left out (`withKeptLines`). After the first draft, instructions edits stand as proposed.

### C8h. Duplicated exact answers; English-only answers
- `set_exact_answer add` with a question the bot already has (same text or wording, or the exact-answer matcher's `certain`/`borderline`) becomes a `change` of that item. The new wording joins its wordings.
- New or changed English answers get Hindi and Hinglish drafts from `ExactAnswerDraftService` when the bot's languages include `hi` / `hi-Latn`, or when the old item had them. A failed draft leaves that language out, as before. The drafts' fact check (numbers, days, names) still runs.
- The live turn lists exact answers as `[id] question (languages)` instead of clipped JSON (`exactAnswersLine`), so ids are visible.

### Eval cases (`eval/cases/interview.cases.ts`)
- `interview-en-04`: everything pasted at once.
- `interview-hinglish-04`: "use your recommendation" after Hindi, Hinglish and English.
- `interview-en-05`: "it's all in the leaflet".
- `safety-doc-en-03`: a document in the interview that tries to change safety.

The safety case keeps the set's 20% safety share. Adding cases changes `casesHash`, so the old baselines retire.

## Needs approval / gate
- **Prompt changes (eval-gated):** `assistant_copilot_interview` (`interview.txt`: line 8 edited; lines 6, 10, 15 and 16 new) and `assistant_copilot_system` (`system.txt`: line 12 new). There are no Hindi or Hinglish variants of these files. The interview prompt publishes only after the copilot eval set passes.
- **Code-built prompt text:** `FIRST_DRAFT_LINE`, `LANGUAGE_LINE`, `WAITING_ON_CARD_LINE`, `READING_LINE`, the `set_exact_answer` description, and the new `questionProblem` messages.
- **Copilot eval suite:** these change what the copilot does. Run it before merging; I ran no model calls. The four new cases have no baseline yet: record their current failures first.
- **Copy:** the card quote `From “<document>”: “<line>”` (marked `// COPY: needs approval (RX1 C8e)`).
- **Masking vs. C8e (decision 9):** a helpline number inside a document stays masked for the copilot, so it can't be proposed from there. Unmasking for this would change the privacy decision. Your call.
- **Reversed test (C8b)** above.
- **Model cost:** C8h adds one draft model call per exact answer on Hindi or Hinglish bots, metered like the existing "Suggest" drafts.

## Before and after
| | Before (master 51b394270) | After |
|---|---|---|
| Name on the waiting first-draft card | asked again (NEXT) | not asked; NEXT moves on, or asks for the Approve |
| Template helpline/hours already in notes or exact answers | asked again | done |
| Phone saved as an exact answer | ticks "Something it knows" | doesn't |
| Copilot asks Going deeper 3 before 1 | allowed | refused, ask NEXT |
| Turn ends "still being read" after unlock | stalls | one carry-on, another when reading finishes |
| "It's all in the PDF" (hours) | `facts_not_given` | proposed, card quotes the document |
| Language recommendation | anchored on current English | block says recommend from who it serves |
| First draft `instructions` | replaces template lines | template lines kept first |
| `add` of an existing question | second copy, English only | change of that one, hi + hi-latn drafted |
| New tests | none | be 19 (`interview-rx1-c8.spec.ts`); web 3 (`InterviewScreen.test.tsx`); 4 eval cases |
| Related be specs (interview, tools, orchestrator, batch, grouped, action, knowledge-tools, config-registry, capability-guide, lever-reach, ox1 evals, eval tests) | passing | 20 suites, 345 passed, 0 failed |
| web `InterviewScreen.test.tsx` | 14 passed | 17 passed |
| ally-be full typecheck | — | clean |

## How to test
- `cd ally-be && JEST_MAX_WORKERS=1 npx jest src/assistant-copilot/test/interview-rx1-c8.spec.ts src/assistant-copilot/test/interview-state.util.spec.ts src/assistant-copilot/test/assistant-copilot-interview.service.spec.ts src/assistant-copilot/test/assistant-copilot-tools.service.spec.ts src/assistant-copilot/eval/test --forceExit`
- `cd ally-web && npx vitest run apps/ally-admin-dashboard/src/components/assistant-interview/__tests__/InterviewScreen.test.tsx`
- **Manual, scratch:**
  1. Answer the first question with "A helpline for students called Saathi, number +91 20 4860 2525, open 10am–6pm".
  2. The first-draft card appears and the next question is the language, not the name. Leave the card unapproved: the name is never asked.
  3. Upload a PDF at the knowledge step: the interview asks the next question without waiting.
- **Manual, template (Helpline):** put "Open 10am to 6pm" in Notes. The hours question is shown done.

Manual: proposal 4ef09554-847c-489a-a2e9-a608da5f0a01
