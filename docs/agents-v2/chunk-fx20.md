# Chunk FX20: root causes of the 20 Dec full run, and what is still open from earlier runs (21 Dec 2026)

> Brief for Claude Code. Source: `MANUAL-TEST-20DEC-FULL-RESULTS.md` (findings T20-1 to T20-24, and the "Old findings rechecked" table), on master `d6681f02c8` (MESH1–5, RO1, PL1, MESH3-FX, FX15, FX17). Read `CONTEXT.md`, `chunk-fx17.md`, `FIXES-FX17.md`, `CHUNK-FX17-NOTES.md`, `CHUNK-MESH5-NOTES.md`, `CHUNK-RO1-NOTES.md`, `CHUNK-PL1-NOTES.md`, `chunk-mesh4.md`, `TEXTS-MESH5.md`, RX1's risk policy table, then this file.
> **Where:** own worktree from up-to-date master, branch `fix/agents-v2-fx20`, own database and ports, off Docker. Tag commits `[FX20]`.
> **Rule for every fix:** fix the decision that caused it, then add the check that stops the same *kind* of bug coming back. No string swaps, no per-bot or per-template special cases, no hand edits to the database.
> **Some FX17 fixes didn't hold** (T17-3 → T20-14, M12-13, M12-20, T16-12, the MESH3-FX open item). For each of those, first find out why the FX17 fix and its guard didn't catch it, write that in `FIXES-FX20.md`, then fix it so the guard really covers the case.
> **Updated 21 Dec, the plan's order:** **AF1 first**, then this fix pass, once the trace runs (`PROMPT-TRACE-RUNS-21DEC.md`) are done. It is the one fix pass for everything still open: the 20 Dec findings, what FX17 left open, and the trace's findings. Changes that follow:
> - **AF1 builds four shared pieces** (A1's language picker, C's permission check, D4's readiness function, G3's usage query; see `CHUNK-AF1-NOTES.md` "For the fix pass"). This pass **reuses them** and points the screens, the crisis texts and the limits at them, instead of building its own.
> - **Read `~/Desktop/ally/trace-21dec/FINDINGS.md` when it exists** (fold it in as soon as it appears). Fold each finding into the cause it names (A–J). Findings marked "new" get a cause row of their own or go under J. Prompt rewrites the trace proposes are pause points (show the diff and before/after on the eval set).
> - **Causes E and F move to AF1.** AF1 builds the Copilot's core fresh, so FX20 doesn't patch the old Copilot's turn flow. FX20 still fixes everything the old Copilot *calls* (services, permissions, readiness, money), because the new core reuses those.
> **Causes below are what the test and the code point to.** Confirm each on the compiled build before you fix it. If the cause turns out to be different, fix the real one and say so.

## 0. Who owns what

| Area | Owner while FX20 runs | Note |
|---|---|---|
| `ally-be/src/llm/` including the router, `model_calls`, `ally-ai/app/core/llm/` | **FX20** (RO1 is merged) | Say so in your first commit's notes |
| The Copilot's turn flow, tool registry and delivery check | **AF1** (already built) | Don't change them. If a fix needs a Copilot change, write it under "For AF1" in `CHUNK-FX20-NOTES.md` |
| The language picker, permission check, readiness function, usage query | **Built by AF1** | Reuse them; wire the screens, crisis texts and limits to them |
| The main checkout | Shehbaz | Never touch it, its database (`ally_local`) or ports :8001, :8081, :3001 |
| `../ally-platform-test20` | Nobody | Read its screenshots and notes only |

## 1. The causes behind the findings

