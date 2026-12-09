# OX1 Step 0: the data behind "Used" chips, crisis numbers, and today's workspace frontend

This was read-only research in the `ally-platform-ox1` worktree at `01cd7057c` (8 Dec 2026). Paths are relative to the repo root, and citations are `file:line`. Abbreviations: `be/` = `ally-be/src/`, `ai/` = `ally-ai/app/`, `web/` = `ally-web/apps/ally-admin-dashboard/src/`.

---

## A. "Used" chips: what each reply already records

### A0. How a reply's data flows today

1. **ally-ai builds the final response.**
   - `ally-ai/app/core/agent_runtime/runner.py:59-92` (`build_response`) assembles `AgentRunResponse`:
     - `answer`, with citation marks stripped (`:81-82`)
     - `intent` and `citations[]`
     - `retrieval`, which adds `passage_document_ids`, `passage_chunk_ids` and `searches` (`:61-79`)
     - `handover`, `run_id`, `trace[]`, `memory_writes`, `activity[]`
   - Over SSE the same body goes out as the `final` event (`runner.py:228`).
   - Schemas:
     - `ally-ai/app/schemas/agent_runtime.py:405-461` (`AgentRunResponse`)
     - `ally-ai/app/schemas/knowledge_agent.py:271-286` (`KnowledgeAnswerResponse`)
     - `Citation` at `ally-ai/app/schemas/knowledge_agent.py:~199-229`. Fields: `passage_number, chunk_id, document_id, document_title, page_from/to, section_path, source_url, similarity, record_id?`
     - `AgentRetrievalMeta` at `ally-ai/app/schemas/agent_runtime.py:359-385`
2. **ally-be receives it** in `ally-be/src/chatbot/engine/agent-runtime-runner.service.ts:278-316`.
   - It splits off `trace, run_id, memory_writes, activity` into `decision.agent` (`AgentRunRef`, `ally-be/src/chatbot/engine/chatbot-engine.types.ts:152-176`).
   - It rewrites "What we learned" citations to each fact's own page or upload (`withFactSources`, `ally-be/src/chatbot/engine/fact-sources.ts:1-20`).
   - It drops `hit_chunk_ids` (`:154-160`).
3. **The engine turns the answer into a decision.** `toDecision` (`ally-be/src/chatbot/engine/chatbot-engine.service.ts:2098-2160`) produces:
   - `handledBy` (`rag | clarified | declined`)
   - `citations`, the raw citation objects
   - `retrievalMeta`, which holds the retrieval fields plus `provider, model, prompt_version, chatbot_id, turn_type`, plus `prompt_versions/prompt_hashes` (`PromptsRan`, `:347-350`)
   - `unanswered`, which carries the decline reason
4. **Channels store the decision; the engine stores nothing** (`chatbot-engine.types.ts:177-181`). Example: bot page `appendMessage` (`ally-be/src/chatbot/bot-page/bot-page-public.service.ts:1238-1253`) and WhatsApp (`ally-be/src/whatsapp/service/whatsapp-inbound.service.ts:1488-1510`).
   - Columns written on `chatbot_messages` (`ally-be/src/chatbot/entity/chatbot-message.entity.ts:46-108`):
     - `text`, `attachments` jsonb, `handled_by`
     - `citations` jsonb, `retrieval_meta` jsonb
     - `agent_run_id`, `agent_runtime`
     - `template_id`, `language`, `latency_ms`, `in_reply_to_id`
   - `wa_messages` has the same columns (`ally-be/src/whatsapp/entity/wa-message.entity.ts:54-116`).
   - **Not stored on the message:** `trace`, `activity`, `memory_writes`, the crisis `{level, path}` (`chatbot-engine.service.ts:2015-2027` stores only `{...ran}` in `retrievalMeta` for a crisis reply), and `decline_reason`. `decline_reason` goes to `wa_unanswered_questions` only when the reply is filed.
5. **`tool_runs`** (`ally-be/src/chatbot/entity/tool-run.entity.ts`) has one row per gateway call: `chatbot_id, conversation_id (text; preview-… ids too), run_id, step, tool, input, status, result, error_code, duration_ms`.
   - It is written by `ally-be/src/chatbot/agent-tools/agent-gateway.service.ts:132-175`.
   - It is joined to a message through `run_id` = `chatbot_messages.agent_run_id`.
   - Gateway tools: list tools (`find_*`, `create_*`, `update_*`, list search), `hand_over`, `send_media`, `send_source_file` (`ally-be/src/chatbot/agent-tools/`).
   - **`search_knowledge` is not a gateway tool.** It runs inside ally-ai (`ally-ai/app/core/agent_runtime/tools/search_knowledge.py`), so it has no `tool_runs` row. Only `retrieval.searches` and the citations record it.
   - Retention and erasure delete `tool_runs` rows (entity docstring), so chips built from `tool_runs` vanish with them.
6. **The trace lives in two places.** It is returned to ally-be, and it is kept in ally-ai's LangGraph Postgres checkpoint (`ally-ai/app/core/agent_runtime/checkpointer.py:28-125`, keyed by thread). ally-be does not persist it. Trace summaries carry counts and decisions only (`ally-ai/app/core/agent_runtime/trace.py:1-10`).

### A1. Who receives what today

