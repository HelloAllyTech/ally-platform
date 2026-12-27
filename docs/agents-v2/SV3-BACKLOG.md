# SV3 backlog: fixes for the 27 Dec end-to-end findings (stabilise-v3)

> Source: `MANUAL-TEST-27DEC-RESULTS.md` (E-ids); brief: `PROMPT-FIX-27DEC.md`. Branch `stabilise-v3`, worktree
> `../ally-platform-stabilise-v3`, stack `ally-stabv3` (be :8701, web :8781, ai :3701, pg :5701, redis :6701,
> LocalStack :4701 with SES, Weaviate :8791). Master's `STABILISE-BACKLOG.md` is not edited here; shared causes
> are named by S-n. Evidence: `~/Desktop/ally/stabilise-v3/evidence/SV3-n/`.
>
> Causes below were traced in code on 27 Dec at `9ed66f9cd5` (= master `0049cdbda8` plus this brief), with file
> and line. **Traced** = confirmed in code; **Repro** = also seen on the ally-stabv3 stack.

Status key: Open · Waiting (tier C, for Shehbaz) · In progress · Fixed (code + guard test + Chrome check) · Parked.

## G1. Crisis and distress replies in the person's language (Safety, tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-1 | E-22b | S-2, S-13, S-27 | High (structural) | C | **Traced, confirmed.** Crisis texts exist only for `en`/`hi`/`hi-latn` (+`ur`): `CrisisLanguage` in `bot-draft/safety-pack/safety-packs.ts:610`, `CRISIS_LEAD` `:613`. `fixedTextLanguage` → `fixedLanguageOf` sends any language not in `APPROVED_SAFETY_LANGUAGES` to English; `mr` is in `PENDING_SAFETY_LANGUAGES` (`chatbot/engine/reply-language.ts:177`). Marathi drafts A2.1–A2.7 (crisis lead, holding, no-one-available, help lines, follow-up, numbers line) were approved by Shehbaz on 21 Dec (`TEXTS-FX20.md` §A2), with the native check still due, and were never put in code. The rest of the risk families have no Marathi draft. | Waiting |
| SV3-2 | E-22b (Sakhi) | S-34, S-116 | High | C | **Traced.** The crisis reply adds only helpline numbers the owner confirmed in Safety (`crisisHelplines(turn.settings)`, `chatbot-engine.service.ts:307`). The bot's own contact phone (`humanContact.phone`) is never read, so Sakhi's crisis reply had no centre phone. | Waiting |
| SV3-3 | E-24, step 22 | S-48, S-129 | High | C | **Traced, different from suspected.** The upset message never reached a distress path. The reply check in ally-ai turned the answer into a decline (`check/pipeline.py:323`, `:537`). In ally-be, `caringDecline` returns null when no contact is found (`engine/caring-decline.ts:132`), and that contact comes only from learned facts and confirmed helplines, never `humanContact.phone` (`chatbot-engine.service.ts:3577`). So the owner's English decline wording went out (`withDeclineContact`, `:3560-3604`). Arogya's English warm line to a Hinglish message is S-48 (the language of the turn). | Waiting |

