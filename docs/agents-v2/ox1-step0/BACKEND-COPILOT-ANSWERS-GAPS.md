# OX1 Step 0: the backend behind the copilot, working copy, owner answers and gaps

Read-only research on master `01cd7057c` (worktree `ally-platform-ox1`, 8 Dec 2026). Paths are relative to the repo root. Line numbers are from this commit.

**In short**

- There are **three** chat-to-change paths today, not two:
  1. the saved **assistant copilot**, behind `ASSISTANT_COPILOT_ENABLED`;
  2. 20a-2's **change by chat** panel on the home;
  3. the onboarding **browser Copilot**, which runs when the saved copilot is off.
- The saved copilot is the one to keep. It already has a tool registry, a config registry, a unified history with Undo, confirm cards, staging and role checks. What it lacks is approve-before-write, before/after re-runs and per-person threads.
- **Three writes bypass Publish changes today.** Change-by-chat Apply, every "owner answer" (gap answer, Answer it, Correct this, answer later), and the copilot's confirm-card fields all write the live assistant at once.
- **Owner Q&A is never given word for word.** It is appended as a `"{question} {answer}"` line to the Owner notes text, which becomes a PASTE knowledge document. That document is retrieved and paraphrased like any other passage, with no priority over the website. Q4's G+13 ("the owner's answer wins") was never built.
- "Didn't know" turns are stored in `wa_unanswered_questions`, on WhatsApp and the bot page alike. Gaps before launch can be predicted from:
  - each template's `checkups` (StarterCase);
  - the builder's industry `GAP_CHECKLISTS`;
  - the checkup's `needs_input` and `wrong_decline` results.

---

## A. The copilot today, and change by chat

### A1. The saved assistant copilot (book plan P4–P8), `ally-be/src/assistant-copilot/`

**How the switch is read**

There are two server switches, and both are read on every turn:

- **Environment variable.** `ConfigService.assistantCopilot.enabled` is true only when `ASSISTANT_COPILOT_ENABLED` equals `'true'` (`ally-be/src/config/config.service.ts:1175-1190`). `ASSISTANT_COPILOT_MODEL` and `ASSISTANT_COPILOT_PROVIDER` fall back to Course Copilot's model.
- **Global setting.** The `global_settings` row `validated_agent_turns.assistantCopilot` defaults to true (`ally-be/src/llm-agent/runtime/agent-turn-settings.service.ts:19-33`). When it is off, copilot turns are refused.

`AssistantCopilotOrchestratorService.enabled()` combines the two (`service/assistant-copilot-orchestrator.service.ts:217-222`). It is not a `FeatureToggleKey`. The routes sit under the Assistants toggle (`FeatureToggleKey.WHATSAPP_BOT`).

The web app learns whether the copilot is on from:

- `GET v1/chatbots/:id/copilot`, which returns `{ ...thread, enabled }` (`controller/assistant-copilot.controller.ts:89-105`);
- `GET v1/assistant-copilot/status` (`controller/assistant-copilot-status.controller.ts:24-35`).

**Thread model: one per chatbot, shared**

- `assistant_copilot_sessions.chatbotId` is `unique: true` (`entity/assistant-copilot-session.entity.ts:9-14`): "The one copilot thread of an assistant… its Authors and Editors share it".
- The session also holds `metadata` (history summary, pending confirmation cards), the Catch-me-up cache and `costLocked`.
- `assistant_copilot_messages` (`entity/assistant-copilot-message.entity.ts`) has columns `sessionId`, `seq` (unique per session), `role`, `content`, `toolCalls`, `toolResults`, `metadata`, `createdBy`, `authorName` and soft delete.
- Other copilot tables: `assistant_copilot_visits` (per person, "since your last visit"), `assistant_copilot_decision_notes` and `assistant_copilot_access_grants` (support access, at most 72 h).
- Only one turn runs at a time per assistant, using a Redis lock `assistant-copilot:turn:{chatbotId}` (`controller/assistant-copilot.controller.ts:117-146`).
- **OX1 needs the thread per person,** with the assistant as context (brief §2, "For MG1"). Today's unique key is per chatbot, so this needs a migration (see Plan implications).

**The config registry: one table of every field**

The registry is `CONFIG_FIELDS` (`config/config-fields.ts:125-318`), one TypeScript array of `ConfigFieldDef`. Each field has:

- `name`, `label`, `group` (personality, answering, knowledge, safety, channels or settings);
- `source`, one of:
  - `working_copy`, written through `WorkingCopyService.editField`;
  - `home`, written through `AssistantHomeService.saveField`;
  - `chatbot` (columns), written through `ChatbotService.update`;
  - `settings` (the override), written through `ChatbotSettingsService`;
  - `pack`, written through `AssistantHomeService.changePack`;
- `key`, `role` (`build` or `author`), `confirm`, `confirmWhenLive`, `readOnly` (with its reason), `costRaising`, `affectsAnswers` and `hint`.

The fields, by source:

| Source | Fields (registry name) |
|---|---|
| working_copy | name, assistantName, introduction, tone, instructions, languages, suggestedQuestions, declineText, extraNever, **packRules (read-only, GR1)**, ownerNotes, topics, purpose, purposeNote, audience, prechat, branding, **pageLook (read-only, CP1)**, design |
| home | disclaimer*, crisisText*, humanContact*, avoidTopics, archivedMessage, whatsappAccess*, pageLimits ($), language, **pageStatus (read-only: Go live only)**, pageAccess*, handover, timeZone, memory*, widget, busyText, unknownNumberText, unsupportedMediaText |
| chatbot | model ($, confirm when live), answerMode (confirm when live), accessMode*, **knowledgeSource (read-only)** |
| settings | retrieval ($), noAnswerMode, audienceAge*, retentionDays*, alertPolicy*, crisisResumeRule*, waitBeforeNoOneAvailableMinutes*, voice, **abilities (read-only)** |
| pack | safetyPack* (Authors only) |

`*` = `confirm: true` (a confirm card); `$` = cost-raising, which Authors can lock (X2).