| Surface | Payload | Chip-relevant content |
|---|---|---|
| **Visitor bot page / widget** `final` (`ally-be/src/chatbot/bot-page/bot-page-public.controller.ts:229-279`; shape `PublicFinal`, `bot-page-public.service.ts:361-380`; built `:1396-1410`) | `reply, citations[{title,url,pages?}], messageId, conversationId, rateable, crisis?, steps?, confirmation?, parts?, media?` | **Visitors already see** source titles and links (`publicCitations`, `:2072-2100`, which hides internal titles), a "what I did" `steps` line (`live-steps.ts`; kinds search, find, create, update, cancel, hand_over, with the list name), cards and chips (BT1), and the media item (MM1). Live events are filtered to `status`, `token` and `activity` (`publicEvent`, `bot-page-public.controller.ts:289-305`). The run, trace, tool names, ids and queries never reach the page (`:233`). |
| **Staff Try it / DraftTestPane** (stream `final` = `ChatbotTestResult`, `ally-be/src/chatbot/service/chatbot.service.ts:175-211`, built `toTestResult` `:1300-1340`; draft route `ally-be/src/bot-draft/controller/bot-draft.controller.ts:522-552`) | `reply, handledBy, citations` (**full raw objects incl. `source_url`, `chunk_id`, `similarity`, `record_id`**), `retrieval` (full `retrievalMeta`), `language, wouldFileUnanswered, wouldAlert, latencyMs, runtime, runId, trace, fallbackReason, turnType, previewWrite, wouldRemember, parts, confirmation, media, tapped` | **Not included: `activity`.** Only the live `step` and `activity` events carry it. |
| **DraftTestPane UI** (`ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/DraftTestPane.tsx`) | `whyOf` (`:112-119`) keeps only `citations → {document_title, section_path}`, `latencyMs` and `declined`. "Why this answer?" (`:217-237`, copy `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/copy.ts:515-518`, "Pages it used") | It discards the URL, trace, turnType, wouldAlert, media and handover. **It does not render `media`.** It renders `parts` and `confirmation` (`:857-871`). |
| **Home Try it** (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/TryIt.tsx`) | `citationsOf` sets **`url: null`** (`:121-122`). "Why this answer?" (`:149-186`) shows passages, decline and the avoided topic | Same gaps. |
| **Inbox** (`ally-be/src/chatbot/inbox/inbox.service.ts:271`, `:332-350` → `ally-web/apps/ally-admin-dashboard/src/api/inbox.ts:30-46`) | `id, role, text, citations` (**the raw jsonb, so `source_url`, chunk ids and similarity are all sent**), `handledBy, at, sentBy, rating, ratingReason, status, failedReason, attachments` | `ally-web/apps/ally-admin-dashboard/src/pages/Inbox/ChatView.tsx:284-304` shows a "Safety" badge when `handledBy==='crisis'` and source titles joined with " · ", with no links. **`retrieval_meta`, `agent_run_id` and `template_id` are not selected.** |

### A2. Status of each chip type

| Chip | Status | Where it's recorded | What to add |
|---|---|---|---|
| **Page (with link)** | **Recorded** | `citations[].source_url` + `document_title` + `section_path` on the message (`chatbot-message.entity.ts:55-57`). FX1 rewrites "What we learned" passages to the fact's own page (`fact-sources.ts`). | Nothing to record. The Inbox and Try it UIs need to use `source_url`. Today they drop it (`TryIt.tsx:122`, `ChatView.tsx:298-304`). Hide the internal titles as `publicCitations` does. |
| **Document (upload)** | **Recorded** | Same citation, with `document_id` and `page_from/to`. A document is a citation with no http URL. | Linking to the document needs a staff route (the knowledge book chunk/document view) built from `document_id` + `chunk_id`. |
| **List read** (Collections) | **Partially** | A record citation has `record_id` (`knowledge_agent.py` `Citation.record_id`), with `document_title`=list and `section_path`=record. `find_*` and list-search calls are in `tool_runs` (`tool`, `input`, `result`) for the run. `activity` (search/find with the list name) is **not stored** on the message. | Either join `tool_runs` by `agent_run_id` when reading (lost after the retention sweep), or store a compact `retrieval_meta.used` summary at reply time (recommended; see A3). |
| **List write** | **Partially** | `tool_runs` rows `create_*/update_*` with `status=ok` (`chatbot.service.ts:1286-1293` already queries this). The bot page stores `retrieval_meta.page_card.confirmation` (`bot-page-public.service.ts:1373-1395`), but **only on the web channel**. WhatsApp stores nothing extra. Try it: `previewWrite`. | The same `used` summary, written by every channel. |
| **Hand-over** | **Recorded** | `handled_by='handover'` (`ally-be/src/whatsapp/enum/whatsapp.enum.ts:60`; engine `chatbot-engine.service.ts:1538-1572`). Also a `hand_over` `tool_runs` row and `activity` kind `hand_over`. | Nothing to record; the UI reads `handledBy`. The Inbox already receives it. |
| **Safety rule hit: crisis floor** | **Partially** | `handled_by='crisis'` + `template_id` (keyword) is on the message. The crisis `{level:1\|2, path:'keyword'\|'classifier'\|'handover'}` is on the decision (`chatbot-engine.types.ts`, "crisis") and is consumed by the crisis-flag service (`ally-be/src/chatbot/safety/crisis-flag.ts`), **not stored on the message** (`retrievalMeta: {...ran}` only, `chatbot-engine.service.ts:2026`). | Add `retrieval_meta.used.rule = {kind:'crisis', level, path}`. **This is SP2's path. Coordinate, and do not edit the crisis branches; add only at channel-store time if SP2 agrees.** |
| **Safety rule hit: pack checks / GR1 rules in ally-ai's check** (`reply.clinical_advice`, avoid topics, care team, crisis-number fix) | **Not recorded** | The check pipeline (`ally-ai/app/core/agent_runtime/check/pipeline.py`, `check/safety.py:93-107`) rewrites or declines and only **logs** it (`logger.info(...)`). A send-back appears in the trace summary as `"sent back (<rejection code>)"` (`ally-ai/app/core/agent_runtime/nodes/agent_check.py:46-53`). Fixes applied in place (`check/fixes.py`, e.g. `give_crisis_numbers`, `drop_file_promises` at `pipeline.py:395-405`) leave no record. The trace is not stored by ally-be. | Add `checks: [{rule_id, action: 'sent_back'\|'removed'\|'added'\|'declined'}]` to `AgentRunResponse` (sent only when set, as with `activity`). Fill it from `Verdict` in the check, using the GR1 rule ids (`ally-be/src/bot-draft/safety-pack/pack-rules.ts`, `runs_check(ctx, "reply.clinical_advice", …)` already names them). ally-be stores it in `retrieval_meta.used.rules`. Owner GR1 plain-words rules are judged only in Try it (`ally-ai/app/core/agent_runtime/rule_judge.py`), not per live reply. |
| **Topic avoided** | **Partially (Try it only)** | Home Try it computes the "avoided topic" client-side (`TryIt.tsx:149-175`). | It comes with the `checks` field above (`enforce_avoid_topics`). |
| **Decline gate / "No source: declined"** | **Recorded (coarse)** | `handled_by='declined'`, empty citations. `retrieval_meta` has `top_similarity, hit_count, decline_similarity, searches, unsupported`. `decline_reason` is **not** on the message. It is on `wa_unanswered_questions` only when filed. | Copy `decline_reason` into `retrieval_meta` in `toDecision` (`chatbot-engine.service.ts:2134-2145`). A one-line change in ally-be. |
| **Media item (MM1)** | **Recorded** | `chatbot_messages.attachments[]` with `libraryId`, `libraryTitle` (`ally-be/src/chatbot/media/media-delivery.service.ts:171-192`). The bot page also stores `retrieval_meta.page_media {id,title}`. `handled_by='media'` for the follow-up file on WhatsApp (`whatsapp.enum.ts:35`). `send_media` `tool_runs` row. The Try it `final` has `media`. | The Inbox already receives `attachments`. DraftTestPane ignores `result.media`, so wire it. A chip needs `libraryId`, which the Inbox mapper `signed()` may strip. Check `inbox.service.ts` `signed`. |
| **Source file sent** (WA-A) | **Recorded** | `handled_by='source_file'` (`whatsapp.enum.ts:33`), `send_source_file` `tool_runs` row. | Nothing. |
| **Exact answer / owner answer** | **Not recorded (feature doesn't exist)** | There are no exact answers today (`docs/agents-v2/chunk-ox1.md` §3 is new). Nearest equivalents: keyword FAQ templates (`handled_by='template'` + `template_id`), and owner-typed facts cited as "Our information" / owner notes (`fact-sources.ts:16-20`, `byOwner`). Q4 G+13 "owner's answer wins" is not started (`docs/agents-v2/CHUNK-Q4-NOTES.md:73,138`). | When exact answers are built, record `retrieval_meta.used.exact_answer_id` (and/or `template_id`) so the chip can open the item. Byte-level owner facts already carry `byOwner`, which can become a citation flag. |
| **"Why?" data** | **Partially** | The Try it `final` has the full `retrieval`, `trace`, `turnType`, `runId` and `latencyMs`. The UIs use only titles and time. Stored messages keep `retrieval_meta` + `agent_run_id`, but **the Inbox doesn't select them** (`inbox.service.ts:271`), and trace and activity aren't stored. | Inbox: select `retrieval_meta` (or a derived `used`) for staff. Only "Why" in the Inbox needs a stored trace summary, which can be built from `retrieval_meta` + `used`. |

### A3. Recommendation: one `used` record per reply, staff-only

- **Build it at store time.** Each channel already stores `decision.retrievalMeta`. Add a `buildUsed(decision)` helper in `ally-be/src/chatbot/engine/` that writes `retrieval_meta.used`:

  ```text
  {
    pages:    [{ title, url }],
    docs:     [{ title, document_id, chunk_id, pages }],
    lists:    [{ list, op: 'read' | 'create' | 'update' | 'cancel', record_id }],
    handover: bool,
    rules:    [{ id, kind, action }],
    media:    { library_id, title },
    exact_answer_id,
    declined: { reason },
  }
  ```

- **Inputs:** `decision.citations`, `decision.agent.activity`, the new ai `checks`, `handledBy`, the crisis object, and the chosen media.
- **Why store it rather than derive it on read:** reading `tool_runs` later fails after retention, and WhatsApp doesn't keep `page_card`.
- **Serve it only from staff routes:** the Inbox mapper and `ChatbotTestResult`.
- **Visitor safety today:**
  - `publicCitations` and `PublicFinal` never include `retrieval_meta`.
  - The public message reload (`bot-page-public.service.ts:~860-880`) reads only `page_card` and `page_media` from `retrieval_meta`.
  - **Keep that whitelist; never spread `retrieval_meta` into a public payload.**
- **Already visitor-facing:** source titles and links, the "what I did" steps (list searched or booked, hand-over), cards and media. Chips that repeat these add no leak. Rule hits, decline reasons, chunk ids, similarity and trace must stay staff-only.
- **Existing leaks to note:**
  - The staff Inbox already receives raw citation jsonb (chunk ids, similarity). That is fine for staff, but trim it to what chips need.
  - Ally staff read-only access is logged (`chatbot_staff_views`).

---

## B. Crisis numbers

### B1. Where numbers live

- **The assistant's own number** is per-assistant free text in `chatbots.settings` (jsonb, `ally-be/src/chatbot/entity/chatbot.entity.ts:66`).
  - Types (`ally-be/src/whatsapp/type/whatsapp-settings.type.ts:109-122`; picked into `ally-be/src/chatbot/type/chatbot.type.ts:44-46`):
    - `helplineNumbers: string`
    - `helplineSource?: 'owner'|'template'|'setup'|null`
    - `helplineConfirmedAt?: string|null`
  - `helplineConfirm` is a write-only flag (`chatbot.type.ts:163`).
  - The default is `''` (`whatsapp-settings.type.ts:250`).
  - Validation (`ally-be/src/chatbot/service/chatbot-settings.service.ts:140-283`):
    - The value is stripped to numbers (`chatbot/engine/phone-text.ts`).
    - `helpline_no_number` refusal (`:207-224`).
    - Source and confirmation are server-set only (`ownerHelplineFields`, `ally-be/src/chatbot/engine/crisis-helplines.ts:42-62`).
    - A confirmation emits `CHATBOT_ACTIVITY {field:'helpline'}` (`:261-272`).
  - **Single read gate:** `crisisHelplines()` (`crisis-helplines.ts:17-27`) gives a number only when its source is owner or legacy, or when a template number has been confirmed.
  - `'setup'` is never written (type only).
- **How a number gets in:**
  - Template install (`ally-be/src/bot-draft/templates/template.service.ts:524-529`, source `template`, unconfirmed)
  - Owner edit or confirm in Settings → Safety (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/Safety.tsx:274-348` `HelplineConfirm`, mounted `sections/Settings.tsx:97-98`)
  - The classic tab (`ally-web/apps/ally-admin-dashboard/src/pages/WhatsAppBot/ChatbotSettingsTab.tsx:125-210`)
  - Copilot or registry writes through the same service (`ally-be/src/assistant-copilot/service/config-registry.service.ts:936-946`)
  - Migrations `1986500000100-MarkTemplateHelplinesUnconfirmed`, `1988150000000-CleanHelplineNumbers`