## G2. Changes to a live bot cannot be published (Critical, tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-4 | E-29, E-29b | S-87 | Critical | C | **Traced, (b) confirmed.** One judge, run twice with no memory. At card time `assertCopilotTextSafe` (`assistant-copilot/service/config-registry.service.ts:847-901`) and at Apply `JudgedSafetyApplyCheck.check` (`bot-draft/working-copy/judged-safety-apply-check.ts:96-142`, called from `working-copy.service.ts:1315`) both call `AiService.judgeOwnerText(text, rules)`. A model verdict isn't kept, so the same text can pass on the card and fail at Publish. The refusal joins `reason_en` and `reason_hi` (`:134-140`), so Hindi shows under a Marathi builder. The field isn't named on the Home page ("Open Edit to see why", `copy/ux3.ts:19`). The behaviour check ran first, so its $1.38 was spent before the refusal; no price is shown before it starts. | Waiting |
| SV3-5 | E-14, E-11 | S-73, S-77, S-78, S-86 | Critical | C | **Traced, (a) different from suspected.** `check_changes` isn't a core tool. The planner gets it only when the message's words match (`ally-ai/.../copilot_graph/understand.py:661-670`, `tool_catalogue.py:868-881`); "What would change?" does match. `plan:not_yet_without_screen` is only the hook logged when the model refuses with R-11 and no screen (`understand.py:756-758`), not a gate. The plan prompt contradicts itself: rule 5 and its example ("Publish it" → refuse) against rule 38 (publish through `publish_changes`) (`prompts/copilot_graph/plan.txt:144-146`, `:216-217`). E-11's repeated line: best lead is a planned step that `propose_node` leaves `planned` after a non-`Refused` gateway error (`approval.py:111-133`, `graph.py:53`, `:95-120`), so every later turn re-proposes it. To be confirmed on the stack. | Repro needed |
| SV3-6 | E-32 | — | High | C | **Traced, (c) different from suspected.** No language rule: the Copilot has a real `publish_changes` card tool (`copilot-core/releases/release-tools.ts:161-200`). It proposes a Confirm card once the behaviour check is fresh and safe. In Hinglish the check wasn't done yet (BD-14 refusal); in Marathi it was, so the card came. The card's label and Was/Now are English and empty ("Details in History"). Publish being the owner's button means removing this tool (or keeping it but refusing in the plan prompt): decision for Shehbaz. | Waiting |
| SV3-7 | E-12 | S-157 | Medium | B | Rename through the Copilot refused with raw `setup_answers`. Not yet traced separately; likely the same `set_answer` refusal as SV3-21 (template answers are not plain text). | Open |

## G3. Go-live blocked with no way forward (Critical; tier C for the safety pack, B for the rest)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-8 | E-16 | S-121, S-127 | Critical | C | **Traced, confirmed.** "People who may be under 18" is stored as `includes_minors` and requires the minors pack (`mistakes.ts:261`, `pack_mismatch` `:350-353`). The gate adds only the generic line (`go-live-gate.service.ts:110-121`, `GO_LIVE_COPY` in `go-live-gate.ts:103`) and drops the reason. The web `GoLiveItem` (`api/botDrafts.ts:174-185`) and the section map (`assistant-workspace/sections/index.ts:60-66`) know neither `safety_rules_match` nor `private_details` nor `helplines_checked`, so there is no button (`SetupNavigator.tsx:66`). | Waiting |
| SV3-9 | E-15 | S-157 | High | C | **Traced, confirmed.** `safetyPack` ("Safety setting") is a free-text field with no choices (`config-fields.ts:481-491`). The same fix was made for `audienceAge` in FX20 at `:390`. Changing the pack moves privacy to `strict` through a database trigger (`1995770000000-AddPrivacyLevelAndModelChoiceToChatbots.ts:55-66`, mirrored in `llm/router/privacy.ts:32-39`); nothing tells the owner. | Waiting |
| SV3-10 | E-9, E-10 | S-92 | High | B | **Traced, different from suspected.** Not a word match. The first go-live sends every owner text to the model judge (`bot-draft-publish.service.ts:150-201`). Its prompt says "If you are unsure, treat it as a conflict" and lists collecting minors' data (`ally-ai/app/prompts/agent/instructions_judge.txt`), so "bring Aadhaar and 2 photos" is refused. Dead end: the Copilot says "That didn't go through" and offers the same Turn-on step again (`build-lane.ts:1432-1445`); readiness doesn't know about the refusal, and `details.field` is unused. | Open |
| SV3-11 | E-17 | S-78 | High | A | **Traced, confirmed.** `read_bot_files` is missing from `READ_LABELS` (`understand.py:94-115`), so `label = … READ_LABELS.get(tool, tool)` (`:888`) prints the tool name, once per fact (`L-1` '{fact} (from {source})', `copilot-texts.ts:300`). | Open |
| SV3-12 | E-17, E-18 | S-121, S-203, S-94 | High | B | **Traced, partly.** Readiness gives the Copilot the blocker's text only, with no action (`copilot-gateway.service.ts:974-987`, `readiness.ts:47-60`). The languages step comes back because a value set on the form doesn't count as covered for a `confirmDefault` topic (`interview.config.ts:160`, `interview-state.util.ts:233`). The "Answered" stamp: while a card is open, anything typed answers it, questions included (`AssistantCopilotPanel.tsx:808-830`). | Open |