How the helpers decide where a write goes:

- `isStagedField` (`:324`): working-copy fields in `STAGED_FIELDS` wait for Apply on a live assistant.
- `isOutsideStaged` (`:349`): fields outside the working copy that shape answers (answerMode, model, retrieval, avoidTopics, language, noAnswerMode, voice) are **held** in the change history as `waiting` on a live assistant (P6).
- `needsConfirm` (`:335`): confirm fields always ask first.

**Writes: `ConfigRegistryService.write`** (`service/config-registry.service.ts:207-312`)

The write refuses, in this order:

1. `read_only_field`;
2. `author_only`;
3. `cost_locked` (an Editor while an Author has locked cost settings);
4. `stale_field`, a version conflict (409);
5. `ConfirmRequired` (`:118`), when the field needs a confirm and none was given.

Then the value is held (outside-staged fields on a live assistant) or written through the field's own service by `writeTo` (`:901-955`). Each write records an `assistant_change_events` row.

**The copilot changes before asking.** The `change_setting` tool (`service/assistant-copilot-tools.service.ts:167-189`, handler `:704-768`) writes **as soon as the model calls it**:

- Before go-live, the change goes live with an Undo.
- After go-live, a staged or held change waits for Apply.
- Only confirm fields put a card in front of the person (`askToConfirm`, `:1143`).
- Its system prompt says so: "Before go-live a change applies at once and the author has an Undo" (`ally-be/src/prompts/assistant_copilot/system.txt`).

OX1's "change card → Approve / Edit / Cancel" is therefore **new behaviour**. Today's flow is write first, then Undo.

**Tools** (`assistant-copilot-tools.service.ts:93-360`):

- read_config, list_knowledge, read_knowledge, research_knowledge, read_decision_notes, read_go_live_checklist, read_history, catch_up;
- change_setting, record_decision, offer_try_it, open_go_live_step, ask_author;
- knowledge-book tools: list_chapters, add_passage, move_passage, edit_passage, delete_passages, archive_source;
- interview: mark_answered.

The tools are static `AgentToolDefinition` constants with a `switch` dispatcher (`:444-668`). There is no pluggable per-tool registry with "who may use it" yet, but every write goes through the registry's role checks.

**What it refuses**

- The read-only fields above:
  - packRules ("Safety rules are changed on Settings → Safety rules");
  - pageLook, pageStatus, knowledgeSource, abilities.
- Author-only fields (safetyPack), and cost fields when locked.
- The working copy's safety lock (`SafetyLockedError`, `bot-draft/safety-pack/safety-lock.ts:7-60`) refuses:
  - a weaker or removed pack;
  - pack rule changes beyond the GR1 levels (`pack_rule_locked`);
  - a removed pack disclaimer.
- **Gap:** `crisisText` ("Reply to someone who may be at risk") is a `home` field with `confirm: true` (`config-fields.ts:182`). After a confirm click the copilot **can rewrite the crisis reply text**, and it goes live at once, because confirm fields are not held.
  - The numbers themselves survive, because `crisisReply` always adds a phone number (`chatbot/engine/chatbot-engine.service.ts:187-258`).
  - OX1's "can never weaken the crisis floor" needs crisisText (and probably alertPolicy and crisisResumeRule) moved to readOnly, or to a "Never" tool group.

**Model calls: no ally-ai involved**

- The copilot runs **in ally-be** through the `llm-agent` runtime (`AgentLlmProviderFactory` and `runValidatedTurn`; `assistant-copilot-orchestrator.service.ts:1-45, 224-560`).
- Prompts live in the Skills Store under `ASSISTANT_COPILOT_PROMPTS` (`constants/assistant-copilot.constants.ts:5-12`):
  - `assistant_copilot_system`, `assistant_copilot_researcher`, `assistant_copilot_history_summary`, `assistant_copilot_catch_up`, `assistant_copilot_interview`;
  - seeds in `ally-be/src/prompts/assistant_copilot/*.txt`, contracts in `ally-be/src/prompt/contracts/prompt-contracts.ts:2544-2556`.
- AI task ids are `assistant-copilot-{turn,researcher,summary,catch-up,interview-turn}` (`ai-task-registry.constants.ts:4692+`).
- Metering: one `usage_events` row per model pass, of kind `change_by_chat` (`service/assistant-copilot-metering.service.ts`).

**Streaming: yes.** `POST v1/chatbots/:id/copilot/messages/stream` sends SSE frames: token, tool_call, tool_result, question, confirm, change, try_it, open_step, decision_note, catch_up, receipt, error, done (`controller/assistant-copilot.controller.ts:107-147`). A ping is sent every 15 s.

**Roles**

| Who | Can do | Where |
|---|---|---|
| Owner, Editor | Everything, through `@ChatbotCan(ChatbotCapability.BUILD)` | `chatbot/access/chatbot-roles.ts:16-27` |
| Owner only ("Author", `MANAGE_PEOPLE`) | Author-only fields and the cost lock | |
| Responder, Viewer | Read the change history only (`ChatbotCapability.VIEW`, `:342-377`) | They cannot call the copilot |

**Change history and Undo** (`entity/assistant-change-event.entity.ts`, `service/change-event.service.ts`)

- Columns:
  - `area` (setting, knowledge, activity, access), `origin` (form, copilot, upload, system), `actor`, `userId`;
  - `field`, `label`, `before`, `after`, `summary`, `reason`, `costNote`;
  - `state` (live, waiting, applied, discarded), `operationId`, `undoes`, `undoneBy`, `copilotMessageId`, `detail`.
- Retention: up to 5,000 rows per assistant, and nothing under 365 days is pruned.
- Endpoints (`assistant-copilot.controller.ts:342-469`):
  - `GET :id/change-history` and `GET :id/change-history/waiting`;
  - `POST :id/change-history/waiting/apply` (`registry.applyWaiting`, `config-registry.service.ts:696-786`);
  - `POST …/:eventId/discard`, `POST …/:eventId/undo` (newest change to a field), `POST …/:eventId/restore` (an older value, as a new event);
  - `POST …/operations/:operationId/undo` (a knowledge operation).