- **Readers:** engine crisis branches (`chatbot-engine.service.ts:211, 278, 478, 610, 698, 1171, 1405, 1830, 1875, 1945, 2004-2009, 2084`), ai runtime `support_helplines` (`agent-runtime-runner.service.ts:247-249` → `ally-ai/app/core/agent_runtime/mood.py:38-52`, `nodes/agent_check.py:158`), crisis alert (`ally-be/src/chatbot/safety/crisis-alert.service.ts:606`), assistant home `atRiskReply` (`ally-be/src/bot-draft/home/assistant-home.service.ts:266-275`), bot-page stop screen (`bot-page-public.service.ts:583-595`).
- **Safety packs and the GR1 floor:**
  - Packs are code constants: `ally-be/src/bot-draft/safety-pack/safety-packs.ts` and `pack-rules.ts`.
  - GR1 Floor = "Nobody through any screen or API. Defined in code" and explicitly lists 112, Tele-MANAS 14416, the confirmed helpline, and 1098 (`docs/agents-v2/CHUNK-GR1-NOTES.md:56-62`; `GR1-STEP0.md` rows A7-A12, MH11).
  - Floor rules: `pack-rules.ts:150-160` (`base.crisis-contacts`), `:244`, `:259`, `:300-308` (`base.no-own-national-numbers`), `:487-500` (the decline must contain `14416`), `:592-600` (`mental_health.helpline`).
  - `safety_pack_releases` carry no numbers, and `releases/release-rules.ts:13, 52-54, 145` refuse floor edits.