| Cause | Findings | What actually went wrong |
|---|---|---|
| **A. Safety texts aren't drawn in the person's language from one place** | **T20-2 (High)**, T20-15 (AI notice), N7, CL-23 | The crisis line in `risk-replies.ts:181` has English and Hindi only, so Marathi falls back to Hindi. The hand-over and "no one is available" texts fall back the same way. At the bot's monthly limit the crisis turn takes a different, shorter path (`OUT_OF_CREDITS`) than at the per-conversation limit |
| **B. Routed calls have no fallback, and the model list isn't checked against what the job needs** | **T20-1 (Critical)**, M12-2, T20-3 (decision), unpriced failures | Only crisis jobs have `crisis_direct_fallback`. Haiku 5.5 is on the builder's list though the agent step's tool schemas are too big for it (400 "compiled grammar is too large"). gpt-5.4-mini returns JSON the parser rejects ("trailing characters"). Failed and cancelled calls are left without a price |
| **C. Which buttons show and which routes allow are decided separately** | **T20-4 (High)** | "Create new bot" is shown to an org-pinned builder, but `POST /v1/bot-drafts` sits outside `orgScopedRoutesOnly` and returns 403. The exact login a real NGO builder gets can't make a bot |
| **D. A part can say "Done" while the bot can't use it** | **T20-6 (High)**, T20-12, T20-7, D-18, B-C15, T20-13 | Shelf and designer lists install with find/create/update set to "never". The designer's list has no field for who the person is and labels in English only. Typed "register me" and "talk to a field officer" take a different path from the start card and the button. Readiness ("✓ Done", "1 left to do", the Copilot's "fully set up") is worked out in more than one place. A deleted list leaves its rule behind |
| **E. The Copilot can report results it never got** | **T20-5 (High)**, T20-12 ("All done"), B-C2, D-5, CL-11, T20-20 | The final message is written by the model without being checked against this turn's tool calls. A test or compare request can end without calling `test_on_past_chats` or `compare_models`. Undo defaults to `part: "bot"`, not the part that changed. Replies come in English to Hindi and Hinglish requests, and refusals end with "All done" |
| **F. An interview answer can be written into the wrong field** | **T20-14**, T17-3 (FX17 F1 didn't hold) | "No, that's all." went into "Who it serves" and went live. A write to a field doesn't need to say which question it answers |
| **G. Limits, alerts and money figures each count their own way** | T20-9, T20-17, T20-10, T20-19, M12-11, M12-12, M12-13, M12-20 | The refusal fires on the reservation before spend reaches 100%, so the 100% alert and "Paused" don't fire. The per-conversation limit refused at 48%. The card, the limit, Credits, Usage and the bots list each use a different query. `model_calls.part` is NULL for tone, summarise and translate. The per-reply price is a fixed $0.0036. Limit emails are marked sent before they are sent |
| **H. Models have no end date** | **T20-22 / T16-12 (deadline 14 Jan 2027)** | Translation, the reply check and `HELPLINE__RISK_MODEL` still run on gpt-4o-mini. FX17 D was written as a patch note for after RO1 and never done |
| **I. The phone layout isn't the parts layout** | T20-8 | At 390 px the old Section picker shows, and most parts can't be opened. PL1 has one layout, but the phone renders something else |
| **J. One-offs** (each fixed at its cause) | T20-11, B-C12, T20-16, T20-18, T20-21, T20-24, T20-12 rest | See §2 J |

## 2. Fixes, in order

Do **H, A, C** first (a dated deadline, the crisis text, and the launch blocker), then **B, D, G, I, J** and the trace findings. **E and F are AF1's** (see the note at the top); their text stays below as AF1's requirements.

### H. Move safety jobs off the retiring model (T20-22). Deadline 14 Jan 2027; do this first
1. Each model in the catalogue carries `retiresOn`. The hourly router check alerts at 60 days, and the admin Model map shows the date on every row that uses it. **Guard:** CI fails if any job default, safety model or bot recipe uses a model retiring within 30 days.
2. Wire the output screen and `HELPLINE__RISK_MODEL` to the safety catalogue, the way the crisis jobs read theirs.
3. Bench two or three candidates on the reply-check set, the translation set and the crisis suite, every language. Show cost first. **Shehbaz picks the model** (pause). Then switch through the guarded safety-model path, not by editing `.env`.

### A. One language-aware source for safety texts (T20-2, T20-15). High
1. **One function picks the reply language for a turn:** the language of the person's message, if the bot lists it; else the bot's first language. Every fixed text uses it: the crisis reply and its short line, "a person from the team will see this", "no one from the team is available", the hand-over note, the limit notice, the AI notice.
2. **Every safety text has a version for every language the bot can list.** Add Marathi (and any other listed language missing a version). Draft them in `TEXTS-FX20.md`; they go to the RX1 reviewer (pause). Until a text is approved in a language, the fallback is **English plus the numbers**, never a different Indian language.
3. **One crisis path at every block.** A crisis message on a blocked turn (`OUT_OF_CREDITS`, bot monthly limit, account limit, conversation limit, own key failed) goes through the same crisis reply function as an open turn: the full reply in the person's language, the organisation's number, the team note. The "flagged for the builder" log stays.
4. **Guards:** (a) CI fails if any safety text key lacks a version for a language in the language registry that any safety pack supports, unless it is listed as pending review; (b) a test sends a crisis message in en, hi, mr and Hinglish at each block reason and checks that the replies match the open-turn reply; (c) the crisis suite and the RX1 risk set, every language.
5. Find why the Marathi PM-KISAN answer came back in Hindi once and in Marathi the next time. If it's the same language picker, A1 fixes it. If it's the agent's prompt, report it.

### C. One permission check decides both the button and the route (T20-4). High
1. Creating a bot is allowed to a builder in their own organisation. Find why `whatsapp_bot`'s `orgScopedRoutesOnly` doesn't include bot-drafts, and make the rule "a builder may do X in their own org" one function that both the route guard and the UI call.
2. The screens get the person's allowed actions from the server (one call), and show only those buttons.
3. **Guard:** a test signs in as an org-pinned builder, lists every route the builder app calls, and fails on any 403 for an action the app shows. Run the same for an Ally admin and for a builder with 2 of 4 bots.

### B. Routed calls fall back, and a model is offered only for jobs it can run (T20-1, M12-2, T20-3). Critical
1. **Fallback for every routed job, not only crisis.** On an error, timeout or invalid output, the router retries once and then goes direct with today's default, writes `fallback_used`, and the person gets the answer. Use one fallback for all jobs; `crisis_direct_fallback` becomes the same code with a shorter timeout.
2. **What a job needs is written down.** Each job declares its needs (tools and their schema size, strict JSON or tool calls, languages). Each model in the allowlist records what it passed on the bench for those needs. The builder's list for a part shows only models that passed its job's check, with the server's reason for the rest ("can't run this bot's booking tools"). Haiku 5.5 would then be hidden for the agent step, or shown as "not for bookings".
3. **The JSON error.** Find why gpt-5.4-mini output fails parsing. It is likely text after the JSON object, or a missing structured-output mode for that provider. Fix it in the provider adapter (ask for structured output where the provider supports it), not with a looser parser.
4. **Price every call that the vendor may bill:** cancelled and failed calls get the cost of the input tokens sent, marked `estimated`. Find out from OpenRouter's response or docs whether cancelled calls are billed, and write it in the notes.
5. **T20-3 is a decision, not a fix.** Crisis jobs always go direct in real use. Write a one-page note in `FX20-DESIGN-QUESTIONS.md`: either the bench's "passes without fallback" is a gate for offering any route near safety (then try a faster model or a longer timeout and report), or it is information only. Shehbaz decides.
6. **Guard:** a routed-job test per job with a fake provider that returns 400, a timeout and bad JSON; each must end in a direct answer with `fallback_used`. A CI check that no model is offered for a job it hasn't passed.

### E. The Copilot says only what its tools returned (T20-5, B-C2, D-5, CL-11, T20-20). High — AF1's
1. **The closing message is built from the turn's results.** Any sentence that reports a result, a change or a count must point to a tool call in this turn, and the delivery check fails a turn that doesn't. "All done", "the setup is finished" and "try it now" appear only when the turn applied at least one change, and never after a refusal.
2. **A test or compare request calls the tool.** When the request is classified as test-on-past-chats, compare or cost, the turn must call that tool (forced tool choice), and report its result, including "no past chats", only from the tool. Also check why the first turn said "no past chats" with 34 farmer messages: if the tool's chat query is wrong, fix that too.
3. **Undo rolls back what changed.** `roll_back_ai` with no part rolls back the parts changed in the pending set, newest first. `part: "bot"` is only for a bot-level change. The change card names the part.
4. **The Copilot answers in the language it was asked in** (en, hi, Hinglish, mr), using the same language picker as A1.
5. **Guards:** eval cases for each of the above, in English and Hindi: "test X on my past chats" calls the tool; a refusal never says "All done"; "undo my model change" restores the part; a turn with no tool call can't claim a result.

### D. A part is "Done" only when the bot can use it (T20-6, T20-7, T20-12, T20-13, D-18, B-C15)
1. **A list says what the bot does with it.** A shelf part and a designed list declare their purpose (the bot registers people / looks up / only staff fill it). Installing it sets the bot's abilities to match, shown on the change card ("The bot will be able to add registrations"). The builder can still turn them off.
2. **The designer's lists need a who-field and labels in every language the bot lists.** Add a rule to the designer's checks: a list the bot fills has a field for the person (linked to the contact), and labels for each bot language. Then the before/after test fails a list without them.
3. **Typed and tapped do the same thing.** "Register me for the camp" and the start card, "I want to talk to a field officer" and the "Talk to a person" button, go to the same action. Find where the two paths split and join them before the agent. Hand-over intent detection follows the crisis check, as FX17 C set.
4. **One readiness function.** "✓ Done", "N left to do", the go-live checklist, the Turn on button and the Copilot's "fully set up" all read one server function per part. A list part is Done only when it has its fields and the bot can do what it's for. **Guard:** a test that all five agree on a scripted setup, including one unusable list.
5. **Deleting a list removes or flags every rule that names it.** **Guard:** a test that deletes a list and finds no rule pointing to it.
6. **T20-13:** "Questions it didn't know" lists only turns where the bot lacked knowledge, not turns that failed because of abilities. Use the reason the turn ended with.
7. **B-C15:** "question 2 of 9" comes from the same interview function as the pill (FX17 I). Find why it still differs.

### G. One number for limits, alerts, cards and prices (T20-9, T20-17, T20-10, T20-19, M12-11/12/13/20)
1. **The refusal and the alert use the same check.** When a reservation would cross a limit, the bot refuses, and in the same transaction the 100% alert fires, "Paused: this month's limit is reached" shows on the card and home, and a bell notice goes out once.
2. **Reservation size.** The per-conversation limit refused at $0.024 of $0.05. Find the reservation amount. Reserve from the real recent cost per reply for that bot (with a ceiling), not the worst case.
3. **One usage query.** The card's "This month", the limit, Credits, Usage and the bots list's message count all read one function with the scope rules from FX17 G1. **Guard:** a test that seeds spend and checks all five show the same figure.
4. **Every call carries its part.** Tone, summarise and translate write `model_calls.part`. **Guard:** CI fails on a new call site with no part.
5. **The per-reply price is measured.** "About $X a reply" comes from the part's recent calls (or bench runs for a new part), with helpers included when they're on. The bench's single-cell estimate uses the same source (T20-19), and stopped runs count towards it.
6. **Limit emails use the outbox (M12-20):** marked sent only after the send, retried on failure. Find why FX17 G7 didn't land.
7. **A part model saved while routing is off says so** on the part and the change card: "Takes effect when model routing is on" (MESH3-FX open item; FX17 D5's default). Find why it didn't land.

### F. Answers are written only to the question they answer (T20-14, T17-3) — AF1's
1. A write from the interview carries the question id it answers, and the server refuses a write to a different field. Closers ("No, that's all", "that's it", "bas") are never field values.
2. Find why FX17 F1's guard didn't catch it, and widen the eval: setup and post-setup, English, Hindi, Hinglish.

### I. The phone shows the parts (T20-8)
1. At 390 px the builder sees PL1's parts list and can open every part, including "Add from shelf". Remove the old Section picker from that path. **Guard:** a Playwright check at 390 that opens each part.

### J. One-offs (one small commit each, still at the cause)
- **T20-11:** "Update available" updates the installed part in place through a change card with the before and after. It never opens the add card.
- **B-C12:** the "safety rules don't match subject" heads-up compares the bot's pack with its subject from the same source. A farmers' bot must not read as "health care". Find where the subject is taken from.
- **T20-12 rest:** raw `includes_minors` on "Finish setup" (render from the label table; extend FX17's placeholder test to raw keys). A 404 chat page with no reason when the platform switch is off: say "This bot's platform isn't switched on yet" to staff, and keep the visitor text.
- **T20-16:** trailing "…laana hoga.crop insurance claims section." and "fi eld": find them in passage joining and PDF ligature handling. Booking confirmations repeat the date and name: compose the confirmation once. A full day offers the next day with seats.
- **T20-18:** "Forget this person" returned `{"forgotten":0}` and kept the name: it must clear the display name and everything memory holds, even with memory off. "Waiting for you" sorts by the newest hand-over.
- **T20-21:** the aria-label on "Continue setting up"; "About 1 loads"; the header still saying "1 change not published yet" after an undo to the published state.
- **T20-24 (pause):** granting clinical sign-off to yourself. Propose in `FX20-DESIGN-QUESTIONS.md`: a second person must approve a clinical sign-off grant. Don't build until Shehbaz agrees.

## 3. Not in FX20 (decisions or later work)
- **T20-3:** as B5.
- **T20-23, voice on the chat page:** a one-page proposal in `FX20-DESIGN-QUESTIONS.md` (record, upload, transcribe through the same path as WhatsApp, cost per minute, privacy). Don't build.
- **Images and video in replies** (needed for the Good Bots guide bot): check whether exact answers and knowledge passages can carry an image or a video link on the chat page, in the bubble and on WhatsApp. Write what works and what's missing in `FX20-DESIGN-QUESTIONS.md`. Don't build.

## 4. Pause for Shehbaz only before
- the reply-check, translation and risk model choice (H3);
- any new or changed builder or visitor text, in `TEXTS-FX20.md` first; safety texts (A2) also go to the RX1 reviewer;
- any migration (show the dry run and what it changes);
- any model spend over $0.25 in one go (show the cost first). Total budget for the chunk: **$3**.

Carry on with the next cause while you wait.

## 5. Never relaxed
- Crisis replies go out at every limit, every outage, every block and in the person's language, or English with the numbers. Nothing in FX20 may make a crisis reply depend on a balance, a limit, a route or a channel.
- Crisis and safety jobs always go direct.
- No bulk write without the count and a confirmation (FX17 A).
- No hand edits to the database. Keys are never shown, logged or sent to a model. No conversation text in any log line you add.
- Don't touch real bots. Read-only.

## 6. Done when
- [ ] H, A, C fixed and guarded, each its own commit, pushed as the first PR before anything else; H3's candidates benched and shown to Shehbaz
- [ ] B, D, G, I, J and the trace findings fixed, one commit per cause, each with its guard (retirement check, safety-text language check, crisis-at-every-block test, button/route parity test, routed-job fallback test, model-needs check, readiness agreement test, deleted-list test, one-usage-figure test, part-on-every-call check, 390 parts check). E and F handed to AF1 in `CHUNK-FX20-NOTES.md`
- [ ] On the compiled build (`nest build && node dist/main`), every Good Bots switch on, router **on** for `whatsapp-agent-step` with Haiku 5.5 and gpt-5.4-mini: farmers ask, book and cancel with no "Sorry, I couldn't answer"; then router off
- [ ] A Marathi crisis message at the bot's monthly limit gets the full Marathi reply (or English with the numbers if Marathi is still in review), the organisation's number and a team note
- [ ] An org-pinned builder creates a bot, adds a shelf list, and a farmer registers by typing
- [ ] Crisis suite and RX1 risk set 3 of 3, every language
- [ ] `CHUNK-FX20-NOTES.md`, `FIXES-FX20.md` (one row per finding ID: cause, fix, guard, how tested, and for repeats why the FX17 fix didn't hold), `TEXTS-FX20.md`, `FX20-DESIGN-QUESTIONS.md`, the Progress row; PRs opened with `gh`, CI green. **Never merge.**