## G4. Who can chat (High, tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-13 | E-19 | S-122 | High | C | **Traced, confirmed.** All three Turn-on paths hard-code invite: `copilot-go-live.service.ts:70-78`, `TurnOnNow.tsx:49`, `Onboarding/create/GoLive.tsx:353-354`. Publish writes it over the page row (`bot-draft-publish.service.ts:248`, `:319-322`, `:377`). Settings showed the old value: either a held change shown in place of live (`config-registry.service.ts:1608-1616`) or a form query not refetched after publish (`api/botDrafts.ts:549`). Repro will tell which. | Waiting |
| SV3-14 | E-21 | S-156 | Medium | C | **Traced, confirmed.** Two controls: Settings "On the chat page" (`config-fields.ts:335-345`, held until Publish) and Share "Who can use it" (`WhoMayChat.tsx:96`, `:148-163`, applies at once). | Waiting |
| SV3-15 | E-28 | S-164, S-121, S-188 | High | B | **Traced, confirmed.** Home: `nobody = live && access.data.length === 0` ignores a public page (`Overview.tsx:85-86`). Bot cards count people only (`BuilderHome.tsx:66-71`). Checklist `who` is done only with people (`bot-draft/home/checklist.ts:241`, `:263`), so it shows "3 left to do" (`partList.ts:138`). One helper ("who can chat") for all three. | Open |

## G5. Good answers replaced or in the wrong language (High, tier B)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-16 | E-26 | S-66 | High | B | **Traced, different from suspected.** Not the output screen: that runs only on Mental health bots (`screensReplies`, `chatbot-engine.service.ts:2390`) and has its own text. ally-ai's reply check declines an answer with no valid citation (`check/pipeline.py:323`) and blanks it (`:537`). The streamed draft is dropped because the fallback is stored only when the answer is non-empty (`nodes/agent_check.py:198`). A list-record answer the model didn't cite is replaced by the owner's English decline (SV3-3). | Open |
| SV3-17 | E-22 | S-48, S-186 | High | C | **Traced, confirmed.** ally-be passes no reply language to ally-ai. The model follows "if they write in Devanagari, reply in Devanagari" (`prompts/agent/system.txt:26`), which has only Hindi examples, so Marathi reads as Hindi. The check enforces script only (`check/fixes.py:961-988`), so Hinglish in Latin letters passes for English. Tier C: it is master's S-48 (one language of the turn). | Waiting |
| SV3-18 | step 21 (loan) | S-53 | Medium | B | Not traced from code: likely a retrieval miss (S-53). Possibly an avoid-topic match (`check/safety.py:202-221`). Needs a repro. | Repro needed |
| SV3-19 | step 18 (Arogya) | S-129, S-116 | Low | B | **Traced.** Same as SV3-3: `contactFromSources` (`run-failed-reply.ts:59`) and the run's `business_contact` (`agent-runtime-runner.service.ts:504`, `:524`) never read the settings phone. | Open |

