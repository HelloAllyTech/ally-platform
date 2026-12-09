# OX1 Step 0 §2a: the capability map

Every setting an assistant owner or editor can change in the admin UI today (8 Dec 2026, branch `feat/agents-v2-ox1` from master), and what the builder copilot should do with each. Research only; nothing was changed.

**Paths.** FE = `ally-web/apps/ally-admin-dashboard/src`, AH = `FE/pages/AssistantHome`, WS = `FE/components/assistant-workspace`, BE = `ally-be/src`. Every BE route is under `v1/chatbots/:id/…` unless it says otherwise, and also needs the `WHATSAPP_BOT` feature toggle.

## Decisions applied (Stop 1, 8 Dec 2026)

- **D1:** the copilot is scoped to the five owner jobs, with 13 tools. Most WhatsApp, money, removal and record-level actions are now Guide. Change+confirm is kept only for the listed cases. The copilot never writes the crisis reply wording. The final counts and tools are below.
- **D6:** loosening `audienceAge`, `retentionDays`, `alertPolicy`, `crisisResumeRule` and `waitBeforeNoOneAvailableMinutes` is owner-only, enforced on the server. Where the screen and the server disagree on a role, a tool uses the stricter rule.
- **D8:** pausing has a light confirm; going live and resuming keep the stronger confirm and the go-live checks.

## How to read the table

**Min role.** Owner > Editor > Responder > Viewer.
- `@ChatbotRole(EDITOR)` is the BUILD capability (Owner or Editor). `@ChatbotRole(OWNER)` and `@ChatbotCan(MANAGE_PEOPLE)` are Owner only (BE/chatbot/access/chatbot-roles.ts:18-28, 31-44).
- In the FE, `canEdit` = Owner or Editor and `canManage` = Owner (AH/access.ts:21-40).
- "Creator" means the person who made the assistant. Budgets and transfer check for the creator, not just any owner.

**Ways a change reaches people.** There are four write paths, and they differ:
1. **Home field** (`PATCH …/home`, BE/bot-draft/home/assistant-home.controller.ts:390, Editor).
   - Writes the live row at once (BE/bot-draft/home/assistant-home.service.ts:179-258).
   - Records a History "edit" and an `ASSISTANT_CHANGE` event (:318-348).
   - Undo: the "Changed · Undo" toast (AH/useHomeField.ts:78-119), the History tab (revertEdit, :411-434), and the unified change history.
2. **Working copy** (`PATCH v1/bot-drafts/:id/fields/:field`, BE/bot-draft/controller/working-copy.controller.ts:97; Apply at :155).
   - The `STAGED_FIELDS` (BE/bot-draft/working-copy/staged-fields.ts:14-29) wait for **Publish changes** on a live assistant.
   - The pseudo-fields `sources` and `media` wait the same way (:33-39).
   - Before go-live, every change applies at once.
3. **Copilot config registry** (`PATCH …/copilot/config/:field`, BE/assistant-copilot/controller/assistant-copilot.controller.ts:216, BUILD). Used by the copilot and by the Fine-tune workspace form (WS/RegistryForm.tsx:77).
   - Writes through the owning service (BE/assistant-copilot/service/config-registry.service.ts:207-240).
   - Staged fields wait for Publish.
   - Answer-shaping fields that live outside the working copy are held as "waiting" until Apply (BE/assistant-copilot/config/config-fields.ts:342-357).
   - `confirm` fields need a click on a confirm card (:54-58, 335-340).
4. **Own endpoint**: lists, WhatsApp, team, budget, knowledge book, media, `PUT …/settings`, and others. These are mostly live at once with no History.

**Undo?**
- "Yes (History)" means the unified change history can undo or restore it. That works only for SETTING events on a registry field and for knowledge passage operations (BE/assistant-copilot/service/change-event.service.ts:274-299, 318-350; config-registry.service.ts:314-360).
- "Toast" means a client-side reverse call offered once, right after the change.
- "Own endpoint" means a feature-specific restore or undo route.

**In copilot registry today?** Checked against CONFIG_FIELDS (config-fields.ts:125-315) and the copilot's knowledge tools `add_passage`, `move_passage`, `edit_passage`, `delete_passages`, `archive_source` and `mark_answered` (BE/assistant-copilot/service/assistant-copilot-tools.service.ts:245-353). "readOnly" means the copilot reads the field but refuses to change it.

**Group** (final after Stop 1; rows whose group changed say "Step 0: …" in the Why column).

| Group | What the copilot does |
|---|---|
| **Change** | Proposes a change card; the owner approves; a before/after test runs. |
| **Change+confirm** | Adds a second, plainly worded confirm, because the change affects real people or money. |
| **Guide** | Explains, then opens the right screen prefilled. |
| **Never** | Refuses in one line and says why. |

A dash (—) marks something that is not a setting (a view or a pointer), listed for completeness.

## The table

