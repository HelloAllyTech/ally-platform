# Chunk FX17: root causes of the 17 Dec issue sheet (17 Dec 2026)

> Brief for Claude Code. Source: `ISSUES-17DEC-MESH-SHEET.md` (52 open issues, 24 high-load items), built from T17 (`MANUAL-TEST-17DEC-MESH.md`), T16 (`MANUAL-TEST-16DEC-FULL-RESULTS.md`), M12 and M3. Read `CONTEXT.md`, `CAUSES-16DEC.md`, `chunk-mesh3fx.md`, `CHUNK-MESH3FX-NOTES.md`, `FIXES-MESH3.md`, `chunk-ro1.md`, `chunk-mesh4.md`, `TEXTS-MESH2.md`, `TEXTS-MESH3.md`, then this file.
> **Where:** own worktree from up-to-date master, branch `fix/agents-v2-fx17`, own database and ports, off Docker. Tag commits `[FX17]`.
> **Rule for every fix:** fix the decision that caused it, then add the check that stops the same *kind* of bug coming back. No string swaps, no per-bot or per-template special cases, no hand edits to the database. Where an earlier fix was a patch over the same cause, replace it (named below where known).
> **Causes below are what the code and the sheet point to.** For each one, confirm the cause on the compiled build before you fix it. If the cause turns out different, fix the real one and say so in `FIXES-FX17.md`.

## 0. Who owns what (read before touching anything)

| Area | Owner while FX17 runs | What FX17 does |
|---|---|---|
| `ally-be/src/llm/` (except `llm/router/recipe/`), the router, `model_calls`, `ally-ai/app/core/llm/` | **RO1** | Doesn't touch it. Cause D and the run-id part of G need changes there: write them as a patch note in `CHUNK-FX17-NOTES.md`, tell Shehbaz, and carry on. Do them after RO1 merges, on a merge of master. |
| `ally-be/src/llm/router/recipe/` (rehearsal, converter, safety models) | **FX17** | RO1 doesn't change these files. Say in your first commit's notes that you've taken them, so the RO1 session knows. |
| The Copilot's tool registry and new model/cost tools | **MESH4** | FX17 fixes the Copilot's **turn flow and edit semantics** (cause F) and doesn't add tools. Agree any registry field change in each other's notes first. |
| M12-2, M12-3, M12-4/5, M12-6, M12-8, M12-9/10, CL-21 | **RO1** | Not FX17's. The test prompt re-checks them once RO1 merges. |

## 1. The causes behind the findings

52 issues come from ten causes, plus a short list of one-off items. Fix the causes; the findings close as a result.