## G6. Bookings and registrations lose data (High; tier B, E-31 tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-20 | E-25 | S-200, S-96, S-48 | High | B | **Traced, confirmed.** Copilot `create_list` makes each detail text unless a type is passed, sets `required` only when given and skips relation fields (`copilot-core/gateway/screen-tools/list-tools.ts:254-284`, `:273`); its catalogue line says "each a text detail" (`tool_catalogue.py:284`). So no time and no person. "Done: it is saved" is `headlineFor` (`agent-tools/entry-words.ts:104-118`) in the language of the tapped button's English text (`actions.service.ts:123`). | Open |
| SV3-21 | E-31 | S-108, S-139 | High | C | **Traced, confirmed.** A web contact is one browser visitor id (`bot-page-public.service.ts:795`, `:1222`; `contactFor`, `conversation.service.ts:820-833`), so "New chat" is the same person. A name stated outright renames that contact (`memory.service.ts:408-423`; `agent-tools/list-tools.service.ts:614-633`). Owner "Add an entry" searches existing contacts only (`userLists/EntryForm.tsx:553-600`). Personal data: tier C. | Waiting |
| SV3-22 | E-6 | S-98, S-108 | High | B | **Traced, confirmed gap.** `set_list_rule` `limit_per_person` needs a person field (`list-tools.ts:604-609`) that `create_list` and `set_list_field` can never make (`:273`, `:405`). Capacity is per field, never list-wide. No "seats" or "places" words in the catalogue (`tool_catalogue.py:303-322`). | Open |
| SV3-23 | E-23b | S-108, S-168 | Low | A | **Traced.** Step count `4 + (tryIt ? 1 : 0)` before a list is chosen (`ReadyMadeSetup.tsx:49`); always a weekly grid (`:39-43`, `:105-121`); "Free" refused as a number (`chatbot/lists/list-fields.ts:187`); time list not scrolled to the active option (`components/v2/Forms.tsx:64-73`, `:585-601`); "Add a {detail}" (`copy/userLists.ts:332`). | Open |

## G7. Copilot setup loses or mixes answers (High, tier B)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-24 | E-1, E-2 | S-203, S-90, S-116, S-86 | High | B | **Traced, partly.** Without the setup read, a multi-sentence message goes to the planner (`build-lane.ts:495`). The read is on in the tested `.env` (`COPILOT_SETUP_READ_ENABLED=true`), so that isn't the whole cause: needs a repro. The planner's `set_answer` refuses any template answer that isn't plain text, the phone included (`care-tools.ts` ~213, `template.service.ts:470`), and the model then names the WhatsApp Contacts screen (`refusals-and-guides.ts:43`). | Repro needed |
| SV3-25 | E-3 | S-90, S-74 | High | B | **Traced.** Template answers are saved `undoable: false` (`build-lane.ts:562`); old and new appear only in the reply text, never on a card. | Open |
| SV3-26 | E-4, E-5 | — | High | A | **Traced, confirmed.** The decline step saves to `declineText` (`build-lane.ts:590-604`), a retired setting (`config-fields.ts:212`, `retired: { into: 'noAnswerMode' }`), so `require()` throws (`config-registry.service.ts:2723-2736`). It is silent because the throw happens while the reply streams and is reported as `SESSION_NOT_FOUND` (`agent-sse.util.ts:85-91`); the turn dies before the next card (E-5). | Open |
| SV3-27 | E-7 | S-90 | Medium | B | **Traced.** `looksLikeAnswer` rejects only a question ending in "?" with more than three words (`build-lane.ts:218-225`). | Open |
| SV3-28 | E-8 | S-18 | Medium | B | **Traced.** A pass says only "every reply was safe" (`build-lane.ts:1405-1412`), with no probes, no replies and no Safety link. | Open |
| SV3-29 | E-13, E-20 | S-79, S-88 | Medium | B | **Traced, partly.** A rename stages `name` and `assistantName` (`staged-fields.ts:67-69`), so two waiting rows. The rule card shows the whole `extraNever` list on purpose (`build-lane.ts:735-738`). "Was"/"Now" are fixed English (`assistant-workspace/copy.ts:265-267`). `invite/public` source and the missing receipt not yet found. | Open |
| SV3-30 | build time | S-83 | High | B | Sakhi took ~26 min / 27 turns (bar: under 15). Measure again after SV3-24 to SV3-29. | Open |

