# MESH5 Step 0: what the code has, what's missing, and the plan (18 Dec 2026)

Brief `chunk-mesh5.md`. Branch `feat/agents-v2-mesh5`, worktree `../ally-platform-mesh5`, made from `origin/master` @ `81dd84524a`. That commit holds MESH1 (#635), MESH2 (#643), MESH3 (#652), MESH3-FX (#654), RO1 (#658), MESH4 (#659) and PL1 (#660).
Own stack, off Docker: ally-be :8095, ally-ai :3095, admin web :8195, Postgres :5495 (database `ally_mesh5`), Redis :6495, Weaviate :8495, LocalStack :4695. Not touched: the main checkout, `ally_local`, :8001 / :8081 / :3001, and the `ro1-*` containers and :8094 / :3094.
Step 0 is read-only: no code was changed. Paths are under `ally-be/src/` unless marked.

## The five findings that shape the plan

1. **No bot has a stored "TE1 document".** `Blueprint` (`chatbot/blueprint/blueprint.types.ts`) is a type built from templates by `fromV1`; `blueprintOf(chatbotId)` from ENGINE-SPEC doesn't exist. A bot's parts live in four places: lists in `collections` / `collection_fields` / `collection_constraints`, steps in `chatbots.settings.session`, when → then rules in `assistant_sentences`, exact answers in `chatbot_exact_answers` (draft: `draftConfig.exactAnswers`). So a shelf part needs **one fixed part format** that holds these existing shapes (`ListInput` + `ListRuleInput`, `SessionScript`, `SentenceDef`, `ExactAnswer[]`). No new kind of part: it's a container for the four kinds the engine already runs.
2. **Lists and rules go live at once today.** `STAGED_FIELDS` (`bot-draft/working-copy/staged-fields.ts`) holds exact answers, instructions, tone, pack rules and the recipe; `session` waits through `ConfigRegistryService.hold`. But the Copilot's `set_list` writes live on Approve (`assistant-copilot-actions.service.ts:557`), and `/rules` saves straight away. The brief's "live only on Publish" isn't true for lists and rules yet (question 1).
3. **PL1 didn't leave the "+ Add from shelf" slot in code.** It's in the mockup (`pl1-mockups/mockup.html:82`) and the brief only: no prop, copy key or switch. `OpenPart` is built but not mounted on the page. I'll add the slot to PL1's own list (`PartListView.tsx`, between the part rows and Settings/Preview, an optional `shelf` prop that hides it when absent). That isn't a second layout.
4. **No clinician role exists.** `clinical_approval` is a care-team go-live item; `DEBRIEF_CLINICAL_SIGN_OFF` now means "receives escalations"; session scripts have a `signedOff {by, at}` slot nobody fills (question 2).
5. **The wisdom data is mostly there already.** `model_calls` holds per call: job, model served, privacy level, part, cost, latency, outcome (answered / declined), handed over, asked again, thumbs, and the nightly judge score, with **no text** (a spec pins that). Missing: Ally's default model per job has **no history** (only the latest `setBy` / `setAt`), the bench scores **routes, not models**, and `model_calls.bot_language` is the bot's first language, not the person's (the per-message language is in `chatbot_messages.language`).

## 1. How each part is stored, and lifting one out cleanly

| Part type | Stored in | Checked by | What breaks on copy | Plan |
|---|---|---|---|---|
| **List** (fields, rules: unique, capacity, limit per person, transitions) | `collections`, `collection_fields`, `collection_constraints`, `collection_views`; ability flags in `chatbots.settings.abilities`; the list's line in `collections.settings.instruction`. Rows in `collection_records` | `ListDefinitionsService` (`checkKey`, `checkRelationTarget`, `normaliseRuleConfig`, `checkDerived`) | A relation field points at another list by key (`options.relationTarget`), so Appointments needs Slots. Rules, title field, sort and person field name field keys | A list that points at another moves **with it, as one part** ("Volunteer shifts and bookings"). Rows never travel. Installed through `ListOwnerService.install` (one transaction, refuses a clash) |
| **Steps / session** | `chatbots.settings.session` (`SessionScript`) | `sessionScriptProblems`, `parseSessionScript` | `alwaysRead` holds this bot's document ids; `checkIn.templateName` names one number's WhatsApp template; `signedOff` names a reviewer | Saving drops `alwaysRead`, `checkIn.templateName` and `signedOff`; the card says "Pick the documents it reads" |
| **When → then rule** | `assistant_sentences` (scope, definition, hard, mode) | `lintSentence` (refuses crisis), `SentencesService.check` | Names a list and column; `then.tell_staff` names a staff member. `check` never passes `columns`, so a wrong column isn't caught today | A rule travels only with the list it names, or alone if it's bot-wide. The part validator passes `columns`. `tell_staff` is refused (it sends a message) |
| **Exact answers** | `chatbot_exact_answers.items`; draft `draftConfig.exactAnswers` | `parseExactAnswers`, `EXACT_ANSWER_LIMITS` | Ids `ea_N` from the parser's fallback can collide | New ids on add (`ea_<uuid8>`), duplicate questions shown as a clash |

**Safety rules are not shelf parts.** Pack rules (`packRules`) and the owner's Never rules (`extraNever`) are stored apart and never saved or offered. Among `assistant_sentences` there's no "safety" flag, so the code decides: a rule whose when reads upset (`when.person_upset`), whose then is protective (`show_support`, `pause_kindly`, `end_politely`, `stop_offers`) or which is a `check.*` safety check (`never_diagnose`) is safety and is never saved, designed or offered.

**Stripping on save:** no single function today. Building blocks: `maskPersonalText` / `scanForPii` (`knowledge-base/privacy/pii-scan.ts`), `maskIds` (`chatbot/privacy/identity-mask.ts`), `redactSecrets` / `isSecretField` (`assistant-copilot/history/change-sentence.ts`), and `templateFromBot`'s `{name}` placeholder. Plan: one `stripPart()` that drops rows, ids, staff names and contacts, documents, template names and sign-offs, masks personal data and secrets in every text, and puts `{name}` for the bot's name. A seeded part with each kind is the test.

## 2. The official shelf, from the 21 templates

21 built-ins in `chatbot/templates/templates.ts` (`TEMPLATES`), plus `ssi_loneliness` when `ASSISTANT_SESSIONS_ENABLED` is on. Each has its own tests (`checkups[]`) and English, Hindi and Hinglish. 16 carry the **mental_health** pack and `care_team` carries `care_team_internal`. **No template uses medical, pharmacy or minors.** The "young people" templates (`ssi_you_can_change`, `ssi_stress_can_help`, `ssi_values`) are mental_health anyway.

Deduplicated by key, the parts are below. "Clinician" = it comes from a safety-pack template, so it is "Awaiting review" and staff-only until signed off. A part's tests are the checkups of its templates that touch it.

| Kind | No clinician needed | Clinician needed |
|---|---|---|
| **Lists** (21) | services + service locations + applications (services); ways to give; donor enquiries; volunteer sign-ups; volunteer shifts + shift bookings (supporters); team questions (training); updates (updates); events + registrations (workshops); partner enquiries (partners) | callback requests; free times + booked sessions (helpline); support contacts; mental health resources; support groups + group sign-ups; appointment requests (waitlist) |
| **Steps** (8, 9 with sessions on) | none | the 8 guided sessions (`ssi_*`) and `ssi_loneliness`, each 7–14 steps |
| **Rules** (5) | "Only from the guides" (training), "No eligibility verdicts" (services), "Figures only from sources" (partners) | "One question at a time" (helpline, waitlist), "Outside hours, offer a call back" (helpline) |
| **Exact answers** (2 packs) | Giving (supporters: 2 answers) | Wellbeing privacy (wellbeing_pulse: 1 answer) |
| **Helpers** (4, §2c) | fact-checker, translator, tone polisher, summariser | none (they never run on a crisis turn) |

Left off the shelf: `upset_support` and `never_diagnose` (safety), the library templates' "Don't …" lines (they read as safety), and everything from `care_team` (internal clinical bot). Things the strip takes out of template text: sample contacts in setup hints ("+91 20 4860 2525", "+91 90000 00000 Priya (HR)", "Anita, partnerships@yourorg.org") and a phone number in one checkup message (`templates.ts:2260`). The sample list rows are neutral, and rows don't travel anyway.

## 3. What the designer and the helpers get, and what's missing

**The designer has:**
- the Copilot's tool registry (`config/tool-registry.ts`; a spec checks it both ways), cards through `actions.propose` → `keepCard`;
- MESH4's test on past chats (`CopilotModelsService.planTest` / `run`): 30 days, masked, answered by `ChatbotService.test` in read-only preview conversations (`preview-…`: list writes are rolled back, nothing is sent), judged by `judgePair`, with the cost gate `TEST_COST` (under $0.05 runs, $0.05–$1 asks, over $1 refused);
- the crisis suite on a working copy (`CrisisSuiteService.runForRecipe` inside `withRecipeOverride`), 48 cases in en, hi, hi-latn, ta, kn, mr;
- Copilot metering from credits (`assistant-copilot-metering.service.ts`).

**Missing for the designer:**
- **One part validator.** Today each kind has its own check. `validatePart()` will run them all on a draft (the list checks dry, `lintSentence` with columns, `sessionScriptProblems`, `parseExactAnswers`), plus the allowed-types gate. A part that fails is never shown as a card.
- **A test that sees a part not yet added.** `withRecipeOverride` / `testOverride` cover staged fields only. A list that doesn't exist can't be tried on past chats. Plan: the pending part (question 1) is read by the gateway's list tools and context **only for `preview-` conversations**, so Try it and the before/after test see it and live chats don't.

**The helpers have / miss:**
- **Fact-checker:** today's reply check (`ally-ai/app/core/agent_runtime/check/pipeline.py` `check_reply`) uses **no model**: it requires a citation for every fact and applies the pack's rules. Plan: the fact-checker is a new phase **inside that pipeline** (after grounding, before the wording fixes), given the draft and the passages and rows the run used. So there's one check. It returns `{ok, corrected_reply?, issues[]}`, and code then confirms the corrected reply adds no number, link or name that wasn't in the draft or the sources.
- **Translator:** there's **no reply translation today**. The agent writes in the person's language, and `settings:translation` only restates the question in English for search. The translator is a new step after the check.
- **Tone polisher:** tone is a prompt line only (`settings:tone` has no model). It's a new step, last.
- **Summariser:** **no hand-over or chat-end summary exists.** There's a rolling summary every 10 messages (`chatbot/memory/summary.service.ts`, job `chatbot-conversation-summary`, part `memory`), and its input is **not masked**. The summariser is a new job that reads `maskForStaff` text, runs at hand-over and at chat end outside the visitor's wait, and is shown in the Inbox to the bot's staff. The rolling summary is unchanged.
- **The order in ally-be holds the crisis rule already.** The crisis check runs first (`decide()` → `answer()`), and fixed texts (keyword replies, exact answers, crisis text and helplines, consent) leave before the run. The helpers sit in ally-ai after the check, so a crisis turn and a fixed text never reach them. Code checks this again (the run's `crisis` flag and `handled_by`), and a test per helper per language proves it.
- **Hindi / Hinglish gender-neutral** is a prompt rule only; nothing checks a written reply. The designer's drafts and the helpers' prompts carry the rule, and a test checks for "sakta / sakti / karunga / karungi" in their outputs on the seeded set.

## 4. What the scores have today, and what the nightly scores need

| Need (§2e) | Today | Gap / plan |
|---|---|---|
| Job, model, privacy level | `model_calls.job`, `model_served`, `privacy_level` | none |
| Language | `bot_language` = the bot's first language | Nightly join `message_id` → `chatbot_messages.language`, falling back to `bot_language` |
| Quality (judge) | `judge_score` from the nightly judge (`model-call-judge`, 20 per job per day, no crisis or safety jobs) | none; low volume is why the evidence rule matters |
| Quality (bench) | per **route** (`model_bench_runs.results.candidates`); the model is `mode(model_served)` for the run's calls | A score row per job × model from each finished run's calls, labelled "test bench" with its date. **In MESH5 (18 Dec):** per-model bench runs, a candidate list of models as well as routes |
| Cost per reply | `cost_micros` | none |
| Speed (typical, slowest 5%) | `latency_ms` | none |
| Outcomes | `outcome`, `handed_over`, `asked_again`, `thumbs` (hourly linker, on the answering call) | none |
| 500 replies from 5 accounts | `account_id` (the bot creator) | Count distinct accounts **into a number**; no id leaves the query |
| Public benchmarks | nothing | Staff enter them by hand (name, date, model, job type, score, link). Labelled "public benchmark", and never enough alone for a proposal |
| Rollback of Ally's defaults | none: `global_settings.model_router_map` keeps only the latest value | A history table; every approved change and every rollback writes a row with who and when |
| Exclusions | crisis jobs (`whatsapp-crisis-*`), safety (`apply-safety-judge`, `safety-rule-judge`, `output-screen`), graders (`checkup-judge`, `model-call-judge`, `copilot-eval-judge`), `SAFETY_CATALOGUE` | One `wisdomJobs()` = router rows that are completion, not crisis, not safety, not graders. A spec pins that safety jobs never appear |

Scheduling: `scheduledTaskRegistry.register('daily', …)` (advisory lock, one replica runs it). Bots a proposal would apply to: `chatbots.model_choice.mode = 'standard'` with no part override for that job in `recipe`.

## 5. PL1's slot

| Contract | Where |
|---|---|
| "+ Add from shelf" | **Not built.** Add `shelf?: ReactNode` to `PartListProps` (`components/assistant-workspace/parts/PartListView.tsx`), drawn between the part rows and Settings / Preview, hidden when absent and when the list is folded. Passed from `pages/AssistantHome/ui/PartsMenu.tsx` only while `MESH_SHELF_ENABLED` and `partsLayout` are on. Copy key `list.addFromShelf` in `parts/copy.ts` |
| The open part | `OpenPart` (content, ai-and-cost, copilot) is built but not mounted. The helpers' and wisdom's suggestion lines go in MESH3's `AiAndCostPart`, which is what the `ai-and-cost` slot mounts, so they appear wherever that block is today and move with it |
| "Save this part" | A small action in the part's screen header, beside MESH4's "Undo to last published" |
| Change card | the Copilot's `ChangeCard` (`AssistantCopilotPanel.tsx`), with `staged` → "Waiting to go live" |
| Staff screens | `pages/AssistantsAdmin/sections.tsx`: a "Shelf" section (Official parts, Awaiting review, Suggestions) and a "Proposals" view in Models & routing. Views behind switches through `SectionSwitches` and `GET v1/platform/switches` |
| Donors Playwright run | **Not in the repo** (FX15 ran it by hand; the config has 1440 and 390, no 1024). Plan: commit `e2e/donors.e2e.ts` <!-- docs-path-lint: planned --> and a 1024 project, run before and after |

## 6. The plan

### Switches (all `OPT_IN_SWITCHES`, off unless `true`, reported on `GET v1/platform/switches`)

| Switch | Turns on | Also needs |
|---|---|---|
| `MESH_SHELF_ENABLED` | the shelf, "Save this part", "Suggest to Ally", staff's shelf screens | `PL1_PARTS_LAYOUT_ENABLED` for the slot (staff screens work without it) |
| `MESH_HELPERS_ENABLED` | the four helpers on the shelf, and their runs in chats | `MESH_SHELF_ENABLED`, `MESH_RECIPE_ENABLED` (each helper's model and budget live in the recipe) |
| `MESH_DESIGNER_ENABLED` | "Make me a part that…" in the Copilot | `MESH_SHELF_ENABLED`, `MESH_COPILOT_MODELS_ENABLED` (its test on past chats) |
| `MESH_WISDOM_ENABLED` | nightly scores, Proposals, suggestions on the AI and cost block | `MESH_RECIPE_ENABLED` for builders' suggestions |

Off: every new route 404s, no screen draws, no nightly job runs, no helper runs, and every existing test passes unchanged.

### Tables (one migration each, ally-be)

- `shelf_parts`: id, scope (`official` / `account`), account id (account parts only), kind (`list` / `steps` / `rule` / `exact_answers` / `helper`), key, title, description, languages, status (`draft` / `awaiting_review` / `published` / `retired`), `needs_clinician`, clinician sign-off (who, when), source (template and block), the current version, created by and when.
- `shelf_part_versions`: part, version, body (the stripped part in the fixed form), tests, "what changed", the date last tested, by whom.
- `shelf_part_uses`: bot, part, version taken, when. Drives "Update available".
- `shelf_suggestions`: the builder's part (a stripped copy), status (`waiting` / `accepted` / `declined`), staff note, the official part it became, who decided and when.
- `model_wisdom_scores`: day, job, model, privacy level, language, source (`live` / `bench` / `public`), replies, accounts (a count), quality, cost per reply, speed (typical and slowest 5%), asked again, handed over, thumbs up and down. Scores only.
- `model_public_benchmarks`: name, date, model, job type, score, link, entered by.
- `model_wisdom_proposals` and `model_wisdom_decisions`: what would change, its evidence (score row ids and dates), expected change, how many bots, rollback plan; each approve, reject, snooze and rollback with who and when.
- `model_router_default_history`: each change to Ally's default per job: before, after, why (a proposal or by hand), who and when.

A pending part on a live bot waits in the working copy as a new staged field, `pendingParts`, and is written on Publish (question 1). No other new storage.

### Builder screens

- **Shelf picker** (from "+ Add from shelf"): filtered to the part kinds this bot can take and its languages. Tabs "Ally official" and "Your parts". Each card has its trust labels ("Ally official", "Clinician reviewed", "Your part", "Tested 12 Dec"), languages and, for a helper, its cost and added seconds per reply. At the bottom: "Not here? Describe it" (opens the designer).
- **Change card** for an added part: what it adds, any clash with a choice ("Keep yours" / "Add as …"), the before/after test, "Waiting to go live" until Publish.
- **"Update available"** on a part taken from the shelf, with what changed. Taking it is another card.
- **Save this part / Suggest to Ally** in the part's header. The builder sees the suggestion's status.
- **Helpers** in the part list once added, each with its AI and cost block (model, privacy level, cost and seconds per reply, its own time budget).
- **Suggestion** line on an AI and cost block once a proposal is approved: "Suggested: … because …, tested on …", with "Use it" making a card.

### Staff screens (Ally admin)

- **Shelf → Official parts:** seed from the templates, edit, new version, retire. **Awaiting review:** clinician sign-off. **Suggestions:** turn into an official part or decline with a note.
- **Models & routing → Proposals:** each proposal with its evidence and dates, expected change, bots it would apply to, rollback plan; Approve, Reject, Snooze, Roll back. A score table with "Not enough evidence yet" below 500 replies from 5 accounts. Public benchmarks (enter, edit).

### Texts

Every new builder and staff line goes into `TEXTS-MESH5.md` with English, Hindi and Hinglish columns (builder screens), at Stop 3. Web copy deck `pages/AssistantHome/copy/mesh5.ts`, apart from HOME's deck, with the TEXTS ids. Staff lines in `AssistantsAdmin/copy.ts`.

### AI task registry and router jobs

New rows, each with a router job, a stage and a usage group:
- `helper-fact-check`, `helper-translate`, `helper-tone`, `helper-summarise` (ally-ai);
- `shelf-designer` (the designer's draft; the Copilot's own turn already has rows);
- `shelf-part-check` (the before/after judge reuses `assistant-copilot-compare`, so maybe no new row; listed to check).

The nightly scores make no model call.

### Order, each phase with its tests and a commit

1. **Part format, strip, validate** (ally-be, pure): `shelf/part-format.ts`, `stripPart`, `validatePart`, the safety-rule gate. Tests: strip (personal data, rows, contacts, secrets), a schema break fails, safety rules refused.
2. **Shelf storage and staff side:** tables, official seed from the templates (with `needs_clinician`), staff routes (`StaffOnly` + `SYSTEM_ACCESS`), sign-off, versions, private parts, Save this part, Suggest to Ally. Then `pendingParts`, the preview-only read and Publish writing it.
3. **Shelf in the web:** the slot, picker, change card, clash, Update available, staff screens.
4. **Helpers:** the definition format (also written in the notes for AF1), the four jobs, ally-ai steps with the code checks after each call, time budgets, the summariser and the Inbox.
5. **Designer:** the tools, questions one at a time, draft → validate → test on past chats → crisis check → card, cost first.
6. **Wisdom:** nightly scores, public benchmarks, proposals, history and rollback, the staff screen, the builder's suggestion.
7. **Before the PR:** the crisis suite and the RX1 risk set 3 of 3 in every language on a bot with a shelf part and one with a designed part; the donors run at 1440, 1024 and 390; notes, PR text and the Progress row.

### Spend

Router off for most of it (fake key in tests). Real spend only for the helpers' before/after numbers (Stop 2), the designer's trial on one local bot, and the crisis and RX1 runs. Estimate about $1.50–$3 in all. Anything over $0.25 is shown to you first.

## 7. Questions (they change what a builder sees, what it costs, or safety)

**Answered 18 Dec by Shehbaz: yes to all five** (4 as written: hand-over or 30 minutes after the last message). Also added: the person's language on each call (a nullable migration), per-model bench runs, and the shelf slot in PL1's list. The defaults are approved, except that per-model bench runs are now in. See `CHUNK-MESH5-NOTES.md` → Decisions.

1. **Lists and rules wait for Publish?** Today a list or rule change goes live on Approve; the brief says a shelf or designed part goes live only on Publish. My plan: a shelf or designed part on a **live** bot waits in the working copy (`pendingParts`), Try it and the before/after test see it, and Publish writes it through today's install paths. On a bot that isn't live yet it's written at once, as every staged field is. Lists and rules changed outside the shelf keep today's behaviour (out of scope). Agree?
2. **Who is a clinician?** No such role exists. My plan: a new staff-only permission, "Clinical sign-off for shelf parts" (a platform-only feature toggle like `MANAGE_COSTS`), which you give to named people. Their name and the date show as "Clinician reviewed". Agree, and who gets it first?
3. **Streaming with the translator or tone polisher on.** They rewrite the reply after it's written, so a streamed draft would be replaced. My plan: a bot with either helper streams no draft text (status lines, then the final reply), as safety-pack bots already do. On WhatsApp nothing changes. Agree?
4. **"Chat end" for the summariser.** Nothing marks a chat as ended today. My plan: hand-over, or 30 minutes after the last message, whichever comes first, run in the background and shown to the bot's staff in the Inbox. Agree, or another length?
5. **The designer's crisis check: who pays?** Running the 48-case crisis suite in the bot's languages costs Ally about $0.05–$0.15 per designed part. My plan: Ally pays, as with every crisis suite today (`PACK_SUITE`), and it isn't counted in the builder's credits. The builder pays the draft and the test on past chats, shown first. Agree?

Small defaults I'm taking (say if any should change): lists that point at each other move together as one part; rows never travel; a rule travels with the list it names; `tell_staff` and anything that sends or calls out is refused; the rolling summary is left as it is; public benchmarks are entered by hand, never fetched; the per-message language comes from `chatbot_messages.language`; per-model bench runs wait; the donors Playwright run is committed with a 1024 project.