### B2. 112 and 14416: hard-coded, with no source or date

None of the assistant-path occurrences has a source URL or a last-checked date. The only dated record is the separate text-helpline product: `ally-be/src/helpline/constants/helpline-settings.defaults.ts:6-10` ("verified on 2026-10-05") and `ally-be/docs/text-helpline.md:37`.

**ally-be literals** (production code):
- `chatbot/engine/blocked-notice.ts:64-68, 120-139` (`INDIA_CRISIS_LINES`, en/hi/hi-latn)
- `chatbot/engine/crisis-helplines.ts:66` (`INDIA_STOP_NUMBERS`)
- `bot-draft/safety-pack/safety-packs.ts:555-608, 651-728`
- `chatbot/engine/caring-decline.ts:58-61`
- `chatbot/engine/safeguarding.ts:61-64` (1098)
- `chatbot/safety/crisis-copy.ts:85-97`
- `chatbot/care-team/care-team.ts:90-92`
- `chatbot/bot-page/bot-page-public.service.ts:219-223, 624`
- `chatbot/engine/chatbot-engine.service.ts:274` (regex)
- `chatbot/engine/phone-text.ts:12, 53`
- `pack-rules.ts:154, 244, 259, 304, 487, 500, 594, 674-680, 1119`
- `bot-draft/service/change-intent.ts:57`
- `chatbot/members/members.copy.ts:56`
- `chatbot/templates/templates.ts:3763, 3778`
- `guide/safety/fixed-responses.ts:17-40` (Ally Guide placeholders; the approved copy is in the `guide_crisis_responses` table)

**ally-ai** (all in `agent_runtime`, **none in `knowledge_agent/`**):
- `core/agent_runtime/mood.py:16, 21`
- `check/fixes.py:700-712, 735, 773`
- `instructions.py:187-188`
- `prompts/contracts.py:938`
- `prompts/checkup/judge.txt:32`

**ally-web:**
- `botPage/screens/Access.tsx:24`
- `botPage/copy/en.ts:171`, `hi.ts:120`
- `components/ally-guide/crisisPreview.ts:17-69`
- helpline dashboard `constants/helpline.ts:131-132`, `guided-course/...CrisisCard.tsx:22-52`

**Tests:** `14416` appears in about 41 ally-be, 5 ally-ai and 19 ally-web test or fixture files, including `ally-be/src/bot-draft/safety-pack/test/pack-rules.golden.json`.

### B3. Registry or copies? Who can edit?

- **There is no central registry.**
  - National numbers are duplicated literals in roughly 20 production files across 3 repos and 3 languages. They are added at send time when `isIndiaAssistant(settings)` is true (time zone; `ally-be/src/chatbot/agent-tools/list-tools.ts:948-952`), so they are not stored per assistant.
  - The assistant's own number is a per-assistant copy.
- **Who can edit the assistant's own number:** any **editor** through `PUT v1/chatbots/:id/settings` (`ally-be/src/chatbot/controller/chatbot.controller.ts:199-227`, `ChatbotRole(EDITOR)` + `WHATSAPP_BOT` toggle). Roles are viewer, editor and owner (`ally-be/src/chatbot/enum/chatbot.enum.ts:46-52`).
- **National numbers:** code change only (the GR1 floor).
- **How an Ally admin is identified:**
  - `@StaffOnly()` = permission `system:access` (`ally-be/src/auth/guards/staff-only.guard.ts:38-55`). Non-staff get a 404.
  - Pack curation needs `MANAGE_SAFETY_PACKS` (`ally-be/src/authorization/constants/permissions.constants.ts:371`; `Curator()` in `ally-be/src/bot-draft/safety-pack/releases/safety-pack-release.controller.ts:175-180`).
  - Web: `ally-web/apps/ally-admin-dashboard/src/pages/AssistantsAdmin/sections.tsx:90-95, 138-141`.
  - Role `PLATFORM_ADMIN` (`ally-be/src/common/constants/user.constants.ts:19, 117-121`).
- **Audit mechanisms available:**
  - `audit_logs` + `AuditLogService.log` (`ally-be/src/audit/service/audit-log.service.ts:24`; register events in `ally-be/src/audit/constants/audit-event.constants.ts`)
  - Per-assistant History through `CHATBOT_ACTIVITY` (`ally-be/src/bot-draft/home/assistant-home.service.ts:305-315`)
  - The `safety_pack_releases` draft → release pattern (`ally-be/src/database/migrations/1987500000000-CreateSafetyPackReleases.ts:50-88`)

### B4. What OX1 §6 would take

**Data model.** Add a registry table `helpline_numbers`:
- Columns: `key` (`in.emergency`, `in.tele_manas`, `in.childline`, `in.ambulance`), `label, number, alt_numbers[], country, kind, source_url, source_note, last_checked_at, last_checked_by, status, pending_number, pending_by, pending_at, version`.
- Add a `helpline_number_changes` table, or use `audit_logs` with new events.
- Seed it from today's literals (112, 14416 / 1-800-891-4416, 1098, 108).
- For the assistant's own number, `helplineConfirmedAt` already serves as "last checked". Optionally add `helplineSourceUrl`.

**(1) Show source + last checked under Setup → Safety. Read-only; low risk.**
- Extend `AssistantHomeService.get` (`ally-be/src/bot-draft/home/assistant-home.service.ts:140-172`) with `safety.helplines: [{label, number, source, lastCheckedAt, own}]`.
  - National rows only when `isIndiaAssistant`.
  - The own row from `helplineSource/ConfirmedAt`.
- Render it in `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/Safety.tsx`, near the at-risk reply (`:249-262`) or in `HelplineConfirm` (`:274`).

