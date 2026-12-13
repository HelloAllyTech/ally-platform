# PR RX1 family C: what the copilot shows the owner (C1–C7)

This is part 2, family C of RX1 (`family-C-E.md`, sections C1–C7). C8, the interview, is a separate branch. Each fix started with a test that failed on master. The one exception is C4, where the test reproduces the cause (see below).

## What changes

### C1. Raw tool data reaches the owner: one plain-words rule on all three paths
- **Cards (path A).**
  - New `valueWords(field, value)` and `changeWords(field, before, after)` in `assistant-copilot/history/change-sentence.ts`. They are built from the same speech tables as `headlineOf`, plus each lever's form labels (`lever-merges.ts`).
  - Examples: a name pair reads as the name; languages read by their names; a choice reads as its label; parts read as "Label: value".
  - An exact answers change says only the answer that changed ("Added: “When is the next camp?” (and 4 other wordings): On 5 January."), not the whole list.
  - A value with no words reads "Details in History", and a blank one reads "—".
  - `withWords()` in the tools service adds `beforeText`/`afterText` to every change frame, confirm card and batch part, including the copy kept on the session.
  - The panel shows those texts. Its fallback for older cards no longer calls `JSON.stringify`.
- **Receipt (path B).**
  - The copilot's receipt vocabulary now has `describeFailure` (`ownerFailureLine`). It keeps a reason only when the reason was written for people ("Set by Ally."). It replaces any message written for the model (a tool name, "the author", validator text) with "It couldn’t do this step." or "It couldn’t use that value."
  - New `hideFailure` in the shared receipt builder. It leaves off model mistakes the runner already sent back: `not_answered` (the `mark_answered` case), `not_now`, `unknown_*`, `facts_not_given` and others.
  - `describeAssistantCopilotAttempt` names `mark_answered` and the other unnamed tools. Its default is "A step", never the tool's name.
- **Validator (path B).** `BotDraftService.validateDraft` now refuses in plain words ("Choose languages it knows, such as English, Hindi or Hinglish."; "“Instructions” is too long."). class-validator's text no longer leaves the server.
- **Bubble (path C).** `mapCopilotRowsToFeed` uses `userTurnText`. When only ids were stored, the bubble and the locked card show the chosen options' labels.
- **Leak scanner.** `assistant-copilot/util/owner-leak.ts` (be) and `utils/ownerLeak.ts` (web) check for JSON, `ea_…`/UUID ids, validator regexes, `selected ids:` and tool names. The be tests run the card words, receipt lines and validator messages through it. The web panel test renders fixture rows (an older name-pair card, an exact-answer card, a failed receipt and a `[selected ids: …]` row) and checks the page text.

### C6. Refusals and "Open Safety" now reach the owner
- Before, the `refusal` and `open_screen` frames were dropped by both the orchestrator and the web.
- They are now kept on the turn (`metadata.refusals` and `metadata.openScreens`), returned by `messageView`, handled by the stream hook (`addNotice`) and mapped on hydrate.
- New `CopilotNotices` card: Ally's fixed line, plus its button when the screen can open it.
  - The workspace maps guide screens to its sections (`sectionForGuideScreen`): Safety → Safety and privacy, Knowledge, Channels, Running, and How it answers.
  - Lists, contacts and campaigns show the line without a button.
  - An `open_screen` in a live turn opens its section once, as the line says ("I've opened Safety for you").
  - The interview screen shows the latest turn's notices. There is no button there because it is full screen.
- Contract: `COPILOT_FRAME_KINDS` (constants) lists every frame a tool emits and where the turn keeps it. `copilot-frame-kinds.spec.ts` fails when a tool emits a frame with no home, or when the orchestrator or thread view doesn't keep one.
- A refusal or opened screen now counts as the turn having acted (`stateMoved`). It no longer gets "didn't act on your message" (part of C3).

### C7. No more "Nothing changed" beside "Saved" or "1 change"
- `buildAgentTurnReceipt` drops `unchangedBecause` when something changed. This applies to every agent: it never reads right beside a change.
- A decision note is now `noted` ("1 note", listed under "Noted"), not a change.
- The copilot also drops `unchangedBecause` on a turn with a refusal or an opened screen.
- The web `AgentReceipt` hides "Nothing changed" beside a change, so stored rows are covered too.

### C4. Replies shown twice: reproduced, and not a visible duplicate
- The new panel test shows that page text holds a finished reply twice: once in the log, and once in the screen-reader live region (`.ally-sr-only`, clipped to 240 characters with "…"). That matches "once in full, then again cut off".
- With the screen-reader-only text removed, the reply appears exactly once. That's what a sighted owner sees.
- Nothing changed in the product: the live region is intended (accessibility spike Q3).
- The manual-test skill is user-level (`~/.claude/skills/manual-test-plan`), not in this repo, so I didn't edit it. **Lead:** add a note there that `get_page_text` includes screen-reader text, so a clipped second copy is not a bug.

### C3. Requests ignored during the interview (the part outside the interview service)
- The orchestrator's interview system block now ends with `INTERVIEW_REQUEST_FIRST`. It is in code, so an edit to `interview.txt` can't drop it: "deal with that request first … then ask the NEXT question in the same turn."
- A free-text turn in the interview gets `<request kind="new">`. That excludes answers to a card (`questionId` or `answer`), skips, resumes and revisits.
- C6 makes the refusals visible, and `stateMoved` no longer flags a refused request as unapplied.

### C2. Hinglish can be chosen in free text
- New `chatbot/languages/language-registry.ts` (en, hi, hi-Latn, mr, ta, kn, te, bn), with names and spellings.
- `LANGUAGES.split` resolves names or codes in any case, and a single string such as "English, Hindi and Hinglish", to stored codes.
  - A well-formed code with no name is kept, as before.
  - An unknown name is refused in plain words that list the languages it knows.
