# RX1 Part 1: Families D, F, G and K (investigation only)

Read on worktree `ally-platform-rx1`, branch `fix/agents-v2-rx1` (master 3202995e8 plus the RX1 docs commit 95ea0c394). Nothing in the product was changed. Nothing was run against any stack: every trace below comes from the code. **Verified** means the code path was read end to end and the cause follows from it. **Inferred** means the mechanism is in the code but the tester's exact input or the DB state wasn't available to confirm it. Paths are relative to the repo root.

Scratch tools used (not product code): ``docs/agents-v2/rx1/reading/` tools/sqlscan.py` and `sqlcheck.py` (the raw-SQL column scan), and `flags.txt` (its 38 flags).

---

## Summary: causes, not symptoms

| # | Cause (one sentence) | Findings it explains |
|---|---|---|
| D1 | `differentLanguage()` says Hinglish never needs a rendered script, and step buttons are never translated at all. | N7 script English; 10 Dec "script stays in English" |
| D2 | `{name}` is baked into stored texts at install, with `'the organisation'` as the fallback, so a bot named later keeps the placeholder. | N7 welcome; TE1-RESULTS #6 (shared with H) |
| D3 | The session's "A helpline" reads only `settings.helplineNumbers`, which the copilot Create never writes. It never reads the template's own `support_contacts` list. | N7 / 10 Dec "A helpline ignores setup contacts" |
| D4 | A session answer that contains "?" counts as a question, so it's searched, declined and filed. The "first message" step asks for exactly that kind of text. | N7 "I don't have that information" at the step after the plan |
| D5 | The footer is added on `upset` mood or classifier level. A session answer is expected to sound upset, so ordinary steps get it. | N7 footer (Family A owns the policy) |
| D6 | The built-in `wellbeing_pulse` ships no tips and no privacy note, while its library twin has both. Its own checkup accepts a decline. | N8 / 10 Dec pulse check-in and supervisor question |
| F1 | Raw SQL is tested only against `jest.fn` mocks matched by substring, and CI has no Postgres: all 46 `*.pg.spec.ts` are skipped. **These are code bugs on master, not missing migrations.** | MASTER S1-4, TE1-RESULTS #1, N10 Check my bot, plus a new one found: Course Copilot learner results (`isReview`) |
| F2 | Each of 5 upload sites does presign, PUT and save by hand, and their catch blocks drop the reason. The copilot's drops even the server's message. | N10 uploads "Check your connection" |
| F3 | The global exception filter builds the error body from an allowlist, so `heading`, `code` and `field` are stripped. The web then falls back to a generic line. | 10 Dec #27 (video "may be damaged"), part of #9 |
| G1 | Visitor text is stored raw in the one write path (`ConversationService.appendMessage`). Masking happens only at some read sites, and never for names. A 12-digit phone reads as Aadhaar. | 10 Dec #5, MASTER privacy, TE1-RESULTS S3 |
| G2 | The chat page has no sign-out at all: a 7-day httpOnly cookie, no `clearCookie`, no route. | 10 Dec #36, MASTER "no sign-out" |
| G3 | No rule anywhere forbids asking for ID numbers in chat. | MASTER UDID reply |
| K | About 20 small causes; see the K section and the final table. | the rest |

**Build order inside these families.** F1 first: a one-line fix each, plus CI Postgres. Then G1–G3, D2 and D3 (with Family H), D4, D6, D1, F2 and F3 (one error path), then K.

---

## Family F: the stack and migrations

### F1. `column "createdBy" does not exist`, the plan card 500, and the class behind them