**(2) Flag >90 days to Ally admins only.**
- Add the flag only on a staff route, e.g. `v1/staff/helpline-numbers` with `StaffOnly` + `MANAGE_SAFETY_PACKS`, as a view beside "packs" in `ally-web/apps/ally-admin-dashboard/src/pages/AssistantsAdmin/sections.tsx:90-95`.
- Alternatively, add `stale` to the home payload only when the caller has `system:access`. Owners must never receive it.
- Include assistants whose own `helplineConfirmedAt` is older than 90 days. The jsonb query pattern already exists in `ally-be/src/knowledge-base/privacy/knowledge-review.service.ts:233-245`.
- Add a "Mark checked" action, which writes an audit entry.

**(3) Mark a number changed and propagate after confirmation, with audit.**
- Flow: propose (`pending_number`) → confirm (a second action or a second admin) → in one transaction, bump `version`, write `helpline_number_changes` and `audit_logs`.
- Real propagation of national numbers needs every reader to read from the registry instead of a literal: the about 20 files in B2, plus ally-ai `mood.py` and `check/fixes.py` (numbers sent on the run request, `ally-be/src/ai/dto/knowledge.dto.ts:228`). Detection regexes must accept both old and new numbers during the transition.
- Own numbers that contain an old registry number: a jsonb `UPDATE` (the `CleanHelplineNumbers` pattern), plus one `CHATBOT_ACTIVITY{field:'helpline'}` per assistant and one `audit_logs` row.

**Conflict with GR1.** The floor says these numbers change only through code (`CHUNK-GR1-NOTES.md:60`; `release-rules.ts`). This needs a Stop decision. **Lowest-risk option:**
- The registry holds metadata (source, date, checks) and the propose → confirm → audit flow.
- The code literals stay as the floor.
- A CI test asserts that the registry's confirmed numbers equal the code literals, so a confirmed change fails CI until the literal change ships through review.
- Own assistant numbers can be propagated by data.

### B5. Overlap risk with SP2

- **No SP2 brief exists in this worktree.** It is referenced only in `docs/agents-v2/chunk-ox1.md:4-5` and `PROMPT-OX1.md:11`. `../ally-platform-sp2` was not inspected.
- **(1) and (2) are read-only and do not touch the crisis path.**
- **(3) collides with SP2** wherever literals are swapped:
  - the crisis and stop reply builders (`blocked-notice.ts`, `crisis-helplines.ts`, `safety-packs.ts` `crisisReply`/`emergencyReply`, `crisis-copy.ts`, `caring-decline.ts`, `safeguarding.ts`)
  - the engine crisis branches (`chatbot-engine.service.ts:229-290`, `478`, `610`, `698`, `1170`, `1405`, `1496`, `1830`, `1945`, `1993-2009`)
  - the alerts (`crisis-alert.service.ts:606`, `late-crisis.service.ts`)
  - ai `check/fixes.py:700-790` and `mood.py`
  - the GR1 floor rules and `pack-rules.golden.json`
- **Data overlap:** a bulk rewrite of `settings.helplineNumbers` changes what SP2's alerts send, because they read through `crisisHelplines`.
- `ally-ai/app/core/knowledge_agent/` has no numbers. Its crisis code is classification only, so §6 never needs to touch it.
- The A2 "crisis rule hit" chip also touches SP2's decision data. Add it at the channel-store step only, and coordinate.

---

## C. The workspace frontend today

### C1. Mount points and component tree

**Fine-tune.** Route `/assistants/:botId?section=build&part=tune`:
- `RouteLayout.tsx:1321` → `AssistantHome` → `BuildSection` (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections/Build.tsx:19-59`).
- The `part="tune"` branch (`:36-43`) renders `<ChatbotBuild part="screen">` (`ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/create/ChatbotBuild.tsx:17-75`, working copy through `useGetChatbotWorkingCopyQuery`) → `<BuildScreen surface="build">`.
- Editors only. Parts are `["personality","tune","checkup"]` for editors and `["personality","checkup"]` for viewers (`Build.tsx:22-24`).

**Create.** `/assistants/new/:draftId` renders the UX3 `OnboardingFlow` **unless `?classic`** (`ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/NewAssistantSession.tsx:12-14`). Nothing links to `?classic`. With it: `OnboardingSession` → `<CreateGate><BuildScreen surface="create"/></CreateGate>` (`OnboardingSession.tsx:49-62`). Route gate: `FeatureToggleKey.WHATSAPP_BOT` + `EDIT_WHATSAPP_BOT` (`RouteLayout.tsx:1296-1319`).

**`BuildScreen`** (`ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/create/BuildScreen.tsx`, 739 lines) takes these branches in order:
1. Loading orb (`:589-598`)
2. `BookStart`/`StartPanel` templates (`:600-629`)
3. `InterviewScreen` (`:631-662`)
4. **`AssistantWorkspace`**, when the copilot is on (`:664-723`). Props:
   - `testPane` = `DraftTestPane` (`:570-585`)
   - `knowledge` = `SourcesSection`
   - `goLive` = `GoLiveSection` (`:698-714`)
   - `todoCount`, `askTest` = `bridge.ask`, `initialRequest` (`:273-286`)
5. Otherwise the old `SplitBuild` with a Copilot/Form toggle (`AssistantCopilotPanel` or `DirectForm`) plus `DraftTestPane` (`:433-568, 725-738`)

**`AssistantWorkspace`** (`ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/AssistantWorkspace.tsx:243-615`):
- **Header** (`:487-536`):
  - Form/Copilot/Test toggles, wide only (`:488-505`)
  - `BookWorking` or `WorkingIndicator` (`:506-510`)
  - "Resume interview" (`:511-515`)
  - "Waiting to go live (n)", live only (`:517-526`)
  - "History" (`:527-534`)
- **Emergency banner** (`:538-549`)
- **`WorkspacePanes`** (`:552-572`; tab order copilot, test, form):
  - `form` → `RegistryForm` with the knowledge slot (`KnowledgeBook` when the book is on, else `SourcesSection`, `:362-370`) and the goLive slot
  - `copilot` → `AssistantCopilotPanel context={{screen:"workspace"}}` (`:440-449`)
  - `test` → preview note + `testPane` (`:456-473`)
  - `strip` → `FormStrip`, only while the form is closed (`:560-571`)
- **Drawer** → `ChangeCentre` (History / Waiting) (`:573-597`)
- **`ChangeToast`** (`:600-612`)

**Elsewhere:**
- `HomeCopilotPanel` (60 lines) is a Copilot/History segmented panel around `AssistantCopilotPanel` + `ChangeCentre`, used in the home's right rail (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/AssistantHome.tsx:325-345`). On Build it is not docked (`:216`), but it **still opens as a Sheet from the header button** (`:491-494, 668-677`).
- `KnowledgeBook` (`ally-web/apps/ally-admin-dashboard/src/components/knowledge-book/KnowledgeBook.tsx`) is mounted in the workspace form (`AssistantWorkspace.tsx:363`) **and** in home → Knowledge (`sections/Knows.tsx:333`).
- `DraftTestPane` (`ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/DraftTestPane.tsx`, 1062 lines):
  - Header: "New chat" (`:636`), version segmented (`:643-656`), "How it looks" channel (`:660`), "Try as" (`:682`), `LikelyQuestions` (`:753`).
  - Per reply: "Why this answer?", Fix this, Add a fact, Save as test.