- The copilot's hints say Hinglish is `hi-Latn` (`capability-guide.ts`, `config-fields.ts`, the merge hint).
- On the web, `BUILD_COPY.form.languageNames` has Hinglish under both spellings, so Go live, the safety test, Test it and Fields show it. All numbers' language column shows names.

### C5. Labels that said the wrong thing
- `headlineOf` says "Took … off the list of who can chat" only for an activity or access row. The interview's `audience` (a setting) now reads "Who it serves written: “youth 15-24”".
- A guard test checks that no registry field shares a name with an activity-only field.
- The age setting is now **"Age group"**. It was "Who will use it" on Safety and "Who it serves" as the workspace go-live item, the same as the interview's question.

## Needs approval / gate
- **Copy:** every new string is marked `// COPY: needs approval (RX1 C…)` and listed in `ONBOARDING-COPY.md` under "RX1 C":
  - "Age group"
  - "Details in History"
  - the receipt lines and step names
  - "1 note"/"Noted"
  - the language refusal lines
  - the "Hinglish" name
- **Code-held prompt text changes what the copilot does. Run the copilot eval suites (and the interview evals) before merging.** I made no model calls. The changes:
  - `INTERVIEW_REQUEST_FIRST`
  - the `<request kind="new">` block
  - the languages hints and the capability-guide example (`["en","hi","hi-Latn"]`)
- **No `.txt` prompt was edited, so nothing needs publishing to the Skills Store.**
- **Shared runtime:** `buildAgentTurnReceipt` drops `unchangedBecause` beside a change for every agent (Builder, Course Copilot, the character interview). Their specs pass, and the new optional `noted`/`hideFailure` fields change nothing for them.

## Not done
- **For C8 (interview service and prompt):**
  - `interview.txt` should carry the same "request first" rule, plus the C3 eval cases in `eval/cases/interview.cases.ts`:
    - mid-interview "rewrite the crisis message softer" → `refuse` plus the next question;
    - "publish it" → the publish refusal;
    - "add our timings: 10-6" → `set_exact_answer`;
    - no `unapplied_message` warning in any of them.
  - The case "propose `audienceAge` after the audience answer" (C5) is interview work too.
  - I didn't add these cases, so that the two branches don't both edit `interview.cases.ts`.
- **History details** (`ChangeCentre` → Details, and the older `AssistantHome/ChangeHistory.tsx`) still show non-string values with `JSON.stringify`. A follow-up can put the same `changeWords` texts on `AssistantChangeView`.
- **The older AssistantHome copilot panel** (`HomeCopilotPanel`) gets the notice card without a button: that page has no guide-screen opener.
- **`template-plan.ts`'s `LANGUAGE_TAGS`** still has its own three names. They match the registry and could read from it later.
- **The registry and catalogue label for `audienceAge`** stays "Who it serves (age)": changing it would touch the lever-catalogue guard tests.

## Before and after
| | Before (origin/master 51b394270) | After |
|---|---|---|
| Name card `Was:` | `{"name":"Untitled good bot","nameInChat":null}` | `Untitled good bot` |
| Exact-answer card | the whole list as JSON with `ea_…` ids | `Added: “When is the next camp?” (and 4 other wordings): On 5 January.` |
| Receipt, failed `mark_answered` | `mark answered — … Save the author's answer with change_setting first.` | left off |
| Receipt, bad language | `… must match /^[a-z]{2,3}…$/ regular expression` | `Change languages — It couldn’t use that value.` |
| Owner's bubble after an option | `[selected ids: en_hinglish]` | `English and Hinglish` |
| `refuse` / `open_screen` | dropped; no line, no button | line card plus "Open Safety"; the screen opens |
| Note plus change, with `unchangedBecause` | "2 changes" plus "Nothing changed: …" | "1 change · 1 note" |
| "English, Hindi and Hinglish" | refused, or saved as en+hi | `["en","hi","hi-Latn"]` |
| Interview's audience saved | "Took someone off the list of who can chat" | "Who it serves written: “youth 15-24”" |
| be: new specs | none | value-words 9, owner-failure 4, validate-draft-words 2, languages-lever 9, audience-headline 3, copilot-frame-kinds 2, tools +2, orchestrator +4 |
| web: new tests | none | panel +4, reducer +2, AgentReceipt +2, languageNames 10, audienceLabels 1 |
| be: touched areas (assistant-copilot/test, history, llm-agent/runtime, bot-draft service/contract, course-copilot orchestrator) | — | 47 suites, 761 passed, 7 skipped (pg spec, no DB), 0 failed |
| be: related (levers, eval, evals, templates, age-check, follow-ups, roleplay-interview) | — | 27 suites, 624 passed |
| web: assistant-copilot, agent-chat, assistant-interview, assistant-workspace, AssistantHome, utils, languageNames | — | 127 files, 2400 passed |

## How to test
- **C1:**
  - Ask the copilot "rename it to Umeed". The card reads Was: Untitled good bot, Now: Umeed.
  - Ask "add an exact answer: when is the next camp? On 5 January". The card shows only that answer.
- **C6:** ask "rewrite the crisis message softer". The fixed line appears with "Open Safety", which opens Safety and privacy.
- **C7:** ask for a change and a decision note in one message. The receipt reads "1 change · 1 note", with no "Nothing changed".
- **C2:** type "answer in English, Hindi and Hinglish". Languages becomes all three, and Go live shows "Hinglish".
- **C5:** answer the interview's "Who it serves". History reads "Who it serves written: …". Safety shows "Age group".

Manual: proposal c8254dd6-99e7-45b4-bb69-1e96f2500aeb
