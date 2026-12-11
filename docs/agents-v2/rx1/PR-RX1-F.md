# PR RX1 family F: the stack, raw SQL, and errors that lose their reason

Part 2, family F of RX1 (the family D-F-G-K findings file). Each fix started with a test that failed on master.

## What changes

### F1. Raw SQL against the real schema
- **Check my bot** (`assistant-copilot/check/check-reader.service.ts`) failed with `column "createdBy" does not exist`. It now reads `created_by AS "createdBy"`.
  - **A second bug in the same method, found by the new spec:** `counts()` failed with `subquery uses ungrouped column "c.chatbot_id"`. The shared `BOOKING_STEP` fragment reads alias `c` as the question's conversation, but inside that subquery `c` named the outer, grouped row. The outer alias is now `o`.
- **The template plan card** (`bot-draft/templates/plan.service.ts`) failed with `column "created_at" does not exist`. It now orders by `"createdAt"`.
- **Postgres specs now run in CI.** The new job "Jest (Postgres specs)" in `test-ally-be.yml` starts `postgres:14`, builds, migrates, and runs every `*.pg.spec.ts` one suite at a time. Before this, all `describePg` suites were skipped in CI.
- **No more hung runs.** A suite that failed before closing kept the shared advisory lock, so every later suite waited until jest's 300 s timeout. `openTestDataSource` now waits at most `PG_SPECS_LOCK_WAIT_MS` (default 120 s) and then fails with a clear message.
- **Quarantined suites, for you to assign.** 15 pg suites fail on master on a freshly migrated database. They never ran in CI and drifted from the code. They're listed in `ally-be/scripts/pg-specs-quarantine.txt`, each with its first error, and the CI job leaves them out until someone fixes them.
  - 3 WhatsApp suites (`wa-setup`, `wa-setup-gupshup-own`, `message-templates-gupshup`) drop tables and replay old migrations, so they need a database of their own. On a shared one they fail half-way and leave `wa_messages` dropped for every later suite. That was the cause of the hang above.
  - 12 others: their mocks or expected values are older than the code. Two examples: `inbox` and `dashboard-parity` mock `accessibleChatbotIds` as `null`, and it now always returns a list. I checked the two crash-looking ones (Inbox, dashboard): both are test mocks, not product bugs. The other ten I only triaged by their first error.
- **One stale spec updated, not quarantined:** `lists-owner` expected the person picker to show "Visitor · 4821" for a WhatsApp contact. TF1 round 2 (Saathi B-4) decided the owner sees the number, as in the Inbox, so I updated the spec and the method's comment to match. **If that decision should be reversed for this picker, say so.**
- **New rule** in `ally-be/CLAUDE.md` (and `AGENTS.md`): raw SQL needs a Postgres spec.
- **Not in this PR:** the Course Copilot `isReview` query (`course-copilot-learner-results.service.ts:279, 316`). It has its own PR, as condition 10 asked.

### F2. Uploads say which step failed
- One flow, `uploadKnowledgeFile` in `knowledge-book/upload.ts`, is now used by all five places that add a file: Knowledge → Add knowledge, the copilot's attach, Home's documents list, onboarding sources, and the onboarding draft upload.
- Each failure says which step failed and why. **Needs approval:**
  - "Couldn't prepare the upload: ‹server's reason›"
  - "The file didn't reach storage (‹S3 code›)." or "The file didn't reach storage (blocked by the browser)."
  - "Saved the file, but couldn't add it: ‹server's reason›"
- In dev builds, a storage failure also logs the upload host to the console.
- `ally-be/scripts/localstack-cors.sh` gives an off-Docker LocalStack the same bucket CORS rule that Docker's setup job sets. This was the te1 cause.

### F3. The server's reason reaches the screen
- `CustomExceptionFilter` now passes `heading`, `code`, `field` (strings) and `values` (an object) from an error's response object. Before, it kept these only when the error carried an `errorCode`. Nothing else in the response object is passed.
- The media library shows the server's message when there is no heading. Before, it showed "We couldn't open this file…".
- Home's Apply lists each change that wasn't applied, with its reason. Before, it showed a bare "failed".

## Before and after
| | Before (master c9cf8454c) | After |
|---|---|---|
| Check my bot | 500, `column "createdBy"`, then `ungrouped column` | works |
| Template plan card | 500, `column "created_at"` | works, lists in the order they were made |
| `describePg` suites in CI | all skipped | 30 suites, 330 tests run and pass; 15 quarantined (see below) |
| pg suite after a failed one | hangs to 300 s | fails after 60–120 s with the reason |
| Upload refused by storage | "Check your connection, then try again." | "The file didn't reach storage (AccessDenied)." |
| Media refusal without a heading | "We couldn't open this file…" | the server's message |
| Apply with refused fields | "failed" | each field and its reason |
| New tests | none | 2 pg (plan order, check counts), 3 filter, 6 upload steps, 1 media, 2 Apply |

## Conflicts merged from master
None. `origin/master` merged cleanly on 11 Dec.

## How to test
- **Check my bot:** open a bot's copilot, choose Check my bot: you get the week's numbers, not an error.
- **Plan card:** install a template with two lists. Its plan card shows both, in the order they were made.
- **Upload:** in an off-Docker stack without CORS, add a PDF in Knowledge: "The file didn't reach storage (blocked by the browser)." Run `./scripts/localstack-cors.sh <endpoint>` and try again: it uploads.
- **Media:** upload a video over the length limit: the message names the length.

Manual: proposal 6c817e97-33a1-413a-b1e2-045a2f34e024