### C2. State management

**Local state** (`AssistantWorkspace.tsx:283-291`):
- open panes, in localStorage `ally.workspace.open.<userId>`; default `["copilot","test"]` (`:41, 45-71`)
- `tab`, `focus`, `drawer`, `toasted`, `noteDismissed`, `copilotRequest`
- pane widths in localStorage `ally.workspace.widths.<userId>` (`WorkspacePanes.tsx:20-41`)
- JS viewport fill (`:94-125`)

**Other state:**
- The copilot thread is a Redux slice (`ally-web/apps/ally-admin-dashboard/src/reducer/assistantCopilotReducer.ts`) plus SSE (`useAssistantCopilotStream`).
- `BuildScreen` uses the `useWorkingCopy` field queue (`create/useWorkingCopy.ts:199`) and `useDraftEvents` SSE.
- No React context.

**RTK Query endpoints:**

| Slice file | Endpoints |
|---|---|
| `ally-web/apps/ally-admin-dashboard/src/api/assistantWorkspace.ts` | `getAssistantCopilotStatus` (:23), `getAssistantConfig` (:27), `saveAssistantConfigField` (:35), `setAssistantCostLock` (:47), `getAssistantWaitingChanges` (:59), `applyAssistantWaitingChanges` (:69), `discardAssistantWaitingChange` (:81), `restoreAssistantChange` (:92). Tags at `:11-15`. |
| `ally-web/apps/ally-admin-dashboard/src/api/assistantCopilot.ts` | `getAssistantCopilotThread` (:18), `answerAssistantCopilotConfirmation` (:28), `getAssistantCopilotCatchUp` (:52), `getAssistantChangeHistory` (:66), `undoAssistantChange` (:76), `undoAssistantKnowledgeOperation` (:94) |
| `ally-web/apps/ally-admin-dashboard/src/api/assistantInterview.ts` | `getAssistantInterview` (:22), `startAssistantInterview` |
| `ally-web/apps/ally-admin-dashboard/src/api/botDrafts.ts` | `getGoLiveChecklist` (:657), `getBotDraft`, `patchBotDraft`, `setBuildMode`, `applyDraftTemplate`, `testBotDraft`, `getChatbotWorkingCopy` |
| `ally-web/apps/ally-admin-dashboard/src/api/knowledgeBook.ts` | `getBookSources`, `getBookChapters`, `getBookRegroup`, … (:321+) |

**Polling:**

| What | Interval | Where |
|---|---|---|
| Change feed | 20 s | `useChangeFeed.ts:7` |
| Book | 15 s idle / 3 s busy | `AssistantWorkspace.tsx:171-187` |
| Documents | 15 s | `FormStrip.tsx:106` |
| Documents while reading | 8 s | `BuildScreen.tsx:183-186` |
| Home checklist | 6 s | `AssistantHome.tsx:107-123` |
| Home inbox counts | 30 s | `AssistantHome.tsx:107-123` |

**Saving:**
- Registry fields save on blur, Enter or toggle with `PATCH config/:field {value, version, confirmed}` (`RegistryForm.tsx:80-95`; `RegistryField.tsx:113-200`).
- Error codes `stale_field`, `confirm_required`, `cost_locked` and `author_only` (`RegistryForm.tsx:31-44`).
- **GoLive and Sources save a different way:** the working-copy queue (`BuildScreen.tsx:710`).
- Live assistants stage changes. "Apply all" is in the drawer (`ChangeCentre.tsx:163-264`). The old `PendingBar` "Publish changes" is not rendered in the workspace.

### C3. The registry form

- **Groups** are static: `personality, answering, knowledge, safety, channels, settings` (`ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/RegistryForm.tsx:16-23`; titles at `copy.ts:91-101`). "Before you go live" is appended when not live (`:120, 170-181`). A jump nav sits at `:124-130`.
- **Fields** come from the backend registry `ally-be/src/assistant-copilot/config/config-fields.ts:125-324`, 50 in all:

| Group | Count | Fields |
|---|---|---|
| Personality | 9 | Name · Name it uses in chat · Greeting · Tone · Suggested questions · What it is for · What it is for, in your words · Who it serves · Voice of its fixed messages |
| Answering | 8 | Instructions · Languages · What it says when it cannot answer · Topics · Main language · How it answers · How much knowledge it reads per answer (JSON, cost) · When it has no answer |
| Knowledge | 2 + slot | Notes it knows · Where its knowledge comes from (read-only) |
| Safety | 12 | Your own rules · Safety rules (read-only) · Start notice · Reply to someone who may be at risk · How people reach a person · Topics to avoid · Who it serves (age) · How long chats are kept · Who is alerted about risk · After a risk alert · Minutes before "no one is available" · Safety setting (author only) |
| Channels | 15 | Questions before the chat · Branding · Chat page look (read-only) · Look and feel · Message after it is removed · Who can chat on WhatsApp · Chat page limits (cost) · Chat page on or off (read-only) · Who can open the chat page · Handing over to a person · Website chat bubble · Message when busy · Message to unknown numbers · Message for unsupported media · Who can chat |
| Settings | 4 | Time zone · Memory between chats · AI model (JSON, cost) · What it may do (read-only). Authors also get the cost-lock switch (`RegistryForm.tsx:142-152`). |

- Field types are inferred in `fieldValue.ts:22-33`: `choice` (hint contains `" | "`), `toggle`, `lines`, `json` (raw, "Advanced value"), `long` (hard-coded set, `:7-20`), `text`.
- **Hints are otherwise never shown.**
- **There is no crisis-number field with a source or date.** "Reply to someone who may be at risk" is the only related one.