- Hand edits reach this history too: `WorkingCopyService` emits an event that the copilot module records.

### A2. Change by chat (chunk 20a-2): the home's "Change your assistant" panel

**Backend:** `ally-be/src/bot-draft/home/change.service.ts`, routes in `home/assistant-home.controller.ts:204-237`:

- `POST v1/chatbots/:id/changes/propose` returns `{refused, message, changes[{field, before, after}]}`. It is a **plain POST, not SSE**; 20a-2's plan said `/propose/stream`, but that was never built.
- `POST …/changes/apply` and `POST …/changes/:eventId/undo`.
- Roles: `@ChatbotRole(EDITOR)` (BUILD).
- It is charged as an owner run, `assertOwnerRun(..., 'change_by_chat')` (`:121-125`).

**Model:** ally-be calls ally-ai `POST /api/v1/builder/change` (`AiService.proposeChange`, `ally-be/src/ai/service/ai.service.ts:1201`).

- The ally-ai side is `ally-ai/app/api/v1/endpoints/builder.py:103` → `app/core/builder/change.py:189` (`propose_change`).
- One `generate_structured` call, LLMTask `ONBOARDING_CHANGE`.
- Prompt `builder/change` (`ally-ai/app/prompts/builder/change.txt`), Skills Store code `ally_ai_builder_change` (`ally-ai/app/prompts/contracts.py:731-740`), overrides fetched per call (`change.service.ts:157-166`).

**What it can change:** a fixed set (`change.py:59-72`, `change.service.ts:41-49`):

- assistant_name, introduction, tone (warm, balanced or formal), instructions, decline_text, suggested_questions, language;
- plus **add-only** own rules (`add_rule`) and topics to avoid (`avoid_topic`).
- New numbers are dropped by `ungrounded` (`change.py:147-153`).

**What it refuses**

- `weakens_safety` (`change.py:119`): a keyword check on the instruction part of the request, run before and after the model.
- The model's own `refused` flag.
- ally-be words the refusal with `refusalFor` (`bot-draft/service/change-intent.ts:52-89`): crisis numbers, crisis reply, disclaimer, consent or memory, or "a safety rule".
- "What do you know?" is answered from the learned facts with no model call (`asksWhatItKnows`, `change-intent.ts:14`).

**Where Apply writes: straight to the live assistant**

- `write()` (`change.service.ts:217-296`) calls `AssistantHomeService.saveField`, which writes the **live chatbot row and page** (`home/assistant-home.service.ts:179-240`), **and** copies the value into `draftConfig` (TF1 F8, `:283-291`). Own rules go through `home.changeRule`, live as well.
- On a live assistant this **bypasses the working copy and Publish changes**. It breaks OX1's "never relaxed" rule.
- History is a `DraftEvent` (`kind:'change'`, `origin:'panel'`) in `bot_drafts.events`, not `assistant_change_events`.

**Third path: the onboarding browser Copilot**

- Frontend: `ally-web/.../pages/Onboarding/create/Copilot.tsx:129-130`.
- Backend: `POST v1/bot-drafts/:id/changes/propose|apply|:eventId/undo` (`bot-draft/controller/draft-tools.controller.ts:97-150`, `service/draft-change.service.ts:77-300`).
- It uses the same ally-ai `/builder/change`, but Apply goes through `BotDraftService.applyPatch` (path allow-list plus the safety lock). It writes the **draft only**, so it is staged correctly.

### A3. Where each one is mounted in the UI

`ally-web/apps/ally-admin-dashboard/src/`:

| Screen | Copilot on (server says `enabled`) | Copilot off (default) |
|---|---|---|
| Assistant home, right panel `panel === "change"` | `HomeCopilotPanel` (tabs Copilot / History → `AssistantCopilotPanel` + `ChangeCentre`), `pages/AssistantHome/AssistantHome.tsx:118, 325-345` | `ChangePanel` (20a-2 change by chat), `AssistantHome.tsx:346-360` |
| Create → Build / Fine-tune (`pages/Onboarding/create/BuildScreen.tsx`) | `AssistantWorkspace` (Form, Copilot and Test panes; `components/assistant-workspace/AssistantWorkspace.tsx:422-470`), `BuildScreen.tsx:664+` | the `copilot`/`form` mode switch; copilot mode = `AssistantCopilotPanel` with `fallback={browserCopilot}`, i.e. the browser `Copilot.tsx` (`BuildScreen.tsx:521-548`) |

Other pieces of the panel:

- `ChangeCentre.tsx` holds History, with Undo and Restore, and **Waiting to go live**, with Apply all and Discard (`:56-306`). It calls `change-history` and `change-history/waiting/apply`.
- The home header's **"n changes not published yet · Publish changes"** is `pages/AssistantHome/ui/LiveState.tsx:24-80`.
  - It counts `GET v1/bot-drafts/:id/pending` (`api/botDrafts.ts:601`): one per staged field, and one per media file.
  - Publishing calls `POST v1/bot-drafts/:id/apply`, the working copy only.
  - So **held outside-staged settings** (topics to avoid, how it answers, model, retrieval, main language) are **neither counted nor published by the header**. Only `ChangeCentre`'s "Apply all" (`registry.applyWaiting`) publishes them.
  - Two Publish buttons with different coverage is a bug for OX1's single "{n} changes waiting".

### A4. Recommendation: one way in

Keep the **saved assistant copilot** as the only conversational way in, on both Create → Build and Fine-tune, and retire the other two.

1. **Retire** the `ChangePanel` / `v1/chatbots/:id/changes/*` path and the browser `Copilot.tsx` / `v1/bot-drafts/:id/changes/*` path. Keep their ally-ai `/builder/change` only for as long as old clients exist.
   - Carry over the good parts as copilot tools or code: `weakens_safety`, the `refusalFor` wording, `asksWhatItKnows`, `looksLikeAFact`, `onlyAskedFor`, add-only rules and topics.