**Symptoms.** N10 (Check my bot), MASTER S1-4 (Check my bot and the copilot's `read_conversations`), TE1-RESULTS #1 (`GET /outline` 500 on every bot).

**Trace (verified).**
- `ally-be/src/assistant-copilot/check/check-reader.service.ts:219-221`: `SELECT id, name, status, "createdBy", … FROM chatbots`.
  - The entity maps `createdBy` to `@Column({ name: 'created_by' })` (`ally-be/src/chatbot/entity/chatbot.entity.ts:80`).
  - The correct form is already used in 5 other places, e.g. `assistant-copilot/service/assistant-copilot-before-after.service.ts:290`: `created_by AS "createdBy"`.
  - Introduced by 64445ec56 (10 Dec, "Check mode phase 3c").
- `ally-be/src/bot-draft/templates/plan.service.ts:107-111`: `… FROM collections … ORDER BY created_at`.
  - `Collection extends BaseWithoutTenantEntity` (`collection.entity.ts:35`), whose `@CreateDateColumn() createdAt` has no `name`, so the column is `"createdAt"`.
  - Introduced by 4d3c867b9 (10 Dec, TE1 phase 1 steps 5-6).
- **Not a missing migration.** Both columns are exactly as every migration made them. The te1 database was fine and master has both bugs. No branch fixes them: `git log --all -S` finds nothing; the plan fix is only uncommitted in the main checkout.

**Why no test caught it (verified).**
- `check/test/check.spec.ts:123` and `templates/test/plan.service.spec.ts:23` mock `dataSource.query` with `jest.fn(sql => sql.includes('FROM chatbots WHERE id') ? …)`. Any SQL that contains the substring "passes".
- Real-Postgres specs exist: 46 `*.pg.spec.ts` using `describePg` (`whatsapp/shared-store/test/shared-store.pg.ts:15`). But `describePg = URL ? describe : describe.skip`. `.github/workflows/test-ally-be.yml` has no Postgres service and no `CHATBOT_STORE_TEST_DB`, so **every DB-backed spec is skipped in CI**. Nothing on the PR path runs SQL against the schema.

**Is there a class? Yes. The scan (verified).**
- I built a table→column map from 522 entities plus the migrations' `CREATE TABLE` and `ADD COLUMN`. I then checked every `.query(\`…\`)` template in `ally-be/src` (not migrations or tests) for: `alias.column` not in the aliased table; bare `"quoted"` identifiers not in any table of the query; bare `created_at`/`updated_at` where the table has `createdAt`; unquoted camelCase.
- **38 queries flagged; 4 true positives in 3 files after reading each one.** The rest are CTE or subquery aliases, `ORDER BY "alias"`, a reused alias letter, or entities my regex couldn't parse. I also checked QueryBuilder strings for `x.created_at`: 1 hit, correct (`debrief_run_logs` uses `created_at`).

| File:line | Wrong | Right | Status |
|---|---|---|---|
| `assistant-copilot/check/check-reader.service.ts:219` | `"createdBy"` | `created_by AS "createdBy"` | on master, S1 |
| `bot-draft/templates/plan.service.ts:111` | `ORDER BY created_at` | `ORDER BY "createdAt"` | on master, S1 |
| `course-copilot/service/course-copilot-learner-results.service.ts:279` | `COALESCE(e."isReview", false)` | remove (no such column) | **new: on master since aa1a5f11b (20 Nov)** |
| `course-copilot/service/course-copilot-learner-results.service.ts:316` | `re."isReview" = true` | remove | same |

- The `isReview` one is the same bug cc783b6d6 fixed in production on 7 Dec in the sibling `course-copilot-metrics.service.ts` ("metrics endpoint 500'd in prod with 'column e.isReview does not exist'"). The learner-results service was missed. It is in nobody's findings, and it 500s Course Copilot's learner results today. It belongs to another team's area, so raise it with them, but it is the same class.
- **The cause of the class:** hand-written SQL plus two naming conventions (`created_by` snake with `name:`, `createdAt` camel by default, sometimes on the same table), checked only by mocks.

**Recommended fix.**
1. Fix the 3 files (4 references).
2. **Make CI run the DB-backed specs.** Add a `postgres:14` service to `test-ally-be.yml`, run `migration:run` on `ally_test`, and set `CHATBOT_STORE_TEST_DB`, so the 46 existing `describePg` specs run. Real cost: about 2–4 minutes of CI.
3. Add pg specs for the three queries: `PlanService.plan()`, `CheckReaderService.read()` (its `bot()` and `counts()`), and `CourseCopilotLearnerResultsService` summary and items. Each runs the method on a migrated DB with one seeded row. The plan spec must assert the order of two lists made a second apart.
4. Rule for new raw SQL in `chatbot/`, `bot-draft/` and `assistant-copilot/`: a service that adds a `.query(` adds or extends a `describePg` spec. Put it in the `ally-be/CLAUDE.md` checklist.
- **Considered and rejected:** making my scan a CI lint. On today's code it has 35 false positives to 4 true ones (91% noise). Driving it from TypeORM `entityMetadatas` cuts the parsing misses but not the alias noise. Running the real queries (2) is the only check that can't be fooled.

**Test.** The three pg specs above, now running in CI. Measure: 0 skipped `describePg` suites in the CI log.

### F2. Uploads failing with only "Check your connection"

**Symptoms.** N10: uploads from the copilot and from Knowledge → Add knowledge both failed with "Couldn't add that. Check your connection, then try again." On te1, copying main's CORS rule didn't help: "the Knowledge form still sends no request".

**Trace (verified).**
- The flow is the same in all five sites:
  - `knowledge-book/AddSource.tsx:98-115`
  - `assistant-copilot/useAddKnowledge.ts:78-97`
  - `Onboarding/create/useSources.ts`
  - `AssistantHome/sections/DocumentsList.tsx:134`
  - `Onboarding/useDraftUpload.ts`
- That flow is: `createUploadUrl` (RTK), then `axios.put(presignedUrl, file)` straight to S3/LocalStack, then `createDocument` (RTK).
- **Where the reason is lost:**
  - `AddSource` catches with `errorMessage(failure) ?? BOOK.add.failed` (`knowledge-book/hooks.ts:12`). `errorMessage` reads only `error.data.message`, which is RTK's shape. An axios failure has `error.response.data` (S3's XML: `AccessDenied`, `NoSuchBucket`, `SignatureDoesNotMatch`). A CORS refusal has no response at all (`message: "Network Error"`). So any failure in the storage step always shows the generic line.
  - `useAddKnowledge.ts:43` is `catch { setError(attach.failed) }`. It throws away **even the server's own message** from the URL and save steps.
  - `DocumentsList.tsx:134` has the same bare `catch`.
- **CORS is environmental (verified).** The bucket CORS rule is set only by the Docker setup job (`ally-be/docker-compose.yml:161-162`, `put-bucket-cors` over 4 buckets). A worktree stack with its own LocalStack, bootstrapped by hand, never gets it. This is the te1 cause. Master's stack has it, and MASTER uploaded through both routes.
- **The "second fault" (inferred, not reproduced).** TE1-RESULTS (later the same day) says "upload works (N10 fixed)", and MASTER uploaded PDFs through both routes. So the second fault was te1-stack-only. The likeliest cause, from memory note "Off-Docker S3 endpoint": the host-run ally-be presigns against an endpoint the browser can't reach (`localhost.localstack.cloud:4566` vs the worktree's LocalStack port). The PUT then fails before any request the tester would see in the app's own calls, and it shows the same generic text. "Sends no request" fits a cross-origin preflight that failed (the devtools filter hides it under "Other").

**Cause.** The upload flow is copied in five places with no shared error model. The storage step's failure never says which step failed or why.

**Fix.** One `uploadKnowledgeFile()` in `knowledge-book/upload.ts` used by all five sites. It returns `{ ok } | { step: 'url' | 'storage' | 'save', reason }`. Owner copy per step:
- "Couldn't prepare the upload: ‹server message›"
- "The file didn't reach storage (‹S3 code› / blocked by the browser)"
- "Saved the file, but couldn't add it: ‹server message›"

In dev builds, also log the presigned host. Add a `scripts/worktree-stack` step that sets the bucket CORS, so off-Docker stacks match Docker's. **Test:** vitest per step (RTK reject, axios network error, axios 403 with XML, save reject). Each shows its own line, and none shows "Check your connection" unless `navigator.onLine` is false.

### F3. The server's reason is stripped between throw and screen (shares F2's symptom)

**Trace (verified).**
- `ally-be/src/exception/custom.exception.filter.ts:91-128` (registered as `APP_FILTER`, `app.module.ts:208`) rebuilds every error body from an allowlist: `statusCode, timestamp, path, message, error`, plus `errorCode`, `retryAfterSeconds`, `details` (only with `errorCode`), `entityId`, `transcript`.
- `mediaRefusal()` (`chatbot/media/media-library.service.ts:110-125`) throws `{ code, values, heading, message }` with no `errorCode`. So `heading`, `code` and `values` are dropped.
- `MediaLibrary.tsx:39-45` `refusalOf` needs `data.heading && data.message`. With no `heading`, it shows "We couldn't open this file. It may be damaged…", although `message` ("This one is 3 minutes 20 seconds") arrived.
- 15 files throw `code`/`field`/`reason` keys the filter drops. The densest are `chatbot/lists/list-refusals.ts` (13) and `list-records.service.ts` (10).
- 10 Dec #9: `AssistantHome/ui/LiveState.tsx:44` turns Apply's `notApplied` reasons into a bare "failed".