### C4. Responsive behaviour and tokens

- Panes sit side by side from `WORKSPACE_MIN_WIDTH = 1280` (`WorkspacePanes.tsx:6`, viewport `matchMedia` `:43-61`). Below that they become tabs (`:193-212`), the strip is hidden (`:213`), and the Form tab is last.
- Other breakpoints:
  - `CreateGate` 1280 floor, dropped when the copilot is on (`ally-web/apps/ally-admin-dashboard/src/pages/BuilderHome/CreateGate.tsx:16-21`)
  - home `WIDE` 1600 / `PHONE` 959 (`AssistantHome.tsx:71-72`)
  - knowledge book phone 767, read-only (`knowledge-book/hooks.ts:50`)
- Layout:
  - Panes `min-width: 320px` (`workspace.css:129-131`), 20% minimum share
  - Keyboard-resizable dividers
  - Strip 220px (`:157-163`)
  - Drawer `min(440px,100%)` (`:322-335`)
- Tokens: root `ally-v2 ally-gb`, the Good Bots palette (`ally-web/apps/ally-admin-dashboard/src/components/v2/core/tokens.css:75-108`: ivory `#faf9f5`, clay `#a5522f`, Newsreader).
  - The `workspace.css:1-5` header comment is stale ("Carbon … IBM Plex Serif").
  - `--ally-layer` (`workspace.css:419`) is **undefined** in `tokens.css`.
  - `AssistantCopilotPanel` uses Tailwind and Carbon, not v2 tokens (`AssistantCopilotPanel.tsx:5, 72, 79`).
  - `KnowledgeBook` uses the old `@components/button`.

### C5. Routing

- `sectionFromUrl` (`ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/sections.ts:86-118`; `PARTS.build` `:17-19`). Part labels: "How it answers" / "Fine-tune" / "Test it" (`copy/structure.ts:24-27`).
- Ways into Fine-tune:
  - the part tab
  - "Open Fine-tune" (`sections/YourAnswers.tsx:296`)
  - the checklist `name`/`turn_on` targets → `{build, tune, block:"before-you-turn-on"}` (`ui/ChecklistRail.tsx:30, 39`)
  - Overview (`sections/Overview.tsx:59, 152`)
  - the legacy `?tab=test` → `{build, tune, tryIt:true}` (`sections.ts:68`), which also opens the home Try it sheet over the workspace
- Create: `/assistants/new` and `/assistants/new/:draftId` → `OnboardingFlow` (`RouteLayout.tsx:1296-1308`; `ROUTES.CHATBOT_NEW_SESSION`, `ally-web/apps/ally-admin-dashboard/src/constants/common.ts:1774`).
- Back: home breadcrumb → `/assistants` (`AssistantHome.tsx:436-446`). The Create breadcrumb "Back" goes to `ROUTES.WHATSAPP_BOT` (`create/BuildBreadcrumb.tsx:70-71`). The workspace itself has no exit.

### C6. Flags

- **`ASSISTANT_COPILOT_ENABLED`** is a backend env flag, default `false` (`ally-be/src/config/config.service.ts:1175-1183`). It reaches the frontend as `thread.enabled` and `/copilot/status`, and decides:
  - workspace vs old screen (`BuildScreen.tsx:144, 664`)
  - `HomeCopilotPanel` vs `ChangePanel` (`AssistantHome.tsx:117-118, 325`)
  - the copilot fallback (`AssistantCopilotPanel.tsx:207`)
  - the `CreateGate` floor
- It is **not a `FeatureToggleKey`.**
- Per chatbot, `chatbot.knowledgeBook` swaps the book in (`knowledge-book/hooks.ts:27-33`).
- `interview.enabled` (`BuildScreen.tsx:148`).
- Route gate: `WHATSAPP_BOT` + `EDIT_WHATSAPP_BOT`.
- Per-field `role/readOnly`, `isAuthor`, `costLocked`.

### C7. Sizes (wc -l)

**`assistant-workspace/`**

| File | Lines |
|---|---|
| `AssistantWorkspace.tsx` | 615 |
| `workspace.css` | 421 |
| `ChangeCentre.tsx` | 306 |
| `RegistryField.tsx` | 294 |
| `copy.ts` | 264 |
| `WorkspacePanes.tsx` | 255 |
| `RegistryForm.tsx` | 184 |
| `FormStrip.tsx` | 123 |
| `fieldValue.ts` | 89 |
| `HomeCopilotPanel.tsx` | 60 |
| `useChangeFeed.ts` | 38 |
| `index.ts` | 5 |

**Callers and neighbours**

| File | Lines |
|---|---|
| `DraftTestPane.tsx` | 1062 |
| `create/build.css` | 745 |
| `BuildScreen.tsx` | 739 |
| `AssistantHome.tsx` | 706 |
| `AssistantCopilotPanel.tsx` | 533 |
| `GoLive.tsx` | 436 |
| `tokens.css` | 283 |
| `SplitBuild.tsx` | 222 |
| `DirectForm.tsx` | 199 |
| `ChatbotBuild.tsx` | 75 |
| `Build.tsx` | 59 |
| `knowledge-book/` (21 files) | about 3,570 |
| backend `config-fields.ts` | 423 |

### C8. Tests to update