### Status and publishing

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Status | Go live (first time) | AH/ui/TurnOnNow.tsx:35; FE/pages/Onboarding/create/GoLive.tsx:230 | `POST v1/bot-drafts/:id/publish` (BE/bot-draft/controller/bot-draft.controller.ts:391; Editor check in BE/bot-draft/service/bot-draft-publish.service.ts:137-139) | Editor | At once (this is the publish) | No (pause is the reverse) | No (`pageStatus` is readOnly, config-fields.ts:199-202) | **Change+confirm** | `set_status` | Real people start talking to it |
| Status | Pause / resume the assistant | AH/sections/Overview.tsx:46-75, 117; AH/ui/TurnOnNow.tsx:174 | `PATCH :id/status` (BE/chatbot/controller/chatbot.controller.ts:155, Editor; BE/chatbot/service/chatbot.service.ts:691-720 emits a History "activity") | Editor | At once | No ("activity" rows are never undone, assistant-home.service.ts:301-315) | readOnly (`pageStatus`) | **Change+confirm** | `set_status` | Real people lose or regain it D8: pausing uses a light confirm; resuming keeps the stronger confirm and the go-live checks. |
| Status | Publish changes (apply what's waiting) | WS/ChangeCentre.tsx:169; FE/pages/Onboarding/create/useWorkingCopy.ts:91 | `POST :id/change-history/waiting/apply` (assistant-copilot.controller.ts:380, BUILD); `POST :id/working-copy/apply` (working-copy.controller.ts:155, Editor) | Editor | This is the publish | Per field, from History | n/a | **Guide** | — (top bar) | The only step that reaches people. The copilot may offer it but never presses it by itself Step 0: Change+confirm. The copilot offers it; the owner presses **Publish changes** in the top bar (D1: not in the stronger-confirm list). |
| Status | Throw away one waiting change | WS/ChangeCentre.tsx:170 | `POST :id/change-history/:eventId/discard` (assistant-copilot.controller.ts:397; config-registry.service.ts:613-670) | Editor | Changes the working copy only | n/a | n/a | **Change** | — (copilot loop) |  |
| Status | Undo / restore a change from History | WS/ChangeCentre.tsx:57-58; AH/ChangeHistory.tsx:42-43 | `POST :id/change-history/:eventId/undo` and `/restore` (assistant-copilot.controller.ts:424, 436); `POST :id/history/:eventId/undo` (assistant-home.controller.ts:274) | Editor | Same path as the original change | n/a | n/a | **Change** | — (copilot loop) |  |
| Status | Change by chat (the old Change panel: propose, apply, undo) | AH/ChangePanel.tsx:74-83 | `POST :id/changes/propose`, `/apply`, `/:eventId/undo` (assistant-home.controller.ts:204-237) | Editor | Draft patch | Yes (own endpoint) | n/a | — | retired | A second way in that the copilot should replace: "one way in for owners, not two" |

### Profile and answering (Fine-tune form, How it works, onboarding)

The Fine-tune form (Build → `part=tune`, AH/sections/Build.tsx:36-43 → `ChatbotBuild` → WS/AssistantWorkspace.tsx) shows every registry field and saves through path 3 (WS/RegistryForm.tsx:60-184). The read-only Personality list is shown only to non-editors (AH/sections/Build.tsx:33). For an editor, greeting, decline text and main language are therefore editable only in Fine-tune and onboarding.

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Profile | Business name | Fine-tune form; AH/sections/Page.tsx:258, 283-291 (Channels → Link tab) | wc `name` (registry); home `name` (BE/bot-draft/home/home-fields.ts:185-192) | Editor | Form: **staged**. Link tab: **at once** (bypasses Publish) | Yes (History) | Yes | **Change** | `set_profile` |  |
| Profile | Name it uses in chat | Fine-tune; AH/sections/HowItWorks.tsx:162, 214; AH/look/LookTab.tsx:82, 353 | wc `assistantName`; home `assistantName` (home-fields.ts:194-198) | Editor | Form: staged. How it works and Look: **at once** | Yes (History) | Yes | **Change** | `set_profile` |  |
| Profile | Greeting / introduction | Fine-tune; onboarding | wc `introduction` | Editor | Staged | Yes (History) | Yes | **Change** | `set_profile` |  |
| Profile | What it's for (and in your words) | Fine-tune; onboarding | wc `purpose`, `purposeNote` (staged-fields.ts:62-72; not in STAGED_FIELDS) | Editor | **At once even when live** (editable but not staged) | Yes (History) | Yes | **Change** | `set_profile` | Shapes answers (`affectsAnswers`, config-fields.ts:164-167) but isn't staged |
| Profile | Who it serves | Fine-tune; onboarding interview | wc `audience` (config-fields.ts:169-171) | Editor | At once (not staged) | Yes (History) | Yes | **Change** | `set_profile` | Not the "who can chat" list, despite the name |
| Profile | Suggested questions (up to 4) | Fine-tune; AH/look/LookTab.tsx:83-88, 396-406 | wc `suggestedQuestions`; home `suggestedQuestions` (home-fields.ts:289-309) | Editor | Form: staged. Look tab: **at once** | Yes (History) | Yes | **Change** | `set_profile` |  |
| Profile | Voice of its fixed messages | Fine-tune | settings `voice` (config-fields.ts:293-295) | Editor | Held "waiting" when live (outside staged, config-fields.ts:349-357) | Yes (History) | Yes | **Change** | `set_profile` |  |
| Answering | Tone | Fine-tune; AH/sections/HowItWorks.tsx:163, 222-231 | wc `tone` (one of `BOT_DRAFT_TONES`, config-fields.ts:134-137); home `tone` | Editor | Form: staged. How it works: **at once** | Yes (History) | Yes | **Change** | `set_answer_style` |  |
| Answering | Extra instructions | Fine-tune; AH/sections/HowItWorks.tsx:164, 232-251 | wc `instructions`; home `instructions` (safety check, fails closed, assistant-home.service.ts:209-212, 277-298) | Editor | Form: staged. How it works: **at once** | Yes (History) | Yes | **Change** | `set_answer_style` | The copilot must keep the safety check |
| Answering | Languages it answers in | Fine-tune | wc `languages` | Editor | Staged | Yes (History) | Yes | **Change** | `set_answer_style` |  |
| Answering | Main language of the chat page | Fine-tune | home `language` (home-fields.ts:422-435) | Editor | Held "waiting" when live | Yes (History) | Yes | **Change** | `set_answer_style` |  |
| Answering | What it says when it doesn't know | Fine-tune | wc `declineText` | Editor | Staged | Yes (History) | Yes | **Change** | `set_answer_style` |  |
| Answering | When it has no answer (say I don't know / offer a person / both) | Fine-tune; AH/safety/SafetyFields.tsx:331-342 | settings `noAnswerMode`; `PUT :id/settings` (chatbot.controller.ts:199) | Editor | Form: held. Safety & privacy: **at once, no History** | Form: Yes. Settings screen: No | Yes | **Change** | `set_answer_style` |  |
| Answering | How it answers (answer mode) | Fine-tune | chatbot `answerMode` (config-fields.ts:228-239) | Editor | Held "waiting" when live | Yes (History) | Yes | **Change** | `set_answer_style` |  |
| Answering | Topics | Fine-tune; onboarding | wc `topics` | Editor | At once (not staged) | Yes (History) | Yes | **Change** | `set_answer_style` |  |
| Answering | AI model | Fine-tune | chatbot `model` (config-fields.ts:215-227; costRaising; cost-lockable) | Editor (Owner when cost-locked) | Held "waiting" when live | Yes (History) | Yes | **Change+confirm** | `set_answer_style` | Raises cost per answer (`costNoteFor`, :389-395) |
| Answering | How much knowledge it reads per answer | Fine-tune | settings `retrieval` (config-fields.ts:264-269; costRaising) | Editor (Owner when cost-locked) | Held "waiting" when live | Yes (History) | Yes | **Change+confirm** | `set_answer_style` | Raises cost. A tuning knob; Q5 territory |
| Answering | Where its knowledge comes from | Fine-tune (read-only) | chatbot `knowledgeSource` (readOnly "Only Ally…", config-fields.ts:251-261) | Ally admin | n/a | n/a | readOnly | **Never** | — | Ally admins own it |
| Answering | What it may do (abilities) | Fine-tune (read-only); see Hand-over and Lists | settings `abilities` (readOnly, config-fields.ts:296-298) | Owner for `hand_over` (BE/chatbot/service/chatbot-settings.service.ts:443-452) | At once | No | readOnly | — | — | Split by ability: see Hand-over and Lists |
| Answering | Cost lock (stop editors raising cost settings) | WS/RegistryForm.tsx:142-151 | `PUT :id/copilot/cost-lock` (assistant-copilot.controller.ts:242, MANAGE_PEOPLE) | Owner | At once | Toggle back | No | **Change** | `set_answer_style` | Controls other people's rights over money Step 0: Change+confirm. Owner only (server). |
| Answering | Branding / look and feel (old fields) | Fine-tune | wc `branding`, `design` | Editor | At once (not staged) | Yes (History) | Yes | **Change** | `set_chat_page` | Overlaps CP1 `pageLook`; consider hiding |
| Onboarding | Start from a template or use case; set build mode | FE/pages/Onboarding/create/BuildScreen.tsx:132-135 | `POST v1/bot-drafts/:id/template`, `/mode` (working-copy.controller.ts:170, 234); `PATCH v1/bot-drafts/:id` (bot-draft.controller.ts:322); undo and back at :352, :364 | Editor (service-checked) | At once (before go-live) | Yes (`POST v1/bot-drafts/:id/undo`) | No | **Change** | `set_profile` | Create only |
| Onboarding | Discard this draft | Onboarding | `POST v1/bot-drafts/:id/abandon` (bot-draft.controller.ts:485) | Editor | At once | No | No | **Guide** | — | Deletes work Step 0: Change+confirm. |

### Exact answers and corrections (today's "Your answers", gaps and corrections)

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Exact answers | Answer a setup question you skipped (Your answers) | AH/sections/YourAnswers.tsx:209 (Build → `part=personality`) | `PUT :id/answers/:key` (assistant-home.controller.ts:324) → BE/bot-draft/templates/template.service.ts:245-315 (appends to `draftConfig.ownerNotes`, then `publish.ownerNotes` straight to the live document) | Editor | **At once** (bypasses Publish for a staged field) | No | No | **Change** | `set_exact_answer` | The core of §3 Exact answers |
| Exact answers | Turn an answer into list entries (e.g. slots) | AH/sections/YourAnswers.tsx:111-112 | `POST :id/answers/:key/rows` and `/rows/add` (assistant-home.controller.ts:350, 365 → BE/bot-draft/home/answer-rows.service.ts:143, 160-180 creates list records) | Editor | At once | No | No | **Guide** | — | Step 0: Change. |
| Exact answers | Owner notes (free text) | AH/sections/Knows.tsx:169-227 | `PATCH :id/documents/:documentId` (chatbot.controller.ts:291) or `POST :id/documents/private`; registry wc `ownerNotes` | Editor | Knows screen: **at once, live document**. Registry: staged | Screen: No. Registry: Yes | Yes (`ownerNotes`) | **Change** | `edit_knowledge` | Two paths to one staged field (see surprises) |
| Exact answers | Add the answer to a checkup gap | AH/sections/Checkup.tsx:106 | `POST :id/checkup/cases/:caseId/answer` (BE/bot-draft/checkup/checkup.controller.ts:342 → BE/bot-draft/checkup/draft-checkup.service.ts:187-202; `addNote` publishes Owner notes live, :485-493) | Editor | **At once** | No | No | **Change** | `set_exact_answer` | §4 "Add the answer" |
| Exact answers | "We don't offer this" for a gap | AH/sections/Checkup.tsx:107 | `POST :id/checkup/cases/:caseId/not-offered` (checkup.controller.ts:356) | Editor | At once (test set) | No | No | **Change** | `set_exact_answer` | §4 "It shouldn't answer this" |
| Exact answers | Answer a real question it couldn't answer | AH/sections/Scorecard.tsx:102-108 (Overview / Knows) | `POST :id/scorecard/unanswered/:questionId/answer` (BE/bot-draft/scorecard/scorecard.controller.ts:96 → scorecard.service.ts:594-615 → `addOwnerAnswer`, Owner notes live) | Editor | **At once** | No | Tool `mark_answered` | **Change** | `set_exact_answer` |  |
| Exact answers | Correct an answer someone gave a thumbs-down | AH/sections/Scorecard.tsx:177 | `POST :id/scorecard/feedback/:feedbackId/correct` (scorecard.controller.ts:115) → `addOwnerAnswer` | Editor | **At once** | No | No | **Change** | `set_exact_answer` |  |
| Exact answers | Mark a thumbs-down as fine | AH/sections/Scorecard.tsx:178 | `POST …/feedback/:feedbackId/fine` (scorecard.controller.ts:135) | Editor | At once | No | No | **Change** | `set_exact_answer` |  |
| Corrections | Correct a learned fact ("Correct this") | AH/sections/Knows.tsx:56-166 | `POST :id/facts/:factId/correction` (assistant-home.controller.ts:440 → assistant-home.service.ts:681-776: rewrites the live page document and Owner notes, sets `draftConfig.ownerNotes`) | Editor | **At once** | **No** (a draft "patch" event; revertEdit takes "edit" only, :411-418) | No | **Change** | `set_exact_answer` |  |
| Corrections | "What it learned looks right" tick | AH/sections/Knows.tsx:244-268 | `POST :id/checklist/mark` (assistant-home.controller.ts:309) | Editor | At once (checklist only) | No | No | **Change** | `edit_knowledge` | Trivial |

### Knowledge: sources, the knowledge book, media (MM1)

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Sources | Read a website (add an address) / try a failed site again | AH/sections/ReadsFrom.tsx:101-190, 301-316; FE/pages/Onboarding/create/useSources.ts:42-46 | `POST v1/bot-drafts/:id/sources` (working-copy.controller.ts:261-278 → BE/bot-draft/copilot/copilot.service.ts:101-160) | Editor | **Staged** (`sources`) when live (copilot.service.ts:122-127; BE/bot-draft/crawl/site-crawl.service.ts:597-600). 402 at $0 | Remove the page afterwards | No | **Change** | `edit_knowledge` | Show the crawl cost on the card |
| Sources | Forget a site that couldn't be reached | AH/sections/ReadsFrom.tsx:317-323 | `POST :id/sources/forget-failed` (assistant-home.controller.ts:181) | Editor | At once | No (nothing was read) | No | **Change** | `edit_knowledge` |  |
| Sources | Upload a document (setup style) | AH/sections/ReadsFrom.tsx:158-178 | upload-url (chatbot.controller.ts:251), then `POST v1/bot-drafts/:id/sources` {documents} | Editor | Staged when live (copilot.service.ts:177) | Remove only | No | **Guide** | — | Needs a file |
| Sources | Upload a document (Documents list) | AH/sections/DocumentsList.tsx:110-135 | `POST :id/documents/private` (chatbot.controller.ts:264 → chatbot.service.ts:963-975) | Editor | **At once** (bypasses `sources` staging) | No | No | **Guide** | — | Needs a file |
| Sources | Add a library document | AH/sections/DocumentsList.tsx:60-90, 157-160 | `PATCH :id/home/lists/documents` op add (BE/bot-draft/home/home-lists.service.ts:278-283) | Editor | **At once** (not staged) | Toast | No | **Change** | `edit_knowledge` |  |
| Sources | Remove a document | AH/sections/DocumentsList.tsx:143-148, 170-175; ReadsFrom.tsx:356-365 | `PATCH :id/home/lists/documents` op remove (home-lists.service.ts:284-286 → chatbot.service.ts:981-991) | Editor | At once | Library document: toast. Own upload: **No** (archived) | No | **Change+confirm** | `edit_knowledge` | Removing a source; no confirm dialog today |
| Sources | Remove a learned page ("will forget N details") | AH/sections/Sources.tsx:47-106 | `POST :id/sources/preview`, then `/remove` (assistant-home.controller.ts:154, 167 → BE/bot-draft/home/sources.service.ts:151-160, 198-242) | Editor | **At once even when live** (`DELETE FROM chatbot_documents`, :226-231) | Yes (own endpoint: "Put back", `POST :id/sources/:eventId/restore`, :193, sources.service.ts:244-293) | No | **Change+confirm** | `edit_knowledge` | Removing a source |
| Sources | Choose which site pages it learns from | FE/pages/Onboarding/ChoosePages.tsx (onboarding only) | `POST v1/bot-drafts/:id/pages` (bot-draft.controller.ts:447) | Editor | At once | Yes (own endpoint, :462) | No | **Guide** | — | A picking screen |
| Sources | Read a source again | AH/sections/KnowledgeTools.tsx:157-170; AH/sections/Overview.tsx:192 | `POST :id/knowledge/sources/:documentId/read-again` (BE/chatbot/sharing/chatbot-knowledge.controller.ts:93) | Editor | At once | No | No | **Change** | `edit_knowledge` |  |
| Sources | Approve a source held for personal details | AH/sections/KnowledgeTools.tsx:107-114 | `POST :id/knowledge/:documentId/approve` (chatbot-knowledge.controller.ts:64, Owner) | Owner | At once | No | No | **Guide** | — | Personal data could reach answers Step 0: Change+confirm. Open point O3: the owner looks at the held personal details on the screen. |
| Sources | Exclude a held source | AH/sections/KnowledgeTools.tsx:116-121 | `POST :id/knowledge/:documentId/exclude` (chatbot-knowledge.controller.ts:79) | Editor | At once (text dropped) | No | No | **Change+confirm** | `edit_knowledge` | Deletes data; no confirm today |
| Sources | Copy documents from another assistant | AH/sections/KnowledgeTools.tsx:185-240 | `POST :id/knowledge/copy-from/:otherId` (chatbot-knowledge.controller.ts:118 → BE/chatbot/sharing/chatbot-sharing.service.ts:201-217) | Editor on both | **At once** (not staged) | No | No | **Change** | `edit_knowledge` | Charged to the asker Step 0: Change+confirm. |
| Sources | Add a document from Ally's pool | AH/sections/KnowledgeTools.tsx:244-286 | `POST :id/knowledge/add-from-pool` (chatbot-knowledge.controller.ts:133) | Editor | **At once** (not staged) | No | No | **Change** | `edit_knowledge` |  |
| Knowledge book | Add a source in the book (paste text / one page / file) | FE/components/knowledge-book/AddSource.tsx:50-120 | `POST :id/documents/private` (chatbot.controller.ts:264) | Editor | **At once** (bypasses staging) | No | No | **Change** | `edit_knowledge` | Paste and URL are Change; a file is Guide |
| Knowledge book | Read a book source again | FE/components/knowledge-book/SourcesList.tsx:105-130 | `POST :id/book/sources/:documentId/resync` (BE/chatbot/knowledge/knowledge-book.controller.ts:167) | Editor | At once | No (logged only) | No | **Change** | `edit_knowledge` |  |
| Knowledge book | Archive a source | FE/components/knowledge-book/SourcesList.tsx:132-145, 198-210 | `POST :id/book/sources/:documentId/archive` (knowledge-book.controller.ts:181) | Editor | At once | **No** (no unarchive route) | Tool `archive_source` | **Change+confirm** | `edit_knowledge` | Removing a source |
| Knowledge book | Remove a source | FE/components/knowledge-book/SourcesList.tsx:147-156, 212-225 | `DELETE :id/book/sources/:documentId` (knowledge-book.controller.ts:195) | Editor | At once | No | No | **Change+confirm** | `edit_knowledge` |  |
| Knowledge book | Add a passage | FE/components/knowledge-book/AddPassage.tsx:20-60 | `POST :id/book/chunks` (knowledge-book.controller.ts:82) | Editor (desktop only, FE/components/knowledge-book/KnowledgeBook.tsx:48) | **At once** (not staged) | Yes (History, change-event.service.ts:259-264) | Tool `add_passage` | **Change** | `edit_knowledge` |  |
| Knowledge book | Edit a passage | FE/components/knowledge-book/ChunkRow.tsx:73-90, 223-238 | `PUT :id/book/chunks/:chunkId` (knowledge-book.controller.ts:96) | Editor | At once | Yes (toast and History) | Tool `edit_passage` | **Change** | `edit_knowledge` |  |
| Knowledge book | Delete passages | FE/components/knowledge-book/ChunkRow.tsx:92-107; ChunkList.tsx:91-120 | `DELETE :id/book/chunks/:chunkId` (knowledge-book.controller.ts:111) | Editor | At once | Yes (toast and History) | Tool `delete_passages` | **Change** | `edit_knowledge` |  |
| Knowledge book | Move a passage to another chapter | No UI ("Doesn't belong here" asks the copilot, ChunkRow.tsx:250-265) | copilot only (BE/knowledge-base `kb-book.service.ts:484`, no HTTP route) | Editor | At once | Yes (History) | Tool `move_passage` | **Change** | `edit_knowledge` |  |
| Knowledge book | Reorganise the book (start / retry) | FE/components/knowledge-book/Reorganise.tsx:84-90, 205 | `POST :id/book/regroup`, `/retry` (knowledge-book-regroup.controller.ts:100, 112) | Editor (desktop only) | Builds a map; nothing live changes | Discard | No | **Guide** | — | Spends credits (kb-book-regroup.service.ts:140, 464-487) Step 0: Change+confirm. |
| Knowledge book | Switch to the reorganised book / keep the old one / undo the switch | FE/components/knowledge-book/Reorganise.tsx:122-241 | `POST :id/book/regroup/apply`, `/discard`, `/undo` (knowledge-book-regroup.controller.ts:123, 135, 147) | Editor | Apply: at once | Yes (own endpoint, 7 days; also History) | No | **Guide** | — | Changes all answers at once Step 0: Change+confirm. |
| Media (MM1) | Add a photo, video, recording or PDF | AH/media/MediaLibrary.tsx:348-470 | `POST :id/media` (BE/chatbot/media/media-library.controller.ts:128) | Editor | Staged (`media`) when live (BE/bot-draft/working-copy/working-copy.service.ts:346-360) | Remove | No | **Guide** | — | Needs a file |
| Media (MM1) | Add one of its own PDFs | AH/media/MediaLibrary.tsx:486-575 | `POST :id/media/from-document` (media-library.controller.ts:163) | Editor | Staged when live | Remove | No | **Change** | `edit_knowledge` |  |
| Media (MM1) | Title, "Send this when…", caption, alt text, languages | AH/media/MediaLibrary.tsx:595-800 | `PATCH :id/media/:mediaId` (media-library.controller.ts:175 → media-library.service.ts:553-573) | Editor | Staged when live | Discard before Publish only | No | **Change** | `edit_knowledge` |  |
| Media (MM1) | Switch a file on or off | AH/media/MediaLibrary.tsx:250-268, 785-797 | `PATCH :id/media/:mediaId` {active} | Editor | Staged when live | Flip back | No | **Change** | `edit_knowledge` |  |
| Media (MM1) | Remove a file | AH/media/MediaLibrary.tsx:124-133, 862-870 | `DELETE :id/media/:mediaId` (media-library.controller.ts:191) | Editor | Published item: at Publish. Otherwise **deleted at once with its files** | Staged removal: own endpoint `POST …/restore` (:208). Otherwise No | No | **Change+confirm** | `edit_knowledge` | Deletes an uploaded file; no confirm today |

### Lists (Knowledge → `part=lists`)

None of these are staged, and none appear in History. All of them write the live tables at once (BE/chatbot/lists/*). Routes are in BE/chatbot/lists/list.controller.ts (LC). Every route is Editor, and the service asserts Editor again.

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Lists | Start a list from scratch | AH/userLists/NewListForm.tsx:25-48; ListsSection.tsx:124, 186-248 | `POST :id/lists` (LC:207) | Editor | At once | No | No | **Change** | `set_list` | Up to 50 lists |
| Lists | Add a ready-made list (bookings, callbacks, waitlist…) | AH/userLists/ReadyMadeSetup.tsx:205-214 | `POST :id/lists/ready-made/:name` (LC:129 → list-owner.service.ts:415-475; also writes abilities) | Editor | At once | No | No | **Change** | `set_list` |  |
| Lists | Replace a ready-made list's example choices with your own | AH/userLists/ReadyMadeSetup.tsx:301-340 | `PATCH :id/lists/:key/fields/:field` (LC:313) | Editor | At once | No | No | **Change** | `set_list` |  |
| Lists | Add from a template (lists, abilities, lines, checkup questions) | AH/userLists/TemplateAdd.tsx:15-49 (canManage) | `POST :id/templates/:templateId` (BE/bot-draft/templates/template.controller.ts:97, Owner → template.service.ts:201-234) | Owner | At once; **also publishes Owner notes live** (:220-232) | No | No | **Guide** | — | Can raise the safety pack and turn hand-over on Step 0: Change+confirm. |
| Lists | Rename a list | AH/userLists/ListMenu.tsx:39-43, 61-118 | `PATCH :id/lists/:key` (LC:239) | Editor | At once | No | No | **Change** | `set_list` |  |
| Lists | Delete a list (and lists linked to it) | AH/userLists/ListMenu.tsx:146-224 | `DELETE :id/lists/:key` (LC:255) | Editor | At once (soft delete) | Toast → `POST :id/lists/:listId/restore` (LC:277, 30 days) | No | **Guide** | — | Its entries go with it Step 0: Change+confirm. Open point O1: deleting a list removes its entries. |
| Lists | Add or edit a detail (label, kind, choices, needed, starts as) | AH/userLists/DetailsBlock.tsx:240-406 | `POST` / `PATCH :id/lists/:key/fields[/:field]` (LC:297, 313) | Editor | At once | No | No | **Change** | `set_list` |  |
| Lists | Move a detail up or down | AH/userLists/DetailsBlock.tsx:78-93, 131-143 | `PATCH …/fields/:field` {position} (LC:313) | Editor | At once | No | No | **Change** | `set_list` |  |
| Lists | Remove a detail | AH/userLists/DetailsBlock.tsx:280-289, 450-458 | `DELETE …/fields/:field` (LC:334) | Editor | At once | No (no un-archive route) | No | **Change** | `set_list` | Past entries keep their values |
| Lists | Who may see a detail (assistant can see / fill in / hide most / never take it from a chat) | AH/userLists/DetailsBlock.tsx:412-430 | `PATCH …/fields/:field` {agent_read, agent_write, privacy} | Editor | At once | No | No | **Change** | `set_list` | Shapes what it stores about people |
| Lists | Whose entry is this (the person detail) | AH/userLists/DetailsBlock.tsx:465-505 | `PATCH :id/lists/:key` {settings.person_field} (LC:239) | Editor | At once | No | No | **Change** | `set_list` | Locked once entries exist |
| Lists | Add a rule: no two the same, capacity or slots, one per person, allowed status moves | AH/userLists/RulesBlock.tsx:180-260 | `POST :id/lists/:key/rules` (LC:352) | Editor | At once | No | No | **Change** | `set_list` | Refused if existing entries break it |
| Lists | Remove a rule | AH/userLists/RulesBlock.tsx:66-79 | `DELETE …/rules/:ruleId` (LC:372) | Editor | At once | No | No | **Change** | `set_list` | Allows overbooking at once; no confirm today Step 0: Change+confirm. |
| Lists | Opening times / slots: Repeat weekly | AH/userLists/RepeatWeekly.tsx:44-137 | `POST :id/lists/:key/records/repeat` (LC:189 → list-owner.service.ts:564) | Editor | At once (up to 500 entries) | No | No | **Guide** | — | No bulk undo Step 0: Change+confirm. |
| Lists | What the assistant does with it: look up / add / change (Do it or Never) | AH/userLists/AssistantBlock.tsx:73-153 | `PUT :id/lists/:key/abilities` (LC:168 → list-owner.service.ts:236-292; writes `settings.abilities`) | Editor | At once | No | readOnly (`abilities`) | **Change** | `set_list` | Turning **Add** or **Change** on writes real bookings for people: use Change+confirm for those |
| Lists | When to offer it / how to ask (its own line, 300 characters) | AH/userLists/AssistantBlock.tsx:167-218 | same PUT {instruction} | Editor | At once | No | No | **Change** | `set_list` | The only "when to offer" control |
| Lists | Add an entry | AH/userLists/EntriesTable.tsx:168-212 → EntryForm.tsx:117 | `POST :id/lists/:key/records` (LC:457) | Editor | At once | No | No | **Guide** | — | A real booking for a real person Step 0: Change+confirm. |
| Lists | Edit an entry | AH/userLists/EntriesTable.tsx:305 → EntryForm.tsx:101 | `PATCH …/records/:recordId` (LC:470) | Editor | At once | No | No | **Guide** | — | Data people entered Step 0: Change+confirm. |
| Lists | Delete an entry | AH/userLists/EntriesTable.tsx:309-315, 524-583 | `DELETE …/records/:recordId` (LC:491) | Editor | At once | Toast → `POST …/restore` (LC:504) | No | **Guide** | — | Step 0: Change+confirm. |
| Lists | Export / import entries as CSV | No UI (BE only) | `GET …/export.csv` (LC:523), `POST …/import` (LC:539) | Editor | At once | No | No | **Guide** | — | A file |

### Chat page (Channels → `part=reach`)

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Chat page | Questions before the chat (text, choice, consent; options; required) | AH/look/ChatPageTabs.tsx:45 → AH/sections/Page.tsx:26-209, 297-304 | home `prechat` (home-fields.ts:353-402) | Editor | At once | Yes (History) | Yes (as wc `prechat`) | **Change** | `set_chat_page` | Removing or changing a **consent** question is Change+confirm Removing or rewording a **consent** question: see open point O2. |
| Chat page | Limits: per person per hour and per day, longest message, daily cap | AH/sections/Page.tsx:211-250, 307-316 | home `pageLimits` (home-fields.ts:405-419); cost-lockable (BE/chatbot/service/cost-lock.service.ts:25-66) | Editor (Owner when locked) | At once | Yes (History) | Yes (costRaising) | **Change** | `set_chat_page` | Raising spends money; lowering is a plain Change Step 0: Change+confirm. Owner when costs are locked (D6 stricter rule). |
| Chat page | Message when someone sends too many | AH/sections/Page.tsx:314 | home `busyText` (home-fields.ts:571-575) | Editor | At once | Yes (History) | Yes | **Change** | `set_chat_page` |  |
| Chat page | Start notice / disclaimer | AH/sections/Safety.tsx:183, 249-256 | home `disclaimer` (home-fields.ts:217-238; the pack's line and the "AI and people may read" meaning are kept) | Editor | At once | Yes (History) | Yes (confirm) | **Change** | `set_chat_page` | The server refuses removing the locked parts |
| Link & QR | Copy the link / download the QR code | AH/sections/LinkQr.tsx:56-68 | none (marks the checklist) | Editor | — | — | No | — | — | Nothing to change |
| Custom domain | Add your own web address / check DNS | AH/sections/CustomDomain.tsx:126-239 | `POST :id/page/domains`, `/:domainId/check` (BE/chatbot/bot-page/bot-page-domain.controller.ts:67-101) | Editor | At once | No | No | **Guide** | — | DNS at an outside registrar |
| Custom domain | Remove the domain | AH/sections/CustomDomain.tsx:139-151 | `DELETE :id/page/domains/:domainId` (bot-page-domain.controller.ts:103) | Editor | At once | No | No | **Guide** | — | Breaks links people have Step 0: Change+confirm. |
| Chat page look (CP1) | Preset style | AH/look/LookTab.tsx:238-258 | Before go-live: `PATCH :id/page/brand` (BE/chatbot/bot-image/bot-image.controller.ts:134-149). Live: wc `pageLook` (AH/look/useLookEditor.ts:97-143) | Editor | Pre-live: at once. Live: **staged** | Pre-live: No. Live: discard before Publish | readOnly (config-fields.ts:175-177) | **Change** | `set_chat_page` | Within CP1's presets; readOnly today by design |
| Chat page look (CP1) | Brand colour (swatch, hex, readable shade) | AH/look/LookTab.tsx:266-341 | `pageLook` / brand `accent` | Editor | As Preset | As Preset | readOnly | **Change** | `set_chat_page` | Unreadable colours are refused (useLookEditor.ts:157-164) |
| Chat page look (CP1) | Font; light / dark / auto | AH/look/LookTab.tsx:408-436 | `pageLook` `font`, `theme` | Editor | As Preset | As Preset | readOnly | **Change** | `set_chat_page` |  |
| Chat page look (CP1) | Welcome text; welcome media | AH/look/LookTab.tsx:358-394, 540-560 | `pageLook` `welcome`, `welcomeMediaId` | Editor | As Preset | As Preset | readOnly | **Change** | `set_chat_page` |  |
| Chat page look (CP1) | Bubble colour, position, greeting label | AH/look/LookTab.tsx:438-468 | `pageLook` bubble keys; also writes `settings.widget` (BE/chatbot/bot-page/bot-page.service.ts:444-500) | Editor | As Preset | As Preset | readOnly | **Change** | `set_chat_page` | Duplicates the widget field |
| Chat page look (CP1) | Back to the preset | AH/look/LookTab.tsx:470-510 | resets the look keys (useLookEditor.ts:184) | Editor | As Preset | Client-side Undo (:487-500) | readOnly | **Change** | `set_chat_page` |  |
| Chat page look (CP1) | Logo, cover image, assistant photo | AH/look/LookTab.tsx:139-218, 260-351 | `POST :id/images` (bot-image.controller.ts:67, at once), then the slot through brand / `pageLook` | Editor | Upload: at once. Slot: as Preset | As Preset | readOnly | **Guide** | — | Needs a file. Swapping to an image already uploaded is Change |
| Website widget | Position, button label, auto-open after N seconds, show on phones, allowed websites | AH/sections/Share.tsx:36, 57-65 → AH/sections/Website.tsx:78-142 | home `widget` (home-fields.ts:565-569, 591-645) | Editor | At once | Yes (History) | Yes | **Change** | `set_chat_page` |  |
| Website widget | Copy the embed snippet / sites it has loaded on | AH/sections/Website.tsx:54-72; AH/sections/WidgetSites.tsx:19-55 | read-only | Editor | — | — | No | **Guide** | — | Pasting into their own website |

### Who can chat (access)

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Who can chat | Who can open the chat page (organisation / invite only; public only if already public) | AH/sections/WhoMayChat.tsx:136-154, 308-422 | home `pageAccess` (home-fields.ts:457-474), **plus** `PATCH :id` {accessMode: LISTED} (WhoMayChat.tsx:97-101, 411-414 → chatbot.service.ts:647-688) | Editor | At once | `pageAccess`: History. accessMode side effect: No | Yes (`pageAccess`, `accessMode`, confirm) | **Change+confirm** | `set_access` | Access control: may tighten, never loosen without a confirm |
| Who can chat | Who can message on WhatsApp (anyone / recognised / only these) | AH/sections/Share.tsx:35, 83 → AH/sections/AccessLists.tsx:174-211 | home `whatsappAccess` → `chatbot.accessMode` (home-fields.ts:342-350) | Editor | At once | Yes (History) | Yes (confirm) | **Change+confirm** | `set_access` |  |
| Who can chat | WhatsApp "only these": add a phone or email, add many, add your organisation, remove | AH/sections/AccessLists.tsx:212-317 | `PATCH :id/home/lists/audience` (assistant-home.controller.ts:124 → home-lists.service.ts:87-117) | Editor | At once | Toast only | No | **Change+confirm** | `set_access` | Access; the budget is shared per person |
| Who can chat | Invite people to the chat page (emails / phones) | AH/sections/WhoMayChat.tsx:103-118, 156-180 | `POST :id/audience` (chatbot.controller.ts:352-366) | Editor | At once (budget share starts) | No | No | **Change+confirm** | `set_access` |  |
| Who can chat | Remove an invited person | AH/sections/WhoMayChat.tsx:120-128, 271-290 | `DELETE :id/audience/:entryId` (chatbot.controller.ts:368-392; History "activity" only) | Editor | At once | No | No | **Change+confirm** | `set_access` |  |
| Who can chat | Share the invite on WhatsApp / copy the link | AH/sections/WhoMayChat.tsx:181-205, 428-464 | none (a wa.me link) | Editor | — | — | No | **Guide** | — | Sent from the owner's own WhatsApp |

### WhatsApp

None of these writes records History or a change event (BE/whatsapp/{setup,outbound,campaigns}), except the three home fields.

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| WhatsApp number | Connect a number: guided setup, choose a route (Gupshup partner / ask Ally / own Gupshup / own Meta app), resume, embedded signup | AH/sections/PeopleLists.tsx:188-217 → AH/sections/whatsapp/WhatsAppSetup.tsx:215-341, 525-568; GupshupOwnSetup.tsx:174-215 | `POST`/`PATCH :id/whatsapp/setup…` (BE/whatsapp/setup/wa-setup.controller.ts:77-196; Owner in the service, wa-setup.service.ts:238-771) | Owner | At once | No | No | **Guide** | — | Meta or Gupshup sign-in, secrets, approval |
| WhatsApp number | Turn off another system's webhook on my Gupshup app | AH/sections/whatsapp/GupshupOwnSetup.tsx:191-200, 326-336 | `POST …/setup/gupshup-own/webhooks/remove` (wa-setup.controller.ts:166) | Owner | At once | No | No | **Guide** | — | Breaks an outside system |
| WhatsApp number | Ask Ally to set it up | AH/sections/whatsapp/WhatsAppSetup.tsx:299-341 | `POST …/setup/ask-ally` (wa-setup.controller.ts:196) | Owner | At once | No | No | **Guide** | — |  |
| WhatsApp number | Stop the setup | AH/sections/whatsapp/WhatsAppSetup.tsx:343-351, 776-793 | `DELETE …/whatsapp/setup` (wa-setup.controller.ts:207) | Owner | At once | No | No | **Guide** | — | Step 0: Change+confirm. |
| WhatsApp number | Finish connecting (Meta flow: manual connect, subscribe) | AH/sections/PeopleLists.tsx:124-132 → FE/pages/WhatsAppBot/NumberTab.tsx:252-428 | `POST v1/whatsapp/numbers/manual`, `/:id/subscribe` (BE/whatsapp/controller/whatsapp-business-number.controller.ts:76, 108) | Owner | At once | No | No | **Guide** | — |  |
| WhatsApp number | Check a number | AH/sections/PeopleLists.tsx:58-70, 134-141 | `POST v1/whatsapp/numbers/:id/check` (whatsapp-business-number.controller.ts:94; Owner in the service, :579-583) | Owner | Status only | n/a | No | **Guide** | — | Harmless Step 0: Change. |
| WhatsApp number | Replace the Gupshup key / Customer Secret | AH/sections/PeopleLists.tsx:143-153 → GupshupOwnSetup.tsx:403-460 | `POST v1/whatsapp/numbers/:id/gupshup-key` (whatsapp-business-number.controller.ts:126) | Owner | At once | No | No | **Guide** | — | A secret |
| WhatsApp number | Stop using this number here | AH/sections/PeopleLists.tsx:72-82, 115-121, 154-162 | `PATCH v1/connectors/:id/chatbot` {chatbotId:null} (BE/chatbot/controller/connector.controller.ts:71; Owner, connector.service.ts:139-155) | Owner | At once | **No** (only Ally staff can bind it back, connector.service.ts:189-199) | No | **Guide** | — | Real people stop getting answers, and the owner can't undo it Step 0: Change+confirm. |
| WhatsApp number | Move a number to another assistant | Ally admin only (FE/pages/WhatsAppBot/ConnectorsTab.tsx:20-35) | same PATCH | Ally admin | At once | No | No | **Never** | — | An Ally admin screen |
| WhatsApp messages | Message to numbers it doesn't know | AH/sections/Share.tsx:37, 84-91 | home `unknownNumberText` (home-fields.ts:578-582) | Editor | At once | Yes (History) | Yes | **Change** | `set_chat_page` |  |
| WhatsApp messages | Message when it can't read a message | AH/sections/Share.tsx:38-43, 92-98 | home `unsupportedMediaText` (home-fields.ts:583-587) | Editor | At once | Yes (History) | Yes | **Change** | `set_chat_page` |  |
| WhatsApp templates | Get templates from Meta (sync) | AH/sections/whatsapp/TemplatesPart.tsx:51-77 | `POST :id/whatsapp/message-templates/sync` (BE/whatsapp/outbound/templates/message-templates.controller.ts:76) | Editor | At once | n/a | No | **Guide** | — | Refresh only Step 0: Change. |
| WhatsApp templates | Write a template and save it as a draft (name, language, category, header, body, `{{n}}` mapping, footer, buttons) | AH/sections/whatsapp/TemplateForm.tsx:103-279 | `POST …/message-templates` {submit:false} (message-templates.controller.ts:86) | Editor | At once (draft) | No | No | **Guide** | — | Step 0: Change. |
| WhatsApp templates | Submit a template to Meta for approval | AH/sections/whatsapp/TemplateForm.tsx:283-285 | `POST`/`PATCH` with {submit:true} (message-templates.service.ts:280-311) | Editor | At once; Meta reviews | No | No | **Guide** | — | Name and language can never change afterwards Step 0: Change+confirm. |
| WhatsApp templates | Edit an approved template (it goes back to Meta as pending) | AH/sections/whatsapp/TemplatesPart.tsx:124-130 → TemplateForm.tsx:115-125 | `PATCH …/message-templates/:templateId` (message-templates.controller.ts:109; pending at service :262-276) | Editor | At once | No | No | **Guide** | — | Takes it out of use for automatic messages and campaigns, on every assistant sharing the number Step 0: Change+confirm. |
| WhatsApp templates | Which fact fills each `{{n}}` | AH/sections/whatsapp/TemplateForm.tsx:206-245 | sent with create/patch; `PUT …/:templateId/variables` (message-templates.controller.ts:138) exists but is unused | Editor | At once | No | No | **Guide** | — | Step 0: Change. |
| Automatic messages | Booking confirmations, reminders, callback follow-ups on or off | AH/sections/whatsapp/AutomaticMessages.tsx:53-73 | `PUT :id/whatsapp/outbound/settings` (BE/whatsapp/outbound/outbound.controller.ts:104-141; raw SQL into `settings.outbound`) | Editor | At once | No | No | **Guide** | — | Sends paid messages to real people Step 0: Change+confirm. |
| Automatic messages | Quiet hours | AH/sections/whatsapp/AutomaticMessages.tsx:76-89 | same PUT {quietHours} | Editor | At once | No | No | **Guide** | — | Step 0: Change. |
| Contacts | Edit a contact's name, tags, custom fields | AH/sections/whatsapp/ContactsPart.tsx:123 → ContactSheet.tsx:52-147 | `PATCH :id/whatsapp/contacts/:contactId` (BE/whatsapp/outbound/contacts/contacts.controller.ts:125) | Editor | At once | No | No | **Guide** | — | Step 0: Change. |
| Contacts | Record that someone agreed (opt-in, with a statement) | AH/sections/whatsapp/ContactSheet.tsx:71-88, 168-210 | `POST …/contacts/:contactId/consents` {opt_in} (contacts.controller.ts:137; append-only ledger) | Editor | At once | No | No | **Guide** | — | Consent is the owner's own statement; the copilot mustn't invent it |
| Contacts | Record that someone asked to stop (opt-out) | AH/sections/whatsapp/ContactSheet.tsx:211-216 | same POST {opt_out} | Editor | At once | No (only a new opt-in) | No | **Guide** | — | A real person's messaging Step 0: Change+confirm. |
| Contacts | Import contacts from CSV | AH/sections/whatsapp/ContactsPart.tsx:90-95 → ImportSheet.tsx:55-244 | `POST …/contacts/import/preview`, `/import` (contacts.controller.ts:85, 99) | Editor | At once | No | No | **Guide** | — | A file plus a consent statement |
| Campaigns | New campaign draft (audience by tag / list / status / last chat, approved template, values), or draft from a description | AH/sections/whatsapp/CampaignsPart.tsx:66-225 → CampaignForm.tsx:75-262 | `POST :id/whatsapp/campaigns`, `/describe` (BE/whatsapp/campaigns/campaigns.controller.ts:152, 163) | Editor | At once (draft; nothing is sent) | No | No | **Guide** | — | Step 0: Change. |
| Campaigns | Edit a draft | AH/sections/whatsapp/CampaignForm.tsx:84-85, 280-287 | `PATCH …/campaigns/:campaignId` (campaigns.controller.ts:176) | Editor | At once | No | No | **Guide** | — | Step 0: Change. |
| Campaigns | Delete a draft | AH/sections/whatsapp/CampaignForm.tsx:288-297 | `DELETE …/campaigns/:campaignId` (campaigns.controller.ts:188) | Editor | At once | No | No | **Guide** | — | No confirm today Step 0: Change+confirm. |
| Campaigns | Send a test to my own phone | AH/sections/whatsapp/CampaignPreview.tsx:67-84, 170 | `POST …/:campaignId/test` (campaigns.controller.ts:214) | Editor | At once | No | No | **Guide** | — | A real message, a small cost Step 0: Change+confirm. |
| Campaigns | Send now or schedule | AH/sections/whatsapp/CampaignPreview.tsx:86-230 | `POST …/:campaignId/preview`, `/send` (campaigns.controller.ts:200, 226-242) | Editor | At once | No (only Cancel) | No | **Guide** | — | Messages real people and costs money Step 0: Change+confirm. |
| Campaigns | Pause / resume a sending campaign | AH/sections/whatsapp/CampaignResults.tsx:62-70, 126-133 | `POST …/pause`, `/resume` (campaigns.controller.ts:244, 256) | Editor | At once | Yes (each reverses the other) | No | **Guide** | — | Step 0: Change+confirm. |
| Campaigns | Cancel a campaign for good | AH/sections/whatsapp/CampaignResults.tsx:135-151 | `POST …/cancel` (campaigns.controller.ts:268) | Editor | At once | No | No | **Guide** | — | Step 0: Change+confirm. |
| Campaigns | Resend to people who didn't read it (as a new draft) | AH/sections/whatsapp/CampaignResults.tsx:152-163 | `POST …/resend` (campaigns.controller.ts:280) | Editor | At once (draft) | No | No | **Guide** | — | Step 0: Change. |

### Safety, safety rules (GR1), privacy and risk, care team (MD1)

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Safety | Change the safety pack (a less strict pack needs a reason) | AH/sections/Safety.tsx:50-175, 225 (canManage) | `PUT :id/safety-pack` (assistant-home.controller.ts:409, Owner → assistant-home.service.ts:559-622) | Owner | At once | History row exists, but undo back to a less strict pack fails (no reason is passed, config-registry.service.ts:948-952) | Yes (`safetyPack`, author, confirm) | **Change+confirm** | `set_safety_settings` | Owner only. Tightening is fine; loosening needs the reason. Switching a care-team pack on or off is **Never** (`care_team_pack_fixed`, :578-583) D1/D6: loosening is owner-only, on the server. A care-team pack switch stays Never. |
| Safety | What it says when someone may be at risk (your wording) | AH/sections/Safety.tsx:184-193, 257-264 | home `crisisText` (home-fields.ts:240-244) | Editor | At once | Yes (History) | Yes (confirm) | **Guide** | — | The owner's wording only; the crisis floor and numbers stay fixed Step 0: Change+confirm. D1: the copilot never writes the crisis reply wording. |
| Safety | Topics to avoid (up to 10) | AH/sections/Safety.tsx:194, 235-246; AH/AvoidTopics.tsx:11 | home `avoidTopics` (home-fields.ts:316-340) | Editor | **At once** (shapes answers, not staged) | Yes (History) | Yes | **Change** | `set_topics_and_rules` |  |
| Safety | Confirm the helpline number a template wrote | AH/sections/Safety.tsx:274-348 | `PUT :id/settings` {helplineNumbers, helplineConfirm} (chatbot-settings.service.ts:205-232, 262-271) | Editor | At once | No | No | **Guide** | — | The owner must check a real number themselves |
| Safety rules (GR1) | Tighten a protected or adjustable rule | AH/safetyRules/SafetyRules.tsx:318-390 | `PATCH :id/safety-rules` op `tighten` (BE/bot-draft/home/safety-rules.controller.ts:102 → safety-rules.service.ts:132-178) | Editor | **Staged** (`packRules`) | Discard while waiting; after Publish, No | readOnly | **Change** | `set_topics_and_rules` |  |
| Safety rules (GR1) | Add your own rule (never / always / hand over) | AH/safetyRules/SafetyRules.tsx:217-221, 530-700 (try first: `POST :id/safety-rules/try`, controller :128) | op `add` | Editor | Staged | Discard while waiting | readOnly (`packRules`); only the old `extraNever` list is writable | **Change** | `set_topics_and_rules` | The copilot must keep "Try it before Save" |
| Safety rules (GR1) | Remove one of your own rules | AH/safetyRules/SafetyRules.tsx:484-517 | op `remove` (old `never-N` rules edit `extraNever`, safety-rules.service.ts:144-155) | Editor | Staged | Discard while waiting | `extraNever`: Yes | **Change** | `set_topics_and_rules` |  |
| Safety rules (GR1) | Back to the standard rule / reword a rule / switch an adjustable rule off (with a reason) | AH/safetyRules/SafetyRules.tsx:323-332, 393-470 (canManage) | ops `standard`, `reword`, `off` (Owner, safety-rules.service.ts:52-56, 138-140) | Owner | Staged | Discard while waiting | readOnly | **Change+confirm** | `set_safety_settings` | Loosens a rule; owner only, with a reason |
| Safety rules (GR1) | Switch an adjustable rule back on | AH/safetyRules/SafetyRules.tsx:426-470 | op `on` | Editor in BE, Owner in FE | Staged | Discard while waiting | readOnly | **Change** | `set_topics_and_rules` | D6: the screen says Owner, the server Editor; the tool uses the stricter rule (Owner). |
| Safety rules (GR1) | Change a crisis-floor rule, or loosen a protected rule | AH/safetyRules/SafetyRules.tsx:144-160, 293-309 (no controls) | refused: `floor_locked`, `protected_stricter_only` (BE/bot-draft/safety-pack/owner-rules.ts:203-207) | none | n/a | n/a | n/a | **Never** | — | Crisis floor and locked GR1 rules |
| Quick replies | Locked safety replies: change the wording or switch off a required one | AH/sections/QuickReplies.tsx:236-237 | refused: `locked_reply` (home-lists.service.ts:340-356) | none | n/a | n/a | n/a | **Never** | — | Ally's safety wording |
| Privacy & risk | Who will use it (adults only / may include under-18s) | AH/safety/SafetyFields.tsx:25-54 | `PUT :id/settings` `audienceAge` | Editor; Owner to loosen | At once | No | Yes (confirm) | **Change+confirm** | `set_safety_settings` |  |
| Privacy & risk | How a customer reaches a person (phone / email / web) | AH/safety/SafetyFields.tsx:57-125 | `PUT :id/settings` `humanContact` (home field `humanContact`, home-fields.ts:266-287, is unused here) | Editor | At once | No (this screen) | Yes (home, confirm) | **Change** | `set_hours_and_contact` | Go-live needs one. With hours, part of "opening hours and contact" |
| Privacy & risk | How long chats are kept (7-365 days; at most 30 for a care team) | AH/safety/SafetyFields.tsx:314-330 | `PUT :id/settings` `retentionDays` | Editor; Owner to raise | At once | No | Yes (confirm) | **Change+confirm** | `set_safety_settings` | People's data |
| Privacy & risk | Who is alerted about risk (immediate / digest; recipients) | AH/safety/SafetyFields.tsx:206-264 | `PUT :id/settings` `alertPolicy` | Editor; Owner to move to digest | At once | No | Yes (confirm) | **Change+confirm** | `set_safety_settings` | Real people get the alerts |
| Privacy & risk | Minutes before "no one is available" (2-120) | AH/safety/SafetyFields.tsx:344-354 | `PUT :id/settings` `waitBeforeNoOneAvailableMinutes` | Editor; Owner to raise | At once | No | Yes (confirm) | **Change+confirm** | `set_safety_settings` | A longer wait is a loosening |
| Privacy & risk | After a risk alert (never resume / resume after idle) | AH/safety/SafetyFields.tsx:355-362 | `PUT :id/settings` `crisisResumeRule` | Editor; Owner to move off `never` | At once | No | Yes (confirm) | **Change+confirm** | `set_safety_settings` |  |
| Privacy & risk | Time zone | AH/safety/SafetyFields.tsx:266-301, 363-367; AH/sections/HowItWorks.tsx:165-170, 216-220 | `PUT :id/settings` `timeZone`; home `timeZone` (home-fields.ts:494-520) | Editor | At once | Settings screen: No. How it works: Yes (History) | Yes | **Change** | `set_hours_and_contact` | Two controls for one value |
| Safety terms | Agree to the safety terms | AH/sections/Settings.tsx:59-82 → FE/pages/Onboarding/create/GoLive.tsx:57-80 | `POST :id/safety-terms` (BE/chatbot/safety/go-live.controller.ts:100, Owner) | Owner (FE shows it to editors) | At once | No | No | **Never** | — | Safety terms acceptance |
| Care team (MD1) | Clinical lead approves the documents | AH/sections/CareTeamPanel.tsx:84-126 | `POST :id/care-team/approval` (BE/chatbot/care-team/care-team.controller.ts:66, Owner) | Owner | At once | No | No | **Never** | — | Clinical approval |
| Care team (MD1) | Supervisor and crisis procedure | AH/sections/CareTeamPanel.tsx:128-159 | `PUT :id/care-team/procedure` (care-team.controller.ts:80, Owner) | Owner | At once | No | No | **Never** | — | Part of the clinical sign-off |
| Checkup | Add, edit or remove a checkup question (restore after removing) | AH/sections/CheckupCases.tsx:66-69, 339-340 | `POST`/`PATCH`/`DELETE :id/checkup/cases[/:caseId]`, `/restore` (checkup.controller.ts:249-297) | Editor | At once (test set, not answers) | Remove: toast and restore. Edit: No | No | **Change** | `set_test_questions` | Becomes the copilot's before/after questions |
| Checkup | Suggest more questions and keep the ones you tick | AH/sections/CheckupCases.tsx:253-254 | `POST :id/checkup/suggestions`, `/keep` (checkup.controller.ts:311, 321; credits, draft-checkup.service.ts:255-262) | Editor | At once | Remove each | No | **Change** | `set_test_questions` |  |
| Checkup | Your own crisis test messages | FE/pages/Onboarding/create/TestIt.tsx:133-134 | `POST`/`PUT`/`DELETE :id/crisis-check/messages[/:caseId]` (BE/bot-draft/checkup/crisis-suite.controller.ts:109-136) | Editor | At once (test set) | No | No | **Change** | `set_test_questions` | Tests the floor; doesn't change it |

### Settings: quick replies, memory, hand-over, team, budget, support access, archive

| Area | Setting (owner's words) | Where in UI | Field / endpoint | Min role | Working copy + Publish, or at once | Undo? | In copilot registry today? | Group (final) | OX1 tool | Why |
|---|---|---|---|---|---|---|---|---|---|---|
| Quick replies | Add your own reply (name, patterns, reply) | AH/sections/QuickReplies.tsx:282-305 (only when WhatsApp is connected, Settings.tsx:101) | `PATCH :id/home/lists/quickReplies` op add (assistant-home.controller.ts:95, Editor plus tenant `EDIT_WHATSAPP_BOT_TEMPLATES` → home-lists.service.ts:306-321) | Editor | At once (staging planned for D6, staged-fields.ts:11-12) | Toast | No | **Guide** | — | Step 0: Change. |
| Quick replies | Edit a reply's wording or patterns; switch it on or off; remove your own | AH/sections/QuickReplies.tsx:158-228 | same PATCH, op edit / remove (home-lists.service.ts:330-370) | Editor | At once | Edit: toast. Remove: No | No | **Guide** | — | Removal is Change+confirm Step 0: Change. |
| Quick replies | Regional numbers on a locked safety reply | AH/sections/QuickReplies.tsx:244-260 | same PATCH {extraNumbers} | Editor | At once | Toast | No | **Guide** | — | Real helpline numbers |
| Memory | Remember people between chats (on/off) and things it never stores | AH/sections/MemorySettings.tsx:46-83 | home `memory` (home-fields.ts:522-562) | Editor | At once | Yes (History) | Yes (confirm) | **Change** | `set_answer_style` | The defaults stay fixed; a care team keeps memory off |
| Hand-over | May hand a chat to a person (on/off) | AH/userLists/HandOverAbility.tsx:28-42 | `PUT :id/settings` `abilities.hand_over` (chatbot-settings.service.ts:443-452, Owner) | Owner | At once | No | readOnly (`abilities`) | **Change** | `set_hours_and_contact` | Owner only Step 0: Change+confirm. Owner only (server). Open point O4. |
| Hand-over | Reply within, opening hours (days, from, to), auto hand-back, email after N minutes, show first name | AH/sections/HandoverSettings.tsx:26-155 (from Share.tsx:116-121) | home `handover` (home-fields.ts:476-492, 697-773) | Editor | At once | Yes (History) | Yes | **Change** | `set_hours_and_contact` | "Saturday timings" lives here |
| Remove / archive | What it says while archived or paused | AH/sections/Settings.tsx:31-55 | home `archivedMessage` (home-fields.ts:250-264) | Editor | At once | Yes (History) | Yes | **Change** | `set_chat_page` | The crisis information is always added after it |
| Team & access | Invite someone with a role | AH/sections/Team.tsx:56-130, 426 | `POST :id/invites` (BE/chatbot/members/chatbot-team.controller.ts:110, MANAGE_PEOPLE) | Owner | At once (sends an email) | Withdraw | No | **Change+confirm** | `manage_team` | A real person gets access. Never above the asker's own role |
| Team & access | Withdraw a pending invite | AH/sections/Team.tsx:88-95, 157-175 | `DELETE :id/invites/:inviteId` (chatbot-team.controller.ts:132) | Owner | At once | No | No | **Change** | `manage_team` |  |
| Team & access | Change a member's role | AH/sections/Team.tsx:294-300, 375-380 | `PUT :id/members` (whole list, chatbot.controller.ts:331, Owner) | Owner | At once | No | No | **Change+confirm** | `manage_team` | Lowering a role, or raising it up to the asker's own. Raising it above the asker's own role is **Never** |
| Team & access | Remove a member | AH/sections/Team.tsx:354-370 | `DELETE :id/members/:userId` (chatbot-team.controller.ts:69) | Owner | At once | No | No | **Change+confirm** | `manage_team` |  |
| Team & access | Leave this assistant | AH/sections/Team.tsx:323, 412 | `POST :id/leave` (chatbot-team.controller.ts:83, View) | Any member | At once | No | No | **Guide** | — | The asker loses access Step 0: Change+confirm. |
| Team & access | Transfer ownership | AH/sections/Team.tsx:188-250, 420 | `POST :id/transfer` (chatbot-team.controller.ts:95; creator-only, chatbot-members.service.ts:254-261) | Creator | At once | No | No | **Guide** | — | Hands over the assistant and its money. Open the screen; don't do it from chat |
| Team & access | Responder agreement | FE/pages/AssistantHome/agreement/ResponderAgreement.tsx:22-53 (Conversations.tsx:58-69) | `POST …/responder-agreement` (chatbot-team.controller.ts:181) | The responder | At once | No | No | **Never** | — | A personal agreement |
| Budget & credits | Amount set aside for this assistant | AH/sections/BudgetLimits.tsx:120-131, 194-210 | `PUT v1/me/credits/chatbots/:chatbotId/budget` (BE/billing/controller/my-credits.controller.ts:139, creator) | Creator | At once | No | No | **Guide** | — | Moving money Step 0: Change+confirm. |
| Budget & credits | Add to the budget from the free balance | AH/sections/BudgetLimits.tsx:105-118, 176-192 | `POST …/budget/top-up` (my-credits.controller.ts:161) | Creator | At once | No | No | **Guide** | — | Moving money Step 0: Change+confirm. |
| Budget & credits | Share for people not invited by name; per-visitor cap and period | AH/sections/BudgetLimits.tsx:265-375 | `PUT …/sharing` (my-credits.controller.ts:184) | Creator | At once | No | No (removed, config-fields.ts:300-301) | **Guide** | — | Money Step 0: Change+confirm. |
| Budget & credits | Credits granted by Ally admins | Ally admin screens only (FE/api/credits.ts:247) | admin routes | Ally admin | n/a | n/a | n/a | **Never** | — | Ally admins own it |
| Ally support access | Let Ally staff read conversations for 24 hours to 7 days / stop now | AH/sections/StaffAccess.tsx:28-120 | `POST`/`DELETE :id/staff-access[/:grantId]` (BE/chatbot/staff/chatbot-staff-access.controller.ts:108, 122) | Owner | At once | Stop = revoke | No | **Guide** | — | Exposes conversations. Stopping access is a plain Change Step 0: Change+confirm. |
| Remove / archive | Duplicate this assistant | AH/safety/DuplicateChatbot.tsx:14-30 | `POST :id/duplicate` (chatbot-knowledge.controller.ts:147) | Editor | At once (a new draft) | Archive the copy | No | **Guide** | — | Step 0: Change. |
| Remove / archive | Remove (archive) the assistant | AH/sections/Settings.tsx:130-151 → AH/ui/RemoveDialog.tsx:22-55 | `POST :id/archive` (chatbot.controller.ts:166, Owner); restore at `POST :id/restore` (:178) | Owner | At once (frees its channels) | Yes (restore; it comes back paused, and channels must be reconnected by hand) | No | **Guide** | — | Real people lose it Step 0: Change+confirm. |

## Counts per group (final, after Stop 1)

| Group | Step 0 | Final |
|---|---|---|
| **Change** | 93 | **85** |
| **Change+confirm** | 60 | **25** |
| **Guide** | 19 | **62** |
| **Never** | 9 | **9** |
| — (not a setting) | 3 | 3 |
| **Total** | 184 | 184 |

**Change+confirm (25)** is only:
- going live, and pausing or resuming (pausing uses a light confirm, D8);
- who can chat on the page and on WhatsApp (5 rows);
- removing a source or document (6 rows, including a media file);
- team invites, role changes and removals (3);
- cost-raising settings (the model and how much it reads);
- the safety pack and the five privacy-and-risk settings (loosening is owner-only, D6);
- GR1 standard / reword / off.

**Never (9):**
- where its knowledge comes from;
- moving a WhatsApp number;
- the crisis floor and locked GR1 rules;
- locked quick replies;
- safety terms;
- MD1 clinical approval;
- the MD1 procedure;
- the responder agreement;
- credits granted by Ally admins.

Two more Never cases sit inside other rows: raising someone above the asker's own role, and switching a care-team pack.

**Guide (62)** includes everything D1 moved there:
- list entries;
- campaigns (test sends, sends, pause, cancel) and the rest of WhatsApp;
- contact opt-outs;
- template submits;
- budget moves and top-ups;
- Ally support access;
- removing or archiving the assistant, and leaving it;
- custom domain removal;
- the crisis reply wording.

It also includes the settings outside the five owner jobs, which MG1 can revisit:
- WhatsApp templates, campaign and contact drafts;
- quick replies;
- duplicating the assistant;
- reorganising the book;
- template installs.

## OX1 copilot tools (13)

The copilot is scoped to the five owner jobs: set up, fix an answer, add something new, check safety, see how it's doing.

Every tool:
- takes `chatbotId`;
- checks the person's access to that assistant through the same service as the screen, using the stricter rule where the screen and the server disagree (D6);
- proposes a change card, then writes the working copy only after Approve;
- is recorded in `assistant_change_events`, so it can be undone.

A tool can mix plain operations with stronger-confirm ones; the column shows which.

| # | Tool | Change | Change+confirm | Covers |
|---|---|---|---|---|
| 1 | `set_profile` | 8 | — | Name, name in chat, greeting, what it's for, who it serves, suggested questions, voice of fixed messages, start from a template (Create) |
| 2 | `set_answer_style` | 10 | 2 | Tone, instructions (keeps the safety check), languages, main language, "when it doesn't know", no-answer mode, answer mode, topics, memory, cost lock (owner). **Confirm:** model, how much it reads |
| 3 | `set_exact_answer` | 7 | — | Exact answers (§3): add, edit, remove, other wordings, languages, on/off. Also: answer a skipped question, a checkup gap or a real unanswered question; correct a thumbs-down or a learned fact; "it shouldn't answer this"; "the answer was fine" |
| 4 | `set_hours_and_contact` | 4 | — | Opening hours and hand-over details, how people reach a person, time zone, hand-over on/off (owner) |
| 5 | `set_topics_and_rules` | 5 | — | Topics to avoid; GR1 own rules add / remove / tighten / back on (owner, D6), with "Try it" before save |
| 6 | `edit_knowledge` | 17 | 6 | Passages (add, edit, move, delete), add a website / pasted text / pool or library document / copy from another assistant, read again, owner notes, media details and on/off. **Confirm:** remove a document, learned page, book source, held source or media file |
| 7 | `set_list` | 13 | — | Lists: start (blank or ready-made), rename, details, privacy, whose entry, rules (add and remove), what it does with the list, when to offer it. Never entries |
| 8 | `set_chat_page` | 15 | — | Pre-chat questions, limits, busy message, start notice, CP1 look (preset, colour, font, theme, welcome, bubble), widget, fixed messages (unknown number, unreadable message, archived) |
| 9 | `set_test_questions` | 3 | — | Checkup questions and suggestions, own crisis test messages; also the before/after questions |
| 10 | `set_status` | — | 2 | Go live, resume (stronger confirm and go-live checks), pause (light confirm) |
| 11 | `set_access` | — | 5 | Who can open the chat page, who can message on WhatsApp, the "only these" list, invite or remove a person |
| 12 | `set_safety_settings` | — | 7 | Safety pack; who will use it; how long chats are kept; who is alerted; minutes before "no one is available"; after a risk alert; GR1 standard / reword / off. Loosening is owner-only on the server (D6). Never the crisis reply wording |
| 13 | `manage_team` | 1 | 3 | Invite with a role (never above the asker's own), change role, remove; withdraw an invite |

The two "Change" rows marked "(copilot loop)", discarding a waiting change and undo / restore, are part of the change card and History, not tools. **Publish changes** stays a button in the top bar, which the copilot offers and never presses.

## Open points from applying D1 (all four approved as written at Stop 2, 8 Dec 2026)

- **O1.** "Delete a list" removes its entries, so I put it in Guide with the entries. Routine list settings and rules (including removing a rule) are Change.
- **O2.** Pre-chat questions are Change as chat page settings. Removing or rewording a **consent** question changes what people agree to, so I'd make that one operation Guide.
- **O3.** "Approve a source held for personal details" is now Guide: the owner should look at the held details on the screen, not approve them from chat.
- **O4.** "May hand a chat to a person" (owner only) is Change in `set_hours_and_contact`. Its card says who will get the chats, so it never promises a person who isn't there.

## Mismatches and surprises

### Writes that skip Publish changes on a live assistant

1. **Staged fields are written live from the home.** `PATCH …/home` has no staging check (BE/bot-draft/home/assistant-home.service.ts:179-258). These screens use it:
   - How it works writes `assistantName`, `tone` and `instructions` (AH/sections/HowItWorks.tsx:162-164).
   - The Look tab writes `assistantName` and `suggestedQuestions` (AH/look/LookTab.tsx:82-88).
   - The Link tab writes `name` (AH/sections/Page.tsx:258).

   The same fields go through the working copy in Fine-tune. `mergeWithLive` then adopts the live value (BE/bot-draft/working-copy/staged-fields.ts:131-160), so nothing breaks, but an owner can change answers live with no Publish.
2. **Owner notes are published live by six paths.** Today's "exact answers" are all lines appended to `ownerNotes` and pushed to the live document at once:
   - Your answers (BE/bot-draft/templates/template.service.ts:245-315)
   - checkup gap answers (BE/bot-draft/checkup/draft-checkup.service.ts:187-202, 485-493)
   - unanswered answers and thumbs-down corrections (BE/bot-draft/scorecard/scorecard.service.ts:594-615)
   - fact corrections (assistant-home.service.ts:681-776)
   - the Owner notes textarea (AH/sections/Knows.tsx:185-203)
   - template install (template.service.ts:220-232, although the endpoint says "never publishes", template.controller.ts:103)

   `ownerNotes` is a STAGED_FIELD (staged-fields.ts:24). None of these paths can be undone, and a later Publish of an older working copy could overwrite them (inferred from working-copy.service.ts:915-924; not reproduced). **§3 Exact answers needs its own staged store.**
3. **Some document adds and removals bypass `sources` staging.** These change the live assistant at once:
   - adds: the Documents list upload (chatbot.service.ts:963-975), the book's AddSource, copy-from-assistant, Ally's pool, and library adds (home-lists.service.ts:278-283)
   - removals: "Remove a learned page" deletes `chatbot_documents` at once even when live (BE/bot-draft/home/sources.service.ts:226-231)

   Only ReadsFrom's add-website and add-file path stages.
4. **Some settings shape answers but have no staged copy.** `purpose`, `purposeNote`, `topics`, `avoidTopics`, the list "when to offer" line and list abilities all apply at once. The registry holds only some answer-shaping fields as "waiting" (config-fields.ts:349-357). `purpose` is not held, because it is a working-copy field and not in STAGED_FIELDS (staged-fields.ts:62-72).
5. **Bubble position and label have two editors.** One is the home `widget` field, which applies at once (AH/sections/Website.tsx:78-105). The other is CP1 `pageLook`, which is staged when live and also writes `settings.widget` (BE/chatbot/bot-page/bot-page.service.ts:482-500). Publish can silently overwrite the Website edit.

### No undo

6. **Most areas have no undo.**
   - **Lists:** no History at all; only list-delete and entry-delete toasts (AH/userLists/ListMenu.tsx:181-195; EntriesTable.tsx:381).
   - **WhatsApp:** no undo except the three home fields.
   - **Team, budget, `PUT …/settings`:** no undo. Safety & privacy changes are not recorded in History, even though they are registry fields (chatbot-settings.service.ts:243-271).
   - **Media:** no change-history rows.
   - **Book source archive:** one-way.
   - **Fact corrections and all Owner-notes answers:** no undo.
   - **Remove rule, remove detail, Repeat weekly (500 entries), media remove, exclude held source, campaign draft delete:** none have a confirm or an undo.
7. **"Stop using this number here" is irreversible for the owner.** Only Ally staff can bind the number back (connector.service.ts:189-199), and the confirm text doesn't say so.
8. **Safety pack undo is broken for one direction.** Undo to a less strict pack fails with `reason_required` (config-registry.service.ts:948-952). The History tab refuses it outright (assistant-home.service.ts:417).
9. **The media Undo toast fails silently on an assistant that isn't live.** Removing a media item hard-deletes it, but the toast still offers Undo (AH/media/MediaLibrary.tsx:129; media-library.service.ts:570-585).

### Roles and safety

10. **The copilot and the form path can loosen safety settings that the screen keeps for owners.** `PUT …/settings` makes loosening owner-only (chatbot.controller.ts:220-223; BE/chatbot/safety/safety-settings.ts:234-247). Registry writes call `updateChatbotSettings` with no loosening check (config-registry.service.ts:936-946, 207-240). So an editor could move audience to adults-only, raise retention, switch alerts to digest, or move crisis resume off `never` through the copilot, the Fine-tune form or a History undo. **Fix before OX1 adds tools.**
11. **Pausing and going live are Editor**, not Owner (chatbot.controller.ts:155-156; bot-draft-publish.service.ts:137-139). The brief treats pausing as "real people": it stays Change+confirm, and Shehbaz should decide whether it should also be owner-only.
12. **FE and BE disagree on four roles.**
    - Safety terms: the button is shown to editors (AH/sections/Settings.tsx:76), but the BE is Owner-only (go-live.controller.ts:100).
    - GR1 "turn back on": the FE requires Owner, the BE allows Editor (safety-rules.service.ts:52-56).
    - Helpline confirm: any editor can do it, although a code comment says "owner only" (chatbot-settings.service.ts:202-203).
    - Page limits: inputs stay enabled for editors when an author has locked costs (AH/sections/Page.tsx:313).
13. **"Invite only" on the chat page also changes WhatsApp access.** It sets WhatsApp `accessMode` to LISTED (AH/sections/WhoMayChat.tsx:97-101, 411-414), overwriting the WhatsApp choice. There is no History row and no undo (chatbot.service.ts:647-688).
14. **Two "who can chat" editors write the same audience table.** One is `POST`/`DELETE …/audience` and the other is `PATCH …/home/lists/audience`, and their undo works differently.
15. **Editing an approved WhatsApp template affects other assistants.** It returns the template to Meta as pending (message-templates.service.ts:262-276), and templates are shared by every assistant on the same number (:235-236). No warning is shown.
16. **Campaign send checks credits only in the FE** (AH/sections/whatsapp/CampaignPreview.tsx:117). The BE `send` doesn't check them (campaigns.service.ts:440-482).
17. **Automatic messages are written with raw SQL** from the controller (outbound.controller.ts:110-141), with no service and no History.

### Registry gaps and stale notes

18. **Some registry notes are wrong or out of date.**
    - `abilities` says "Only Ally can change" (config-fields.ts:296-298), but owners have set `hand_over` since A1, and editors set list abilities.
    - `packRules` is readOnly, so the copilot can't add GR1 own rules; it can only overwrite the old `extraNever` array, which skips "Try it".
    - Registry `audience` means "who it serves", not who can chat.
    - `prechat` is a working-copy field in the registry but is saved through `PATCH …/home` in the UI.
19. **These areas are not in the registry at all:** lists, WhatsApp, team, budget, quick replies, helpline numbers, media, the CP1 look (readOnly), care team, custom domain, staff access, and every owner-notes answer.
20. **Some actions are missing or dead.**
    - No UI: chapter add, rename and delete; template delete; adding or deleting a single contact; campaign duplicate; CSV import and export for lists; the copilot support-access routes (assistant-copilot.controller.ts:304-340).
    - Dead code: `useChangeOwnRuleMutation` (`PATCH :id/rules`) and `PageAccessList` (AH/sections/AccessLists.tsx:77-165, used only in tests).
21. **Two ways in for owners.** The old change-by-chat panel (AH/ChangePanel.tsx, `…/changes/propose|apply|undo`) and the copilot both change settings. OX1 should keep one.
22. **Possible lost update (plausible, not reproduced).** `useSafetySettings` builds each `PUT …/settings` from the last PUT response (AH/safety/useSafetySettings.ts:65-77). A home-field edit to the same `settings` blob in between (disclaimer, crisis text, hand-over, memory) could be undone by the next Safety & privacy save.