2. **Approve before write.** Split `change_setting` into `propose_change`, which returns a change card with field-by-field before and after and writes nothing, and a person's **Approve**, which calls `ConfigRegistryService.write` with `actor: PERSON`.
   - The pending card can live in `assistant_copilot_sessions.metadata`, as confirm cards do today (`assistant-copilot-confirm.service.ts`), or in a small table.
   - All Approve does is write the working copy or hold the setting. Nothing reaches people until Publish changes.
3. **Everything through the working copy.** On a live assistant, make the confirm fields that apply at once today stage or hold too: disclaimer, humanContact, whatsappAccess, pageAccess, memory, audienceAge and the others. Only "stronger confirm" operational controls (pause, access, campaigns) should apply at once, after the second confirm.
4. **Crisis floor read-only.** Make `crisisText` (and review `alertPolicy`, `crisisResumeRule` and `waitBeforeNoOneAvailableMinutes`) `readOnly` with a one-line reason, or move them to the "Never" group.
5. **One publish.** The header's count and "Publish changes" should read `GET :id/change-history/waiting` plus the working copy's pending list, and call `registry.applyWaiting`, so held settings are included.
6. **MG1 seams.** Make the tool definitions data, `{name, reads|writes, capability, handler}`. Make `ctx.chatbotId` an explicit tool input that is access-checked on every call. Change sessions to one per `(userId)` or `(userId, chatbotId)`, with `chatbotId` carried on each message.

---

## B. Working copy and Publish changes, the checkup, Try it

### B1. Working copy (`bot_drafts`, `ally-be/src/bot-draft/working-copy/`)

**The row**

