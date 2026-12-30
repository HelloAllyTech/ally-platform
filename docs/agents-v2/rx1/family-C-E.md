# RX1: Families C and E, root causes

Worktree `ally-platform-rx1` @ `fix/agents-v2-rx1` (= origin/master 3202995e8). I only read code. Nothing ran: the worktree has no `node_modules`, and the rules ruled out the stack.
**Verified** means I followed the path in code from the trigger to what the owner sees. **Inferred** means the code allows the symptom and nothing else in the path explains it, but confirming it needs a run (each inferred item names the check that would confirm it).
Paths are relative to the repo root. `be/` stands for `ally-be/src/` and `web/` for `ally-web/apps/ally-admin-dashboard/src/`.

---

## C1. Raw tool data reaches the owner: three render paths with no plain-words form

**Hypothesis 1: confirmed (verified), and there are three paths, not one.**

Symptoms: raw JSON in change cards (te1 N6, master S3, 10 Dec #14: `Was: {"name":"Untitled good bot","nameInChat":null}`, `[{"id":"ea_cf706d1e","on":true,"origin":"copilot","answers":{"en":…`, `…"wordings":["next camp",…]}`, and the helpline number shown "as a raw JSON card", S1-5). Tool errors shown to the owner: "mark answered — 'Something it knows' has no saved value yet. Save the author's answer with change_setting first." (te1 N6, master Copilot). The validator text "each value in languages must match /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/ regular expression" (te1 N6, master S2). Ids in the owner's own bubble: "[selected ids: en_hinglish]" and "[selected ids: text]" (te1 N6, master S3, TE1-results #13 "[selected ids: warm]").

### Path A: change and confirm cards stringify any value that isn't a string (web)
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-copilot/AssistantCopilotPanel.tsx:101-108`: `show()` returns strings as they are, joins string arrays, and **falls back to `JSON.stringify(value)` for everything else**.
- `showPart()` (`:114-127`) knows two shapes, a purpose id and a `{name, nameInChat}` pair. Only `BatchParts` uses it (`:137,141`).
- The single-change `ChangeCard` (`:174-182`) and `ConfirmCard` (`:305-317`) call `show()` directly. That's why the name pair leaks there even though `showPart` handles it.
- Where the raw values come from: `ally-be/src/assistant-copilot/service/assistant-copilot-tools.service.ts:1416-1515` (`setExactAnswer`) builds the **whole exact-answers list** and sends it through `changeSetting({ field: 'exactAnswers', value: next })`. The card's before and after are therefore two arrays of objects, which become the `[{"id":"ea_…` JSON. The lever cards (`name`, `reaching_a_person`, `risk ladder` and so on) carry structured lever values in the same way.
- The server already has a plain-words writer, `ally-be/src/assistant-copilot/history/change-sentence.ts:1270-1316` `headlineOf`, documented as "Never a raw key and never JSON", with a speech form per field and per lever. The cards use it only for `summary`. The **From/To rows bypass it** and print raw values.

### Path B: the turn receipt prints the model-facing tool error word for word (be)
- `ally-be/src/llm-agent/runtime/agent-turn-receipt.util.ts:150-160`: each failed call becomes `` `${describeAttempt(name,input)} — ${describeFailure?.(call) ?? describeToolFailure(call.result)}` ``.
- `describeToolFailure` (`:64-85`) returns `result.message`, the text written **for the model**.
- `ASSISTANT_COPILOT_RECEIPT_VOCABULARY` (`ally-be/src/assistant-copilot/util/assistant-copilot-turn.util.ts:204-230`) defines no `describeFailure`. Its `describeAttempt` has no case for `mark_answered`, so it falls to `name.replace(/_/g,' ')` (`:200-201`). That is where "mark answered" comes from.
- The message itself is `ally-be/src/assistant-copilot/service/assistant-copilot-interview.service.ts:343-349`: `"${topic.label}" has no saved value yet. Save the author's answer with change_setting first.`
- The regex text arrives the same way:
  - The model sends a bad language code. The lever merge doesn't check it (C2).
  - `BotDraftService.validateDraft` (`ally-be/src/bot-draft/service/bot-draft.service.ts:1180-1193`) passes **class-validator's default constraint message** into `DraftPatchRefused`. The constraint is `ally-be/src/bot-draft/dto/bot-draft.dto.ts:76`.
  - `changeSetting`'s catch (`assistant-copilot-tools.service.ts:1990-2001`) puts `body.message` into `modelResult.message`.
  - From there it reaches the receipt's "Failed" list (`ally-web/apps/ally-admin-dashboard/src/components/agent-chat/AgentReceipt.tsx:103-112`).

### Path C: the owner's own bubble shows the stored model transcript (web)
- `ally-be/src/llm-agent/runtime/agent-question.util.ts:189-214` (`renderAgentAnswer`) stores a structured answer as `[answers question <id>] text [selected ids: a, b | custom: "x"]`, which is the form the model reads.
- `ally-web/apps/ally-admin-dashboard/src/reducer/assistantCopilotReducer.ts:59-65` (`mapCopilotRowsToFeed`) strips only the **prefix**: `.replace(/^\[answers question [^\]]+\]\s*/, "")`. `answeredWith` (`:59-60`) keeps the suffix too.
- Builder, Course Copilot and the character interview use `ally-web/apps/ally-admin-dashboard/src/utils/userTurnText.ts:18`, which strips both the prefix and the suffix. The assistant copilot's reducer never adopted it.

### Cause
Three writers each pass their machine form straight to the screen: raw values on cards, model-facing tool errors in receipts, and the model transcript in the owner's bubble. Nothing between the data and the screen requires a plain-words form.

### Alternatives considered
- **"One rendering path":** rejected. The three leaks are independent, and fixing any one leaves the other two.
- **"Put the fix in the prompt" (system.txt:1 already says "never show settings, JSON"):** rejected. None of these strings is written by the model.

### Recommended fix at the source
1. **Cards:**
   - Send `beforeText` and `afterText` from the server, made by the same speech forms as `headlineOf` (add a `valueWords(field, value)` export to `change-sentence.ts`). For exact answers, describe the item that changed ("Added: 'When is the next camp?' with 4 other wordings"), not the list.
   - The panel renders only those two texts.
   - Delete the `JSON.stringify` fallback. A value with no words shows "Details in History", never the raw value.
2. **Receipt:**
   - Give the assistant vocabulary a `describeFailure` that maps each `error` code to an owner line ("Couldn't save the languages: Hinglish isn't a language it knows yet"). Unknown codes get a generic line, never `result.message`.
   - Add `mark_answered` to `describeAssistantCopilotAttempt`, and make the default case "a step", never the tool name.
   - `mark_answered` failing because the value isn't saved yet is a model mistake, not the owner's. Leave it off the receipt entirely: the runner already sends it back to the model.
3. **Validator:** `validateDraft` maps each constraint to plain words per property (languages: "Choose languages from the list"). The class-validator text never leaves the server.
4. **Bubble:** `mapCopilotRowsToFeed` uses `userTurnText` for `content` and `answeredWith`.

### Test that keeps it fixed
A leak scanner, one helper used in two places:
- **be:** run every eval case in `ally-be/src/assistant-copilot/eval/cases/*` through the receipt builder and the card serialiser.
- **web:** render `AssistantCopilotPanel` with fixture rows that include an exact-answer change, a name-pair change, a failed `mark_answered` call, a `DraftPatchRefused` and a `[selected ids: …]` user row.

The scanner asserts the visible text never matches:
- `/[\[{]\s*"/` (JSON);
- `/\bea_[0-9a-f]{8}\b|\b[0-9a-f]{8}-[0-9a-f]{4}-/` (ids);
- `/\/\^.*\$\//` or `regular expression` (validator text);
- `/selected ids:|answers question/`;
- any snake_case tool name from `tools.definitions()`.

---

## C2. Hinglish can't be chosen in free text; "English, Hindi and Hinglish" drops Hinglish

**Hypothesis 2: partly refuted.** The regex is not the problem. `hi-Latn` matches `/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/` (primary `hi` in lower case, subtag `Latn` allowed). The problem is that **the copilot path has no name-to-code step, so the model has to invent the code.** That part is verified.

Symptoms: te1 N6 ("English + Hinglish" fails with the regex message, ends English + Hindi; En/Hi/Hinglish silently drops Hinglish); master S2 TE1-specific (free text fails, the retry adds Hindi only); master "option button works".

Trace:
- **The setup steps work.** `ally-be/src/chatbot/templates/template-plan.ts:70-74` has `LANGUAGE_TAGS = { English:'en', Hindi:'hi', Hinglish:'hi-Latn' }`, applied at `:606-614` with unknown names dropped.
- **The copilot path has no equivalent:**
  - `ally-be/src/assistant-copilot/config/lever-merges.ts:264-285` (`LANGUAGES.split`) only trims strings and checks the list isn't empty.
  - The only guidance the model gets is `'array of language codes, e.g. ["en","hi"]'` (`config-fields.ts:190-193`, `lever-merges.ts:268`) and `example: '["en","hi"]'` (`capability-guide.ts:93-98`).
  - No prompt or tool description says Hinglish is `hi-Latn`. `grep hi-Latn be/assistant-copilot be/prompts` finds nothing.
  - When the model writes `"hinglish"` (8 letters, fails `[a-z]{2,3}`), `"Hinglish"` or `"en_hinglish"`, `validateDraft` refuses with the raw constraint (C1 path B).
  - The model retries with the only example it has, `["en","hi"]`. That's why the result is English + Hindi and Hinglish is "silently dropped". Inferred: the exact string the model sent isn't recorded. Check `assistant_copilot_messages.tool_calls` for the failed `change_setting` on MT Umeed Helpline or MT Sahara.
- **Why the option button works (master):** an options card carries model-written option ids. The answer reaches the model as `[selected ids: en_hinglish]` (C1 path C). The model then writes its own `change_setting`. In the interview it has the template question's choices ("(choices: English, Hindi, Hinglish)", `interview-state.util.ts:288`) and evidently picks a valid code more often. This path is no more robust, just luckier. Inferred.
- **Where it gets lower-cased:**
  - `normLanguage` (`ally-be/src/chatbot/safety/go-live-gate.ts:166`) and `curatedLanguageOf` (`ally-be/src/chatbot/languages/safety-translations.service.ts:19-23`) lower-case tags for matching.
  - The crisis suite names and lists languages through `normLanguage` (`ally-be/src/bot-draft/checkup/crisis-suite.service.ts:58-67`).
  - Many maps key on `'hi-latn'`: `assistant-copilot.dto.ts:253-255`, `before-after.service.ts:82`, `exact-answer-draft.service.ts:23,32`, `risk-ladder.ts:318-339`, `safety-packs.ts:598-609`.
  - Stored codes are `'hi-Latn'` (`template-plan.ts:73`).
  - The web name tables have no Hinglish entry at all: `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/create/copy.ts:107-115` (en, hi, mr, ta, kn, te, bn) and `ally-web/apps/ally-admin-dashboard/src/constants/en.ts:11946-11952`. So the safety test's language row prints the raw "hi-latn" (10 Dec #24, master second pass S3), and Languages prints raw "mr" wherever the table in use lacks it.

Cause: there is no single language registry. One table maps names to codes (template-plan), the copilot has none, curated texts and DTOs use a second spelling (`hi-latn`), and the web has several partial code-to-name tables.

Alternatives considered:
- **Loosen the regex:** rejected. It would accept "hinglish" as a "language" that the safety suite, reply-language and curated texts don't recognise. The bot would go live replying in nothing curated.
- **Lower-case everything:** fixes the matching but not the model guessing.

Recommended fix at the source:
<!-- docs-path-lint: planned -->
- One module, `ally-be/src/chatbot/languages/language-registry.ts`, holding `{ code: 'hi-Latn', names: ['Hinglish','Hindi in Roman letters', …], label, curated: 'hi-latn' }` for every supported language (Marathi included).
- `LANGUAGES.split` resolves each item through it, by code or by name and case-insensitively. An unknown item gets a plain refusal naming the supported languages.
- `template-plan`'s `LANGUAGE_TAGS` and the curated-key helpers read from the registry.
- The capability guide lists the codes, built from the registry.
- The web gets one `languageLabel(code)` built from the same list (served by `GET …/languages`, or generated) and drops the per-screen tables.

Test: a be unit test that feeds `LANGUAGES.split` the values "English, Hindi and Hinglish", `["en","hinglish"]`, `["English","Hinglish"]`, `["en","hi-latn"]` and `["en","hi-Latn"]`. Each gives `["en","hi","hi-Latn"]` or a prefix of it, and an unknown name gives a plain refusal with no `/` or "regular expression". Add a web test that every code in the registry has a label in every place a language is shown. A copilot eval case: "answer in English, Hindi and Hinglish" saves all three.

---

## C3. Requests ignored while the interview runs ("The copilot didn't act on your message")

**Hypothesis 3: refuted as stated, confirmed in substance.** "Learn mode" in code is only an extra prompt paragraph: `LEARN_MODE_GUIDE`, `ally-be/src/assistant-copilot/config/explain.ts:97-101`, added at `orchestrator.service.ts:697`, and switched in `AssistantCopilotPanel.tsx:54-60`. It holds no state. The state that swallows requests is the **first-time interview**, active while `metadata.interview` exists and isn't finished (`assistant-copilot-interview.service.ts:381-385`). Te1 N6's own heading calls the interview "Learn mode", so the tester's toggle and the interview probably changed together. Inferred.

Symptoms: te1 N6 ("rewrite the crisis message softer" and "publish it" got the next interview question plus "The copilot didn't act on your message, and didn't say why").

Trace:
- **While the interview runs, the system prompt is base plus `interview.txt`** (`orchestrator.service.ts:676-683`). Every turn also carries a code-built `NEXT: ask about …` block (`ally-be/src/assistant-copilot/util/interview-state.util.ts:500-509`).
- **`ally-be/src/prompts/assistant_copilot/interview.txt` gives no way out of the interview:**
  - Line 4: "The <interview> block on each turn says … what to ask NEXT. Follow it … trust it over the conversation."
  - Line 5: "Ask exactly one question per turn with ask_author, and pass its topic (the id from NEXT)."
  - `FALLBACK_INTERVIEW_PROMPT` (`orchestrator.service.ts:115-121`): "Follow the <interview> block on each turn: ask exactly one question … about the NEXT topic."
  - Nothing says "if the author asks for something else, do that first (or refuse), then return to NEXT".
- **The runner then flags the result instead of fixing it:**
  - `ally-be/src/llm-agent/runtime/validated-turn.runner.ts:607-621` raises `unapplied_message` (toUser: "… didn't act on your message, and didn't say why.").
  - It sends the reply back once. If the model again just asks NEXT, the reply goes out with that warning on the receipt.
- **The two asks also hit refusal paths that don't render (C6),** so even a correct `refuse` would look like nothing happened.

Cause: the interview prompt makes "ask NEXT" the job of every turn, and nothing routes an off-topic request out of it. The runner notices but can only warn.

Alternatives considered:
- **The Learn-mode guide:** it reinforces "with each card or question", but on its own it can't stop a request being handled. Not the cause.

Recommended fix at the source:
- Add an interview rule above line 4, in code so a prompt edit can't drop it (like `FIRST_DRAFT_LINE`): "The author's own request comes first: do it, refuse it, or open its screen, then ask NEXT in the same turn."
- Classify the turn before the model runs: a message that answers the open question vs. a new request (any message that isn't an answer to a pending `ask_author`). Pass `<request kind="new">` so the interview block says "Handle the request; NEXT can wait".

Test: interview eval cases in `ally-be/src/assistant-copilot/eval/cases/interview.cases.ts`:
- mid-interview "rewrite the crisis message softer" → `refuse`, plus the next question in the same turn;
- "publish it" → the publish refusal line;
- "add our timings: 10-6" → `set_exact_answer`.

In every one, the receipt must have no `unapplied_message` warning.

---

## C4. Replies shown twice ("once in full, then again cut off")

**Hypothesis 4 (streamed and stored both rendered): refuted.** The leading explanation is a hidden live region that a page-text reader picks up. Inferred, strongly.

Symptoms: 10 Dec #13 ("once in full, then again cut off"), te1 N6, master Interview ("the reply shows twice").

Trace, ruling things out:
- The server stores one assistant row per turn (`orchestrator.service.ts:310-316`, `checkpoint` `:398-447`) and streams the reply once, as a single `token` frame (`validated-turn.runner.ts:684`).
- The web reducer replaces the feed on hydrate and never hydrates while streaming (`assistantCopilotReducer.ts:106-113`).
- A message with a question renders only the card (`ally-web/apps/ally-admin-dashboard/src/components/agent-chat/ChatMessage.tsx:77-90`).
- So there is no double render of stream plus store.

What does render the reply twice:
- `ally-web/apps/ally-admin-dashboard/src/components/agent-chat/AgentAnnouncer.tsx:13,42,67` puts each finished reply in a `<p className="ally-sr-only" role="status">`, **clipped to 240 characters with "…"**. That matches "again cut off" exactly.
- The panel mounts it at `AssistantCopilotPanel.tsx:810`, and the interview at `InterviewScreen.tsx:570`.
- It is hidden by `.ally-sr-only` (`ally-web/apps/ally-admin-dashboard/src/components/v2/core/core.css:50-60`). The manual tests were read through page text or the accessibility tree, where screen-reader-only text counts as content.

Check that confirms it: in a browser, set `.ally-sr-only{display:none}` and see whether the second copy disappears. Or compare the second copy's length (240 characters with "…").

If it is confirmed, this isn't a defect sighted users see. Two related, real problems remain:
- **(a)** A screen reader user hears the reply after reading it in the log. That's intended (the log is `aria-live="off"`), so leave it.
- **(b)** Any eval or test that reads page text double-counts.

Recommended fix:
- Test helpers that read page text exclude `[role=status].ally-sr-only`.
- Note it in the manual-test skill so testers don't log it again.
- If a sighted tester confirms a visible duplicate after the check above, reopen this and look at the `ChatMessage` plus `QuestionCard` pair.

Test: a web test asserting the visible text (via `toBeVisible`) of a finished turn contains the reply exactly once.

---

## C5. Labels that say the wrong thing: one name for two things

**Hypothesis 5: confirmed (verified).**

Symptoms: "Took someone off the list of who can chat · Applied" for the "Who will use it" answer (te1 N6, all 4 bots; master S3, beside "No lookups, nothing changed"). "Who will use it: Not said yet" although the interview asked (master S3).

Trace:
- **Two meanings of `audience`:**
  - The access-list removal emits an activity with `field: 'audience'` (`ally-be/src/chatbot/controller/chatbot.controller.ts:380-388`).
  - Book plan D1 added a registry field also called `audience` ("Who it serves", `ally-be/src/assistant-copilot/config/config-fields.ts:226-229`), saved by the interview.
- **`headlineOf` resolves the activity first, for every area** (`ally-be/src/assistant-copilot/history/change-sentence.ts:1274-1276`). `activity()` checks `field === 'audience'` (`:1238-1245`) **without looking at `facts.area`**.
- **The wording comes from an empty "before":** the interview's first save has `before = ""`, so `who` is empty and the text is "Took someone off the list of who can chat". `complete: true` means no Details either.
- **"Not said yet":**
  - The Safety screen's "Who will use it" is `audienceAge` (adults or under-18; `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/copy/safetyPrivacy.ts:20-21`, `SafetyFields.tsx:22`).
  - The interview's "Who it serves" saves the free-text `audience`.
  - Same label idea, two fields. The interview never sets `audienceAge`, which is also a go-live item (`go-live-gate.ts` `audience_age`).

Cause: one name (or one label) is used for two different things: the access list vs. "who it serves", and "who will use it" for both age and audience. The headline code dispatches on the name alone.

Recommended fix:
- `activity()` runs only when `facts.area === ChangeArea.ACTIVITY || ChangeArea.ACCESS`.
- Rename the access activity's field to `accessList`, with a migration for stored rows or a read-side alias.
- After the interview's audience answer, have the copilot also propose `audienceAge` ("Young people" → may include under-18s, as a confirm card).
- Rename one of the two labels so they can't be confused.

Test: a unit test that `headlineOf({ area: SETTING, field: 'audience', before: '', after: 'youth 15-24' })` reads "Who it serves: youth 15-24". Add a lint test that no registry field name equals an activity field name (`activity()`'s keys vs. `CONFIG_FIELDS`).

---

## C6. Refusals and "Open Safety" never reach the owner

Not one of the listed hypotheses, but it explains several symptoms. Verified.

Symptoms: "There's no Open Safety button" (10 Dec #11, te1 #11 "still no Open Safety", master Copilot). "On safety it tells the owner 'only the owner can confirm'" (master). The "fixed line" refusals look like nothing happened, which feeds C3.

Trace:
- The `refuse` tool emits a `refusal` frame `{reason, line, screen, button}` (`assistant-copilot-tools.service.ts:1192-1229`). `open_screen` emits an `open_screen` frame (`:1231-1275`). The tool results tell the model "The fixed line is shown to the person. Do not repeat or soften it."
- **The orchestrator doesn't store these frames:** `onToolFrame` keeps change, confirm, try_it, open_step, heads_up and quotes, not refusal or open_screen (`orchestrator.service.ts:503-517`).
- **The web stream hook has no case for them:** `ally-web/apps/ally-admin-dashboard/src/hooks/useAssistantCopilotStream.ts:117-168` falls through to `default: return`.
- So the line and button are dropped, and the model has been told not to say the line itself.

Cause: a new frame type was added on the server, but neither the store nor the client was taught it.

Fix: store `refusals` and `openScreens` on the turn's metadata like `openSteps`. Add the reducer cases and render a card with the fixed line and its button.

Test: the panel renders a stored `refusal` row with its line and an "Open Safety" button. Add a be contract test that every `event` name any copilot tool can emit is in a shared `COPILOT_FRAME_KINDS` list that both the orchestrator and the web types import.

---

## C7. "Nothing changed" next to "Saved" / "1 change" on a refusal

Verified.

Symptoms: te1 N6 ("Nothing changed: The request was a correction about delivery" beside "Saved…"), 10 Dec #13 ("badged '1 change', then 'Nothing changed: …'").

Trace:
- `unchangedBecause` is the model's free-text field on `finish_turn` (`validated-turn.runner.ts:669-672`). The receipt keeps it even when `changed` isn't empty (`agent-turn-receipt.util.ts:175-182`), and `AgentReceipt.tsx:125` shows it on its own.
- `changed()` counts a `record_decision` as "Decision note added" (`orchestrator.service.ts:451-457`). A refusal turn that records a decision is therefore badged "1 change".

Fix:
- The builder drops `unchangedBecause` when `changed.length > 0`.
- A decision note counts under "noted", not as a change.
- `unchangedBecause` is shown only when nothing changed **and** nothing was refused.

Test: receipt unit tests for these three combinations.

---

## C8. The interview: re-asks, skips, jumps, stalls, English-only recommendation, duplicates

Hypothesis 6. Each part is listed with its status.

### C8a. Re-asks the name, number and hours (master Interview, te1 N6 "name not picked up", 10 Dec #21)
- **Template questions are "answered" only from `install.setupAnswers`** (`assistant-copilot-interview.service.ts:449-459`). The copilot never writes those (Family H: `setup_answers` is `{}` on copilot-made bots). So a template question stays open until the model calls `mark_answered`.
- `noteFieldChanged` covers built-in topics only (`:361-379`, `INTERVIEW_TOPICS.filter`), never `template:*`. Verified.
- **The first-draft card holds answers that the state machine can't see:**
  - The first draft is a pending `propose_changes` card (`FIRST_DRAFT_LINE`, `interview-state.util.ts:525-531`) that "saves nothing until they approve".
  - Meanwhile the block says "a card with the first draft is waiting … ask NEXT" (`:494-497`).
  - NEXT is computed from **saved** values only (`essentialDone`, `:182-196`), so the name sitting in the unapproved card is asked for again.
  - `interview.txt` line 7 makes it worse: it tells the model to "save it straight away with change_setting", while system.txt line 6 says "Never change anything on your own … only their Approve applies it". The two prompts disagree on whether answers save at once.
  - Verified that the code allows this. Whether the owner had approved the card is unknown, so whether this was the trigger is inferred.

### C8b. Starts at "question 2 of 5", skips essentials Q5 (master)
- The position is the topic's fixed index (`interview-state.util.ts:309`). On a template start, `purpose` (topic 1) is already filled, so the first question shown is 2 of 5. Correct by design, confusing in wording.
- **Q5 (knowledge) counts as done when any exact answer exists:** `hasSources: hasSources || exactAnswersOf(values.exactAnswers).length > 0` (`assistant-copilot-interview.service.ts:108-110`). The phone saved as an exact answer (S1-5) therefore ticked "Something it knows" and Q5 was skipped. Verified.

### C8c. Jumps between Going deeper 3, 1 and 2 (master)
- `questionProblem` (`interview-state.util.ts:391-423`) refuses unknown topics, answered essentials and deeper topics before the essentials are done. It **never requires the question to be NEXT**, so the model may ask any open deeper topic, and the card shows that topic's fixed position.
- Applying the first draft also marks tone and greeting as covered through `noteFieldChanged`, so NEXT moves past them.
- Verified that the code allows the jumping. The exact order the tester saw is inferred.

### C8d. Stalls after an upload; Resume does nothing (master)
- The automatic "carry on" fires only `if (askedNothing && next && !state.unlocked)` (`ally-web/apps/ally-admin-dashboard/src/components/assistant-interview/InterviewScreen.tsx:229-245`).
- **A template start is unlocked from the first moment** (`assistant-copilot-interview.service.ts:144-149`). So after a turn that ends "knowledge is still indexing" with no question, nothing asks again.
- No event fires when indexing finishes.
- "Resume" sends `{interview:{resume:true}}`, which only clears `finishedAt` (`:257`). If the model answers "still indexing" again, it stalls again. That last step is inferred.

### C8e. Never reads the uploaded document (master)
- `interview.txt` has no instruction to use `research_knowledge` to answer template questions from sources.
- The tools forbid it:
  - `set_exact_answer`'s description: "never from facts already in its notes" (`assistant-copilot-tools.service.ts:592-595`).
  - **A code guard refuses any exact answer whose numbers the person didn't type** (`:1450-1464`, `facts_not_given`, "never copy it from the notes").
  - system.txt line 11: "Don't fill it in from the notes."
- "It's all in the PDF, read it" therefore can't produce an answer with a phone number or hours. The model, required to apply something or say why (C3), writes "Nothing changed".
- S1-1 (one chunk per PDF) adds to this, in Family B. Verified.

### C8f. "Use your recommendation" picks English only (te1 N6, master)
- Language is a `confirmDefault` topic, so NEXT says: "Current value: ["en"] — cite it and ask if it is still right" (`interview-state.util.ts:316, 506-508`).
- `interview.txt` line 8: "If a value was already set or has a default, cite it ('It answers in English. Is that right, or should it also answer in another language?'). If they keep it, call mark_answered."
- Nothing tells the model to base the recommended option on the `audience` answer, which is right there in the block (`known()`, `:465-477`). The model anchors on the current value and marks "Keep English" as recommended.
- "Use your recommendation" (`ally-web/apps/ally-admin-dashboard/src/components/agent-chat/QuestionCard.tsx:664`, `explain.ts:94`) takes the model's recommended option, so English only is saved.
- The prompt cause is verified. The model's choice is inferred, and explains both "youth who write in Hindi, Hinglish and English" and "mostly Hindi speakers".

### C8g. The first draft drops "Reply in the language the person writes in" (te1 N6)
- `FIRST_DRAFT_LINE` asks for whole `instructions` "Put in each one their words support and nothing they did not say" (`interview-state.util.ts:525-531`).
- `propose_changes` replaces the field outright, so the template's default instruction lines are lost. Verified.

### C8h. Duplicates exact answers instead of editing; English-only answers (master Copilot, 10 Dec #14)
- `setExactAnswer` with `add` appends with no check for an existing item with the same or similar question (`assistant-copilot-tools.service.ts:1467-1480`).
- `change` needs an `id` "from read_config" (`:603-607`), but the live turn shows `exactAnswers` clipped to 160 characters (`orchestrator.service.ts:932-937`), so ids are usually cut off.
- The answer is stored as `{ en }` only. The tool says "The answer, word for word, in English" (`:614-617`), and `change` with a new English answer **drops the translations** (`:1499-1503`). Verified.

### Interview prompt, quoted (`ally-be/src/prompts/assistant_copilot/interview.txt`)
- L4 "Follow it … trust it over the conversation." → the conversation (a pasted answer, a request) loses to NEXT. Causes C3 and C8a.
- L5 "Ask exactly one question per turn … the id from NEXT." → every turn must ask. Causes C3.
- L7 "save it straight away with change_setting" → contradicts system.txt L6 and the first-draft card. Causes C8a.
- L8 "cite it ('It answers in English. Is that right…')" → anchors the recommendation on the default. Causes C8f.
- L12 "never ask them to paste a long document into the chat" → no rule for text they paste anyway. The pasted facts weren't recognised until a third message (te1 N6), and `mark_answered` failed (C1 path B).
- L13 "save each answer where it fits (often 'Notes it knows'), then mark_answered" → template answers go to Notes, not the field the template's `fills` names (helpline → Safety, hours → handover). Hands off to Family H S1-5.

Recommended fixes, at the source:
- **(i)** Template question state reads the bot's actual fields through each question's `fills` (helpline → `helpline`, hours → `handover`, languages → `languages`), not `setupAnswers`. When the copilot saves a template answer, write `setupAnswers` too (shared with Family H).
- **(ii)** Let NEXT see what the waiting first-draft card proposes. A topic the card fills counts as "proposed": don't ask it, remind the author to approve.
- **(iii)** Knowledge is done only by a real source or an explicit "later", not by exact answers.
- **(iv)** `questionProblem` requires `id === state.next.id` unless the author asked to change it.
- **(v)** The auto-continue drops the `!state.unlocked` condition and also fires on the documents query moving from processing to ready.
- **(vi)** `interview.txt`:
  - The author's request first (C3).
  - "When they paste facts, propose add_passage at once."
  - "Base every recommendation on what they told you (who it serves, where); for languages, recommend every language they said their people write in."
  - "When they point to a document, read it with research_knowledge and propose answers from it, quoting it."
  - The `facts_not_given` guard accepts numbers that appear in one of the bot's own sources, with the quote shown on the card.
- **(vii)** `set_exact_answer add` looks up a near-same question (normalised text, or the existing matcher) and turns it into `change`. The read view lists exact answers by id and question, not as clipped JSON. Hindi and Hinglish answers come from the existing `exact-answer-draft` service.
- **(viii)** The first draft proposes an `instructions` value that keeps the template's lines and adds to them (compose: template lines plus the author's), or leaves instructions out.

**Test the prompt on scripted owners before changing it** (chunk brief). Add eval cases to `interview.cases.ts` for:
- the terse owner;
- the chatty owner;
- one who pastes everything at once (name, number and hours in message 1: assert no topic is asked twice and the knowledge passage card appears);
- answers in Hinglish;
- skips ahead;
- "use your recommendation" after "youth who write in Hindi, Hinglish and English" (assert the languages saved include `hi` and `hi-Latn`);
- "it's all in the PDF" with a fixture source (assert a proposed answer quoting it).

Record the current failures as the baseline.

---

## E. The workspace and going live

**Hypothesis 7: confirmed.** One shared cause, the screens reading different places and refreshing at different times, plus two separate defects (E3 and E4).

### E1. The phone asked for twice; the checklist and the Safety field disagree (te1 N9, master S1-5, second pass)
- **Gate:** `human_contact` reads `humanContactOf(chatbot.settings)` from the **live row** (`ally-be/src/chatbot/safety/go-live-gate.ts:253`, `ally-be/src/chatbot/safety/safety-terms.ts:34-47`). `checklist()` overrides only purpose and languages from the working copy (`ally-be/src/chatbot/safety/go-live-gate.service.ts:209-229`).
- **The same field has two writers on two screens:**
  - Actions → "Reaching a person" (the lever `reaching_a_person`, writing `humanContact` and `handover`, `ally-be/src/assistant-copilot/config/lever-merges.ts:413-498`).
  - Safety → "How people reach a person" (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/safety/SafetyFields.tsx:60-118`, `PUT :id/settings`).
- **The two screens disagree about where the step lives:** the left list puts `human_contact` under **actions** (`ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/sections/index.ts:60`). The progress strip puts it under **safety** (`ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/ProgressStrip.tsx:40-42`).
- **Their caches never refresh each other:**
  - A workspace save invalidates `ASSISTANT_CONFIG`, history and `BOT_DRAFT` only (`ally-web/apps/ally-admin-dashboard/src/api/assistantWorkspace.ts:10-14`).
  - The checklist is tagged `CHECKLIST` (`ally-web/apps/ally-admin-dashboard/src/api/botDrafts.ts:668-672`). The Safety field's settings and the documents list are tagged `CHATBOT_DETAIL` (`ally-web/apps/ally-admin-dashboard/src/api/chatbots.ts:105-107, 122-124`).
  - After the copilot's turn, `refresh` re-reads config, feed, interview, waiting and the book, but not the checklist or documents (`AssistantWorkspace.tsx:394-402`).
  - So the Actions phone "doesn't count" until something else refreshes `CHECKLIST` (first pass). The Safety field "stays empty though the checklist ticks it" (second pass) because its query is stale.
- **The phone from the pasted facts was never used:** the copilot saved it as an exact answer (C8h, Family H).
- Verified in code. The stale-cache trigger is inferred and fits both passes. Check: save the phone under Actions, then reload. If both then agree, the cause is the cache.

### E2. The step pill stuck on Knowledge (te1 N9)
- `stripState('knowledge')` is done when `useGetChatbotDocumentsQuery(...).data.length > 0` (`ProgressStrip.tsx:57-75`, `:85`). That query is tagged `CHATBOT_DETAIL`, which neither the workspace's `refresh` nor the copilot's knowledge tools invalidate (they invalidate the book: `invalidateKnowledgeBook`, `ally-web/apps/ally-admin-dashboard/src/api/knowledgeBook.ts:398-399`).
- Same cause as E1. Verified that it's never refreshed.
- Inferred: whether a copilot "typed by hand" passage shows in the documents list at all. If not, the step can never turn done from a passage.

### E3. Go live jumps to Actions with no word (te1 N9, master S3)
- `openGoLive = () => onScreen(firstNeedingYou(checklist?.items) ?? "safety_privacy", GO_LIVE)` (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/ui/HomeMenu.tsx:72`), and the same in `AssistantWorkspace.tsx:561-563`.
- `firstNeedingYou` (`SetupNavigator.tsx:57-61`) chooses the first section with an undone item. No message is shown, so it looks like a wrong link. Verified.
- Fix: open a "Before you go live" list (the checklist's own `message`s, which already exist in `GO_LIVE_COPY`). Each row links to its section, and the jump happens from a row the owner taps.

### E4. "1 change not published yet" right after going live (master S3 twice, "on every bot")
- **First publish writes the persona without `languages`:** `persona: { …, defaultLanguage: config.languages[0] ?? 'en' }`, plus `settings.enabledLanguages` (`ally-be/src/bot-draft/service/bot-draft-publish.service.ts:498-508`, `:279`, `:440`).
- **Apply writes `persona.languages`** (`ally-be/src/bot-draft/working-copy/working-copy.service.ts:1315-1328`), so the two writers disagree.
- **The live side reads it back as one language:** `languages: persona.languages?.length ? … : [persona.defaultLanguage || 'en']` (`working-copy.service.ts:294-296`).
- **The merge base is then frozen at that reading:** after the first publish, `markLive` sets the merge base to those live values (`:995-999`), so the base holds `["en"]`.
- **The comparison then reports it:**
  - The working copy holds `["en","hi-Latn"]`, so `mergeWithLive` sees working ≠ base and live = base, and reports `languages` as pending (`ally-be/src/bot-draft/working-copy/staged-fields.ts:194-201`).
  - All three bots taken live were multi-language (Kalakriti En+Hinglish, Sahara En/Hi/Hinglish, Manas En+Hi).
- Verified in code that the read-back differs. Inferred that `languages` is the one pending field. Check: `GET …/working-copy/pending` straight after going live returns `changes[0].field === 'languages'`.
- Likely the same cause: master S3, "Language chips don't follow the bot's languages on any bot". Anything reading `persona.languages` on a newly live bot sees nothing.
- Fix: first publish writes the same persona fields as Apply (one `personaPatch(config)` used by both). `liveValues` reads `persona.languages ?? settings.enabledLanguages ?? [defaultLanguage]`.
- Test: a round-trip unit test, for every staged field: `liveValues(publish(config))` must equal `workingValues(config)`. The same must hold after Apply. Pending must be empty straight after the first publish, for single-language and multi-language configs.

### E5. Setting chip "RISK LADDER: A POSSIBLE SIGN OF RISK DEFAULT FOR ITS SAFETY PACK → ASK FIRST." (te1 N9)
- **The words run together:** `partsPiece` joins each part as `` `${lowerFirst(label)} ${piece.change}` `` with only a space between them (`ally-be/src/assistant-copilot/history/change-sentence.ts:372`). That gives "a possible sign of risk" + "Default for its safety pack → Ask first" (`:381-395`).
- **The capitals:** the workspace renders the whole sentence inside `<span className="ally-badge …">` (`AssistantWorkspace.tsx:638-642`), and `.ally-badge` has `text-transform: uppercase` (`ally-web/apps/ally-admin-dashboard/src/components/good-bots/good-bots.css:363-374`). A label style is being used for a sentence. Verified.
- Fix: in `partsPiece`, use `` `${label}: ${change}` `` (sentence case, a colon). The note renders as plain text with a small accent marker, not in a badge.
- Test: a `headlineOf` unit test for a risk-ladder change expects "Risk ladder: A possible sign of risk: Default for its safety pack → Ask first". Add a web test that `preview-note` has no `ally-badge` class.

### Not traced (out of time or not in this family)
- GR1 refusal bilingual and ending "।." (TE1-results).
- Knowledge header "0 facts" (TE1-results).
- "Add the people who may use it" linking to /assistants.
- Raw "selected", "mental_health" and "standard" (same class as C2's missing label tables, not traced one by one).

---

## Summary table

| Finding | Cause (section) | Fix at the source | Status |
|---|---|---|---|
| Raw JSON in change cards (te1 N6, master S3, 10 Dec #14, S1-5 card) | Panel `show()` stringifies; cards carry raw lists (C1 A) | Server sends plain-words before/after from `change-sentence`; no JSON fallback | Verified |
| "mark answered — … change_setting first" (te1 N6, master) | Receipt prints the model-facing `result.message`; no `describeFailure` (C1 B) | `describeFailure` by error code; model-only failures kept off the receipt | Verified |
| Regex text for languages (te1 N6, master S2) | class-validator default message passed through (C1 B) plus no name-to-code step (C2) | Plain constraint messages; language registry resolves names | Verified |
| "[selected ids: …]" in the bubble (te1 N6, master S3, TE1 #13) | Reducer strips the prefix only (C1 C) | Use `userTurnText` | Verified |
| Hinglish free text fails; En/Hi/Hinglish drops Hinglish (te1 N6, master S2) | No language registry on the copilot path; model guesses codes; retries with the `["en","hi"]` example (C2) | One registry used by lever merge, template plan, curated keys and web labels | Verified (exact model value inferred) |
| Raw "hi-latn" / "mr" labels (10 Dec #24, master S3) | Partial per-screen label tables; lower-casing `normLanguage` (C2) | One `languageLabel` from the registry | Verified |
| Requests ignored in "Learn mode"; "didn't act on your message" (te1 N6) | Interview prompt makes asking NEXT the whole turn; the runner can only warn (C3) | Code-built "request first" rule; classify request vs. answer | Verified (Learn-mode link inferred) |
| Replies shown twice (10 Dec #13, te1 N6, master) | Screen-reader live region (240-char clip) read as text (C4) | Exclude sr-only from text-based tests; confirm visually | Inferred |
| "Took someone off the list…" (te1 N6, master S3) | `activity()` matches `field==='audience'` in every area (C5) | Check the area; rename the access field | Verified |
| "Who will use it: Not said yet" (master S3) | `audienceAge` vs. free-text `audience` share a label (C5) | Propose `audienceAge` from the answer; rename a label | Verified |
| No Open Safety button; refusals invisible (10 Dec #11, te1, master) | `refusal` and `open_screen` frames neither stored nor handled (C6) | Store and render them; shared frame-kind list | Verified |
| "Nothing changed" beside "Saved"; refusal badged "1 change" (te1 N6, 10 Dec #13) | Receipt keeps `unchangedBecause` alongside changes; decision note counted as a change (C7) | Drop the reason when something changed; count notes separately | Verified |
| Re-asks name, number, hours (master, te1 N6, 10 Dec #21) | Template questions read `setupAnswers` (never written); waiting draft card invisible to NEXT; prompts disagree (C8a) | Read the `fills` targets; count proposed topics; one save rule | Verified (trigger inferred) |
| Starts at 2 of 5; skips Q5 (master) | Fixed positions; exact answers count as knowledge (C8b) | Knowledge only from sources or "later" | Verified |
| Jumps Going deeper 3, 1, 2 (master) | `questionProblem` doesn't enforce NEXT (C8c) | Require NEXT | Verified (order inferred) |
| Stalls after upload; Resume does nothing (master) | Auto-continue only while locked; template starts unlocked; no indexing-done trigger (C8d) | Continue when unlocked and when indexing finishes | Verified (model reply inferred) |
| Never reads the uploaded document (master) | No prompt rule, plus the `facts_not_given` guard and system.txt L11 forbid it (C8e) | Allow quoting facts from own sources; prompt rule to read | Verified |
| "Use your recommendation" → English only (te1 N6, master) | `confirmDefault` plus L8 anchor on current English; no audience-based rule (C8f) | Recommend from the audience answer | Verified (prompt) / inferred (model) |
| First draft drops the language instruction line (te1 N6) | First draft replaces `instructions` whole (C8g) | Compose with the template's lines | Verified |
| Duplicated exact answers; English-only answers (master, 10 Dec #14) | `add` with no near-match check; ids clipped in the view; `{en}` only; change drops translations (C8h) | Near-match turns add into change; list ids; draft hi and hi-Latn | Verified |
| Pasted facts not recognised (te1 N6) | interview.txt L12 has no paste rule; `mark_answered` refused (C8, C1 B) | "Pasted facts → add_passage" rule | Verified (prompt) |
| Phone asked twice; checklist vs. Safety field (te1 N9, master S1-5, second pass) | Two screens write `humanContact`, each with its own cache tag, never refreshed together; section maps disagree (E1) | One owner screen for the contact; invalidate `CHECKLIST` and `CHATBOT_DETAIL` on every workspace and copilot change | Verified (stale cache inferred) |
| Step pill stuck on Knowledge (te1 N9) | Documents query (`CHATBOT_DETAIL`) never refreshed after copilot or book changes (E2) | Same invalidation; count book passages | Verified / inferred |
| Go live jumps with no word (te1 N9, master S3) | `firstNeedingYou` silent jump (E3) | Open the checklist list first | Verified |
| "1 change not published yet" after going live (master S3) | First publish omits `persona.languages`; `liveValues` reads it back as one language; base frozen at that (E4) | One `personaPatch` for publish and Apply; round-trip test | Verified (field identity inferred) |
| Chip run together in capitals (te1 N9) | `partsPiece` joins label and value with a space; sentence in an uppercase badge (E5) | `label: value`; plain note, not a badge | Verified |

**Tests that keep the whole family fixed:**
1. The leak scanner (C1), run on be receipts and cards and on the web panel.
2. Language registry round-trips (C2).
3. Interview evals for the scripted owners (C8), baseline first.
4. Publish/Apply/live round-trip with pending empty after go-live (E4).
5. A web test that every workspace or copilot change invalidates `CHECKLIST` and `CHATBOT_DETAIL` (E1, E2).
6. Headline unit tests for audience and the risk ladder (C5, E5).
7. A shared copilot frame-kind contract (C6).
