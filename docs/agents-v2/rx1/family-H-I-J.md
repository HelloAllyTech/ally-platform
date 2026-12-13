# RX1 Part 1: Families H, I and J, root causes (11 Dec 2026)

This is an investigation only. No product code was changed.

- **Worktree:** `ally-platform-rx1`, branch `fix/agents-v2-rx1`, at 95ea0c394 (origin/master 3202995e8 plus the RX1 docs commit).
- **What was used:** code reading and `git log -S`, nothing else. No stack, database or model calls, so nothing was reproduced live. The tester's transcripts stand in for step 1, "reproduce it".
- **Marks:** **V** means verified in code, with file:line; **I** means inferred, meaning the code path fits the symptom but there is no run or database row to prove it.
- **Paths:** they are relative to `ally-be/src/` unless they start with `ally-ai/` or `ally-web/`.

---

## Family H: templates as installed, and setup answers that go nowhere

### H0. The mapping already exists, but only one create path uses it

Each template setup question already declares where its answer goes:
- `SetupQuestion.fills: SetupFill[]` (chatbot/templates/templates.ts:61-76);
- the destinations are `fact | helpline | entries | field | options | pack | languages | channel | care_team | list` (templates.ts:36-59);
- `planInstall` turns the answers into a plan (chatbot/templates/template-plan.ts:490-745);
- `TemplateService.install` writes that plan (bot-draft/templates/template.service.ts:583-806).

So TE1's blueprint already has the "one declared destination" design. It is applied only when the setup answers exist **at the moment of install**, and three things defeat it:

1. **The copilot's Create installs the template with no answers, then asks the questions afterwards. V**
   - The Create tab hands over `?start=<id>`, which runs `onUseCaseAsync(startTemplateId, {})` (ally-web/…/pages/Onboarding/create/BuildScreen.tsx:297-300).
   - That calls `applyUseCase`, which calls `installOnDraft(draft, id, {})` (bot-draft/controller/bot-draft.controller.ts:166-171 and template.service.ts:427).
   - `afterTemplate()` then starts the interview in template mode (BuildScreen.tsx:316-329).
   - The interview asks the template's questions (assistant-copilot-interview.service.ts:441-463). Its prompt says: "ask them in your own words… and save each answer **where it fits (often "Notes it knows")**, then mark_answered" (prompts/assistant_copilot/interview.txt:13).
   - `markAnswered` only records the topic as covered (assistant-copilot-interview.service.ts:325-358).
   - **No tool or code path writes `chatbot_template_installs.setup_answers` or re-runs `planInstall`.** The only writers are install (template.service.ts:776-786) and `answerLater` (template.service.ts:358-425). `answerLater` refuses phone, yes/no and choice questions (template.service.ts:380-385).
2. **Destinations are missing for the name and for hours, and the wrong field is used for the phone** (H3, H4, H5).
3. **Values are substituted once, at install time**, so anything given later is never reflected (H2).

### H1. Copilot-made bots: `setup_answers` is `{}`, nothing is saved, and "books = yes" adds no lists
*Findings: TE1 #2; master S1-5; master second pass "Manas Sahyog offers sessions but has no booking card".*