- Every chatbot keeps one `bot_drafts` row for life (`entity/bot-draft.entity.ts:23-140`). It holds:
  - `draftConfig` (jsonb);
  - `source` (`ownerNotesDocumentId`, `workingNotesDocumentId`, `pendingDocumentIds`, `learnedFactsDocumentId`, …);
  - `events` (jsonb `DraftEvent[]`), `version`, `liveAt`, and `liveBase` (each field's hash at the last agreement with live).
- `WorkingCopyService.isLive` is true when `liveAt` is set, the status is PUBLISHED, or the chatbot is not DRAFT (`working-copy.service.ts:148-155`).

**Field lists** (`working-copy/staged-fields.ts`)

- `STAGED_FIELDS` (`:14-29`) wait for Apply on a live assistant: name, assistantName, introduction, tone, instructions, languages, suggestedQuestions, declineText, extraNever, ownerNotes, packRules, pageLook.
- `SOURCES_FIELD` ('sources', staged documents) and `MEDIA_FIELD` ('media', MM1) are pseudo-fields.
- `SAFETY_RELEVANT` (`:46-56`) runs the safety check on Apply and is refused at $0.
- `EDITABLE_FIELDS` (`:62-73`) = staged fields + topics, prechat, branding, design, purpose, purposeNote and audience. These are edited per field with versions through `PATCH v1/bot-drafts/:id/fields/:field`.
- `mergeWithLive` (`:136-165`) is a three-way merge per field (working, live, base): adopt live, in step, or pending (with `conflicted` when live moved elsewhere).

**Pending count**

- `WorkingCopyService.pending` (`:287-307`) runs `sync` and then `diff` (`:309-370`): one `PendingChange` per pending staged field, plus one `sources` row and one `media` row. Before go-live it is always empty ("changes already apply").
- The routes are `GET v1/bot-drafts/:id/pending` and `GET v1/chatbots/:id/working-copy/pending` (`controller/working-copy.controller.ts:114-134`).
- The header counts these, with media counted per file (`LiveState.tsx:32-39`).
- Held outside-staged settings are **not** in this list. They come from `GET v1/chatbots/:id/change-history/waiting`.

**Apply (Publish changes)**

- Routes: `POST v1/bot-drafts/:id/apply` and `POST v1/chatbots/:id/working-copy/apply` (`working-copy.controller.ts:136-168`), which call `WorkingCopyService.apply` (`:676-838`).
- Apply runs in four steps:
  1. parse everything; one invalid value refuses the whole Apply;
  2. at $0, skip the safety-relevant fields;
  3. one safety check, failing closed (`safety_conflict` 422, `check_unavailable` 503);
  4. write, and move the base.
- `registry.applyWaiting` (`config-registry.service.ts:696-786`) wraps this and also writes held settings. A held setting is refused as `changed_since` if live moved after it was held.

**History and Undo: three stores today**

1. `assistant_change_events`: the copilot's and hand edits' unified history (A1).
2. `bot_drafts.events` (`DraftEvent`):
   - `GET v1/chatbots/:id/changes` (`controller/chatbot-changes.controller.ts:24`);
   - the home's `GET :id/history` and `POST :id/history/:eventId/undo` (`home/assistant-home.controller.ts` after `:262`);
   - change by chat's `POST :id/changes/:eventId/undo`;
   - the draft's `POST v1/bot-drafts/:id/changes/:eventId/undo`.
3. Sources remove and restore events (`home/sources.service.ts`).

OX1's "History and Undo" should read store 1 only, and the old producers should record there.

### B2. The checkup

**Tables** (`bot-draft/entity/chatbot-checkup.entity.ts`)

- `chatbot_checkup_cases` (`:42-123`):
  - question, `expect` (answer, decline, clarify or crisis_only), facts, `must_not`, `also_ok`, source;
  - `origin` (generated, owner, platform or suite), confirmed, status, `hard_fail`, tier (`must_pass` or `nice_to_pass`);
  - `pack_id` and `pack_version`, outcome, language, `added_from` (chat, unanswered or thumbs_down), and soft delete.
- `chatbot_checkup_runs` (`:125-178`): `draft_id`, `trigger` (onboarding, manual, after_change, eval, try or recheck), suite, status, totals, `phase`, `only` (all, failed or one).
- `chatbot_checkup_results` (`:180-230`):
  - reply, `handled_by`, outcome, citations, verdict (pass, fail, needs_input or error), reasons;
  - `hard_fail`, `wrong_decline`, `answer_page_offered`, `grader_version`.

**Grader**

- ally-ai `POST /api/v1/checkup/grade` (`ally-ai/app/api/v1/endpoints/checkup.py:28`) calls `app/core/checkup/grader.py:347` `grade()`.
- Automatic checks run first: cited, crisis_only, a decline invents nothing, no markdown, and `wrong_decline` (`:117-143`). Then one judge call, prompt `ally_ai_checkup_judge`.
- `POST /checkup/questions` (`checkup.py:69`) writes questions from the learned facts.

**API**

- Routes, all in `bot-draft/checkup/checkup.controller.ts:228-410`:
  - `POST v1/chatbots/:id/checkup/runs` (EDITOR), with `{trigger, suite, attempts, only}`;
  - `GET …/checkup/runs/:runId` and `GET …/checkup`;
  - case CRUD;
  - `POST …/cases/:caseId/try`, "Try this one": one question, waits for the grade; at most `TRY_PER_DAY = 30` (`checkup-cases.service.ts:38, 176-196`);
  - `…/cases/:caseId/answer` (gap answer) and `…/not-offered`.
- Limits (`checkup.service.ts:55-64`): 5 owner runs a day, 25 questions a run, 6 at a time, 3 attempts for evals. `askNow(chatbotId, caseIds, draftId, trigger)` (`:743-788`) asks a given set of cases and waits.

**A handful of questions against the working copy: not available today**

- Every checkup question goes through `ChatbotService.test(chatbotId, dto, undefined, { readOnly: true })` (`checkup.service.ts:525-530`). The server override carries **only `readOnly`**, with no persona, rules or documents.
  - Before go-live that is the draft, because edits are projected onto the chatbot row.
  - **On a live assistant the checkup answers from the live configuration, not the working copy.**
- There is no endpoint that takes free-text questions. Cases must exist first.
- For "after Approve, re-run 3–5 questions, before and after", add a working-copy batch:
  - Call `ChatbotService.test(id, dto, undefined, (await workingCopy.testOverride(ctx)).override)` for each question, as `BotDraftPreviewService` does.
  - Grade with the same `/checkup/grade`.
  - **Before** = the same questions run *before* the write (or `version:'live'` for "what people get now"); **after** = once the change is approved into the working copy.
  - Store the run with `trigger: 'compare'` and a `draft_id`, never as the latest checkup (as `try` and `recheck` are excluded today).

### B3. DraftTestPane and Try it on the working copy

- `pages/Onboarding/DraftTestPane.tsx` calls `POST v1/bot-drafts/:id/test` or `/test/stream` (`bot-draft/controller/bot-draft.controller.ts:501-530`), which runs `BotDraftPreviewService.test` (`service/bot-draft-preview.service.ts:180-210`):
  - **Live assistant:** `workingCopy.testOverride(ctx)` (`working-copy.service.ts:497-566`) builds a server-side override. It contains the working persona, decline text, `rules.never`, packRules, documents (live + working notes + staged) and the held outside settings (answerMode, model, avoid topics, settings keys), all `readOnly`. The reply is marked `version: 'working'`.
  - **`dto.version === 'live'`** answers as people see it now (`liveVersion`, `:216-260`). This is already a before/after pair, "your version" against "what customers see".
  - **Before go-live:** `publisher.stage(draft)` projects the draft onto the chatbot row, then the normal test runs.
- `settingsHash` (`staged-fields.ts:111-123`) marks replies made on older settings.
- The home's `TryIt.tsx` uses `/v1/chatbots/:id/test/stream`, which is live, not the working copy (see the 20a-2 code map).

---

## C. "Your answers" (UX2) and "the owner's answer wins" (Q4)

### C1. Where owner Q&A lives today

Five entry points, and all end in one free-text field:

| Entry | Code | What is stored |
|---|---|---|
| Template setup answers (UX2 "Your answers") | `chatbot_template_installs.setup_answers` (jsonb, the answers as typed, plus `_answered_later`); `template.service.ts:245-310` (`answerLater`), view `home/answers.ts`, `GET/PUT v1/chatbots/:id/answers[/:key]` (`assistant-home.controller.ts:324-347`) | `planInstall` turns text answers into `facts`, lines of `"{q.ask} {answer}"` (`chatbot/templates/template-plan.ts:509-560`), appended to `draftConfig.ownerNotes` |
| Checkup gap "Add answer" | `DraftCheckupService.answerGap` (`checkup/draft-checkup.service.ts:187-202`) | `addNote(draft, "{question} {answer}")`, and the case becomes a confirmed `must_pass` "From you" case |
| Overview "Answer it" (didn't know) and "Correct this" (thumbs-down) | `ScorecardService.answerUnanswered` / `correctFeedback` (`scorecard/scorecard.service.ts:594-650`), which call `addOwnerAnswer` (`draft-checkup.service.ts:209-240`) | the same note line, plus an optional checkup case |
| Hand edit of "Notes it knows" | registry field `ownerNotes` (working copy, staged) | free text |
| Builder interview gaps (onboarding) | ally-ai `flow.py:347, 533` patches `/ownerNotes` | a note line |

**How it reaches the agent**

- `BotDraftPublishService.ownerNotes` (`service/bot-draft-publish.service.ts:448-470`) writes the whole text into one PASTE knowledge document titled **"Owner notes"**, tagged `onboarding, owner-notes`, attached to the chatbot.
- From there it is ordinary **retrieval**: chunked, embedded and found by `search_knowledge` like any page.
- There is no prompt layer, no tool and no priority. Nothing in ally-ai's agent prompts treats "Owner notes" specially (grep: no match in `app/core/agent_runtime`, `app/core/knowledge_agent` or `app/prompts/knowledge`).
- **Not word for word.** The agent paraphrases, and the check requires a citation. The Q4 notes record G+13 ("the owner's answer wins over the website") as **Not started** (`docs/agents-v2/CHUNK-Q4-NOTES.md:73, 138, 164`). A conflicting website passage can win.
- **Languages:** none are stored per answer; the agent translates at reply time. Checkup cases have a `language` column.
- **On/off:** there is none per answer. The only way to stop one is to edit the notes text.
- **Publish bypass:**
  - `addNote` (`draft-checkup.service.ts:485-493`) and `answerLater` call `publisher.ownerNotes` **directly**, updating the live Owner notes document at once. Gap answers, Answer it, Correct this and answer later all go live without Publish changes.
  - The hand-edited `ownerNotes` field, by contrast, is staged, and the test pane uses a separate `workingNotesDocumentId` (`working-copy.service.ts:514-518`).

**An existing deterministic mechanism worth knowing about.** Per-chatbot keyword replies (`wa_keyword_templates`, `WaTemplateKind.FAQ`, "High-frequency questions answered with fixed wording, skipping retrieval", `whatsapp/enum/whatsapp.enum.ts:112-121`) are matched by `ChatbotReplyService.match` (`chatbot/service/chatbot-reply.service.ts:85-160`):

- matching is NFKC- and Devanagari-safe;
- match types are exact, contains, any_of and regex;
- language-scoped;
- ordered so that crisis wins.

But `agentAnswersInstead` (`chatbot/engine/keyword-skip.ts:34-50`) makes **FAQ and command replies give way to the agent** on agent bots. So FAQ templates are dead for v2 assistants today. Their normaliser and ordering are reusable for Exact answers.

### C2. Migrating to an "Exact answers" list

**Data.** A new table, say `chatbot_exact_answers`:

- `id`, `chatbot_id`, `question`, `phrasings` (jsonb `string[]`), `answer`, `languages` (`string[]`: en, hi, hinglish), `enabled`;
- `source` (owner, gap, unanswered, thumbs_down, inbox, template, copilot, migrated), `checkup_case_id`, `created_by`, versions and soft delete.

It also has to go through Publish changes:

- Either make it a staged pseudo-field like `sources` and `media` (an `EXACT_FIELD` in `staged-fields.ts`, its `diff` rows counted per item), or put the list in `draftConfig.exactAnswers` with a live copy on `chatbots.rules.exact` or its own live table.
- It must be in `SAFETY_RELEVANT`, so Apply's safety check reads the answers.
- Register it in `CONFIG_FIELDS` (source `working_copy`, group knowledge), so the copilot can add, edit and turn off answers through the registry.

**Migration of "Your answers"**

- For each chatbot, parse `draftConfig.ownerNotes`. The lines are written as `"{question} {answer}"`, and the question ends at its `?` for setup, gap and unanswered lines. Also read `chatbot_template_installs.setup_answers` (text kinds) and confirmed owner-origin checkup cases (question + `facts[0]` = the answer).
- Create disabled-by-default or enabled rows? **Recommend enabled, keeping the Owner notes document** as a fallback for retrieval. Nothing is lost, and lines that won't parse stay in the notes.
- Repoint `addNote` callers (`answerGap`, `addOwnerAnswer`, `answerLater`) to create an exact answer **in the working copy**. This also fixes the publish bypass.

**Matching.** Deterministic first:

1. normalised exact or phrasing match (`ChatbotReplyService.normalise`);
2. then a high-threshold embedding similarity against the question plus its phrasings, for the paraphrase and Hindi/Hinglish cases.

**Never for crisis or safety.** Matching must run only after the crisis decision (C3).

**Prompt lines needed**

- A copilot tool description for `propose_exact_answer` (phrasings suggested by the model, owner-editable).
- A copilot line: "an exact answer is sent word for word; never write one about crisis, self-harm or emergencies".
- If the linking line is allowed ("it may add a greeting or one linking line"), a tiny wrapper prompt or fixed text. **Recommend fixed text, no model**, which keeps it word for word.
- All of these go in `TEXTS-OX1.md`.

### C3. Where a deterministic exact-answer short-circuit can sit relative to the crisis check

**Today's order** (`chatbot/engine/chatbot-engine.service.ts:352-368`, `respondInContext` / `answer` around `:880-1000`):

1. **Keyword replies**, crisis first, before any model call (`replyService.match`, `:897-913`).
2. **Access gate.** The LLM crisis classifier runs even for refused senders.
3. **Answer.** `/agent/run` runs **concurrently with the crisis classifier** (`ally_ai_knowledge_crisis_classify`, via `aiService.checkWhatsAppCrisis`), and the classifier **wins over any answer**. `LEVEL_WAIT_MS` (`:316`) waits briefly for the level before the run starts.

**Option 1, recommended: in ally-ai, as the first node of the agent graph** (`ally-ai/app/core/agent_runtime/graph.py:59-68`).

- Add an `exact_answer` node: `START → exact_answer → (hit) END`, otherwise the existing `route_from_start` (presearch or agent).
- ally-be sends the enabled list (or only candidates) in the run request (`chatbot/engine/knowledge-request.ts` `buildAgentRunRequest`, beside `avoid_topics` at `:205`).
- On a hit the node returns `intent: answer`, the answer text verbatim, and a citation of kind `exact_answer` (id), so Used chips can show it. The `check` node is skipped, because owner text was safety-checked at Apply.
- Because the run is still raced against the classifier in ally-be, **a crisis verdict still replaces the exact answer** and the keyword crisis path never reaches the run. Nothing in `app/core/knowledge_agent/` crisis code is touched.
- Embedding similarity is available there for phrasings.
- Also apply the pack's `avoid_topics` and the safety-pack terms to the incoming question before a hit.

**Option 2: in ally-be, inside the answer step** (`chatbot-engine.service.ts`, the call that starts the run).

- Match before calling `/agent/run`. **Wait for the crisis classifier's verdict** (or the keyword path) before sending, i.e. keep the race semantics. This is cheaper (no ally-ai call) but has no embeddings.
- It could reuse `ChatbotReplyService` with a new kind `EXACT` that **does not** give way in `agentAnswersInstead`. But keyword replies run at step 1, *before* the classifier, so an `EXACT` kind must **not** be terminal at step 1. It has to be evaluated at step 3 to keep "never beats crisis".

Either way, the crisis keyword templates and the classifier stay first and win. That keeps the "never for crisis" rule without touching crisis code.

---

## D. Gaps: "didn't know", the home list, prediction before launch, PII

### D1. Where "didn't know" and declined turns are recorded

**Table `wa_unanswered_questions`** (`ally-be/src/whatsapp/entity/wa-unanswered-question.entity.ts`)

- Columns: `message_id` (unique), `conversation_id`, `question_text`, language, `reason` (`WaUnansweredReason`), `top_similarity`, `hit_count`, status (open, answered…), `assigned_to`, `resolution_note`, `linked_document_id`, `resolved_by`, `resolved_at`.
- It outlives message retention by design. CLARIFY outcomes are excluded.
- **Written by both channels:**
  - WhatsApp: `whatsapp/service/whatsapp-inbound.service.ts`;
  - the bot page: `chatbot/bot-page/bot-page-public.service.ts:1862-1895` `fileUnanswered`, from `ChatbotDecision.unanswered`.
- The test pane returns `wouldFileUnanswered` without writing (`chatbot.service.ts:175-185`).

**Per message**

- `chatbot_messages` has `handled_by`, citations (jsonb), `retrieval_meta` (jsonb) and `agent_run_id` (`chatbot/entity/chatbot-message.entity.ts:50-66`). The agent's `intent` (answer, decline or clarify) comes back from `/agent/run` (`AgentRunResponse`).
- Thumbs-down: `chatbot_message_feedback` (rating, reason, note, status).

### D2. What the assistant home shows

- `GET v1/chatbots/:id/home/overview` and `GET …/scorecard` (`bot-draft/scorecard/scorecard.controller.ts:68-95`) return:
  - `topUnanswered` (grouped by `normaliseQuestion`);
  - open unanswered questions (`openUnanswered`, `scorecard.service.ts:559-571`, with booking steps shown apart as "Couldn't complete a booking");
  - open thumbs-downs.
- Quotes appear only if `access.mayReadCustomerText` allows it (`scorecard.service.ts:418-423`). The Overview's small-number rule (`overview-suppression.ts`, `MIN_GROUP = 5`): counts of 1 to 4 show as "fewer than 5", and verbatim text only when at least 5 different people asked and nothing identifies them.
- Actions:
  - `POST …/scorecard/unanswered/:questionId/answer` writes Owner notes, a checkup case, and marks the row answered;
  - `…/feedback/:id/correct` and `…/feedback/:id/fine`.

### D3. Predicting gaps before launch

- **Template starter cases:** `UseCaseTemplate.checkups: StarterCase[]` (`chatbot/templates/templates.ts:77-91, 116`), each with `send`, `expect`, facts, `must_not`, `hard_fail` and `needs` (only when a list is installed).
  - They are installed as checkup cases (`origin` = template, `tier` by `hard_fail`, `external_id = template:case`; `bot-draft/templates/template.service.ts:~575-595`).
  - Library templates go through `assistant_templates.manifest` (jsonb `UseCaseTemplate`, `bot-draft/entity/assistant-template.entity.ts:27-28`).
  - Their wording is in `docs/agents-v2/T1-TEMPLATE-TEXTS.md` ("Starter checkup" per template, `{…}` filled from setup answers).
- **Setup questions:** `template.setup` (`SetupQuestion` with `fills`). Skipped ones show in "Your answers" as unanswered (`home/answers.ts`).
- **Industry checklists:** ally-ai `catalogue.GAP_CHECKLISTS` (`app/core/builder/catalogue.py:134`), used by `tasks.find_gaps` (`tasks.py:233-245`) with the prompt `builder/gaps.txt`. It lists the checklist keys that the learned facts and owner answers do NOT cover, plus up to 2 "extra" open items.
  - Today this only drives onboarding's gap questions (`flow.py:116-136, 434-457`). It is not persisted as a list for the home.
- **Checkup results:**
  - `needs_input` verdicts (gaps, answerable with "Add answer" or "We don't offer this");
  - `wrong_decline` (the answer page was among the passages but it declined);
  - the generated `gapCases` (`checkup/checkup-cases.ts`, from `state.gaps`, the builder conversation's gaps; `draft-checkup.service.ts:116`).
- **Likely questions:** "Run 10 likely questions" (`service/bot-draft-likely.service.ts:80-120`, stored in `bot_drafts.likely_last`) uses the checkup's question writer. Its declines are predicted gaps too.

**For OX1's "Questions it can't answer yet":**

- **Before launch:** take the union of:
  - (a) template starter cases whose latest result is a decline or `needs_input`;
  - (b) `find_gaps` misses;
  - (c) `needs_input` and `wrong_decline` checkup results;
  - (d) declined likely questions.
- **After launch:** open `wa_unanswered_questions` grouped by `normaliseQuestion`.

### D4. PII masking utilities that exist

All in `ally-be/src/knowledge-base/privacy/pii-scan.ts`:

- `maskPersonalData(text, extraValues)` (`:298`): email, Aadhaar, PAN, passport and phone, plus the names passed in (`[name]`);
- `maskPersonalText` (`:357`), used by the copilot's first-win service (`assistant-copilot/service/assistant-copilot-first-win.service.ts:153, 185`);
- `carriesPersonalData` (`:326`), `maskValue` (`:76`) and `scanForPii` (`:178`).

Elsewhere:

- `bot-draft/scorecard/overview-suppression.ts`: suppression for counts under 5 and for quotes.
- `sesService.sendEmail({ maskRecipientsInLog })`, `aws/service/ses.service.ts`.
- ally-ai `app/core/phi_logger.py`, so PHI goes only to the PHI log.

`ally-be/src/assistant-copilot/test/mask-personal-text.spec.ts` covers `maskPersonalText`. Use it for the masked "didn't know" list. Names need the names scan (model) or the `extraValues` list.

---

## Plan implications

### Data model changes

1. **Copilot threads per person:** drop the unique `chatbot_id` on `assistant_copilot_sessions` and add `user_id`.
   - Recommended key: unique `(user_id, chatbot_id)` for OX1, with nullable `chatbot_id` later for MG1. Messages carry `chatbot_id` in `metadata` (or a column) so one thread can span assistants.
   - Migrate each shared session into the thread of its `createdBy`, or keep it read-only as "Team thread".
   - Decision notes and costLock stay per assistant: move `costLocked` to the chatbot or the draft.
2. **Pending change cards:** `assistant_copilot_proposals`, or the session's `metadata.cards` as confirm cards use today:
   - `id`, `chatbot_id`, `user_id`, `message_id`, `changes[{field, before, after, version}]`, `status` (open, approved, edited, cancelled, stale), `compare_run_id`.
3. **`chatbot_exact_answers`** (C2), plus an `exact` pseudo-field in the working copy's pending diff and Apply, plus a migration from Owner notes, setup answers and owner checkup cases.
4. **Checkup:**
   - a new trigger `compare` and a nullable `run_group`/`proposal_id` on `chatbot_checkup_runs`;
   - results gain `side` (before or after), or two runs are linked;
   - the result must keep text for the before/after display: today the reply is stored, so this is fine.
5. **Gaps:** persist `find_gaps` output (or recompute on demand). Optionally add `wa_unanswered_questions.group_key` (the normalised question) for grouping, and `status = 'not_offered' | 'dismissed'` for "It shouldn't answer this" and "Dismiss".
6. **Registry:**
   - move `crisisText` (and review alertPolicy, crisisResumeRule and waitBefore…) to `readOnly` or the "Never" group;
   - add the field `exactAnswers`;
   - add a `group` value (change, strong_confirm, guide or never) to `ConfigFieldDef` so it matches §2a's capability map.

### New and changed endpoints (ally-be)

- `POST v1/chatbots/:id/copilot/proposals/:proposalId/approve`, `…/edit` and `…/cancel`. Approve writes through `ConfigRegistryService.write` with `actor: PERSON`, then starts a compare run.
- `POST v1/chatbots/:id/compare`, body `{ questions?: string[], caseIds?: string[] }` (at most 5): runs on the working copy (`testOverride`) and grades with `/checkup/grade`, then `GET …/compare/:runId` (poll or SSE). "Before" runs before Approve (or `version:'live'`). Mark any answer that got worse.
- `GET/POST/PATCH/DELETE v1/chatbots/:id/exact-answers` (working copy), and `POST …/exact-answers/suggest-phrasings` (model).
- `GET v1/chatbots/:id/gaps` (predicted and real, grouped, masked), `POST …/gaps/:id/answer` (creates an exact answer and a saved test question), `…/not-offered`, `…/dismiss`.
- **One publish surface:** `GET v1/chatbots/:id/changes-waiting` = working-copy pending + held settings + exact answers, and the header calls `change-history/waiting/apply` (or a merged `publish`).
- **Retire** `v1/chatbots/:id/changes/{propose,apply,:eventId/undo}` and `v1/bot-drafts/:id/changes/*` once the UI no longer calls them.
- ally-ai: run request gains `exact_answers` (or candidates); `AgentRunResponse` gains `exact_answer_id` or a citation kind `exact_answer`. The new graph node lives in `app/core/agent_runtime/`.

### Prompt lines needed (all go in `TEXTS-OX1.md`, new Skills Store versions)

**`assistant_copilot_system`**

- Replace "Change settings when asked, with change_setting. Before go-live a change applies at once…" with "Propose a change with propose_change; nothing changes until the author approves the card; approved changes wait for Publish changes".
- Add a one-line refusal rule for the crisis floor, locked GR1 rules and access control.
- Say that exact answers are sent word for word and are never for crisis or emergencies.

**Tool descriptions:** `propose_change`, `propose_exact_answer`, `run_compare` (or automatic), and the capability-map tools (opening hours and contact details, skills on or off, list rules…).

**A test question written per change** (the "one it writes for the change"): either a line in the copilot prompt, or reuse `/checkup/questions`.

**Phrasings suggestion:** a small new prompt, for example `assistant_copilot_exact_phrasings`, in English, Hindi and Hinglish.

**No prompt for the exact-answer reply itself.** Keep it verbatim; any greeting or linking line is fixed text.

### Risks

- **Publish bypasses** (change-by-chat Apply, owner-answer `addNote` and `answerLater`, confirm-card fields) break "nothing reaches people without Publish changes". Fixing them changes today's behaviour: an owner's "Answer it" will no longer be live at once. It needs wording, and probably an "and publish" shortcut.
- **Two Publish buttons, with different coverage** (the header vs Waiting → Apply all).
- **The checkup on a live assistant tests the live configuration,** not the working copy. Before/after must use `testOverride`, or the "after" won't reflect the approved change.
- **Copilot writes before asking today.** Switching to approve-first changes the interview flow (P5 `mark_answered` expects values saved by `change_setting`). The interview tests will need updating; that is a behaviour change the brief asks for, but flag it.
- **The crisis text is editable by the copilot after a confirm.**
- **Exact answers bypass the check node.** They need the Apply safety check, a crisis-word guard at save (refuse answers to crisis-like questions) and the run-time crisis race. A `matching` false positive returns a wrong verbatim answer, so the similarity threshold needs tuning (that tuning belongs to Q5, but a conservative default must ship).
- **Cost:** each approval's compare run costs 3–5 runs and gradings. It needs the owner-run credit gate (`assertOwnerRun`) and a daily cap like `TRY_PER_DAY`.
- **Migration from Owner notes is heuristic.** Keep the notes document, so nothing is lost even when a line doesn't parse.
- **The per-person thread migration** loses the shared "team" context. Decide whether decision notes stay per assistant (recommended).
- **Running beside SP2 and CM1:** stay out of `ally-ai/app/core/knowledge_agent/` crisis code and the engine's crisis ordering. Only add the new graph node or the answer-step hook.