**Vitest:**
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/__tests__/`: `AssistantWorkspace.test.tsx` (13), `WorkspacePanes.test.tsx` (5), `RegistryField.test.tsx` (9), `ChangeCentre.test.tsx` (7). **There is no `RegistryForm` test.**
- `ally-web/apps/ally-admin-dashboard/src/components/assistant-copilot/__tests__/`: `AssistantCopilotPanel.test.tsx`, `AssistantCopilotRequest.test.tsx`, `assistantCopilotReducer.test.ts`.
- `ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/__tests__/`:
  - `BuildScreen.test.tsx` (34; **the workspace is stubbed** at `:124-125`)
  - `ChatbotBuild.test.tsx`, `DraftTestPane.test.tsx` (21)
  - `FixThis`, `TryAs`, `ChannelToggle`, `CrawlProgress`, `RunLikely`
- `ally-web/apps/ally-admin-dashboard/src/pages/AssistantHome/__tests__/`: `buildParts.test.tsx`, `AssistantHome.test.tsx`, `readOnly.test.tsx`, `knowsBook.test.tsx`, `HowItWorks.test.tsx`.
- `ally-web/apps/ally-admin-dashboard/src/pages/Inbox/__tests__/`: for Used chips.
- `ally-web/apps/ally-admin-dashboard/src/components/knowledge-book/__tests__/`: about 9 specs plus `apiMock.tsx` and `fixtures.ts`.

**Playwright** (`ally-web/apps/ally-admin-dashboard/playwright.config.ts`, `e2e/*.e2e.ts`, desktop 1440×900 + phone 390):
- `e2e/createBuild.e2e.ts` (`?classic` split view, `:179-232`)
- `e2e/assistantHome.e2e.ts`:
  - section baselines incl. build and build-checkup (`:11-50`)
  - change your good bot (`:68-78`)
  - Try it (`:82-88`)
  - build-tune (`:94-110, 159-182`)
  - Open Fine-tune (`:114-130`)
- `e2e/assistantHome.fixture.ts` (1000 lines), `e2e/onboarding.e2e.ts`
- Screenshots: `e2e/__screenshots__/{desktop,phone}/home-build.png`, `home-build-checkup.png`, `home-change.png`, `home-try-it.png`

**No e2e mocks `/v1/chatbots/:id/copilot`, so the workspace is never rendered in Playwright.** New fixtures are needed for copilot, config, change-history and interview.

### C9. Heuristic audit

**Duplicate surfaces**
- **Two copilots on Fine-tune:** the workspace Copilot pane, plus the header "Change your good bot" (`ally-web/apps/ally-admin-dashboard/src/pages/Onboarding/copy.ts:266`; `AssistantHome.tsx:491-494`), which opens the same thread in a Sheet.
- **Two test chats:** the workspace Test pane, plus the header "Try it" → `TryIt` "Try your good bot" (`AssistantHome/copy/index.ts:27, 329`).
- **Confusing test names:**
  - The pane tab "Test" (`assistant-workspace/copy.ts:19`) vs the pane heading "Try it" (`Onboarding/copy.ts:492`).
  - The home part "Test it" is the Check-up (`structure.ts:27`).
  - The copilot's "Try it" ("Sends this question to the test pane. Uses a little credit.").
  - The knowledge book tester's "Try it" (`knowledge-book/copy.ts:284`).
- The old "Tell Ally in your words" / "Fill in a form" (`create/copy.ts:55-61`) is still the fallback.
- **Two "Why this answer?" implementations** with different labels: "Pages it used" (`Onboarding/copy.ts:516`) vs "Where it looked" (`AssistantHome/copy/how.ts:85`). Neither shows links, rules or media. This is what the Used chips should replace.

**Labels**
- **Near-duplicate field labels** (`config-fields.ts`):
  - "Name" / "Name it uses in chat"
  - "What it is for" / "What it is for, in your words"
  - "Who it serves" / "Who it serves (age)"
  - "Languages" / "Main language"
  - "Topics" / "Topics to avoid"
  - "What it says when it cannot answer" / "When it has no answer"
  - "Who can chat" / "Who can chat on WhatsApp" / "Who can open the chat page"
  - "Branding" / "Look and feel" / "Chat page look"
- **"How it answers"** is both the home part (`structure.ts:25`) and the `answerMode` field (`config-fields.ts:230`).
- **Going live has four names:**
  - "Before you go live" (`assistant-workspace/copy.ts:100`)
  - "Before you turn it on" / "Turn it on" (`create/copy.ts:250-251`)
  - "Waiting to go live" + "Apply all" (`copy.ts:224-225`)
  - "Publish changes" on the old screen (`create/copy.ts:149`)
- **Jargon:**
  - "Good bot workspace" (`copy.ts:14`), "Panes to show" (`:21`), "Form summary" (`:33`)
  - "Advanced value … several parts. Edit it carefully" (`:147-150`), which is raw JSON for the AI model, retrieval `{topK, maxPassages, minSimilarity, declineSimilarity}`, branding and handover
  - "Check the brackets and quotes" (`:133-134`)
  - "Asks first" (`:116-118`)
  - "Only Authors change cost settings" (`:142`): "Author" is not a role name used elsewhere
  - The internal note "The list may change after the design sessions." (`:40-41`)
  - Language codes typed one per line (`config-fields.ts:144`)
  - Test pane: "Your version" / "What customers see", "How it looks", "Try as", "older settings" (`Onboarding/copy.ts:516-634`)

**Dead ends**
- Checklist → "Turn it on" targets `data-block="before-you-turn-on"` (`GoLive.tsx:278`). That block sits inside the Form pane, which is **closed by default** (`AssistantWorkspace.tsx:41`). The home block finder (`AssistantHome.tsx:177-198`) doesn't open it, so the scroll and highlight are invisible.
- The emergency banner "The copilot is unavailable, so you're working in the form…" (`assistant-interview/copy.ts:67-68`) doesn't open the form.
- Toast Undo failure is swallowed (`AssistantWorkspace.tsx:604-609`). `WS.toast.undoFailed` and `undone` are unused (`copy.ts:176`).
- The last pane's toggle is disabled with no reason, and the tooltip still says "Hide Form" (`:496-497`). `WS.panes.lastPane` (`copy.ts:29`) is unused.
- Read-only reasons name screens that don't exist under those names and have no link: "Settings → Safety rules", "Share → Chat page → Look", "with Go live", "Only Ally can change…" (`config-fields.ts:156-158, 177-178, 199-201, 260, 320-322`; rendered as plain text, `RegistryField.tsx:248`).
- Every go-live step button in the strip opens the same section (`FormStrip.tsx:63-67`).
- The held-change notice always says "Someone changed this while you were typing:" even when the copilot made the change (`RegistryField.tsx:254-255`; "The copilot" copy unused, `copy.ts:160`).
- An archived assistant may show a read-only form beside a live copilot composer: `AssistantCopilotPanel` gets no `canEdit`. This is likely, not confirmed.
- The copilot read-only text "You are reading this thread for a support case…" is shown for any read-only thread.

**Extra clicks and hidden status**
- The 50-field form starts closed.
- Below 1280 the essentials, to-do and go-live summary disappear until the Form tab (last) is opened.
- History and Waiting are drawers over the panes, with a second segmented control inside (`ChangeCentre.tsx:288-298`).
- Every form save shows "Saved" **and** a 10-second toast.
- Live changes wait behind the header button "Waiting to go live (n)", with no persistent Publish bar.

**Visual**
- The copilot pane uses Carbon and Tailwind inside the ivory Good Bots theme.
- `--ally-layer` is undefined.
- The test pane uses the visitor `.brand-surface` theme.