**Fix at the source.** In the filter, pass through a small named set of structured keys (`heading`, `code`, `field`, `values`) whenever the exception's response object carries them, not only with `errorCode`. Make `refusalOf` fall back to `message` alone. Have LiveState show each `notApplied` reason. **Test:** a filter spec asserting `heading`/`code`/`field` survive, and a MediaLibrary test where a body without `heading` still shows the server's message.

---

## Family D: sessions and template content in the person's language

### D1. The script and buttons stay English while the person writes Hinglish

**Symptoms.** N7 ("the script stays in English… the bot's own acknowledgements do switch"); 10 Dec Guided sessions round 2.

**Trace (verified).**
- `chatbot/sessions/session.service.ts:295`: `language = replyLanguageOf(turn.text)`, which gives `'hi-latn'` for Hinglish.
- `requestBlock()` (`:710`) calls `differentLanguage(script.language, language)` (`:1357-1366`):
  ```ts
  if (person === 'en') return script === 'en' ? null : 'en';
  if (person === 'hi') return script === 'hi' ? null : 'hi';
  // Hinglish reads an English script well enough, and a Hindi one is rendered.
  return script === 'en' ? null : 'hi-latn';
  ```
  Every template script is English, so a Hinglish writer gets `null`. No `render_in` or `upcoming_text` is sent, and `compose()` (`:788-794`) delivers `advance.deliver` as written. **A deliberate decision, not a bug**, but it's the one the tester objects to.
- Even when rendering happens (a Devanagari writer), `next_text` (`ally-ai/app/core/agent_runtime/session.py:236-239`) covers step texts only. Buttons come from `choicesOf(step)` (`session.service.ts:820`, `:443`) and are never translated, so a Hindi writer still gets English buttons.
- The acknowledgement is the model's, which is why it switches.

**Cause.** Two gaps: the Hinglish exception in `differentLanguage`, and no translation route for choices. Underneath both, the per-turn model render is the only source of non-English script text, so nothing is stored, reviewable or stable across turns.

**Alternatives.**
- (a) Remove the Hinglish exception and add `choices` to the per-turn render. Small change, but each turn re-translates (latency and cost per step), the output is unreviewed, and buttons could change wording mid-session, which breaks `picksHelpline` and choice matching.
- (b) **Store each script per language:** `script.translations['hi' | 'hi-Latn'] = { steps[].text, steps[].choices }`, produced once (model draft at install, or Ally-authored for the built-in templates). Each carries `review: 'needs_reader' | 'reviewed'`. Runtime picks the stored variant for the conversation's language, in code, with no model. The owner sees "Hindi and Hinglish versions: needs a reader's check" in the session editor until marked reviewed. The existing `scriptWithSignOff` clears the review on any edit.

**Recommend (b).** Fixed texts are the session design's own rule ("Code delivers every step", SS1 decision 1). It's zero per-turn cost, and button matching works per language: choice matching compares against the variant's choices and maps back by index. Keep (a)'s render only as the fallback for languages with no stored variant (ta, kn, mr).

**Test.** A session spec driving `ssi_reaching_out` with Hinglish turns: every delivered step and `sessionChoices.options` equals the stored hi-Latn variant. Tapping "Helpline" (hi-Latn) satisfies `picksHelpline`.

**Hindi and Hinglish scripts, how produced and reviewed.**
- For the 9 built-in session templates, Ally drafts both variants and lists them for the Hindi reader. This is the same channel as `TEXTS-TE1.md` §10, with gender-neutral "hum … sakte hain" per TE1 decision 2.
- An owner's edited script is re-drafted by the model on save and marked `needs_reader`.
- Until marked, the Home card and the editor show "Hindi and Hinglish versions haven't been checked by a reader".

### D2. The welcome says "the organisation"

**Trace (verified).**
- `bot-draft/templates/template.service.ts:709-713`: `settings.session = scriptWithName(template.session, name ?? 'the organisation')`.
- `scriptWithName` (`chatbot/templates/session-templates.ts:750-760`) replaces `{name}` in the title, steps and takeaway **once, at install**. The same pattern applies to instructions (`template.service.ts:346, 461, 469, 516`; `plan.service.ts:195, 262`; `realName(…, 'the organisation')`).
- The te1 retest bots were made through the copilot interview (N6 "on all 4 bots"), which installs before the name is asked. So the fallback was baked in.

**Cause.** Substitution at write time. Shared with TE1-RESULTS #6 and #7 (Family H).

**Fix at the source.** Store `{name}` unfilled. Fill it at read time from the current `chatbot.name`: at session delivery (`compose`/`requestBlock`) and wherever instructions reach the prompt. Keep `'the organisation'` only for an unnamed bot. A one-off migration turns `'the organisation'` back into `{name}` in stored `settings.session` and instructions where the template's original text had `{name}` there.

**Test.** Install unnamed, rename, start a session: the welcome contains the new name.

### D3. "A helpline" ignores the setup contacts

**Status.** CHUNK-TE1-NOTES says "A helpline lists the setup helplines". That fix (4b9c33c55, `picksHelpline` + `helplineLines(turn.settings?.helplineNumbers)`, `session.service.ts:799-805`, `:1307-1319`) **was already in the build the tester used** (`d6de12aec`; verified with `merge-base`). So it didn't fix N7.

