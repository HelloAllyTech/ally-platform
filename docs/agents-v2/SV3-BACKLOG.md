# SV3 backlog: fixes for the 27 Dec end-to-end findings (stabilise-v3)

> Source: `MANUAL-TEST-27DEC-RESULTS.md` (E-ids); brief: `PROMPT-FIX-27DEC.md`. Branch `stabilise-v3`, worktree
> `../ally-platform-stabilise-v3`, stack `ally-stabv3` (be :8701, web :8781, ai :3701, pg :5701, redis :6701,
> LocalStack :4701 with SES, Weaviate :8791). Master's `STABILISE-BACKLOG.md` is not edited here; shared causes
> are named by S-n. Evidence: `~/Desktop/ally/stabilise-v3/evidence/SV3-n/`.
>
> Causes below were traced in code on 27 Dec at `9ed66f9cd5` (= master `0049cdbda8` plus this brief), with file
> and line. **Traced** = confirmed in code; **Repro** = also seen on the ally-stabv3 stack.

Status key: Open · Waiting (tier C, for Shehbaz) · In progress · Fixed (code + guard test + Chrome check) · Parked.

## Decisions (Shehbaz, 27 Dec 2026: "Go ahead everything is approved", on `STOP1-2026-12-27.md`)

1. **Tier-B batch:** approved as listed in stop 1 (SV3-10, 12, 15, 16, 19, 20, 22, 24 rest, 25, 27–29, 31, 32, 34;
   and SV3-23's step count and weekly grid).
2. **G4, who can chat:** the stop offered two options without a recommendation. Taken as the existing rule
   (STABILISE-V2): the chat page stays invite-only, the "Anyone with the link" choice is hidden, Turn on no
   longer overrides silently, and Share is the one control. *Flagged in the reply; change it if he meant the other.*
3. **G2, judge memo:** one judge at card time; its verdict, keyed by field and exact text (and the rules version),
   is kept and honoured at Publish. Publish judges only text that never passed a card. Any refusal comes before
   the behaviour check, names the change in the builder's language, has an Edit button, and the price shows first.
4. **G2, E-32:** `publish_changes` comes off the Copilot; Publish is only the owner's button.
5. **G1:** the approved Marathi drafts (`TEXTS-FX20` A2.1–A2.7) go into code for the crisis lead, holding,
   no-one-available and help lines and the numbers line. Marathi is a crisis-text language only; other risk
   families stay English until drafted. The bot's own phone joins the crisis reply after 112 and 14416 (A4).
   The native-speaker check is still due and is noted beside the texts.
6. **G5:** the per-turn reply language (S-48) is sent to ally-ai here.
7. **G6, E-31:** a different name on a contact with an entry makes a new person (or asks); never a rename.
   The owner's form gets "Add a new person".
8. **G9:** `model_calls.channel` (migration, dry run first), Ally-paid lines labelled on Credits, `toolCalls`
   saved on Copilot replies.
9. **Relatives and time windows (SV3-39):** stay parked; the stop proposed parking them.
10. **New fixed texts:** each comes to Shehbaz in four languages before use (the process is approved; the texts
    are not yet). New texts ship in English marked `COPY: needs approval` until then.
11. **Not covered by the approval:** SV3-41 (similarity floor) had no proposal, so it stays Waiting.

## G1. Crisis and distress replies in the person's language (Safety, tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-1 | E-22b | S-2, S-13, S-27 | High (structural) | C | **Traced, confirmed.** Crisis texts exist only for `en`/`hi`/`hi-latn` (+`ur`): `CrisisLanguage` in `bot-draft/safety-pack/safety-packs.ts:610`, `CRISIS_LEAD` `:613`. `fixedTextLanguage` → `fixedLanguageOf` sends any language not in `APPROVED_SAFETY_LANGUAGES` to English; `mr` is in `PENDING_SAFETY_LANGUAGES` (`chatbot/engine/reply-language.ts:177`). Marathi drafts A2.1–A2.7 (crisis lead, holding, no-one-available, help lines, follow-up, numbers line) were approved by Shehbaz on 21 Dec (`TEXTS-FX20.md` §A2), with the native check still due, and were never put in code. The rest of the risk families have no Marathi draft. | Fixed (SV3-1 commit): A2.1–A2.7 in code, picked by a Marathi message. Crisis suite 3/3 en/hi/hi-Latn/mr on stabv3 28 Dec. **Still English for Marathi:** India's lines (`INDIA_CRISIS_LINES`, `INDIA_AFTER`), `CRISIS_INFO`, the emergency texts and the other risk families, so an Indian bot's Marathi crisis reply is Marathi lead + English numbers sentence. Drafts for those need Shehbaz's approval in four languages (Decision 10) |
| SV3-2 | E-22b (Sakhi) | S-34, S-116 | High | C | **Traced.** The crisis reply adds only helpline numbers the owner confirmed in Safety (`crisisHelplines(turn.settings)`, `chatbot-engine.service.ts:307`). The bot's own contact phone (`humanContact.phone`) is never read, so Sakhi's crisis reply had no centre phone. | Fixed (SV3-2 commit). **Real cause:** the Copilot saves `humanContact` through the home field (`home-fields.ts:274`), which skipped RX1 H3's phone→helpline sync that only the settings save ran (`chatbot-settings.service.ts:312`). Now synced there, and a bot that never stored a helpline reads its contact phone (`helplineFromContact`). Live 28 Dec: 8/8 crisis replies carry the bot's phone |
| SV3-3 | E-24, step 22 | S-48, S-129 | High | C | **Traced, different from suspected.** The upset message never reached a distress path. The reply check in ally-ai turned the answer into a decline (`check/pipeline.py:323`, `:537`). In ally-be, `caringDecline` returns null when no contact is found (`engine/caring-decline.ts:132`), and that contact comes only from learned facts and confirmed helplines, never `humanContact.phone` (`chatbot-engine.service.ts:3577`). So the owner's English decline wording went out (`withDeclineContact`, `:3560-3604`). Arogya's English warm line to a Hinglish message is S-48 (the language of the turn). | Contact part fixed by SV3-2 (the decline's contact and the run's `business_contact` both read `crisisHelplines`). The decline's language (English warm line to Hinglish) is S-48, done under SV3-17 |

## G2. Changes to a live bot cannot be published (Critical, tier C)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-4 | E-29, E-29b | S-87 | Critical | C | **Fixed (decision 3), cause different from traced.** The real cause: the Copilot's safety-rule card (`set_safety_rule`) wrote straight into the working copy through `SafetyRulesService.change` with origin `form`, so it was never judged; "accepted on a card" meant "unjudged", and Publish was the first judge. Now (1) the card's rule is judged as it is confirmed (`change(..., {judge:true})` from `live-screens.service.ts`); (2) `JudgedSafetyApplyCheck` keeps a pass in Redis for 30 days, keyed by bot, field, exact text and rules hash, and honours it at Publish and before a check (no Redis = judged every time, as before); (3) a refusal is said once, Hindi for `hi`, English otherwise (was en+hi joined); (4) owner texts are judged before a behaviour check starts, so a check is never spent on a refused change, and the Copilot names the change (BD-16); (5) the start line says Ally pays and checks left (BD-17); (6) the Publish header names the change with its reason and an Edit button. BD-16, BD-17 and the header lines are English, `COPY: needs approval`. Live on stabv3: rule card judged once ($0.0009), memo key stored, pre-flight and Publish made no new judge call, published. Guards: `judge-memo.sv3`, `rule-card-judged.sv3`, `diff-preflight.sv3`, `liveStateRefused.sv3`. The 390 header line is unit-tested only (a real refusal could not be made cheaply). Note: the card's write is still recorded as origin `form` in History. | Fixed |
| SV3-5 | E-14, E-11 | S-73, S-77, S-78, S-86 | Critical | C | **Fixed, causes found on stabv3 28 Dec.** E-11 was not a stuck turn: plan rule 26 told the model to refuse "open it to anyone with the link" with the `publish` key, so every who-can-chat question got R-6 (the Publish line). New key `open_access` → R-14 ("Who can chat is set on the Share screen…", English, `COPY: needs approval`). E-14: the rule-38 contradiction went with SV3-6; "unhe check karo, phir publish" now offers `check_changes` (Hinglish/Hindi/Marathi words added), rule 38 says to run the check, and a refusal after a release look keeps the look's lines (BD-12/17 or BD-15), so a check never starts unsaid. Live: the access question → R-14; the mixed request → BD-15 then R-6. Guards: `test_no_publish_sv3.py` (R-14, check offered), `test_check_then_publish_sv3.py` (fails without the fix). | Fixed |
| SV3-6 | E-32 | — | High | C | **Fixed (decision 4).** `publish_changes` removed from be (`release-tools.ts`, action catalogue) and ai (catalogue, `RELEASE_TOOLS`); plan rule 38 now refuses "publish" (R-6, already approved in four languages). Live: "Publish my changes please" → R-6. Prod needs `make sync-prompts` for `copilot_graph/plan.txt`. Guards: `planted.spec` SV3-6, `test_no_publish_sv3.py`. | Fixed |
| SV3-7 | E-12 | S-157 | Medium | B | **Not reproduced on a blank-made bot** (28 Dec: "Bot ka naam badal ke Saathi Kendra kar do" → a normal Name card). E-12 was on MT Sakhi, a template bot whose name sits in `setup_answers`; to be reproduced with SV3-21 once MT Sakhi is rebuilt on stabv3. | Open |

## G3. Go-live blocked with no way forward (Critical; tier C for the safety pack, B for the rest)

| ID | E-ids | S-n | Sev | Tier | Cause (file:line) | Status |
|---|---|---|---|---|---|---|
| SV3-8 | E-16 | S-121, S-127 | Critical | C | **Traced, confirmed.** "People who may be under 18" is stored as `includes_minors` and requires the minors pack (`mistakes.ts:261`, `pack_mismatch` `:350-353`). The gate adds only the generic line (`go-live-gate.service.ts:110-121`, `GO_LIVE_COPY` in `go-live-gate.ts:103`) and drops the reason. The web `GoLiveItem` (`api/botDrafts.ts:174-185`) and the section map (`assistant-workspace/sections/index.ts:60-66`) know neither `safety_rules_match` nor `private_details` nor `helplines_checked`, so there is no button (`SetupNavigator.tsx:66`). | Waiting |
| SV3-9 | E-15 | S-157 | High | C | **Traced, confirmed.** `safetyPack` ("Safety setting") is a free-text field with no choices (`config-fields.ts:481-491`). The same fix was made for `audienceAge` in FX20 at `:390`. Changing the pack moves privacy to `strict` through a database trigger (`1995770000000-AddPrivacyLevelAndModelChoiceToChatbots.ts:55-66`, mirrored in `llm/router/privacy.ts:32-39`); nothing tells the owner. | Waiting |
| SV3-10 | E-9, E-10 | S-92 | High | B | **Traced, different from suspected.** Not a word match. The first go-live sends every owner text to the model judge (`bot-draft-publish.service.ts:150-201`). Its prompt says "If you are unsure, treat it as a conflict" and lists collecting minors' data (`ally-ai/app/prompts/agent/instructions_judge.txt`), so "bring Aadhaar and 2 photos" is refused. Dead end: the Copilot says "That didn't go through" and offers the same Turn-on step again (`build-lane.ts:1432-1445`); readiness doesn't know about the refusal, and `details.field` is unused. | Open |
| SV3-11 | E-17 | S-78 | High | A | **Traced, confirmed.** `read_bot_files` is missing from `READ_LABELS` (`understand.py:94-115`), so `label = … READ_LABELS.get(tool, tool)` (`:888`) prints the tool name, once per fact (`L-1` '{fact} (from {source})', `copilot-texts.ts:300`). | Fixed `1c48b9b76f`; guard `test_read_labels_sv3.py` |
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
| SV3-19 | step 18 (Arogya) | S-129, S-116 | Low | B | **Traced.** Same as SV3-3: `contactFromSources` (`run-failed-reply.ts:59`) and the run's `business_contact` (`agent-runtime-runner.service.ts:504`, `:524`) never read the settings phone. | Fixed by SV3-2: the phone is now the run's `business_contact`, which ally-ai's check counts as sourced (`check/fixes.py:92`) |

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
| SV3-24 | E-1, E-2 | S-203, S-90, S-116, S-86 | High | B | **Traced, partly.** Without the setup read, a multi-sentence message goes to the planner (`build-lane.ts:495`). The read is on in the tested `.env` (`COPILOT_SETUP_READ_ENABLED=true`), so that isn't the whole cause: needs a repro. The planner's `set_answer` refuses any template answer that isn't plain text, the phone included (`care-tools.ts` ~213, `template.service.ts:470`), and the model then names the WhatsApp Contacts screen (`refusals-and-guides.ts:43`). | Split: SV3-24a fixed `5eb98431e3`; the rest (planner `set_answer` refusing a phone) still tier B, waiting for approval |
| SV3-24a | E-1, E-2 | S-203 | High | A | **Reproduced on stabv3 27 Dec.** Made a bot from scratch in the Copilot. Text pasted at step 5 ("give it something to know") was read by the setup read against the whole checklist (`build-lane.ts:811-833`, `current: null`). It came back as answers, overwrote the Name ("SV3 Saathi" → "Saathi Test Centre") and the Purpose already given, and the text was never added; step 5 was asked again. The read's own comment says pasted text there is knowledge. | Fixed `5eb98431e3`: the read skips the knowledge step. Guard fails without it. Chrome after the fix: the passage is added, the name kept. Evidence `evidence/SV3-24/` |
| SV3-25 | E-3 | S-90, S-74 | High | B | **Traced.** Template answers are saved `undoable: false` (`build-lane.ts:562`); old and new appear only in the reply text, never on a card. | Open |
| SV3-26 | E-4, E-5 | — | High | A | **Traced, confirmed.** The decline step saves to `declineText` (`build-lane.ts:590-604`), a retired setting (`config-fields.ts:212`, `retired: { into: 'noAnswerMode' }`), so `require()` throws (`config-registry.service.ts:2723-2736`). It is silent because the throw happens while the reply streams and is reported as `SESSION_NOT_FOUND` (`agent-sse.util.ts:85-91`); the turn dies before the next card (E-5). | Fixed `8371c57ff9` (E-4 and E-5); guards in `build-lane.spec.ts` |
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
| SV3-37 | E-27 | — | Medium | A | **Traced, confirmed.** The greeting and AI notice sit inside `.bp-thread`, the only part that shrinks (`flex: 1; min-height: 0`, `page.css:337-341`). Before the first message, the chips, start cards and suggestions are siblings that don't shrink (`botPage/screens/Chat.tsx:409-458`), so at 390 the thread drops to about 0. | Fixed `1202358e99`; guard in `ActByTap.test.tsx`. Chrome 27 Dec, live bot `q7vtruul` in a 390-wide frame: the AI notice is at the top, the language chips and start card follow inside the thread (scrollTop 0), and they clear on the first message. Evidence `evidence/SV3-37/` |
| SV3-38 | local alerts | S-193 | Medium | A | **Traced.** Stock `ally-be/docker-compose.yml` runs LocalStack with `SERVICES=sqs,s3`; the SES client honours `AWS_ENDPOINT_URL`, so local alert sends fail and retry, and a crisis row then falls back to staff Slack (`crisis-alert.service.ts:747`). No setup doc covers local email. | Fixed `790b3973cb`. Checked 27 Dec: a bot page code to `visitor1@example.com` landed in LocalStack (`/_aws/ses`), nothing left the machine |
| SV3-39 | E-31b, E-23 | — | Medium | — | Registering a relative; "one per family per week/month" limits. New features. | Parked unless Shehbaz says otherwise (§3 Q3) |
| SV3-40 | — | — | Low | A | Draft "Untitled good bot" `b4df342c-…` on the main stack's database. Not touched: this session never writes to the main stack. | Left for Shehbaz |
| SV3-41 | stabv3 27 Dec | S-54 | Medium | C | **Found while checking SV3-37.** A bot with one short passage ("… It is open Monday to Saturday, 10am to 6pm …") said "I don't have the opening hours here" to "When are you open?". The passage was indexed and in the bot's document list; the search found nothing because its similarity is 0.263 (`text-embedding-3-small`) against the one global floor of 0.35 (`kb_retrievals` row, `declined_no_hits`). A short passage led by the centre's name scores low against a plain question. Same family as S-54 (threshold is one global constant). | Open: needs a decision on the floor (tier C) |
| SV3-42 | stabv3 28 Dec | — | Medium | C (money) | **Found running the crisis suite.** Each preview run (the safety test) leaves about 33 credit reservations in state `reserved` for an hour (`credit_reservations`: 66 open after two runs, $0.06 each), and open reservations count against the free balance (`ledger.service.ts:1648`). Run 3 was refused once with "Your free balance is too low" though about $5.78 was free after it expired. A builder running the safety test a few times in an hour could be blocked. | Open: trace the preview path's settle, then fix (G9 batch) |
| SV3-43 | stabv3 28 Dec | — | Low | B | **Found checking SV3-4.** Asked "Add a safety rule: never when someone asks for a diagnosis; say we can book a session", the Copilot carded an *always* rule ("always when asked for a diagnosis, says …"). The card showed it honestly, so nothing wrong was written unseen; but the kind changed from what was said. Likely the plan reading "say" as an always rule. Not traced yet. | Open |