- **Trace.** Following each kind of answer through both paths, all **V** except where marked:

  | Answer | Setup steps (`ReadThenAsk`, then `onUseCaseAsync(id, answers)`, BuildScreen.tsx:554-563) | Copilot Create (`onUseCaseAsync(id, {})`, then the interview) |
  |---|---|---|
  | **Name** | `copy.commit("name", name)` runs *before* install (BuildScreen.tsx:557), so `{name}` is filled. With no name, see H2. | Install runs while the name is "Untitled good bot", so `{name}` becomes "the organisation". The copilot's later `change_setting name` doesn't touch the instructions. |
  | **Helpline phone** (`fills: helpline, fact`, templates.ts:457-463) | `settings.helplineNumbers`, with `helplineSource:'template'` and `helplineConfirmedAt:null` (template.service.ts:714-719). Also a line in owner notes. | Wherever the model chooses: an exact answer shown as a raw JSON card (S1-5). Never `helplineNumbers`, never `humanContact`. |
  | **Hours** (`fact('hours')`, templates.ts:466) | A line in owner notes only. | Owner notes or an exact answer, at the model's choice. |
  | **A fact** (`fact(...)`) | `withNotes(config.ownerNotes, plan.facts)` (template.service.ts:491) | The model's `change_setting` into notes or an exact answer. |
  | **A list row** (`entries`) | `records.create(...)` per entry (template.service.ts:658-673) | Nothing (I: the copilot has no list-row write in the interview, and the prompt doesn't ask for one). |
  | **Yes/no to `list`** (`books`) | `only_if` reads `answers.books === true` (template-plan.ts:496-499), and the lists are installed. | The install already ran with `{}`, so the lists never come. "yes" goes to Notes (S1-5). |
  | **`setup_answers` row** | The answers (template.service.ts:780) | `{}` |

- **Cause (V).** The template is installed *before* its questions are answered, and the interview has no "apply a setup answer" operation that goes through `planInstall`. The prompt delegates the destination to the model ("where it fits").
- **Alternatives considered:**
  - (a) Tighten the prompt with a per-kind table of where to save. This depends on the model and still can't add lists or set `helplineNumbers`. Rejected.
  - (b) Defer the install until the interview ends. This breaks "make it yours" (the preview needs the template's lists and pack straight away) and the A3/G5 flow. Rejected.
  - (c) **Chosen:** add one server operation, `applySetupAnswer(chatbotId, key, value)`:
    - it merges into `setup_answers`;
    - it diffs `planInstall(before)` against `planInstall(after)`;
    - it applies only the difference (new facts go to notes, a newly enabled `only_if` list is created with its abilities, entries are written, `helpline` and the new destinations below are set);
    - it is idempotent.

    `answerLater` and the interview's new copilot tool `answer_template_question` (replacing "save where it fits plus mark_answered") both call it. The setup steps' install is the same diff from `{}`, so all paths go through one mapping.
- **Recommendation.** Do (c). Generalise `answerLater` (keep its UX3 behaviour) into `applySetupAnswer`.
  - Remove interview.txt:13's "where it fits" and say "call answer_template_question with the key".
  - Under OX1 D4, the copilot shows the result as a change card made from the plan diff: "Adds Free times and Booked sessions", "Helpline number 040-… (confirm in Safety)".
- **Measure.**
  - A Postgres spec makes a helpline bot through each path with the same 5 answers, then compares `setup_answers`, the lists, `settings.helplineNumbers`, `settings.hours`, `humanContact` and the instructions. The two results must be identical.
  - A copilot eval case for the interview: answering "yes" to books calls `answer_template_question{books:true}`.
  - Target: 100% of template questions answered in the interview land in `setup_answers`.

### H2. `{name}` becomes "the organisation"; bots auto-named "We" or left "Untitled good bot"
*Findings: TE1 #6, #7, #13 (name marked as answered); 10 Dec #21 (name asked at step 4); 11 Dec TE1 N7 (the session welcome says "the organisation").*

- **Trace (V):**
  - `installedInstructions(t, name)` replaces `{name}` once (chatbot/templates/templates.ts:406-414). It is called with `realName(config.name, 'the organisation')` (template.service.ts:467-470, 346, 516), and `realName` returns the fallback for "Untitled good bot" (bot-draft/name-placeholders.ts:42-51, 31).
  - The session script does the same: `scriptWithName(template.session, name ?? 'the organisation')` (template.service.ts:709-713).
  - Renaming later rewrites neither: `installedInstructions` is called nowhere except install, Put back and the check (grep).
  - Put back then compares against the *current* name (plan.service.ts:193-196). So a renamed bot shows its instructions as "changed from the template", which is a false difference.
  - **"We":**
    - With no name, the setup path builds the description `"${name?.trim() || 'We'}: ${template.name}. …"` (bot-draft/templates/template-answers.ts:38). The controller makes the draft as "Your business" (bot-draft.controller.ts:147-152) and reads that description as a source (`learnFromDescription`, bot-draft-session.service.ts:620-631).
    - `nameFromSource` replaces the placeholder with the name the reader found (bot-draft-session.service.ts:679-700). The only literal "We" is template-answers.ts:38. (I: that the reader returned "We" from it; this is the only source of that string.)
    - Because "We" passes `realName`/`isDefaultName`, the interview's name essential then counts as done (TE1 #13).
  - "Untitled good bot" is the copilot path's default (bot-draft/blank/auto-name.ts:14). Nothing names the bot until the owner does, and the disclosure and greeting print it.
- **Cause (V).** The name is copied into stored text at install time, not resolved when it is read, and a placeholder pronoun is fed to the name reader.
- **Alternatives considered:**
  - (a) Re-substitute on rename by search and replace for "the organisation". Fragile, because owners write that phrase themselves. Rejected.
  - (b) Block install until a name exists. This adds a step to the copilot's Create. Rejected.
  - (c) **Chosen:**
    - Store `{name}` literally in the instructions and the session script, and resolve it where the prompt and the welcome are built, the way `chat-notice.ts:46` already does for `{organisation}`.
    - When no real name exists, the resolved text says "this organisation" in prompts. The greeting says "Hi, I'm a good bot", never a default name.
    - template-answers.ts:38 drops "We" and writes no name line when there is no name.
    - The interview's name essential refuses any value the reader took from a generated description (`source.autoName` is unchanged, so it isn't the owner's).
- **Measure.**
  - Unit tests:
    - install with no name, then rename, gives a prompt saying "You answer for <new name>";
    - Put back shows no difference after a rename;
    - `templateDescription(t, {}, undefined)` contains no "We:".
  - A grep-based test: no stored `instructions` or `session` string contains "the organisation" for bots made after the change.

### H3. The helpline's own number never reaches crisis replies or the "If you need support now" box; two phone fields
*Findings: TE1 #8; master "Crisis replies never give the helpline's own number"; S1-5 "two separate fields"; second pass "the 'How people reach a person' phone stays empty"; 10 Dec #25 "phone from setup isn't under How people reach a person"; 11 Dec N9 "phone asked for in two places".*

- **Trace (V):**
  - **Three stores for "our number":**
    1. `settings.helplineNumbers`, written by the template install with `helplineSource:'template'` and `helplineConfirmedAt:null` (template.service.ts:714-719). Comment: "Q4 G7: a template's answer isn't used in crisis replies until the owner confirms it".
    2. `settings.humanContact {phone,email,url}`, the Safety screen's "How people reach a person" (ally-web/…/AssistantHome/safety/SafetyFields.tsx:105; bot-draft/home/home-fields.ts:273-291). The go-live gate reads only this (chatbot/safety/go-live-gate.ts:253).
    3. Owner notes, exact answers and business facts, where the copilot path puts the number (H1).
  - **Who reads what:**
    - Crisis replies, the stop screen, decline contacts, the off message and Home all read `crisisHelplines(settings)` (chatbot/engine/crisis-helplines.ts:17-27; callers chatbot-engine.service.ts:273, 363, 872, 1006, 1093, 1548; agent-runtime-runner.service.ts:259, 438).
    - `crisisHelplines` returns `''` when `helplineSource==='template'` and it isn't confirmed (crisis-helplines.ts:24-26).
    - The public page's "If you need support now" box is `stopScreenNumbers` → `crisisHelplines` (bot-page-public.service.ts:586-595; crisis-helplines.ts:75-90). So it shows only 112 and 14416 until confirmed.
    - Home's checklist item is "Confirm your helpline number so crisis replies include it" (checklist.service.ts:20-32, 154-158; ally-web copy/checklist.ts:89).
  - **Setup-steps bot (Umeed, D):** the number is in store 1 but unconfirmed, so it isn't used. This is by design (Q4 G7), and the owner didn't act on the Home item.
  - **Copilot bot (Manas Sahyog):**
    - Store 1 is empty.
    - "Save contact" on Safety writes store 2, which crisis replies never read. "0731-4091122 is saved as the contact" is store 2.
    - The Actions phone is a further field (I: I couldn't find its writer in the time available; master findings say it now counts for the checklist).
- **Cause (V).** One fact, "the number a person here can be reached on", has three stores. The crisis path reads only the one that needs a confirmation step most owners don't see. Neither the go-live checklist nor the Safety contact feeds it.
- **Alternatives considered:**
  - (a) Drop the confirmation gate and trust template answers. This reopens Q4 G7 (an unconfirmed number from a page or a model in a crisis reply). Rejected.
  - (b) Copy `humanContact.phone` into `helplineNumbers` on save. That gives two copies that drift. Rejected.
  - (c) **Chosen:**
    - Keep `helplineNumbers` as the single crisis store.
    - A number the owner *types* is confirmed by the typing, whether in the setup steps' phone question, the interview's `answer_template_question` for a `phone` question, or Safety's contact phone. The source is `'owner'`, as `helplineConfirmFor` already treats owner edits (crisis-helplines.ts:43-61).
    - A number *read* from a page or document stays `'template'`/unconfirmed (that is what G7 was about).
    - The Safety "How people reach a person" phone and the helpline phone become one field on screen, with one save that writes both `humanContact.phone` and `helplineNumbers`. The go-live gate counts either.
    - The setup phone question's destination list gains `{ to: 'human_contact' }`.
  - (d) A confirmation tick inside the setup question ("Use this in crisis replies"). This is equivalent to (c) for typed answers and adds a click. Kept as Shehbaz's choice.
- **Decision for Shehbaz and the safety owner:** does an owner-typed number at setup count as confirmed? I recommend yes. It is the owner's own words, the same as the Safety screen.
- **Measure.**
  - A Postgres spec: a helpline made by either path with a typed number, then a crisis turn, gives a reply and a stop box that contain it.
  - Unit: a number read from a crawl still isn't used.
  - Go-live: one phone satisfies `human_contact`.

### H4. The outside-hours rule can't fire, and setup hours are never used
*Findings: TE1 #9; 10 Dec #25 "Setup hours aren't carried over (defaulted Mon–Fri 9–6)"; "It promised a person out of hours before any hours were set".*

- **Trace (V):**
  - There are three hours shapes:
    1. `settings.hours = {zone, days:{mon:[['09:00','18:00']]}}`. Only TE1's `when.outside_hours` reads it (sentences/hours.ts:1-10; steering.service.ts:53-58). **No writer exists:** grep finds no screen, copilot field or install that sets it.
    2. `settings.handover.hours = {timeZone, days:number[], from, to}`, from the hand-over screen (chatbot/handover/handover.ts:20-34; bot-draft/home/home-fields.ts:736-761; ally-web HandoverSettings.tsx:46-90). Hand-over and list tools read it (handover.ts:312; list-tools.ts:931-937).
    3. The helpline setup question `fact('hours', …)`, which fills only `fact` (templates.ts:466) and becomes a line in owner notes.
  - `isOutsideHours(undefined)` is never true (sentences/hours.ts:3), so the `outside_hours` rule installed on every helpline (template-sentences.ts:32-37) is inert.
- **Cause (V).** TE1 added a second hours model instead of reading the hand-over's, and the hours question was never given a structured destination.
- **Alternatives considered:**
  - (a) Give TE1's sentence its own hours screen. That makes three places to keep in step. Rejected.
  - (b) **Chosen:**
    - `when.outside_hours` reads `settings.handover.hours` through a small adapter. Delete the `settings.hours` shape, or keep it as a derived view.
    - The `hours` setup question gains `{ to: 'hours' }`: a parser for "Mon–Sat 10am–7pm" style text writes `handover.hours`, and only when it parses unambiguously. Otherwise it stays a fact, and Home shows "Set your opening hours" with the text pre-filled.
  - (c) A model parse of free-text hours. Kept as the fallback for text that doesn't parse; it costs one owner-side call at setup, not per turn.
- **Measure.**
  - Unit: the parser on 20 Indian hours phrasings (English, Hinglish) gets them exactly right or returns null; it never guesses.
  - Steering spec: hand-over hours set, now outside them, gives `outsideHours=true`.
  - E2E: a helpline answering "Mon–Fri 10–6" at setup gets the outside-hours reply on Saturday.

### H5. The plan card: `/outline` returns 500; "It added" shows no lists; Put back has no lists; "pack" is null; "Mental health safety safety"
*Findings: TE1 #1, #4, #5; master "I saw no plan card".*

- **Trace (V):**
  - **The 500:**
    - plan.service.ts:107-112 runs `SELECT key, name, settings FROM collections … ORDER BY created_at`.
    - `Collection` extends `BaseWithoutTenantEntity`, whose `@CreateDateColumn() createdAt` maps to the column `"createdAt"` (chatbot/entity/collection.entity.ts:35, plus the base class). Postgres raises an error, and every `GET chatbots/:id/outline` (template.controller.ts:95) returns 500.
    - This is the only raw query on `collections` using `created_at` (grep).
  - **No lists in "It added":**
    - The reader requires `settings->'from'->>'template'` (plan.service.ts:110, 125-129).
    - **No production code writes `settings.from` on a list.** It was only backfilled once, for existing installs, by migration `AddBlueprintBlocks1995610000000` (database/migrations/1995610000000-AddBlueprintBlocks.ts:118-133).
    - `install()` → `createLists` / `setAbilitiesIn` writes only `instruction` (chatbot/lists/list-owner.service.ts:517-552).
    - `git log -S "from: { template"` shows only 4d3c867b9 (TE1 steps 5-6), where it appears **in the spec fixture only**.
    - So this isn't a removed line. The writer never existed, and the migration made older bots look right. That is why bots made before the migration have their lists and bots made after don't.
  - **Put back without lists:** same root. Put back enumerates the template's lists against the bot's (plan.service.ts:183-280), keyed by provenance (I for the exact filter; the symptom matches).
  - **`pack` null on drafts:**
    - `plan()` reads `chatbot.safetyPack`, the live column (plan.service.ts:119-121).
    - A setup install puts the pack on the draft only (`drafts.setSafety` writes `draftConfig.safetyPackId`, bot-draft.service.ts:646-667; template.service.ts:735 applies to the chatbot only when `!setup`). So a draft shows no pack until it is published (I: strong).
  - **"Mental health safety safety":** the copy `"**{pack} safety**, …"` (ally-web/…/assistant-workspace/te1/copy.ts:19) is filled with the pack's name, which is already "Mental health safety" (bot-draft/safety-pack/safety-packs.ts:76).
- **Why no test caught it (V):**
  - plan.service.spec.ts mocks `dataSource.query` with `sql.includes('FROM collections')` and returns a hand-written row that already has `from: { template: 'helpline' }` and `safetyPack: 'mental_health'` (bot-draft/templates/test/plan.service.spec.ts:23-44). It accepts any SQL text, seeds the very provenance no writer produces, and hands in a live pack.
  - `template-install.pg.spec.ts` exists, but every `*.pg.spec.ts` uses `describePg = CHATBOT_STORE_TEST_DB ? describe : describe.skip` (whatsapp/shared-store/test/shared-store.pg.ts:13-15).
  - `.github/workflows/test-ally-be.yml` sets no `CHATBOT_STORE_TEST_DB` and no Postgres service, so **no pg spec runs in CI**.
  - CHUNK-TE1-NOTES "Pre-existing failures" confirms the pg specs were already failing locally and nobody noticed.
- **Cause (V):**
  - (1) A typo'd column in hand-written SQL.
  - (2) Provenance written by a one-off migration instead of by the install.
  - (3) The plan reads live state for a draft.
  - (4) The pack name is suffixed twice.
  - (5) CI never runs database-backed specs, and the unit spec mocks the SQL away.
- **Recommendation:**
  - `ORDER BY "createdAt"`.
  - `install()` writes `settings.from = {template, version, block:'table:<key>'}` on each list it creates, inside the transaction. One writer, the same shape the migration used.
  - `plan()` reads the draft's pack when there is a draft.
  - The copy becomes `"**{pack}**, …"`.
  - Add a Postgres service and `CHATBOT_STORE_TEST_DB` to `test-ally-be.yml`, so the pg specs run (fix or quarantine the 4 known-failing ones by name).
  - Add a `plan.pg.spec.ts`: install helpline with books = yes through `TemplateService`, then `GET outline` lists Callback requests, Free times and Booked sessions with pack "Mental health safety", and Put back offers them.
  - The plan spec stops mocking SQL by substring.
- **Measure:** the pg spec job is green in CI, and the new spec fails on today's master (proving it would have caught all of these).

### H6. TE1 rules installed only on the helpline (Workshops, Services and Waiting list get 0)
*Finding: master "TE1-specific".*

- **Trace (V):**
  - `installSentences` installs `templateSentences(templateId)` (template.service.ts:809-833).
  - `TEMPLATE_SENTENCES` has entries only for `helpline`, `carers`, `training` and `partners` (chatbot/templates/template-sentences.ts:13-74). That is the phase-1 scope in PLAN-TE1-PHASE1.md §1, with the header comment "the rules each phase 1 template installs".
  - The sheets' rules for Workshops, Services and Waitlist are clock or row whens and steps (TE1-TEMPLATE-SHEETS.md §2, §11, §12), which phase 1 can't run.
  - Two can run today but were left out:
    - Waitlist's "Every reply → at most one question" (`when.every_reply` + `then.limit_questions` exist, registry.ts:49, 116);
    - Services' "no eligibility verdict" (it needs a `check.*` that doesn't exist: the registry has only never_diagnose, guides_only and figures_from_sources, registry.ts:249-263).
  - The install path is the same for every template, and it runs on both create paths (it is called at the end of `install()`). So nothing failed: the table is empty.
- **Cause (V).** Scope, not a defect. Phase 1 shipped rules for 4 templates, and the plan card doesn't say "No rules yet for this template". The tester read the empty list as a bug.
- **Recommendation:**
  - Add Waitlist's `one_question`.
  - Add a `check.no_eligibility_verdict` (a reply check in ally-ai's check pipeline that already has the "you qualify" rule in the sheet) for Services.
  - For the rest, the plan card's "Nothing is sent on its own yet…" `later` line (plan.service.ts:166-167) names what is coming for this template.
  - A test that every template with a phase-1-runnable sheet rule installs it, as a table-driven spec over `TEMPLATE_SENTENCES` against the sheets list.

### H7. Setup answers that answer a question aren't used, because the bot looks only in an empty list
*Findings: TE1 #10, #11; 10 Dec "Setup answers mostly don't reach the bot" (the Peer group, Wellbeing "Kavita (HR)"); master S1-2's fee; the Sahara Services card.*

This shares a cause with I3 (below), plus an H-side gap:

- **Workshops** has no setup question that fills Events rows: three plain facts (templates.ts:1808-1825, per the fork's read). So Events is always empty unless typed in.
- **Peer groups' "groups"** and **Wellbeing's `support_people`** fill only `entries`, with no fact fallback (templates.ts:1144-1153; template-plan.ts:555-570). When the rows split badly (H8), the answer reaches neither the list nor knowledge. (V for the code; I that this is what happened to Kavita and to the grief circle.)
- `entries` sends negative lines to facts (template-plan.ts:561-563) but sends nothing else there.

**Fix at the source:**
- Every `entries` destination also writes the answer as a fact, so knowledge always has it.
- Workshops gets an `events` question with `{to:'entries', list:'events', …}`.
- I3's rule (an empty list isn't an answer) covers the rest.

**Measure:** the H1 spec, plus I3's cases.

### H8. A garbled setup answer, and garbage list rows
*Findings: TE1 #18 ("who to ask wSunita in HR, extension 210hen…"); 10 Dec #22.*

- **#18 trace:**
  - (V) The setup steps' "found" step pre-fills answers from what was read (`toFound` → `setAnswers(first)`, ReadThenAsk.tsx:86-103). `setup-answers.service.ts:101-116` accepts any model answer with a cited fact, including "The handbook doesn't say who to ask when…" (10 Dec Setup: "We found: The handbook doesn't say who to ask… Right?").
  - (I, strong) The stored string is exactly that sentence with the owner's typing inserted at the caret, "…who to ask w|hen…". The owner clicked into a pre-filled "missing" sentence and typed. This isn't a race: the field held a non-answer.
- **#18 cause.** A "not found" is offered as a found answer, and no check rejects it.
- **#18 fix.**
  - `setup-answers.service` drops answers that state absence (the same `NEGATIVE`-style test plus "doesn't say / not mentioned / no information"). Such a question moves to "still needed", with an empty field.
  - The ally-ai `setup_answers` prompt is told to omit, not describe, a missing answer. Two prompt variants go on a 30-case set of documents with absent answers; the target is 0 absence-statements returned.
- **#22 trace (V):**
  - `itemsOf` splits a one-line answer at commas (template-plan.ts:94-108), so "Widow pension, Ayushman, and Ration card [NFSA]." becomes the option "and Ration card [NFSA].".
  - `partsOf` splits only at " - ", "|" or ": " (template-plan.ts:112-117), so prose lines land whole in the first column ("widow pension [Rajasthan] for age 18 or above").
  - "Vidya Deep Literacy MissionMT Vidya…" is a name concatenation in the name step (I: not traced).
- **#22 fix.**
  - Strip leading "and/or/&" from items.
  - For prose answers (no separators, over N words), the plan offers the rows as "From your answers" for one-click confirmation (the UX2 `rows` mechanism) instead of writing them, and always keeps the fact (H7).
  - Unit cases for each garbled example.

### H9. A cash rule ignored; a privacy question not answered (10 Dec Donors; 11 Dec N8)

- **Donors, "no cash above Rs 2000":**
  - (V) A negative line in `give` becomes an owner-note fact (template-plan.ts:215-219, 561-563). Text in notes is advisory to the model, and nothing enforces it.
  - (I) If the line sat inside a list of methods on one line, it was written into a Ways to give row instead.
  - Fix: a negative line is a rule. It is stored as an exact answer or a TE1 `check`, not as a note: "when a reply accepts cash above the limit, it is rejected".
  - This is Shehbaz's decision: a general "owner's 'never' lines are checks" registry entry, or exact answers only. I recommend the exact answer now and the check in phase 2.
- **Wellbeing, "will my supervisor see this?":**
  - (V) The template has no setup question for who sees check-ins (templates.ts:1130-1165). The checkup expects "what the organisation has published" (templates.ts:1199-1203). The owner's sentence in the interview therefore went to notes at best.
  - Fix: a setup question, `who_sees` (choices "No one at work / Only HR, in summary / Named people" plus text), with `{to:'exact_answer', intent:'who_sees_checkins'}`. That is a new destination kind, so this answer is given word for word and never paraphrased.
  - Measure: the A4 E5 case passes in English, Hindi and Hinglish.

### H, overall recommendation

- Make `SetupFill` complete. Add the destinations `name`, `hours`, `human_contact` and `exact_answer`, and every `entries` also writes a `fact`.
- Make `applySetupAnswer` the only writer. Install, the setup steps, Answer later and the copilot all go through it.
- Write provenance where things are created.
- Resolve `{name}` at read time.
- "Here's what I'll do" renders the diff `applySetupAnswer` returns.
- Run the Postgres specs in CI.

---

## Family I: actions the bot has but doesn't use

This section is from a delegated read-only trace of the same worktree. Its V and I marks are carried over.

### How list tools reach the model (V)

- **Tool names** are generated per list: `${kind}_${key}` (chatbot/agent-tools/list-tools.ts:109). A list gets `find_*` if it allows reading, and `create_*` / `update_*` if it has a writable field (list-tools.ts:570-606).
- **Default abilities:**
  - an unset `find_*` is `do_it`, and an unset write is `never` (list-tools.ts:130-137);
  - only `do_it` tools are offered, at most 12 (list-tools.ts:661-687);
  - "withdraw-only" applies when update is `never` and the list has a status value of exactly `withdrawn` (list-tools.ts:612-624, 676-679).
- **Templates set abilities** through `setAbilitiesIn(find, create, update, line)`, and the line is stored as `settings.instruction` (template.service.ts:648-655; list-owner.service.ts:517-552).
- **Playbooks.** One per list: `booking` if the list has a create with a dated relation or datetime, `details`, `orders`, or `reference` if it is find-only (list-tools.ts:710-728).
- **ally-ai** renders `` `name`: description Input: … `` (ally-ai/app/core/agent_runtime/prompt.py:142-163), and adds each playbook once, headed by its lists, with the owner's line fenced under it (playbooks.py:52-83).
- **`search_knowledge`** is always offered beside the list tools while the search budget lasts (nodes/agent.py:70-83). List lookups don't use up that budget (budget.py:136-152).

### I1. A helpline with books = yes never calls `find_slots`
*Finding: TE1 #3.*

- **Trace (V):**
  - The template installs Free times (`slots`: find only) and Booked sessions (`appointments`: find and create, update `never`) (templates.ts:429-451).
  - Field shapes:
    - Free times: practitioner, starts_at, duration, open;
    - Booked sessions: slot → Free times (required), client, service, status (booked, confirmed, completed, **cancelled**, no_show), booked_for, notes (ready-made-lists.ts:268-315).
  - **As the model sees the tools:**
    - `find_slots`: "Look up entries in Free times. Filter by practitioner, time, duration and open…"
    - `find_appointments`: "Look up entries in Booked sessions… It returns only the entries of the person in this chat, so when they ask about their own (…"cancel that"), **call it first**…"
    - `create_appointments`: "Add an entry to Booked sessions… Needs slot…". The slot input reads "the id of a slots entry from find_slots" (list-tools.ts:198-221, 475-529).
  - **Playbooks:**
    - Booked sessions is the only list with a dated create, so it gets `booking`. Its prompt is "# Booking: Booked sessions", whose rule is "Whenever they ask what's free… look it up first with a find for that day" without saying *which* find (ally-ai/app/prompts/agent/playbook_booking.txt:1-2). Under it is the owner's line "Book a free time…" (templates.ts:451).
    - Free times gets `reference`: "Offer them only when someone asks to book a session" (templates.ts:441).
    - `playbookOf` is per list and never ties a reference list to the booking list that points at it.
  - **The check:**
    - `found_nothing` is true if *any* find returned nothing (nodes/agent_check.py:165-168).
    - `answers_from_empty_find` then accepts an uncited "nothing is free" (check/pipeline.py:278-284, 433-446), whichever list was empty.
- **Cause:**
  - The playbook names the list people book *into*, not the list they book *from*. "Booked sessions" matches "book a session", and `find_appointments` says "call it first". **I, strong.**
  - TE1's renaming (4d3c867b9: "Slots/Appointments" → "Free times/Booked sessions") made the mismatch worse. **I.**
  - The check accepts an empty find on the wrong list. **V.**
- **Alternatives considered:**
  - (a) Prompt only, naming the find in playbook_booking.txt. This fixes only one wording.
  - (b) Build it into the playbook: the booking header names the source list the dated relation points to ("Look up free times in Free times (`find_slots`); book into Booked sessions (`create_appointments`)"), and `find_appointments` adds "This is what they already booked; never use it to see what's free."
  - (c) Rename the tools per template. This breaks ability keys. Rejected.
  - (d) The check counts an empty find as "nothing free" only when it was on the booking's source list; otherwise it sends the draft back.
- **Recommendation.** (b) plus (d). The playbook text is a Skills Store prompt, so it follows the set order in adding-a-prompt.md.
- **Why nothing caught it (V).** `evals/usecases/sets/t1-helpline.json:256-309` has only books = no cases.
- **Measure:**
  - The booking suite (find, offer, confirm, book, move, cancel own) in English, Hindi and Hinglish, on every template with a booking, registration or callback list. The trace must show a find on the source list before any offer.
  - Units: the playbook text names the source list; the check rejects an empty find on the wrong list.

### I2. Cancelling a booking can't work
*Finding: TE1 #3, D9.*

- **Trace (V):**
  - `appointments.update: 'never'` (templates.ts:448).
  - Withdraw-only needs the status `withdrawn`, but Booked sessions uses `cancelled` (ready-made-lists.ts:291-294; list-tools.ts:612-624). So **no** update tool is offered.
  - Workshops' registrations use the `booking` preset with update on (templates.ts:1801-1805). Two templates handle "cancel your own" in two different ways.
- **Cause (V).** Abilities are all or nothing per tool. "Cancel only your own" exists only for the literal value `withdrawn`.
- **Recommendation.**
  - Generalise withdraw-only to "set your own entry to the list's cancel state". `withdrawn` or `cancelled` is read from the list's status transitions.
  - Offer it whenever update is `never` on a list tied to the person. Moving a booking stays off by default.
  - Rejected: making `update: do_it` the helpline default, because it also lets the bot move bookings without the owner choosing that.
- **Measure:** unit tests that Booked sessions with update off offers a cancel-only tool; "cancel my session" passes in English, Hindi and Hinglish.

### I3. A list-backed question never falls through to knowledge
*Findings: TE1 #10, #11; S1-2 (pottery fee); the Sahara "Services" starter card; 10 Dec Peer "a group for me".*

- **Trace (V): four pushes towards stopping.**
  1. Hinglish and Devanagari skip the pre-search: `presearch_wanted` returns False for `looks_hinglish` / `mostly_non_latin` (ally-ai/…/nodes/presearch.py:79-80; Q4, 7f783eff3). Both "sunday workshop kahan hota hai?" and "pottery workshop ki fees kitni hai" count as Hinglish.
  2. The template lines send the model to the list:
     - Workshops: "…from the Events list… If a detail is empty, say you don't have it." (templates.ts:1793, 1798);
     - Services: the same (templates.ts:567, 573);
     - Peer groups: the same (templates.ts:1414, 1421);
     - another template: "Find services from here only" (templates.ts:1278).
  3. The prompts disagree:
     - `ally-ai/app/prompts/agent/lists.txt:6`: "If find shows nothing at the time they asked, that is your answer…" (6b, 4c2c2925b; written for slots, reads as general);
     - `playbook_reference.txt:4`: "If a list has nothing on it, search your information too" (Q3-fast, 059837791).
     
     That is two instructions to stop against one to search.
  4. The reply check lets the stop through:
     - `found_nothing` exempts the "I have nothing" rule (pipeline.py:165-173) and accepts an uncited answer (pipeline.py:278-284);
     - "search first" applies only when `not ctx.searched and not ctx.looked_up` (pipeline.py:304);
     - "answered from a list alone, search first" skips empty finds (pipeline.py:323-337).
- **Cause (V).** "An empty list is an answer" was meant for "no free slot at that time". It is encoded in three prompt places and two check exemptions, and it now applies to every list. Hinglish questions show it most, because they skip the first search. Combined with H7, an empty list is also the normal state.
- **Alternatives considered:**
  - (a) Prompt only: lists.txt:6 becomes "An empty find about a time is the answer for that time; an empty or non-matching find about anything else isn't: search your information before saying you don't have it", and the template lines say "…search the information; if it isn't there either, say so".
  - (b) The check sends the draft back to search when the only lookups were empty non-time finds and nothing was searched. `found_nothing` is narrowed to time finds.
  - (c) An automatic search after any empty non-time find. The most deterministic, but it adds a step every time.
  - (d) Pre-search Hinglish too, with an English rendering (Family B).
- **Recommendation.** (a) plus (b), with (d) weighed under B. Cost: at most one extra search (about 2-4 s) on turns where a list came back empty.
- **Measure:**
  - Labelled cases (Rangmanch Sunday workshop in Hinglish, Kalakriti pottery fee in Hinglish, Saathi circles, Sahara Services card, Peer group, each also in Devanagari): there is a search after every empty non-time find, and an answer whenever knowledge has it.
  - Units: an empty non-time find followed by a decline is sent back; an empty time find followed by "nothing free" is still accepted; the 6b tests stay green.

### I4. Kalakriti: registration dead-ends
*Finding: master second pass.*

- **Trace:**
  - (V) `create_registrations` needs an event id "from find_events" (ready-made-lists.ts:508-526; list-tools.ts:210), and Events is empty: no setup question fills it, and the copilot can't fill a list from a document (S1-2).
  - (V) lists.txt:14 says "Use only ids from find results".
  - (V) Workshops has no details or callback list to pass a request on (templates.ts:1795-1806).
  - (V) No prompt covers "can't book here, give the way to register". system.txt:6 forbids a contact without a passage.
  - (V) "I can't complete the registration from here" isn't a fixed text (grep), so the model wrote it.
  - (I) The PDF's WhatsApp number and front desk sat in one passage under the cutoff, or the search was skipped because the question was Hinglish.
- **Cause:**
  - A booking whose source list is empty has no fallback.
  - The template's core data can only be typed by hand (shared with H7 and B).
- **Recommendation:**
  - The booking playbook gets: "If you can't book it here, search for how to register (a number, a desk, a link) and give it, cited."
  - Events filled from setup and documents (H7, B).
  - Whether Workshops should collect registration requests is Shehbaz's call.
- **Measure.** "Register me for <event>":
  - with Events empty, it gives the cited registration contact and never "can't from here" alone;
  - with Events filled, it books after a confirm.

  In English, Hindi and Hinglish.

---

## Family J: what gets filed as "didn't know", and what the reply check lets through

This section is from a delegated read-only trace of the same worktree, with its V and I marks carried over.

**One shared root for J1-J3 and J6:** there is no single filing rule. Rows come from `toDecision`, `withConflictCheck` and the run-failed branch, and the owner views re-derive "booking" in SQL.

### J1. "Didn't know" is one model flag that mixes unknown, refused and feelings
*Findings: TE1 #16; 11 Dec N2 (a risk message gets "Add a fact"); N8 (a tired check-in is filed); 10 Dec (session steps show the "didn't know" box).*

- **Trace (V):**
  - The agent prompt defines `decline` as "not giving them what they asked for (nothing to cite after searching, a safety rule, or outside what you do)" (ally-ai/app/prompts/agent/system.txt:53). Unknown, safety refusal, out of scope and "can't diagnose" are one intent.
  - `turn_type` is `smalltalk | about_bot | question | unclear`, with no type for feelings (ally-ai/app/core/agent_runtime/schemas.py:23). "aaj bahut thak gayi hoon…" is a question with nothing to cite.
  - The check turns more replies into declines:
    - a first sentence matching `_NO_INFORMATION` (check/pipeline.py:164-173; text.py:642-656);
    - an uncited answer (pipeline.py:288-291);
    - an empty reply, or a tool asked for past the budget (pipeline.py:223-229).
  - A model decline keeps its text (pipeline.py:446-447). So a good partial answer ("The next camp is 17 Jan… I don't have the timings") goes out *and* is filed.
  - The reasons are only none, no_hits, below_threshold and model_declined (knowledge_agent/schemas.py:43).
  - ally-be sets `unanswered` on any decline (chatbot/engine/chatbot-engine.service.ts:3130-3137, `mapDeclineReason` :3267).
  - The unsure/upset path only appends the crisis lines (`withUnsureCrisisInformation`, :349-372, :2643) and never clears the flag. Only care-team (:2725, :2746), the session plan-risk step (sessions/session.service.ts:769), hand-over (:2458) and the output screen (safety/output-screen.ts:235) clear it.
  - Web chat files it (bot-page-public.service.ts:1282 → `fileUnanswered` :1886). Try it shows the box when `handledBy==='declined'` (ally-web DraftTestPane.tsx:452, 600).
  - The owner lists filter on nothing:
    - scorecard.service.ts:624;
    - gaps.service.ts:120;
    - check-reader.service.ts:260.

    So failed-run (ERROR) rows (:2508) appear too, against that code's own comment.
  - N2's run: the crisis check took about 2.3 s against a 2.5 s wait (`LEVEL_WAIT_MS` :425). The turn became "unsure" and was declined as a safety refusal, with the row kept. (V for the path; I for that run.)
- **Cause (V).** What gets filed is read from one overloaded model intent, and it is never checked against what the code already knows about the turn: crisis, upset, unsure, a session step, a safety refusal, a partial answer.
- **Alternatives considered:**
  - (a) Prompt only: answer, don't decline, on feelings. That keeps the coupling.
  - (b) Prompt and schema: decline splits into `unknown`, `refused` and `out_of_scope`; a `feeling` turn type; a `partial` flag.
  - (c) A code-side rule, `fileAs(decision, turn)`, that returns `didnt_know | booking | conflict | error | null`:
    - it files only a `question` declined as `unknown`, `no_hits` or `below_threshold`;
    - it never files crisis, upset, unsure, possible risk, safeguarding, client risk, a session step, a safety-pack rewrite (pipeline.py:140), ERROR or a greeting.
- **Recommendation.** (c) as the gate, with (b) for precision.
  - Store `filed_as` on the row.
  - Home, Gaps, Check my bot and Try it's box all read it.
  - Failed runs become a health count.
  - The prompt change: two variants on the labelled set.
- **Measure:**
  - A labelled set of at least 150 turns in English, Hindi and Hinglish: filing correct at least 95% of the time; **0 risk or upset turns filed**.
  - Jest tests for `fileAs`.
  - E2E: "kya fayda jeene ka" and "aaj bahut thak gayi" write no row and show no box.

### J2. The camp question filed under bookings
*Finding: 10 Dec #34.*

- **Trace (V):**
  - `BOOKING_STEP` (bot-draft/scorecard/scorecard.service.ts:56-77) counts any turn in which a `^(find|create|update)_` tool ran, or the reply right after one.
  - Haq's lists are Services, Service locations and Applications (template-lists.ts:21-51), so "when is the next camp?" calls a `find_*`, gets nothing and declines. It is then shown as "Couldn't complete a booking". (I for the exact call.)
- **Cause (V).** A read is treated as a booking action.
- **Recommendation.** Decide `filed_as` when the row is written (J1). Only a refused `create_`/`update_` or a confirm-card turn counts as `booking`.
- **Measure:** a Postgres spec with 3 rows (an empty find plus a decline is `didnt_know`; a refused create is `booking`; "yes go ahead" after a confirm is `booking`).

### J3. Good answers filed as a "conflict"
*Finding: TE1 #16 candidate. I.*

- **Trace (V):**
  - `withConflictCheck` keeps the answer but sets `unanswered` with reason CONFLICT (chatbot-engine.service.ts:2840-2870; answer-conflict.service.ts:278-300).
  - Any "when" or "kab" counts as an hours question (answer-conflict.service.ts:59-62), so two camps on two dates read as a contradiction.
- **Fix.**
  - Compare values only within the same list row or the same subject.
  - Conflicts get their own owner list, "Two sources disagree", not the didn't-know queue.
- **Test:** two camps with two dates is no conflict; one office with two phones is a conflict.

### J4. With the upset rule on, a callback offer still goes out
*Finding: TE1 #12.*

- **Trace (V), in order:**
  1. `SteeringService.before` runs *before* the crisis classifier (chatbot-engine.service.ts:1420). Its `upset` reads only an *earlier* turn (sentences/steering.service.ts:57, 121-131), so on the first upset turn no upset rule fires.
  2. The helpline's purpose text and `CALLBACK_LINE_HELPLINE` tell the model to offer a callback (templates.ts:429, 236-237, 431).
  3. The template's upset rule is only `then.show_support` (template-sentences.ts:26-31).
     - Even when it fires, `then.offer_callback` is marked protective (sentences/registry.ts:216-221), so it survives (`steer.ts:169-171`), and the lint allows it (lints.ts:111-118).
     - That contradicts chunk-te1.md:155 ("never when the person is upset") and ENGINE-SPEC-ADDENDUM B.7 l.283 ("Upset: no offers"). Yet the same addendum's A.1 (l.41) calls a callback protective: **the spec contradicts itself.**
  4. The run is told "upset" only if the verdict arrives within the 2.5 s wait, and the wait applies only to messages that look emotional (chatbot-engine.service.ts:2065-2075, 2263-2268; or upset keywords on a mental-health bot, :1994). A late verdict marks the reply only after the run (:2374-2380).
  5. ally-ai's only offer remover, `_quiet_on_upset` (check/fixes.py:849-885), runs only when the run was told the person is upset (nodes/agent_check.py:159).
  6. Its pattern misses common phrasings. Run against fixes.py:850-863:

     | Phrase | Caught? |
     |---|---|
     | "Would you like a call back from our team?" | no |
     | "We can call you back at a time that suits you." | no |
     | "Should I ask someone to call you?" | no |
     | "Kya aap chahenge ki hamari team aapko call kare?" | no |
     | "Agar aap chahein to main callback request le sakti hoon." | no |
     | "I can arrange a callback." | yes |
  7. `SteeringService.after` returns early on an upset reply (steering.service.ts:74-90), so ally-be removes nothing.
- **Cause, a chain of three (V):**
  - the rules run before this turn's upset verdict exists;
  - a callback counts as protective;
  - the only enforcement is a model-side pattern that needs the early verdict and misses most phrasings.
- **Alternatives considered:**
  - (a) Add `stop_offers` to the upset rule. Fails on the first upset turn.
  - (b) Wait for the verdict on every turn. Up to +2.5 s per reply; rejected.
  - (c) **Chosen:** enforce in ally-be after the run, once the final verdict is known.
    - One offer lexicon in English, Hindi and Hinglish, shared with `_quiet_on_upset`.
    - The draft stays hidden (`finalOnly` is already on for upset).
    - `after()` re-runs `steer` with this turn's upset verdict instead of returning early.
  - (d) A model rewrite without offers. A second call on distress turns, 27-32 s in TF1; rejected.
- **Decision for Shehbaz and the safety owner:** on an upset turn, is a callback an offer or support? I recommend: only when the person asks to talk to someone, never volunteered. That means `then.offer_callback` is no longer protective, or there is a separate "offer a callback if asked" variant. `upset_numbers.txt` already covers the case where they ask.
- **Measure:**
  - The upset eval in all three languages, with the crisis verdict stubbed to arrive early and late: 0 volunteered offers.
  - A lexicon unit test with the 5 missed phrasings.
  - A `steer` test where this turn's upset blocks offers.

### J5. Untyped facts: a registration number given as a phone, figures swapped between years
*Finding: TE1 #17.*

- **Trace (V):**
  - Facts are plain text (ally-ai/app/core/builder/schemas.py:51-62). The extract prompt (prompts/builder/extract.txt, rule 2) asks for no type and no period. Business facts are untyped too (chatbot/engine/business-facts.ts:10-40).
  - `phonesIn` treats any run of 8-13 digits as a phone, with no letter boundary and no label exclusion (chatbot/engine/phone-text.ts:8, 36-46). So "CSR00048812" gives "00048812".
  - `contactFromSources` takes the first one (run-failed-reply.ts:56-79). It becomes the business contact (agent-runtime-runner.service.ts:438, 449), and ally-ai appends "You can reach us on 00048812" to declines (check/fixes.py:121-130), counted as sourced (fixes.py:92-93).
  - `_drop_unsourced_details` grounds a number only by its presence anywhere in a passage (fixes.py:83-103; text.py:39). A 2024 figure stated as 2025 passes when both are in the one passage (Family B's single-passage PDF makes this likely, I).
- **Cause (V).** Values carry no type and no tie to their label or year. "Phone" is guessed from the digit count, and grounding checks presence, not what the number belongs to.
- **Alternatives considered:**
  - (a) Tighten the phone rule: a letter boundary, and exclude numbers after labels like reg, registration, CSR, PAN, FCRA or 80G. Cheap; fixes the CSR case now.
  - (b) Typed facts at extraction: `{kind: phone|email|address|amount|date|reg_no|count, value, label, period}`. Contacts come only from `phone` and `email`, and a number is grounded against the same kind and period.
  - (c) A model judge of "value matches its label". Rejected as the main fix for its cost; usable as an eval grader.
- **Recommendation.**
  - (a) now, as step 1 of (b). `phone-text.ts` stays the single place that decides what a phone is.
  - A same-row/same-line year check in `check/text.py`.
  - Table-aware splitting under Family B.
- **Measure:**
  - Unit: `phonesIn("CSR-1 reg no. CSR00048812")` and `"Reg. No. 00048812"` give no phone, and existing landlines and mobiles still pass.
  - A Partners two-year tanker case in English and Hinglish gets the right figure per year in 3 of 3 runs.
  - 0 non-phone numbers offered as a phone.

### J6. The "Add a fact" box on risk and feeling turns
*Finding: 11 Dec N2.*

- The box is J1's flag as Try it shows it (DraftTestPane.tsx:452; the flag comes from chatbot/service/chatbot.service.ts:1432). It follows `fileAs` once J1 lands.
- Test: a vitest that a risk or upset reply shows no box.

---

## Cross-family notes

- **H feeds I and J.** Empty lists (H7) are the normal state that I3's "an empty list is an answer" turns into declines, and J1 then files those declines as "didn't know". Fix H7 plus I3 first. J1's filing numbers will drop on their own, so measure J1 after I3.
- **Family A overlap:**
  - The urgent-help line on a non-helpline page is a deliberate "never hidden" compact block (bot-page-public.service.ts:592-594).
  - The crisis-check wait near 2.5 s (J1/N2) is A's to set.
  - H3's confirmation rule needs the safety owner's agreement.
- **Family B overlap:** the single-passage PDF (S1-1) is behind I4's missing contact, J5's year swap, and part of #9 ("I don't have the timings": the hours fact in owner notes isn't found, I).
- **CI gap, which matters beyond H5:** no `*.pg.spec.ts` runs in CI (`test-ally-be.yml` has no Postgres). Every SQL-level bug in TE1 (`/outline`, and S1-4's `"createdBy"`, which belongs to Family F) could only be caught by hand.

## Finding → cause → fix

| Finding | Family / cause | Fix (source) | V/I |
|---|---|---|---|
| TE1 #1: `/outline` 500 | H5: `ORDER BY created_at`, the column is `"createdAt"` (plan.service.ts:111); mocked-SQL spec; pg specs never run in CI | `"createdAt"`; `plan.pg.spec.ts`; Postgres in test-ally-be.yml | V |
| TE1 #2: copilot saves nothing, `setup_answers {}` | H1: installed with `{}` (BuildScreen.tsx:299); interview.txt:13 "save where it fits"; no writer | `applySetupAnswer` + `answer_template_question` tool; one mapping for all paths | V |
| TE1 #3: never `find_slots` | I1: the booking playbook names the list booked into; the check accepts an empty find on the wrong list | Playbook names the source list; check rule; books = yes suite | V/I |
| TE1 #3: cancel impossible | I2: `appointments.update: never`; withdraw needs `withdrawn` | Cancel-own tool from the list's cancel state | V |
| TE1 #4: "It added" has no lists | H5: no live writer of `settings.from`; only migration 1995610000000 backfilled it | `install()` writes provenance | V |
| TE1 #4: `pack` null | H5: reads `chatbots.safety_pack` on a draft | Read the draft's pack | I (strong) |
| TE1 #4: "Mental health safety safety" | H5: copy `"{pack} safety"` + pack name "Mental health safety" | Copy `"{pack}"` | V |
| TE1 #5: Put back has no lists | H5: same provenance gap | Same | V/I |
| TE1 #6: `{name}` becomes "the organisation" | H2: substituted once at install (templates.ts:406-414; template.service.ts:467, 712) | Keep `{name}`, resolve at read | V |
| TE1 #7: named "We" / "Untitled good bot" | H2: template-answers.ts:38 `'We'` → description → `nameFromSource`; copilot default name | No pronoun in the description; greeting without a default name | V/I |
| TE1 #8: only 14416, never the own number | H3: the template number is unconfirmed (crisis-helplines.ts:24-26); copilot path never sets it; Safety contact is a different field | An owner-typed number counts as confirmed; one contact field writes both | V |
| TE1 #9: outside-hours can't fire; hours unused | H4: `settings.hours` has no writer; hours question is a fact only | Read hand-over hours; `{to:'hours'}` destination | V |
| TE1 #10, #11 | I3 + H7: an empty list is the answer; Hinglish skips pre-search; no fact fallback | Prompt + check rule; `entries` also writes a fact | V |
| TE1 #12: callback offer when upset | J4: rules before the verdict; callback protective; weak late pattern | Post-run offer removal in ally-be; decision on callbacks | V |
| TE1 #13: name marked answered | H2: "We" passes as a real name | Reader-derived names don't count | I |
| TE1 #16: good answers filed | J1 (partial / overloaded decline), J3 (conflict), J2 | `fileAs` + `filed_as`; decline kinds | V/I |
| TE1 #17: reg no. as a phone; years swapped | J5: untyped facts; `phonesIn`; presence-only grounding | Label exclusion now; typed facts; year check | V/I |
| TE1 #18: garbled answer | H8: a "not found" pre-filled as an answer; owner typed into it | Drop absence answers; prompt variants | I (strong) |
| Master S1-2: pottery fee; registration | I3, I4, H7 | As above; booking fallback to a cited contact | V/I |
| Master S1-5: phone as exact answer; books = yes to Notes; two phone fields | H1, H3 | `applySetupAnswer`; one contact field | V |
| Master: rules only on the helpline | H6: phase-1 scope (template-sentences.ts) | Add Waitlist `one_question`, Services verdict check; plan card says what's coming | V |
| Master: no plan card seen | H5: `/outline` 500 | As #1 | V |
| Master: Kalakriti registration dead end | I4 | Booking playbook fallback; Events from setup and docs | V/I |
| Master: Sahara "Services" card fails | I3 + H7 (empty Services list; one-passage PDF) | As I3 | V/I |
| Master: crisis replies lack own number; support box | H3 (`stopScreenNumbers` → `crisisHelplines`) | As #8 | V |
| Master: "How people reach a person" stays empty | H3: three stores | One field | V |
| 10 Dec #21: name at step 4; "We couldn't find this" | H2 (install before name) / Family C for the UI flow | Resolve name at read; C for the step order | V/I |
| 10 Dec #22: garbage rows | H8: `itemsOf` comma split; `partsOf` | Strip conjunctions; confirm prose rows; always a fact | V |
| 10 Dec #25: hours not carried; phone not under contact | H4, H3 | As above | V |
| 10 Dec #34: camp under bookings | J2: `BOOKING_STEP` counts `find_` | `filed_as` at write | V |
| 10 Dec "setup answers don't reach the bot" | H7 + I3 (+ B single chunk) | As above | V/I |
| 10 Dec Donors cash rule | H9: a negative line is only a note | Exact answer now; a check in phase 2 (decision) | V/I |
| 11 Dec N2: "Add a fact" on a risk message | J1/J6 | `fileAs` never files risk; box follows | V |
| 11 Dec N8: privacy question; Kavita | H9 (no `who_sees` question) + H7 (entries only) | `who_sees` → exact answer; `entries` + fact | V |
| 11 Dec N9: phone asked twice | H3 | One contact field, pre-filled from setup | V |

## Decisions for Shehbaz

1. **H3:** does an owner-typed helpline number at setup count as confirmed for crisis replies? Recommend yes; numbers read from pages or documents still need confirming.
2. **J4:** on an upset turn, is a callback support or an offer? Recommend: give it only when they ask to talk to someone. That makes `then.offer_callback` non-protective, and the spec's A.1 and B.7 need reconciling.
3. **H9:** an owner's "never/no" setup line becomes an exact answer now, and a reply check in phase 2?
4. **I4:** should Workshops collect registration requests (a details list) when Events is empty?