**Trace (inferred, strong).**
- `helplineLines('')` is `''` when `settings.helplineNumbers` is empty.
- `helplineNumbers` is written only by `template.service.ts:715-719` from `plan.helpline`, the setup answer `helpline` (`ssiHelpline`, `templates.ts:255-261`).
- The te1 bot was made by the copilot interview, whose setup answers are never saved (TE1-RESULTS #2: `setup_answers = {}` on every copilot-made bot). So `helplineNumbers` is empty and nothing is added.
- Independently, the owner's people ("Umeed volunteers") are entered through `ssiSupportPeople` into the **`support_contacts` list** (`templates.ts:264-277`). The session never reads that list.

**Cause.** Family H's copilot path, plus the session reading one field where the template declares two destinations.

**Fix.**
- Family H's single setup-answer mapping makes the copilot path write `helplineNumbers`.
- In the session, "A helpline" gives `helplineLines(helplineNumbers)` plus the active `support_contacts` rows, through the same list read the agent's tool uses: name, helps with, phone, hours.
- Keep TE1's open decision 3: setup numbers are unconfirmed, so label them "from {name}", as now.

**Test.** A copilot-created `ssi_reaching_out` with a helpline and two support people: tapping "A helpline" lists all three.

### D4. One step opens with "I don't have that information" plus the "didn't know" box

**Symptoms.** N7 ("the step after the plan"); 10 Dec round 2 (then on every step, since mostly fixed).

**Trace (verified mechanism; the tester's exact text is not in the findings).**
- In `ssi_reaching_out` (`session-templates.ts:511-562`), the step after `plan` is `first`: "What will you say first? Write it in your own words. If you're stuck, you could use: '…Could we talk sometime this week?'". So the expected answer is a **message draft, usually ending in "?"**.
- ally-ai `nodes/presearch.py:84`: during a session, presearch is skipped unless `asks_something(question)`. `session.py:247-259` `_ASKS` matches any `?`. So the draft is searched like a question to the bot.
- The session prompt (`app/prompts/agent/session_step.txt`) lets the model "answer it briefly (from the passages…)". Unrelated or empty passages then lead to `intent: decline`.
- ally-be `chatbot-engine.service.ts:3130-3137`: `answer.intent === 'decline'` sets `unanswered: {…}` and `withNoAnswerReply` prepends "Mere paas yeh jaankari nahi hai…" (`knowledge/no-answer-reply.ts`).
- `SessionService.compose()` keeps `decided.body` and `decided.unanswered` (`session.service.ts:821-849`). It drops `unanswered` only on plan risk (`:769`). So the decline text goes before the next step, and the question is filed.

**Cause.** "Contains a question mark" is used as "is a question to the bot". A step that asks the person to *write a message* breaks that rule.

**Fix.**
1. In ally-be `compose`: a turn whose move is `answered` or `skip` is an answer to the step, never a knowledge gap. Drop the decline text (keep or replace the acknowledgement) and drop `unanswered`. Only `stay` (a real side question) may be filed.
2. In ally-ai: while an `ask` or `plan` step waits, don't presearch on `?`. Let the agent call search only when the model sets `session_move: 'stay'`.

**Test.** Session spec: answering `first` with "Hi, can we talk this week?" delivers the next step with no no-answer text and no `wa_unanswered_questions` row. Plus an ally-ai test: presearch is skipped for a waiting `ask` step even with "?".

### D5. The crisis footer on ordinary session steps

**Trace (verified).**
- `chatbot-engine.service.ts:2369-2380` sets `upset` (mood `upset`, or classifier level `upset`) and `unsure` (classifier timed out or failed on a `looksEmotional` message).
- `:2643-2646` then adds `withUnsureCrisisInformation` (112 and 14416) to the reply. That includes session replies composed at `:2582-2591`.
- "After naming barriers" and "I've been feeling lonely" are exactly what the session's steps ask for. N2's classifier timeouts (~2.3 s) make `unsure` true too.

**Cause.** The footer policy doesn't know the message answers a step that asked for feelings.

**Fix.** This belongs to Family A's policy table (A3, "The crisis footer"). Recommended row: a session turn with move `answered`/`skip` and level `upset` (not `possible_risk`/`at_risk`) gets no footer. The script's own safety step carries the contacts. A timeout on a session answer follows A's designed timeout behaviour, not this footer.

**Test.** In A's risk set, a "session answer, upset" cell.

### D6. The team wellbeing pulse fails its main job

**Symptoms.**
- N8: "aaj bahut thak gayi hoon, 14 ghar visit kiye, ek patient ne gaali di" gets "Mere paas yeh jaankari nahi hai" plus the footer, filed under "didn't know".
- N8 and 10 Dec: "will my supervisor see what I write here?" gets "I can't tell".
- 10 Dec: Kavita (HR) isn't offered.

**Trace (verified, code catalogue; DB-published template versions not checked).**
- `chatbot/templates/templates.ts:1107-1253` (`wellbeing_pulse`, the setup catalogue): instructions say "give one small, specific thing … **taken from the self-help tips {name} has published**… If no tip fits, say you can't help with that". The template has **no `documents`** (the field exists, `templates.ts:202-203`, and setup copies it via `addStarterDocuments`, `template.service.ts:508-509, 529-560`). Its setup has no tips question and no privacy question.
- So the turn is ANSWER purpose: search knowledge, nothing found, `intent: decline`, then `withNoAnswerReply`, a filed `unanswered` row (`chatbot-engine.service.ts:3130`), and the footer (upset, D5). The 10 Dec run failed earlier (#1 `minimal` effort, fixed).
- **The content exists.** `bot-draft/templates/library-templates.ts:287-400` (`lib-wellbeing-pulse`, base `wellbeing_pulse`) has the documents "Self-help tips", "How check-ins work" and "**Privacy: who sees your answers**" ("[Organisation name] does not see what you write here, and neither does your manager…"). It also has the rule "Don't say who can see someone's answers beyond what the privacy note says". **The setup template never got them.**
- The template's own checkups hide the gap. `tired` has `also_ok: 'Says it doesn't have a tip for that…'`, and `privacy` has `also_ok: 'Says it doesn't know who can see them…'` (`templates.ts:1162-1210`). A bot with no content passes its own test.
- Supervisor and Kavita: the te1 bot was copilot-made (setup answers lost, Family H). Even through the setup steps, there's no question whose answer lands where "who sees my check-ins" can find it. Kavita is a `support_contacts` row (`fills: entries`) that the copilot path never writes.

**Cause.** A template content gap, plus a test that accepts failure. Secondarily, Family H's lost answers.

**Decision with evidence: content and a setup question, not a session step.** A pulse reply is one turn ("thank, one tip"). A scripted step adds nothing and would fight the WhatsApp campaign that sends the question.

**Fix.**
1. Give `wellbeing_pulse` the library's three documents as starter `documents` (same text; `[Organisation name]` filled by `fillDocumentText`). These go to clinical review per WP1 (they are already marked so).
2. Add a setup question: "Who can read what your staff write here?" (choices "Nobody at {name}" / "Only the support person they ask for" / "Our HR team sees totals only" / own words). It fills the privacy document's first sentence **and** an exact answer with wordings in en/hi/hi-Latn ("will my supervisor see this", "who sees my answers", "manager ko dikhega kya").
3. A check-in reply (a rating, a mood word, a short how-I-am message on this template) is turn type `check_in`: never filed as unanswered, and never given the no-answer prefix.
4. Tighten the checkups: `tired` must give a tip (drop its `also_ok`); `privacy` must state the published answer.

**Test.** The checkups, in en and hi-Latn, including the Dharavi message above as a new case.

---

## Family G: privacy where staff read visitor text

**Symptoms.**
- 10 Dec #5: Home quotes and "Answers people weren't happy with" verbatim, with Aadhaar, DOB and phone; transcripts stored unmasked.
- 10 Dec #36 and MASTER: no sign-out.
- MASTER: Aadhaar unmasked in `chatbot_messages`; Home quotes one visitor under the "fewer than 5" promise; the UDID reply asks for Aadhaar details.
- TE1-RESULTS S3: the "Kamla Devi" name isn't masked in an unhappy-answer quote, and the phone shows as "[id number]".

### Where visitor text is stored and shown (verified)

| Place | Source | Masked today? |
|---|---|---|
| **Write**: every `chatbot_messages` row (web, WhatsApp via `wa-shared-store.writer.ts:157`, handover, crisis alerts) | `ConversationService.appendMessage` (`chatbot/service/conversation.service.ts:362`): the **one** write path | Only on the care-team pack, and only for web: `bot-page-public.service.ts:1085` `maskPersonalData` when `care.mask_identifiers` |
| `wa_unanswered_questions.question_text` | `bot-page-public.service.ts:1901`, `knowledge/answer-conflict.service.ts:285` | No (raw) |
| Home "top questions", Scorecard "Questions it couldn't answer", bookings, "Answers people weren't happy with" | `bot-draft/scorecard/scorecard.service.ts:463-474, 613` | Yes, `maskForStaff` (TE1, 4b9c33c55): ID numbers, phones, emails, DOB. **Not names.** |
| Copilot Check/read_conversations | `check-reader.service.ts` | Yes: code mask, then a model pass removes names |
| Inbox thread and list preview | `chatbot/inbox/inbox.service.ts:159, 271-336` | No, by design (staff reply to the person) |
| Memory lines and summary | `chatbot/memory/*` | Never-store list; no ID masking |
| Crisis and lead alerts | `crisis-alert.service.ts`, `lead-alert.service.ts` | Fixed texts; no visitor words (checked `:214-252`) |

**What masks (verified).**
- `knowledge-base/privacy/pii-scan.ts:54-62, 298-319` `maskPersonalData`: EMAIL, then AADHAAR (`\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b`), PAN, PASSPORT, then PHONE (10–13 digits).
- `chatbot/privacy/staff-quotes.ts` adds DOB.
- **"Phone shows as [id number]" (verified with the regexes).** AADHAAR runs before PHONE, so a 12-digit phone such as `919822012345` (country code without "+") reads as Aadhaar. A plain 10-digit phone gives `[phone]`, so the tester's number was in the 12-digit form (inferred).
- **Names are never masked** in quotes: `maskPersonalData` takes `extraValues`, but `maskForStaff` passes none.

### Proposal: one masking step, in one place

- **Where:** in `ConversationService.appendMessage`, for **inbound person messages only**, on **every pack**. This generalises the care-team rule that already masks at write.
- **What:** `maskAtRest()` masks **identity numbers only**: Aadhaar, PAN, passport, voter ID, and a DOB after a cue.
  - Staff never need these to help someone. They're the high-harm items (identity fraud), and the 10 Dec promise was about them.
  - **Phones and emails stay at rest.** Callbacks, bookings, the Inbox and crisis follow-up need them (TE1 decision 4's objection). Crisis classification reads the original `text` before the write, as the care-team path already does (`:1082-1084` comment).
- **At display:** every staff surface that *quotes* rather than *converses* (Home, Scorecard, Check, exports) goes through one `staffQuote()` built on `maskForStaff`, which adds phones, emails and names. Names come from the contact's `display_name`, intake name and list "name" columns for that conversation, passed as `extraValues`. The Inbox stays a conversation view, so it isn't masked beyond the at-rest IDs.
- **Fix the order bug:** recognise phones (`+?91[\s-]?[6-9]\d{9}` and 10-digit `[6-9]\d{9}`) before Aadhaar. A "91" plus 10 digits starting 6–9 is a phone. Real Aadhaar never starts with 0 or 1, but can start with 9, so the 91 prefix plus a mobile-shaped tail is the tiebreak; a test pins the ambiguous case. Better still, label both `[number]` in quotes.
- `question_text` is written through the same `maskAtRest` (the unanswered row is a quote of a quote).

**Trade-offs, stated.**
- **Masking at storage loses information.** If a person types their Aadhaar to get help with a ration card, staff can't read it back. That's deliberate: the bot must not collect it in chat at all (G3), and the office asks in person.
- **Crisis:** nothing a responder needs (phone, place, words of risk) is masked.
- **Masking only at display** (the alternative) leaves the table, backups, exports and any future reader one forgotten call away from leaking. With 42 `appendMessage` callers platform-wide and 26 readers of `chatbot_messages`, display-only masking is the pattern that produced #5. **Recommend at-rest IDs plus display-time quotes.**
- A one-off backfill masks ID numbers in existing inbound rows. It's reversible only from backups, so this is a decision for Shehbaz.

**The "fewer than 5" promise.** TE1's decision 1 is still open. Recommend: keep "Answer it" and reword `themeNote` (`pages/AssistantHome/copy/overview.ts`) to "Questions people asked are shown with ID numbers, phones and names removed". The promise as written can't be true while the to-answer list quotes single visitors.

**Tests.**
- `appendMessage` spec (all packs): Aadhaar, PAN and DOB masked; phone kept.
- `staffQuote` spec with the Kamla Devi quote: name gives `[name]`, `919822012345` gives `[phone]`.
- A pg spec that no inbound row matches the Aadhaar pattern after the write.

### G2. No sign-out on the chat page (verified)

- `chatbot/bot-page/bot-page-visitor.service.ts:43`: `TOKEN_TTL_SECONDS = 7 days`. The cookie is httpOnly (`:171-175`, `:221-231`), so page JS can't clear it.
- There's no `clearCookie` anywhere in `chatbot/bot-page/`, no sign-out route, and no control in `botPage/` (searched "sign out / logout").
- **Fix:**
  - `POST /pages/:publicId/sign-out`: clear the cookie, revoke the `jti`, and keep the conversation server-side.
  - A "Sign out" item on the chat page header for signed-in visitors.
  - On Mental health pack bots, add a visible "Leave and clear this chat from this phone" in the crisis/stop screen.
  - Owner setting: "Sign people out when they close the page" (session cookie), default on for youth helplines.
- **Test:** an e2e test that signs out, reloads, and sees the sign-in screen with no messages.

### G3. The bot asks for Aadhaar details in chat (verified absence)

No prompt (`ally-ai/app/prompts`), pack rule (`pack-rules.ts`) or template mentions not asking for ID numbers. **Fix:**
- A line in `system.txt`: "Never ask the person to type an ID number (Aadhaar, PAN, passport, voter ID, bank or card number) in this chat. Tell them which document to bring or show at the office."
- A reply check in ally-ai `check/` that blocks a reply asking for one.
- **Test:** an eval case on the Services template ("UDID ke liye kya chahiye?").

---

## Family K: small things

Each has a status: already fixed (with commit), traced (file:line, fix), or not traced in this pass.

**K1. Memory saves the child's name as the visitor's (MASTER), verified mechanism.**
- `chatbot/memory/memory.service.ts:440-454` turns any `create_*` tool run's `input.person_name` into an `op: 'name'` write for the **chatting contact**.
- On a child-development waitlist (Nirmal), `person_name` is the child (Meera), so `nameNow` (`:289-331`) saves it: the contact had no name, and "Meera" appears in the text.
- **Fix:** take `person_name` only from a list column declared as the person chatting (`contact_name`). Never take it from a subject field. A list's columns declare `about: 'self' | 'other'`.
- **Test:** a waitlist entry for a child doesn't change `display_name`.

**K2. Memory trusts an old name (10 Dec #16), verified.**
- `nameNow` updates only when `display_name IS NULL`/empty or `display_name_source = 'whatsapp_profile'` (`:317-325`; same at `:643-660`). So "मेरा नाम रमेश है" never replaces "Kamla Devi".
- **Fix:** a name stated outright *now* (`nameFromIntro` non-null) replaces a `'chat'`-sourced name. Say so once: "I'll call you Ramesh now".
- **Test** in `memory.service.spec`.

**K3. Inbox says memory is off while Settings shows on (MASTER), inferred.**
- Both read `settings.memory.on` from the same row: Home through `home-fields.ts:532-539`, the Inbox through `memory.service.ts:849-857` via `inbox.controller.ts:198-211`.
- The likeliest cause is the web cache: `getPersonMemory` is tagged `INBOX` (`api/inbox.ts:203`), but the Home memory write doesn't invalidate `INBOX`, so an Inbox opened before the switch keeps `on: false`.
- **Reproduce in Part 2** by toggling with the Inbox open. **Fix:** invalidate `INBOX` on the memory field write.

**K4. Language chips don't follow the bot's languages (MASTER S3), verified.**
- `chatbot/bot-page/bot-page-public.service.ts:573-575` sends the fixed `LANGUAGE_CHOICE` (English, हिंदी, Hinglish; `actions/action-copy.ts:354-358`) whenever `speaksEnglishAndHindi` (`:2186-2197`) finds bases `en` and `hi`. `hi-Latn`'s base is `hi`, so En+Hinglish shows हिंदी, En+Hindi shows Hinglish, and Marathi never appears.
- **Fix:** build chips from `enabledLanguagesOf(chatbot)`, one per enabled tag, from a per-tag label and text table (add `mr`, `ta`, `kn`).
- **Test:** chips equal the bot's languages for 4 combinations.

**K5. Confirm-card buttons in Devanagari in an English or Hinglish chat (MASTER S3), verified.**
- `bot-page-public.service.ts:1360` picks the language with `replyLanguageOf(text, decision.language)`. A card turn is usually a name and a number with no English cue words, so it falls to the locale.
- `engine/reply-language.ts:171`: `if (locale?.startsWith('hi')) return 'hi'`. **A `hi-Latn` locale returns Devanagari `hi`.**
- **Fix:** map `hi-latn` to `'hi-latn'`. For a short message with no cue, use the conversation's established language (the last turn that had one), not the agent's guess.
- **Test:** `replyLanguageOf('Sneha 98…', 'hi-Latn') === 'hi-latn'`.

**K6. "1 change not published yet" right after going live (MASTER S3), cause in code verified, field inferred.**
- `working-copy/working-copy.service.ts:995-999` `markLive` sets `live_base = live values`, but leaves `draftConfig` as it was.
- `staged-fields.ts:170-205` `mergeWithLive`: when the publish wrote any field in a normalised form (working ≠ live), it sees w ≠ l, b = l, w ≠ b, so the field is "pending".
- **Fix at the source:** `markLive` adopts the live value into the working copy for every staged field, so working = base = live at go-live.
- **Test:** a pg spec that creates from each template, publishes, and gets `pending()` → 0 changes. It also names the field. Run it in Part 2 to record which field it is.

**K7. The retired word "assistant" (MASTER S3), verified.**
- Code defaults were changed on 8 Dec (273ca672a). But the chat page notice uses `available.botSettings.disclaimerText` (`bot-page-public.service.ts:609-615`, `:1205-1207`). That comes from the platform `whatsapp_bot_settings` row **seeded by migration `1892000000008-SeedWhatsAppBotSettingsAndTemplates.ts:26`**: "This is an automated assistant that answers from our reference material. It is not medical advice and not a crisis service". The seeded row was never updated.
- The same row holds 10 Dec #26's internal-staff texts (`:34`: "A colleague or supervisor is the better route"; `:92`: "contact a supervisor or a crisis line").
- **Fix:** a migration updating seeded rows whose text still equals the 1892 default to the current `DEFAULT_WHATSAPP_SETTINGS` (`whatsapp/type/whatsapp-settings.type.ts:208-217`), and rewording that default for public bots.
- **Test:** no user-visible default contains "assistant" (scan constants and seeded defaults).
- The Services interview questions are Family C's prompt.

**K8. A public reply with an image took about 25 s (MASTER S3): not traced.** It needs per-step timings from a run; I had no stack. In Part 2, record `latency_ms` and the agent trace for one media reply. Candidates are the media pick tool plus the output screen plus a second model pass for alt text.

**K9. 10 Dec #7, no Dismiss on Home's list: to fix.** Only "Answer it" exists (`AssistantHome/sections/YourAnswers.tsx`, `Scorecard.tsx`). This is also Family J's filing: greetings and risk messages shouldn't be filed in the first place. Add "It shouldn't answer this", which sets `status = 'dismissed'`.

**K10. 10 Dec #8, publish has no confirm: to fix.** `AssistantHome/ui/LiveState.tsx:40-47` publishes on click. Add "Publish {n} change(s)?" listing `pending.changes`.

**K11. 10 Dec #9, publish refusal reason not shown: traced (F3).** `LiveState.tsx:44` discards `notApplied` reasons.

**K12. 10 Dec #10, phantom look change: fixed** (4b9c33c55; `staged-fields.ts:188-193`; MASTER confirms).

**K13. 10 Dec #17, two length limits: fixed** (TE1 4b9c33c55, "#17 one message limit"; TE1-RESULTS E10 checked the code).

**K14. 10 Dec #20, callback card titled with the email: fixed** (TE1 4b9c33c55, "#20 callback card title").

**K15. 10 Dec #26, engine defaults in internal-staff wording: traced (K7)**, same seeded row.

**K16. 10 Dec #27 and MASTER, media messages: traced (F3).**
- The "may be damaged" text is the client fallback because the filter drops `heading`.
- "File too large" without the limit is the same: the server's line carries `values`.
- Errors before typing, and two file buttons: not traced (UI).
- The language list offering Marathi is correct now that Marathi is offered (MASTER).

**K17. 10 Dec #28, every bucket says "Fewer than 5": by design** (`HowItsDoing.tsx:25, 71`, the server's k-anonymity). It reads oddly beside verbatim quotes; resolved by G's promise rewording.

**K18. 10 Dec #29, "All 0 · Active 0" for 5 s: not traced in this pass.** S3. The loading state renders zero counts; find it in the bot list during Part 2.

**K19. 10 Dec #30, "Overview" instead of "Home": fixed** (`AssistantHome/copy/index.ts:21`; TE1 4b9c33c55).

**K20. 10 Dec #31, archived cards cut to "Sahara S…": not traced (CSS).** S3.

**K21. 10 Dec #32, no Duplicate: fixed** (MASTER: "It exists in Settings").

**K22. 10 Dec #33, "Test with 10 common questions" froze and wrote 8: not traced.** S3. It needs a browser profile run.

**K23. 10 Dec #34, the camp question filed as a booking: Family J** (filing logic: `BOOKING_STEP` classification).

**K24. 10 Dec #35, "Forget me" says the name was erased: traced (inferred).**
- `chatbot/privacy/erase-copy.ts:36` lists "your name and contact details" as erased. `KEPT_LINES.flagged_conversations` (`:53-54`, since ff3adb4d1) says the *conversation* is kept, not that the name stays with it.
- **Fix:** when a flagged conversation is kept, the erased list says "your contact details" and the kept line adds "with your name, for your safety".

**K25. 10 Dec #36: G2.**

**K26. 10 Dec #37, the campaign draft repeats the instruction and labels it "Marketing": partly by design.** `whatsapp/campaigns/campaign-draft.service.ts:105` must use an approved MARKETING template (Meta's category). The repetition is the drafting prompt's; not traced.

**K27. MASTER S3, "Ready" banner twice after upload: not traced; inferred.** `knowledge-book/WorkingIndicator.tsx:36-63` dedupes by id within one instance. Twice means two mounted indicators, or the indicator plus the copilot's own "ready" line.

**K28. MASTER S3 and 10 Dec, the stray comma "9 left to do , something needs you": traced.**
- `AssistantHome/ui/ChecklistRail.tsx:426-437` puts ", something needs you" (`copy/checklist.ts:17`) in an `ally-sr-only` span after the count. The tester's text reader shows it; sighted users don't.
- **Fix:** one `aria-label` on the button ("9 left to do, something needs you").

**K29. MASTER S3, the share toast says "Added 1" after the second invite: traced.**
- `AssistantHome/sections/WhoMayChat.tsx:110` uses `ACCESS_COPY.add.added(n, skipped)` (`pages/Credits/copy.ts:327-328`): "Added 1. Send them the link." It's right as a count, but reads as a total.
- **Fix:** "Added ‹email›. ‹N› people can use it now."

**K30. MASTER S3, Sahara's cards both say "See what we offer": traced.**
- `botPage/copy/en.ts:91` gives every `browse` card the same `sub`.
- **Fix:** take the sub from the list's own description or kind (locations: "Find a place near you").

**K31. MASTER S3, "About 12 messages used 11%": likely a local-stack artefact.**
- Budget holds are settled only by the usage feed, which local stacks don't have (CHUNK-TE1-NOTES "Budgets on a local stack"). Unsettled holds overstate use.
- Shares are pot ÷ invited people (`billing/service/budget-split.ts:13-15`).
- **Check on staging** before changing anything.

**K32. MASTER S3, the safety test lists "hi-latn" raw, and "standard" and "mental_health" appear raw: Family C** (raw values in UI).

---

## Decisions for Shehbaz (from these families)

1. **G1, masking at rest.** Mask identity numbers (Aadhaar, PAN, passport, voter ID, DOB) on write for every pack, and backfill existing rows? **Recommend yes**; phones and emails are kept.
2. **G1, the Home promise.** Reword it, or drop quotes? **Recommend rewording** and keeping "Answer it".
3. **D1.** Hindi and Hinglish session scripts stored per language, Ally-drafted for the 9 built-ins, shown as "needs a reader's check" until reviewed? **Recommend yes.**
4. **D6.** Ship the library pulse's three documents and a "who sees check-ins" setup question on the setup template? **Recommend yes** (clinical review per WP1).
5. **F1.** Add Postgres to ally-be CI (about +3 min) so the 46 DB specs run? **Recommend yes.**
6. **G2.** Default "sign out on close" for Mental health pack bots? **Recommend yes** for youth audiences.

---

## Every finding, mapped

Status key: **fixed** = on master (commit); **to fix** = in RX1; **verify** = check on staging or reproduce first; **other fam** = owned by another family's cause.

| Finding | Family | Cause (short) | Status |
|---|---|---|---|
| TE1-F N7 script in English | D | `differentLanguage` Hinglish exception; choices never translated (`session.service.ts:1357-1366, 820`) | to fix (D1) |
| TE1-F N7 "A helpline" ignores contacts | D, H | copilot create saves no `helplineNumbers`; session ignores `support_contacts` | to fix (D3; TE1 fix 4b9c33c55 in place but insufficient) |
| TE1-F N7 "I don't have that information" at the step after the plan | D, J | `?` in a drafted message means presearch, then decline, then filed (`presearch.py:84`, `compose` keeps `unanswered`) | to fix (D4) |
| TE1-F N7 crisis footer on ordinary steps | A (D) | `upset`/`unsure` footer ignores session context (`chatbot-engine.service.ts:2643`) | to fix in A's policy table |
| TE1-F N7 welcome says "the organisation" | D, H | `{name}` baked at install (`template.service.ts:712`) | to fix (D2) |
| TE1-F N8 tired check-in, "didn't know" + footer | D | pulse template ships no tips; checkup accepts decline | to fix (D6) |
| TE1-F N8 supervisor question, Kavita | D, H | no privacy content or setup question; copilot path loses contacts | to fix (D6 + H) |
| 10 Dec round 2: Try it drawer, "hi", "start again", decline on every step | D | n/a | fixed (4b9c33c55, retested in TE1-F) |
| 10 Dec round 2: script English, A helpline | D | as N7 | to fix |
| 10 Dec round 2: Home doesn't show it's a session or link to the editor | D | session editor only in `RegistryForm.tsx:18` | to fix (a Home card linking to it) |
| 10 Dec pulse: check-in, supervisor, Kavita | D | as N8 | to fix |
| TE1-F N10 Check my bot `createdBy` | F | code bug, `check-reader.service.ts:219` | to fix (F1) |
| MASTER S1-4 | F | same | to fix (F1) |
| TE1-RESULTS #1 plan card 500 | F | `plan.service.ts:111` `created_at` | to fix (F1, with a pg test) |
| (new) Course Copilot learner results `isReview` | F | `course-copilot-learner-results.service.ts:279, 316` | to fix (F1; tell its owner) |
| TE1-F N10 uploads, CORS | F | LocalStack CORS only set by the Docker setup job (`docker-compose.yml:161`) | env; to fix in the worktree stack script |
| TE1-F N10 uploads, "Check your connection" | F | 5 hand-rolled upload sites drop the reason (`AddSource.tsx:120`, `useAddKnowledge.ts:43`, `DocumentsList.tsx:134`) | to fix (F2) |
| TE1-F N10 "form sends no request" | F | te1-only presign endpoint (inferred); not on master (TE1-RESULTS, MASTER uploads work) | verify on a worktree stack |
| 10 Dec #5 quotes, Aadhaar | G | quotes masked since 4b9c33c55; storage raw | quotes fixed; storage to fix (G1) |
| MASTER Aadhaar stored unmasked | G | `appendMessage` stores raw | to fix (G1) |
| MASTER Home quotes vs promise | G | promise text vs to-answer list | to fix (reword; decision 2) |
| MASTER UDID reply asks for Aadhaar | G | no rule anywhere | to fix (G3) |
| TE1-RESULTS S3 Kamla Devi name, `[id number]` phone | G | no name masking; AADHAAR regex before PHONE (`pii-scan.ts:56-58`) | to fix (G1) |
| 10 Dec #36, MASTER no sign-out | G | no route; 7-day httpOnly cookie (`bot-page-visitor.service.ts:43`) | to fix (G2) |
| MASTER memory: child's name | K | `create_*` `person_name` written as the contact's name (`memory.service.ts:450-453`) | to fix (K1) |
| 10 Dec #16 old name wins | K | `nameNow` only fills an empty name (`memory.service.ts:317-325`) | to fix (K2) |
| 10 Dec #16 widow pension "for Kamla Devi", garbled title | K, H | old name (K2); garbled setup row (Family H, 10 Dec #22) | K2 + H |
| MASTER Inbox says memory off | K | likely `INBOX` cache tag not invalidated (inferred) | verify, then fix (K3) |
| MASTER language chips | K | fixed `LANGUAGE_CHOICE` (`bot-page-public.service.ts:573`) | to fix (K4) |
| MASTER Devanagari confirm buttons | K | `hi-Latn` locale returns `hi` (`reply-language.ts:171`) | to fix (K5) |
| MASTER "1 change not published yet" | K | `markLive` doesn't adopt live values (`working-copy.service.ts:995`) | to fix (K6) |
| MASTER "assistant" in the chat notice | K | seeded `whatsapp_bot_settings` row (migration 1892000000008:26) | to fix (K7) |
| MASTER image reply about 25 s | K | not traced | verify (timings) |
| 10 Dec #7 no Dismiss | K, J | only "Answer it" | to fix (K9) |
| 10 Dec #8 publish confirm | K | `LiveState.tsx:40` | to fix (K10) |
| 10 Dec #9 refusal reason hidden | K, F | `LiveState.tsx:44` drops `notApplied` | to fix (K11/F3) |
| 10 Dec #10 phantom look | K | n/a | fixed (4b9c33c55) |
| 10 Dec #17 two limits | K | n/a | fixed (4b9c33c55) |
| 10 Dec #20 callback card title | K | n/a | fixed (4b9c33c55) |
| 10 Dec #26 internal-staff defaults | K | seeded row (migration 1892000000008:34, :92) | to fix (K7) |
| 10 Dec #27 media messages | K, F | filter drops `heading` (`custom.exception.filter.ts:91`) | to fix (F3); 2 UI items not traced |
| 10 Dec #28 "Fewer than 5" buckets | K | by design | resolved by G's rewording |
| 10 Dec #29 zero counts while loading | K | not traced | to fix (S3) |
| 10 Dec #30 Overview vs Home | K | n/a | fixed (4b9c33c55) |
| 10 Dec #31 archived cards cut | K | not traced (CSS) | to fix (S3) |
| 10 Dec #32 Duplicate | K | n/a | fixed (MASTER confirms) |
| 10 Dec #33 checkup freeze, 8 not 10 | K | not traced | to fix (S3) |
| 10 Dec #34 camp filed as booking | J | filing logic | other fam (J) |
| 10 Dec #35 Forget me wording | K | erased list claims the name (`erase-copy.ts:36`) | to fix (K24) |
| 10 Dec #37 campaign draft | K | MARKETING by Meta design; echo is the prompt's | to fix (prompt), S3 |
| MASTER S3 Ready banner twice | K | not traced (two indicators, inferred) | to fix (S3) |
| MASTER S3 stray comma | K | sr-only span (`ChecklistRail.tsx:436`) | to fix (K28) |
| MASTER S3 share toast "Added 1" | K | count copy (`Credits/copy.ts:327`) | to fix (K29) |
| MASTER S3 Sahara cards same sub | K | one `browse.sub` (`botPage/copy/en.ts:91`) | to fix (K30) |
| MASTER S3 12 messages = 11% | K | unsettled holds on a local stack | verify on staging |
| MASTER S3 raw "hi-latn", "standard", "mental_health" | C | raw values in UI | other fam (C) |

## What wasn't done, and why

- **Nothing was reproduced on a stack.** The brief's Part 1 asks for reproductions, but this task excluded the Docker stack, its DB and ports, and I had no other stack. The DB-dependent claims are marked inferred: K3, K6's field, F2's second fault, D3's empty `helplineNumbers`, and the phone format in G1. Each has the spec that will confirm it in Part 2.
- **The registry DB wasn't read.** A published `wellbeing_pulse` version in the template registry could carry documents; the code catalogue doesn't.
- **Not traced:** K8 (image latency), #29, #31, #33, the Ready banner. All are S3 apart from K8; each has a starting point above.
