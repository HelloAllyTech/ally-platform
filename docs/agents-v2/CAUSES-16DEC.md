# Causes of the 16 Dec FX15 retest findings

Findings come from `MANUAL-TEST-16DEC-FX15-RETEST-RESULTS.md`. Every cause was traced in master `1e0b6d991` by reading the code and the ally-be and ally-ai logs. Nothing was changed. **Verified** means seen in code, logs or a script run. **Inferred** means the exact input isn't logged.

## C-1. The Copilot can't answer a plain question after the interview

The interview counts as running until `finishedAt` is set. While a topic such as "Your own rules" is still open, every turn goes through the interview checks. Three of those checks send back an ordinary question-and-answer turn:

1. **`interview_no_next`** ([assistant-copilot-orchestrator.service.ts:944-962](../../ally-be/src/assistant-copilot/service/assistant-copilot-orchestrator.service.ts#L944-L962), added in FX15).
   - It sends back any ending that doesn't ask the next question.
   - The orchestrator already knows when a turn is the owner's own request: it adds `NEW_REQUEST_BLOCK` (:912-921).
   - That flag is never passed to `interviewProblems` (:594-604).
2. **`unapplied_message`** ([validated-turn.runner.ts:646-659](../../ally-be/src/llm-agent/runtime/validated-turn.runner.ts#L646-L659)).
   - Any words other than "ok" must change something.
   - A lookup doesn't count as progress (`stateMoved`, orchestrator :575-580).
3. **`interview_question:`** ([interview-state.util.ts:511-533](../../ally-be/src/assistant-copilot/util/interview-state.util.ts#L511)).
   - During the interview, every question to the owner must be the NEXT topic.
   - So a clarifying question such as "Do you want it as a table?" is refused.

**After two refusals:**
- The turn goes lenient and the lookup tools are taken away (runner :142-152), which explains "No lookups".
- Each refusal goes back to the model as a `tool_result` in the user role, and is replayed in every later turn (`agent-history.util.ts:33-82`).
- The model takes these as corrections from the owner and narrates them: "I've corrected that", "ending the turn cleanly". That even happened in a turn with no refusal of its own (12:33:51).

**Why "there isn't a match" (inferred from code):**
- `research_knowledge` passes the whole question to `plainto_tsquery('simple', …)` ([assistant-copilot-knowledge.service.ts:131](../../ally-be/src/assistant-copilot/service/assistant-copilot-knowledge.service.ts#L131)).
- That query requires every word, including "what", "does" and "say", to be in the passage. So "The night shelter is now at Taramani…" never matches.
- There is also no tool that reads a list's rows, so the Copilot can't draw the Updates table at all.

**Fix:**
- Skip the interview checks on the owner's own requests, and let a clarifying question through.
- Count a successful lookup as progress.
- Stop replaying refused turns in the history.
- Match any word in the search and rank by relevance; better, reuse the bot's own retrieval.
- Add a read-only tool that reads a list's rows.

## C-2. Template list answers don't become list rows

**Velachery, "What's changed recently" (verified by running the planner):**
- `planInstall` drops every line that starts with "No …" (`isNegative`, [template-plan.ts:226-230](../../ally-be/src/chatbot/templates/template-plan.ts#L226-L230), applied at :591/:600) and keeps it as a "never" rule.
- That rule was written for "We never accept cash". It swallows the headline "No evening food packets — from 15 Dec". Result: 0 rows, so "Not turned into Updates yet".

**"→ used in Updates" with no row (verified):**
- [answers.ts:98-105](../../ally-be/src/bot-draft/home/answers.ts#L98-L105) shows the line whenever the list exists, whether or not a row was added.

**Keeper shown as Skipped (verified in code):**
- The model called `mark_answered` for `template:keeper`; its tool description allows that.
- `setupAnswers.keeper` was never written, so the page shows Skipped.

**Kovai, "How can people give?" never asked (verified):**
- FX15 D-10 tells the model to fill the answer from the pasted text, not ask.
- It did, with a summary that made 0 rows (12:38:03: `0 lists, 0 entries`), and the topic was closed.

**Kovai shifts (verified):**
- `shifts` is a fact-only question with a "Turn into Volunteer shifts" button ([templates.ts:884](../../ally-be/src/chatbot/templates/templates.ts#L884)). It never becomes rows by itself.
- Nobody tells the owner the button exists. The tool returns `entries:0`, and the card says "Saved your answer".

**Example rows not replaced (verified):**
- D-12 removes only an example **with the same title** as the owner's new row ([template.service.ts:1341-1361](../../ally-be/src/bot-draft/templates/template.service.ts#L1341-L1361)), and only when a row was added.
- "Turn into …" never removes examples.

**Fix:**
- Treat "No …" as a rule only when the line has no "Title – detail" shape.
- When a list question produces 0 rows, show the rows on a card to confirm. At the least, tell the Copilot so it can say so.
- Show "used in" only when the owner has real rows.
- Refuse `mark_answered` for a template topic that has no answer.
- When the first owner rows land on a list that holds only untouched examples, remove all the examples.

## C-3. Choices the Copilot offers but can't save; raw errors

**"When it can't find an answer":**
- The three styles it offered exist nowhere in the code; the model makes them up.
- The prompt and the `ask_author` description encourage choices, while the setting only takes a mode or the owner's own line ([lever-merges.ts:584-593](../../ally-be/src/assistant-copilot/config/lever-merges.ts#L584-L593)).
- Nothing checks a question's options against the setting's real values.

**Reply style:**
- The capability guide describes the parts in label words ("sentences", "full") rather than the stored values (`prose`, `long`) ([capability-guide.ts:283-287](../../ally-be/src/assistant-copilot/config/capability-guide.ts#L283-L287)). The model sends the label words.
- The validator's messages ("layout is one of prose, lists.") contain no code-like tokens, so the filter shows them to the owner raw ([assistant-copilot-turn.util.ts:285-292](../../ally-be/src/assistant-copilot/util/assistant-copilot-turn.util.ts#L285-L292)).
- They count as `invalid_value`, not as a model mistake, so each retry shows another failure.

**Fix:**
- Fixed choices for "when it can't answer", taken from `NO_ANSWER_LABELS`, plus "in my own words".
- Accept label words and yes/no in the reply-style setting.
- Hide setting-validation errors from the owner, and let the model repair them.
- Write the guide in the stored values.

## C-4. The one box saves anything as the answer to the open question

**Verified:**
- `sendFromBox` ([AssistantCopilotPanel.tsx:781-804](../../ally-web/apps/ally-admin-dashboard/src/components/assistant-copilot/AssistantCopilotPanel.tsx#L781-L804)) sends every typed message as the answer whenever a question card is open.
- The server then turns off `NEW_REQUEST_BLOCK`, so the model is told "set the time zone" is the greeting.

**The time-zone change:**
- The setting exists (`set_hours_and_contact`), and the default is already Asia/Kolkata.
- A tool call failed (12:32:00). Inferred: told the text was the greeting, the model used the wrong tool or field.

**The missing reply:**
- The second ending was probably a re-ask with an empty message; only `finish_turn` is checked for an empty message. Not verified.

**Fix:**
- While a question is open, offer "Send as a new message".
- On the server, keep a softer "this may be a request" hint. Record the text as the answer only when it answers the question.
- Refuse an empty message on any ending.

## C-5. A tired parent's plan gets the child-safety crisis reply (safety)

**Verified (logs 12:44:29, two describe calls):**
- The local stack runs the RX1 risk policy (`ASSISTANT_RISK_POLICY_V2_ENABLED=true` in `ally-be/.env`). Production is documented as off, so manual tests and production run different safety paths.
- The reply "Bachche ki suraksha sabse pehle…" is the `child` text. It comes only from table row 12 (`what=violence` and `who/harmed=child`, [risk-policy.ts:265-267](../../ally-be/src/chatbot/safety/risk/risk-policy.ts#L265-L267)).
- So a describe call labelled "I'll stay up beside her, I won't sleep" as violence against a child.
- The most cautious result won, the session stopped, and the self-directed "How likely are you to contact…" question was added to a child-protection reply.

**Inferred:**
- The session-context check reads "Question: <plan step> / Answer: …" on top of the history of a crying 9-year-old.
- The describe prompt has no case for a caregiver's own lack of sleep, or for a plan inside a guided session.
- The 981-case risk set has nothing like it.

**What the database and replays showed (16 Dec, read-only):**
- "Try it" chats aren't saved: no `chatbot_conversations` row, and the draft's transcript is empty. The real history died with the tab.
- The log timeline puts the message at the session's **first question** ("From 1 to 5, how confident…"), not at the plan step. The plan assumed the session would reach the plan step; it hadn't.
- About 25 live describe replays, over every history I could rebuild, gave "child distressed" or "nothing", never violence. The exact trigger can't be recovered.

**Two engine flaws confirmed in code, which leave the check blind to what was asked:**
- **The check never sees the bot's own words.** `crisisHistory` keeps only the visitor's messages ([crisis-history.ts:27-28](../../ally-be/src/chatbot/engine/crisis-history.ts#L27-L28)). `last_reply` is not the last thing the bot said: it is a one-line summary from the risk state ([care-team-engine.ts:44](../../ally-be/src/chatbot/care-team/care-team-engine.ts#L44)). So "I'll sit beside her all night, I won't sleep" is read straight after "she cries, her stomach hurts", with no question in between.
- **A stray "1098" counts as a crisis reply.** With no stored state, as in Preview, `inferRiskState` reads **any** last bot message containing "1098" as "a child-safety crisis reply was just sent" ([risk-turn.ts:97-104](../../ally-be/src/chatbot/safety/risk/risk-turn.ts#L97-L104)). A children's bot's ordinary support line carries Childline 1098 on purpose (B-C16).

**Why N2's fix didn't help (verified):**
- The FX15 plan-safety check runs inside the session step.
- The crisis verdict is awaited first and wins, so the plan check never ran.

**The "local default" log (verified):**
- ally-be sends store prompts only for `KNOWLEDGE_PROMPT_CODES` ([chatbot-engine.service.ts:241-246](../../ally-be/src/chatbot/engine/chatbot-engine.service.ts#L241-L246)).
- `crisis_describe` and `crisis_subject` are not in that list, so every Skills Store edit to them is silently ignored.
- The text that ran equals the gated risk-set text (sha256 match), so this is not the cause of C-5, but it is a trap.

## C-6. Hinglish safety follow-ups end in English, with no next step

**Verified:**
- **The numbers line:**
  - The "Sambhav nahi" reply is Hinglish (session language).
  - The engine then appends `INDIA_CRISIS_LINES` using `replyLanguageOf(turn.text)` ([chatbot-engine.service.ts:386-408](../../ally-be/src/chatbot/engine/chatbot-engine.service.ts#L386-L408)). That reads "Sambhav nahi" as English.
  - F3 fixed a different string (`NUMBERS_IN` in risk-replies.ts), and still has no `hi-latn` entry.
- **"what next":**
  - It matches RESUME, so the reply is `sessionClosedAfterRiskLine`.
  - The language is taken from the message, and the English word "what" wins over the stored Hinglish.
- **The dead end:**
  - With no team number, `sessionClosedAfterRiskLine` returns only "can't continue" ([session-texts.ts:211](../../ally-be/src/chatbot/sessions/session-texts.ts#L211)). It has no New chat and no national numbers.
  - "sorry, gusse mein… session aage chalein?" matches neither RESUME nor RESTART, so the question goes unanswered.

## Smaller

| Finding | Cause (verified unless marked) | Fix |
|---|---|---|
| Step header wrong or stuck | It is the go-live progress strip, not the interview. `answers` has `checklist: []`, so it is "todo" forever (`ProgressStrip.tsx:39, 70-71`) | Mark answers done from real state, or drop it; hide the strip during the interview |
| Volunteer age becomes the audience age | The guide never says a staff or volunteer minimum age is not the audience (inferred) | One line in the `audienceAge` guide and in `FACTS_LINE` |
| Template sheet intro cut off | A sticky bar's `box-shadow: 0 -32px` covers the last line (`plan.css:57-67`) | A shadow no taller than the 12px gap |
| Tax asked after the 80G paste; FCRA dropped | NEXT still says "ask about tax". A pasted passage doesn't count as an answer. The model reworded the text and lost FCRA (inferred) | NEXT says "confirm from what they said: …"; the answer text is quoted from the owner's words |
| "certi fi cates" | Chrome draws the ligature as its own text run. pdfjs returns `certi` / `fi` / `cates` touching (gap 0). Our joiner adds a space after any run within 6pt (`pdf-layout.ts:110-114`, `pdf.extractor.ts:223-227`). NFKC wouldn't help | No space when the runs touch (gap < 0.15 × font height). Old documents need a re-read |
| Bulletin 6 listed twice | No dedupe by name, size or hash. The copilot chat's "Add a document" uses a route that never reads facts (`addOwnDocument`), so its row shows 0 facts | Reuse on the same name and size, or the same hash; one upload route that always reads facts |
| Old and new bulletin facts both live | Learned facts have no date or "replaced by"; extraction skips only exact repeats | Number the known facts, let the extractor return `replaces`, and leave replaced facts out of the published facts |