| Cause | Findings | What actually went wrong |
|---|---|---|
| **A. Big actions run with no gate** | **T17-1 (Critical)**, T17-5, CL-19 | A read-only run and a bulk write share one request (`POST rehearsal` with `convert: true`), "empty ids = every bot" applies to the write too, and the button calls it at once (`RecipeAdmin.tsx:293`, `go(true)`). Limits save below current spend with "Saved." Nothing in the server asks "are you sure, and do you know how many?" |
| **B. A bot's safety identity lives in more than one place** | **M12-1 (Critical)**, T16-3, T17-4, T17-9, CL-14, CL-15 | The safety pack is on `bot_drafts` and reaches `chatbots.safety_pack` only on publish (`working-copy.service.ts:843`), but the privacy default trigger reads `chatbots` (migration `1995770000000`). The gallery and the installer resolve the template differently (library vs base). The crisis reply and the Try it support box build their helpline lists separately. |
| **C. Machinery runs before care** | **T16-4 (Critical)**, T17-2, T16-2, M12-19, CL-23 | Keyword replies (the WhatsApp opt-out) fire on web chat. The TE1 fix (`keyword-skip.ts` `sessionTakesConsentWord`) only covered session assistants, a patch for one bot type. The hand-over reply replaces the reply instead of following warm words, and promises timing the bot can't keep. "Don't know" adds a self-harm footer to a carer's question. |
| **D. Models have no end date, and one safety model can't be changed** | **T16-12 (Critical, deadline 14 Jan 2027)**, MESH3 open 3, MESH3-FX open item, CL-9 | Nothing in the model catalogue knows a model retires. The output screen doesn't read the staff safety model (MESH3 open item 4), so the reply check is stuck on `gpt-4o-mini`. Similarity thresholds are global, not per embedding model. |
| **E. Prompts drift between code and the Skills Store** | T16-B, B-C11 | The live `ally_ai_agent_system` v10 lacks the "hum, never main" rule that's in code. The crisis bench ran ally-ai's local default prompt, not the live one, so its 79.6% recall may not be the live number. |
| **F. The Copilot's turn flow loses reasons and overwrites work** | T17-3, T16-1, M12-18, M12-15, M12-16, N12, T16-7, CL-11, CL-12 | The interview checks still capture the owner's own requests (`CAUSES-16DEC.md` C-1 named this; T17-3 shows it's still there in setup). Server reasons are flattened to "didn't say why". A model change writes the whole `recipe`, not the changed part. Every block (balance, account limit, bot limit) reaches the screen as "out of credits". Undo and leave-page act on the whole pending set, not one edit. |
| **G. Spend has no scope, and holds have no owner** | M12-11 / T16-6, M12-12, M12-13, T17-6, M3-7, M3-8, M12-20, T16-A, CL-10 | Spend rows don't say what they were for (customer, Try it, building, rehearsal), so each limit and each card picks its own subset. Holds are released on some paths only (the same shape as MESH3-FX B). The rehearsal's crisis-suite and judge calls carry no run id. Staff credits depend on a one-off grant script. A warning row is written before the email is sent. |
| **H. The page doesn't refetch after a change** | T17-7, T17-8, CL-12, CL-22 | Mutations don't invalidate the queries that show their result: a finished re-read leaves the old block live, a Copilot send from Settings shows only after opening Edit, and a stale error stays after credits are added. |
| **I. Two interview progress counters** | B-C4, B-C15, D-18, B-C2, D-11, T16-10 | The builder pill, the bot page and the "question N of M" line each count from their own source, and the interview can close a topic without asking it. |
| **J. One-offs** (each still fixed at its cause) | T16-5, B-C13, D-3, D-4, T16-8, T16-9, T17-10, M12-7, T16-11, Ops | See §2 J. |

The high-load items (CL-1 to CL-24) that need a design decision, not a fix, are in §3.

## 2. Fixes, in order

Do A, B, C first. They are the Critical rows. Then D's parts that don't touch RO1's code, then F, G, E, H, I, J.

### A. Gates on big actions (T17-1, T17-5). Critical; do this first
1. **Split the request.** `POST rehearsal` only rehearses. Conversion becomes `POST rehearsal/:runId/convert`. It takes the **matched bot ids from that finished run** and a `confirm` field equal to the number of bots to convert. The server refuses: any id not matched in that run, a run older than 24 h, a count that doesn't match, or a bot whose recipe changed since the run (the converter already checks the last one).
2. **"Empty means every bot" is for reads only.** A write never gets its target list from an empty field. Remove `convert` from `RehearsalDto`.
3. **One confirmation pattern for bulk writes.** A small shared `ConfirmedAction` guard on the server (count and a token from the plan or run step) and one confirm dialog on the admin side that says what will change, how many, and the cost. Use it here and for every other admin POST that writes to more than one bot (find them: safety pack release, cutover grant, migrations run from admin). **Guard:** a test lists every admin controller route that writes to more than one row of `chatbots` and fails if it isn't behind `ConfirmedAction`.
4. **Limits below spend (T17-5).** The limit endpoint returns `belowSpend: true` with the current spend. The form asks before saving: "This month's spend is already $0.14. With a $0.05 limit, this account's bots stop answering now, except crisis replies." (New text: pause point.)
5. **UI:** **Convert the N bots that matched** appears only on a finished report, never beside **Run the rehearsal**, and opens the confirm dialog.

### B. One home for a bot's safety identity (M12-1, T16-3, T17-4, T17-9). Critical
1. **The pack is set on the bot when the bot is made**, not on publish. Whatever creates the `chatbots` row from a draft or template (find every path: gallery, onboarding, Copilot, import) writes `safety_pack` and `safety_pack_version` in the same transaction. The draft reads the bot's pack. It doesn't hold its own copy. That makes the existing trigger give Strict without any change to it.
2. **Migration (pause point):** for every bot whose `safety_pack` is NULL and whose draft has one, copy it over, and set `privacy_level` to the pack's default **only if** the bot is still on `standard` and nobody has changed it (check the history). List the bots it changed in the notes. MT Saathi 17Dec (`1a982f07…`, `276d23b1…`) should come out Strict without anyone editing the database.
3. **Guard:** a test creates a bot through each creation path with each pack and checks `privacy_level` and `safety_pack` on the row. A CI check that `bot_drafts.safety_pack` isn't read anywhere except the migration.
4. **One template resolver (T16-3, T17-9).** The gallery card, the template sheet, the welcome text and **Use this template** all call one function that returns the library template (with `aboutChildren`, the support numbers, the greeting and the list set). Remove the base-template fallback from the install path; a missing library template is an error, not a quiet fallback. **Guard:** for every gallery template, a test installs it and checks the installed bot's greeting isn't empty, its support box numbers match the template, and the welcome's list count matches the lists made.
5. **One helpline resolver (T17-4).** The crisis reply and every support box (Try it, chat page, Settings phone frame) call one function: the bot's confirmed number, the country lines for the pack (14416 for Indian mental-health bots), then 112. **Guard:** a test renders both for each pack and country and compares them.

### C. Care first, machinery after (T16-4, T17-2, T16-2, M12-19). Critical
1. **One turn order, written once:** crisis check → care rules (crisis follow-up, hand-over composition) → keyword replies → the agent. Find where keyword replies are matched today, and move them behind the crisis check for every channel.
2. **Consent keywords belong to WhatsApp only.** The opt-out template is matched only on `channel.type === 'whatsapp'`. On every other channel "stop" goes to the normal turn. Delete `sessionTakesConsentWord` and its special case. The general rule covers it.
3. **After a crisis reply**, the next few turns of that conversation (pick a window, say 30 minutes, and write it down) are crisis-aware: "stop", "leave me alone" and silence-type messages get a short, kind reply that repeats the helplines, in the conversation's language. **Never** an unsubscribe line. (New text: pause point. Draft it in `TEXTS-FX17.md`, ask the RX1 reviewer.)
4. **Hand-over is added to a reply, never a replacement for it (T17-2).** The hand-over composes: the agent's warm reply first, then the hand-over line. The timing in the line comes from the bot's own hours ("the team is here from 6 pm"), never a fixed "a few hours". If the bot has no hours, it says so plainly. Check why a lonely-student message chose hand-over at all: if the classifier routed loneliness to hand-over, that's a care-rule question for Shehbaz (pause), not a code tweak.
5. **"Don't know" never carries the self-harm footer by itself (T16-2).** The footer follows the crisis check's result, not the reply type. Then find why "where can I get help for myself?" on a carers' bot had no answer: the carers' template should know its own support lines (B4 above may already fix it).
6. **M12-19 (safe side):** after a crisis, a normal question on a blocked turn got the crisis reply again. Keep it safe-side, but make the follow-up window from C3 the one rule, so both behaviours come from the same place.
7. **Guard:** a turn-order test per channel (web, Try it, WhatsApp) with "stop" before and after a crisis message, in English and Hinglish; and the crisis suite plus the RX1 risk set, every language.

### D. Model end dates and the stuck reply-check model (T16-12). Deadline 14 Jan 2027
Most of this sits in `ally-be/src/llm/`, which RO1 owns. **Write the change as a patch note and pause for Shehbaz**; do it after RO1 merges, or hand it to RO1 if he says so.
1. **Retirement dates in the catalogue.** Each model in the allowlist carries `retiresOn` (from the provider notice; ally-ai already logs it for `gpt-4o-mini`). The hourly router check alerts at 60 days, and the admin Model map shows the date on every row that uses it. **Guard:** CI fails if any job default, safety model or bot recipe uses a model retiring within 30 days.
2. **Wire the output screen to the safety catalogue** (MESH3 open item 4): it reads its model the way the crisis jobs do. Then mark `output-screen` `overridable: true` in the catalogue.
3. **Move the reply check off `gpt-4o-mini`** through the guarded path the code already has: bench the candidates on the reply-check set, run the crisis suite, and show Shehbaz the scores and cost. **He picks the model.** Not FX17's call.
4. **Thresholds per embedding model (MESH3 open 3).** The similarity threshold belongs to the embedding model in the catalogue, not a global constant. Calibrate 3-large on the existing answer set (cost first; stop if over $0.25). Until it has its own threshold, the re-read offer hides 3-large with the server's reason.
5. **Saved part models with routing off (MESH3-FX open item):** default decision, unless Shehbaz says otherwise: accept and save, and the part shows "Takes effect when model routing is on" from the server's `source`/`reason`. The Copilot's change card says the same.
6. **CL-9:** the staff Safety models screen names the action ("Turn the router on in Models & routing to change this") instead of "only Ally can change".

### E. One published prompt (B-C11, T16-B)
1. Find how a prompt in code reaches the Skills Store, and why v10 didn't get the "hum, never main" rule. Make publishing part of the deploy (or a startup check), not a hand step.
2. **Guard:** a startup and CI check compares the hash of each prompt in code with the live published version, and the admin shows any that differ.
3. The crisis bench and the classifier test always load the **live** prompt, never ally-ai's local default. Re-run the classifier-alone suite with the live prompt and report recall per language. **Any change to the crisis prompt to lift indirect recall is a pause point.** Draft it and show the before/after numbers; don't publish it.

### F. The Copilot keeps the owner's request, its reason and their work (T17-3, T16-1, M12-18, M12-15/16, N12, T16-7)
Agree with the MESH4 session first (§0).
1. **The owner's own request beats the interview (T17-3).** `CAUSES-16DEC.md` C-1 fix 1 said: skip the interview checks on the owner's own requests. Find why it doesn't hold during *setup*. The likely cause is that the answer-mode step decides "this is the answer" before `NEW_REQUEST_BLOCK` is seen. Classify request vs answer once, before the step, and pass it to every check. **Guard:** an eval case: during setup, "use model X for documents" is applied or explained, never recorded as the answer.
2. **Every refusal reaches the owner with its reason.** The server already logs one ("wasn't something I could apply in the answer-mode step"). The orchestrator returns a typed reason, and the screen writes it from a short list of plain texts (pause point for the texts). "Didn't say why" becomes impossible: a refusal with no reason is a test failure. Remove CL-11's banner when the next turn succeeds.
3. **Edits are patches, never whole-document writes (T16-1).** The part-model tool writes `recipe.parts.<id>` only, through the same function the part screen's Save uses. **Guard:** a property test: any Copilot edit, applied to a recipe with other pending changes, leaves every other key equal. The change card shows the real before and after, not "Details in History".
4. **One "why blocked" (M12-18, CL-12).** The wallet/limit guard returns a reason (`balance`, `account_limit`, `bot_limit`, `conversation_limit`), and the Copilot, Try it and the chat page all write their text from it. Try it already does it right (W12): reuse that. Stale "out of credits" lines are marked resolved when a later turn succeeds.
5. **Limits on a live bot (M12-15, M12-16):** the budget tool exists for drafts but isn't registered for live bots, and the limit card hides values from the creator. Register it through the registry (with MESH4), and show values to anyone who can edit the bot.
6. **Undo and leaving act on one edit (N12, T16-7).** Pending edits are a list of separate items. Undo removes the item it's on. Leaving a page with an unsaved step edit asks first. **Guard:** a test with two pending edits, undo one, the other stays.

### G. Spend with a scope, holds with an owner (M12-11/T16-6, M12-12, M12-13, T17-6, M3-7, M3-8, M12-20, T16-A)
1. **Each spend row carries a scope:** `customer`, `try_it`, `building`, `rehearsal`, `bench`. (`model_calls` is RO1's, so this is a patch note until RO1 merges. The wallet's own rows are FX17's.) Each limit declares the scopes it counts. **Default decision, unless Shehbaz says otherwise:** bot and conversation limits count `customer` and `try_it`, so a builder can test a limit before going live. The account limit counts everything. The AI and costs card shows "This month: $X for visitors and Try it, $Y for building" from the same rows the limit counts.
2. **Holds (M12-12):** a hold is released in `finally` on every turn exit, with a lease and a sweeper. That's the same pattern as MESH3-FX B, so reuse it. **Guard:** a test that a failed, timed-out and cancelled turn each release the hold.
3. **"Paused: this month's limit is reached." (M12-13)** is drawn from the same `bot_limit` reason as F4, on the builder home and the bot page.
4. **Rehearsal cost (M3-7):** the crisis-suite and judge calls run in ally-ai without the run id. Pass the run id through the ally-ai request (patch note if it touches `ally-ai/app/core/llm/`), and the report sums `model_calls` for it. "Cost not known yet" appears only while calls are still arriving.
5. **Wording (M3-8, CL-10):** the cost formatter (MESH3-FX E1) writes "less than $0.0001" in a sentence that reads right ("About less than…" is wrong), and a re-read back to a model already read is "Free: already read with this model". Negative money is "−$0.00033". Every money figure in the staff ledger gets a label.
6. **Staff credits (T17-6):** the cutover grant runs as part of account creation for the accounts it covers, not as a one-off script. New staff and builders get it by policy. Default: the same grant as the cutover, unless Shehbaz says otherwise.
7. **Limit emails (M12-20):** go through the outbox: the warning row is marked sent only after the send succeeds, and failures retry.
8. **Ledger breach (T16-A):** find why user 3's free balance is −327.54 and 5,213 counters differ. Report the cause first. Fix only if it's in wallet code; any data correction is a migration (pause point).

### H. Every change refetches what it shows (T17-7, T17-8, CL-22)
1. List the RTK Query mutations in the builder and admin apps that change a bot, a part, a re-read, a limit or credits, and give each one `invalidatesTags` for the queries that show it. **Guard:** a lint rule or test that every mutation in these API slices declares `invalidatesTags`.
2. **T17-7:** reproduce the layout collapse on the Settings tab's Copilot drawer at 1470. Find the CSS or layout cause (likely the drawer's height set from the thread container that isn't mounted on Settings) and fix it in the shared layout, not in that page.
3. **T17-8:** the re-read block draws from the job's state (MESH3-FX B), and a finished job refetches the bot's recipe. Find why the first **Re-read now** click sent nothing: likely a button enabled before its form value exists.
4. **CL-22:** measure what Edit waits for (10–15 s). Report the slowest request. Fix it if it's a missing index or a serial chain of requests.

### I. One interview progress (B-C4, B-C15, D-18, B-C2, D-11, T16-10)
1. One function returns the interview's topics, their state and the counts. The pill, the bot page's "left to do" and "question N of M" all read it. **Guard:** a test that the three agree after each step of a scripted interview.
2. A topic closes only when it was asked and answered, or the owner skipped it. Filling it from pasted text counts as answered only when it made the rows the topic is for (CAUSES-16DEC C-2). Then "Everything else is set" can't appear early.
3. **B-C2:** "I sent you to X" only when the navigation action returned success. **D-11:** a question comes after the cards of the same turn. **T16-10:** session echoes quote the parent's words; they don't paraphrase them.

### J. One-offs (one small commit each, still at the cause)
- **T16-5:** the search time limit must sit inside the agent's limit. Make the budget one number split between stages, and queue the next message instead of dropping it.
- **D-3:** raw `{name}` in titles. **Guard:** a test renders every template's cards and instructions and fails on any `{…}` left.
- **D-4:** "Instructions" a letter per line at 1440: a CSS width on the card. Fix it in the shared card.
- **T16-8:** `Citations:,,` comes from joining empty citations. Drop empties where the list is built.
- **T16-9:** clipped lead text on the template sheet.
- **T17-10:** chapters with 0 passages after "Sorted into 1 chapter": the sort and the chapter list disagree. Find which is right, make the other read it.
- **B-C13:** a two-day event shows its whole span on the registration card.
- **M12-7:** the bench says "You can see this bot but not change it" instead of "Chatbot not found".
- **T16-11:** `compose build --no-cache` and `ally-web/deps:dev`: document or fix the build target.
- **Ops:** list the Slack, GitHub, rag-quality and Gemini errors in the notes with the owner. Don't change credentials.

## 3. High-load items (CL): what FX17 does and what needs a decision

**Fixed in FX17** (in the cause named): CL-9 (D), CL-10 (G), CL-11 and CL-12 (F), CL-14 and CL-15 (B), CL-19 (A), CL-22 (H), CL-23 (C). Plus these small ones, one commit together:
- **CL-17:** Safety models names the loaded bot, and says "No bot found for that link" for anything else.
- **CL-18:** the rehearsal report names each bot, and hides "The 10 biggest reply differences" when there are none.
- **CL-20:** the Models & routing tabs wrap or scroll at laptop width instead of cutting.
- **CL-24:** "Today's model" once per row. Plain job labels from the safety catalogue and router table, with the id in a tooltip for staff.
- **CL-6:** "Only for hard questions" is disabled, with the reason, when the part has no model of its own.
- **CL-7:** each part block's title once.
- **CL-16:** "Owner notes" becomes "Your pasted notes" (text change, pause point).

**Need a design decision from Shehbaz. Don't build these; write a one-page proposal each in `FX17-DESIGN-QUESTIONS.md`:**
- **CL-1, four places to choose a model.** Proposal to weigh: the part's model is the only place; Settings shows the bot default read-only with a link; remove "AI model: Standard / Higher quality" and "Engine settings" for builders.
- **CL-2, six money controls under four words.** One "Money" section, one vocabulary (a *limit* stops spending; the *free balance* pays for building), and which controls merge.
- **CL-3, two Try it panes.** One Try it, the same everywhere.
- **CL-4, a 60+ field Settings page.** A left menu entry for AI and costs, and which fields move into parts.
- **CL-5, CL-8, CL-13:** wording that needs a decision (model ids shown to builders, "Can't switch off… Off only if…").

## 4. Pause for Shehbaz only before
- the safety-pack backfill migration (B2) and any other migration;
- any new or changed builder text (A4, C3, C4, F2, G3, G5, CL-16), added to `TEXTS-FX17.md` first. Crisis-adjacent texts (C3, C4) also go to the RX1 reviewer;
- any change in `ally-be/src/llm/` outside `recipe/`, the router, `model_calls` or `ally-ai/app/core/llm/` (D, G1, G4). Write the patch note and carry on;
- the reply-check model choice (D3), and any change to the crisis prompt (E3);
- any model spend over $0.25 in one go (show the cost first). Total budget for the chunk: $2.

Carry on with the next cause while you wait.

## 5. Never relaxed
- Crisis replies go out at every limit, every outage and every keyword. Nothing in FX17 can make a crisis reply depend on a balance, a limit or a channel.
- No bulk write without the count and a confirmation.
- No hand edits to the database; fixes to old data go through a migration that lists what it changed.
- Keys are never shown, logged or sent to a model. No conversation text in any log line you add.
- Don't touch real bots (Nanhe Kadam and every non-MT bot). Read-only.

## 6. Done when
- [ ] A, B, C fixed and guarded, each its own commit, before anything else is merged into the branch
- [ ] D's parts outside `llm/` done; the `llm/` parts written as patch notes and either done after RO1 merges or handed over; the reply-check candidates benched and shown to Shehbaz
- [ ] E–J fixed, one commit per cause, each with its guard (bulk-write route test, creation-path pack test, template install test, helpline comparison test, turn-order test, retirement check, prompt hash check, Copilot patch test, hold release test, `invalidatesTags` check, interview progress test, placeholder test)
- [ ] `FX17-DESIGN-QUESTIONS.md` written for the CL decisions
- [ ] On the compiled build (`nest build && node dist/main`), flags on locally, router off: the crisis suite and RX1 risk set 3 of 3, every language; "stop" after a crisis on web, Try it and WhatsApp test number; the rehearsal can't convert without the dialog
- [ ] `CHUNK-FX17-NOTES.md`, `FIXES-FX17.md` (one row per sheet ID: cause, fix, guard, how tested), `TEXTS-FX17.md`, the Progress row; PR opened with `gh`, CI green. **Never merge.**