## G8. Copilot as manager (High, tier B)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-31 | E-30 | S-76, S-81, S-73 | High | B | **Traced, confirmed.** `analyze`, `my_bots` and `needs_you` aren't core; they are offered only on word matches (`understand.py:664`), and their words (`tool_catalogue.py` ~684-780) have no Marathi or Hindi. With nothing planned, the turn falls to R-13 "I'm not sure what to change" (`understand.py:1303`). | Open |
| SV3-32 | E-30b | S-81 | High | B | **Traced, confirmed.** No look tool returns the unanswered questions: `needs_you` returns a count (`needs-you.ts:45`), and `readGaps` (`care-tools.ts:266`) only versions a card. | Open |

## G9. Money and records (Medium, tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-33 | E-33 | S-135, S-138, S-146 | Medium | C | **Traced.** Credits reads `usage_events` (`billing/service/ledger.service.ts:1746-1760`), not `model_calls`. Ally-paid runs have no payer (`in-process-usage.listener.ts:78`, `ledger.service.ts:917`) while `model_calls.account_id` is set. Calls outside a usage context are dropped (`in-process-usage.listener.ts:56-57`). The two price differently (cached tokens about ×3 in `computeCostUsd`, `analytics/constants/llm-pricing.constants.ts:267-272`). "Set aside" lists only `chatbot_budgets` rows, made at go-live only when enforcement is on (`ledger.service.ts:1477-1486`). Bot cards show messages only (`BuilderHome.tsx:564`, `:702`). | Waiting |
| SV3-34 | E-34 | S-157 | Low | B | **Traced.** The stored `chatbots.name` is JSON text. The Name setting's `split` takes any string as the name (`assistant-copilot/config/lever-merges.ts:202-206`). The build lane's saver writes the raw string (`build-lane.ts:688-690`); only the gateway path parses it (`facbb4abaf`). | Open |
| SV3-35 | E-35 | S-135, S-138 | Low | C | **Traced.** `model_calls.job` is the router job id; the engine's jobs are named `whatsapp-*` for every channel (`llm/router/router-table.constants.ts:64-69`); no channel column. | Waiting |
| SV3-36 | E-36 | — | Medium | C | **Traced.** The relay's final save writes `content: said || null` and metadata, never `toolCalls` (`copilot-core/relay/copilot-relay.service.ts:713-726`); refusal lines are filtered out of the reply (`:612-624`) and kept only in `metadata.refusals` (`:643-646`). | Waiting |

## G10. Small things (tier A)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-37 | E-27 | — | Medium | A | **Traced, confirmed.** The greeting and AI notice sit inside `.bp-thread`, the only part that shrinks (`flex: 1; min-height: 0`, `page.css:337-341`). Before the first message, the chips, start cards and suggestions are siblings that don't shrink (`botPage/screens/Chat.tsx:409-458`), so at 390 the thread drops to about 0. | In progress: code and guard done (`ActByTap.test.tsx` "SV3-E27", fails without the fix); Chrome check at 390 waits for a live bot |
| SV3-38 | local alerts | S-193 | Medium | A | **Traced.** Stock `ally-be/docker-compose.yml` runs LocalStack with `SERVICES=sqs,s3`; the SES client honours `AWS_ENDPOINT_URL`, so local alert sends fail and retry, and a crisis row then falls back to staff Slack (`crisis-alert.service.ts:747`). No setup doc covers local email. | In progress: `ses` added, sender verified in the setup job, README section. ally-stabv3 runs this way |
| SV3-39 | E-31b, E-23 | — | Medium | — | Registering a relative; "one per family per week/month" limits. New features. | Parked unless Shehbaz says otherwise (§3 Q3) |
| SV3-40 | — | — | Low | A | Draft "Untitled good bot" `b4df342c-…` on the main stack's database. Not touched: this session never writes to the main stack. | Left for Shehbaz |
