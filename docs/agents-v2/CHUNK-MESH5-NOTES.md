# MESH5 notes: shelf, four starter helpers, designer and shared model wisdom

Brief `chunk-mesh5.md`. Session prompt `PROMPT-MESH5.md`. Plan `MODEL-MESH-PLAN.md`. Step 0 `MESH5-STEP0.md` (approved 18 Dec).
Branch `feat/agents-v2-mesh5`, worktree `../ally-platform-mesh5`, from `origin/master` @ `81dd84524a` (18 Dec 2026). Tag `[MESH5]`.
Own stack, off Docker: ally-be :8095, ally-ai :3095, admin web :8195, Postgres :5495 (`ally_mesh5`), Redis :6495, Weaviate :8495, LocalStack :4695.

Switches, all off by default: `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`.

## Decisions

### 18 Dec 2026: Step 0 approved by Shehbaz

1. **A shelf or designed part on a live bot waits in the working copy until Publish.** Try it and the before/after test see it first. On a draft bot it applies at once. Other list and rule edits keep today's behaviour.
2. **Clinician sign-off is a new staff-only permission, "Clinical sign-off for shelf parts".** The signer's name and date show as "Clinician reviewed". Nobody has it yet: clinician-needed parts stay "Awaiting review" until Shehbaz names someone.
3. **With the translator or tone polisher on, the bot streams status lines only, then the final reply.** WhatsApp is unchanged.
4. **Chat end = hand-over, or 30 minutes after the last message, whichever comes first** (for the summariser).
5. **Ally pays the designer's crisis suite.** The builder pays the draft and the test on past chats, with the cost shown first.
6. **Added:** record the person's language on each call in the call log (nullable; a migration, described to Shehbaz before it is written).
7. **Added:** the test bench can run per model, not only per route.
8. **Added:** the "+ Add from shelf" slot goes in PL1's part list, hidden until the shelf is on.
9. The small defaults listed in `MESH5-STEP0.md` §7 are approved:
   - lists that point at each other move together;
   - rows never travel;
   - a rule travels with the list it names;
   - `tell_staff` and anything that sends or calls out is refused;
   - the rolling summary is unchanged;
   - public benchmarks are entered by hand;
   - the per-message language comes from `chatbot_messages.language`;
   - the donors Playwright run is committed with a 1024 project.

   Per-model bench runs were in that list as "wait"; decision 7 overrides that default.

### 18 Dec 2026: Stops 2 (first half) and 3, my recommended answers taken

1. **Every official list carries its own cases.** The 15 lists without template cases get three hand-written ones each (45 in all): English asks about it, Hindi adds to it, Hinglish asks for something it doesn't hold. They are in `ally-be/src/shelf/official-list-cases.ts`, with no model spend.
2. **Official exact answers come without answer text;** the builder writes each one on the change card before Add.
3. **The clinician split stands as listed in `MESH5-STOP2-SHELF.md`,** including "One question at a time" and "Outside hours, offer a call back" (both from the counselling template).
4. **Stop 3: the texts in `TEXTS-MESH5.md` (S-1 to S-58) are approved as written.** Helper and designer texts are added as they are built and go to Shehbaz with the next stop.

## Phase 2: the shelf's storage, staff side and add path (18 Dec)

- Tables (`1996280000000-MeshShelf`): `shelf_parts`, `shelf_part_versions`, `shelf_part_uses`, `shelf_suggestions`. Module `ally-be/src/shelf/`, a leaf beside the recipe module.
- Routes: builder `v1/chatbots/:chatbotId/shelf` (list, card, add, take back, save, suggest); staff `v1/staff/shelf` (parts, seed, new version, retire, sign-off, suggestions). Sign-off also needs the `shelf_clinical_signoff` permission, which nobody has yet.
- A part added to a live bot waits in the working copy's staged field `pendingParts`. Publish writes it through the shelf's installer, which the shelf module registers with the working copy, so there's no module cycle. Only the server can stage it (`editField` refuses `pendingParts` from any actor but SYSTEM), so no client patch can stage a part that skipped `validatePart`.
- Try it and the before/after test read the waiting parts. Their rules go in beside the live ones (`ChatbotTestOverride.previewRules` → `ChatTurn.previewRules` → `SteeringService.before`, where a live key wins). A waiting session goes into the test's `settings.session`. A waiting list adds nothing to a test: it starts empty and the bot can't write to it until Publish.
- Exact-answer parts go into the working copy's own `exactAnswers`, with that field's crisis check, which runs before any row is written. An official exact answer must have its answer written first (`[[Write your answer]]`).
- Default: adding a waiting part records no History line yet. The shelf will say it in builder words (TEXTS-MESH5) instead of the raw field name.
- Clinical sign-off checks its permission inside the route (`FeatureToggleService.hasToggle`), not with the route guard. That way every staff assistant route stays reachable with Chatbots alone (the A1 walk test), and this one action needs its own permission besides.
- `pendingParts` is staged but isn't in `EDITABLE_FIELDS`: neither the copilot nor a hand edit can reach it.

## Phase 3: the shelf on the web (18 Dec)

- **Builder:** "+ Add from shelf" sits in PL1's part list, under the parts. It shows only with the shelf switch on and for someone offered Preview (an editor). The panel (`pages/AssistantHome/ui/ShelfPanel.tsx`) lists parts by kind with their labels (Ally official, Clinician reviewed by name and date, Your part, Last tested), what waits for Publish (with Take back), and updates. The change card shows what a part adds and every clash, each with a choice: add under another name, replace the session, or skip an answer. An official exact answer asks for the builder's answer first. Helpers don't appear here; they get their own card in phase 4.
- **Staff:** Assistants admin → Defaults & library gains "Shelf" (seed, sign off, take off the shelf) and "Shelf suggestions" (accept, accept needing a clinician, decline with a note). Both are listed only with the shelf switch on.
- **Texts:** `docs/agents-v2/TEXTS-MESH5.md` (Stop 3). Web decks: `copy/mesh5.ts` (builder) and `AssistantsAdmin/copy.ts` → `shelf` (staff).
- **Not yet:** "Save this part" and "Suggest to Ally" have routes and API hooks but no button. They'll go on the open part's header when PL1's `OpenPart` is mounted, or on each list or rule screen. Default: they wait for Stop 3's answers on the wording.

## Phase 4: the starter helpers (18 Dec)

### The helper definition format (for AF1)

`ally-be/src/shelf/helpers/helper-definitions.ts` → `HelperDefinition`. A helper is a small fixed job:

| Field | What it is |
|---|---|
| `id` | `fact_check`, `translate`, `tone`, `summarise` (`RECIPE_HELPERS`) |
| `name` | What a builder sees |
| `job` | Its router job (`helper-<id>`): its own AI task registry row and router row, and its own model as the recipe part `helpers:<id>` (`PART_JOBS`) |
| `runs` | `after_draft` (inside the person's wait) or `at_chat_end` (outside it) |
| `reads` | What it may read: reply, passages and rows, language, tone, names, the masked conversation. Never a list to write, never a tool |
| `input` / `output` | The fixed forms, by field |
| `budgetMs` | Its share of the bot's reply time. Past it, the reply goes without its change |
| `checks` | Code checks on its answer before it's used: `keeps_facts`, `facts_from_sources` |

A helper never sends a message, writes to a list, calls a tool or reaches an outside service. There's no field for any of that.

### How they run

- **On a bot:** `recipe.helpers` (ordered: fact-check, translate, tone; summarise outside the wait). It survives every recipe path: parse, staging, patch (a model edit keeps the list; naming `helpers` replaces it), the diff and Apply's merge.
- **Translator and tone polisher:** `HelperRunnerService.afterDraft`, called in the engine's `answer()` on a reply the model wrote, before the output screen, so the screen checks what the person will read.
  - Never on a crisis turn, a hand-over, a session's own step or any fixed text. Those never reach this point as model-written.
  - Code then checks every number (in any Indian script's digits), link, email and name came through and nothing was added (`keepsFacts`). A mismatch, a failure or the time budget passing keeps the earlier text, and only counts are logged.
  - With either one on, the streamed draft is held and only the final reply is shown (decision 3). WhatsApp is unchanged.
  - Their seconds (5 and 4) come off the agent run's time limit (`runLimits`), so the reply still arrives inside the bot's limit and WhatsApp's 38 s.
- **Summariser:** `HelperSummaryService`, a one-minute sweep.
  - It takes chats on bots with the helper that were handed to a person, or have had no message for 30 minutes (decision 4), and haven't had a note since their last message.
  - It reads the last 60 messages masked for staff (`maskForStaff` plus the contact's name). The result goes to `chatbot_conversations.metadata.helperSummary` (no migration) and shows to the bot's staff in the Inbox memory panel as `chatEndNote`.
- **Fact-checker:** in ally-ai's reply check (`agent_check._with_fact_check`), built on it rather than beside it, because only there are the passages at hand.
  - ally-be sends `helpers: ["fact_check"]` on the agent run when the switch and the recipe both have it. It runs only on an answer turn, never on a crisis, refusal or hand-over, and within `min(5 s, time left - 1 s)`.
  - The model can only keep the reply, or correct it from the passages it was given. Code then checks the correction adds no number, link or email absent from both the reply and the sources (`adds_nothing`). Otherwise the reply stays as it was, and the outcome (skipped, unchanged, corrected, refused, failed, timeout) is logged with no text.
- **Defaults taken:** the translator runs only when the person's language differs from the reply's (as `replyLanguageOf` reads them). The tone polisher maps warm, friendly, professional and formal to plain words, and warm is the default.

### The helpers on screen

- **Helpers card** (AI and cost, `sections/HelpersCard.tsx`). The recipe view gains `helpers: {on, options[{id, addsS, costPerReplyMicros}]}` only while the helpers switch is on; amounts are nulled for anyone but the creator, as the rest of the view. Turning one on or off sends the whole list through the recipe patch (`helpers`), so a live bot's change waits for Publish. The route refuses a helpers patch with the switch off (`helpers_off`). Each helper that is on gets its own model row in the same block (`helpers:<id>`).
- **Inbox:** the memory panel shows the summariser's note (H-20 to H-25), to the bot's staff only.
- **Status line (decision 3):** while the translator or tone polisher works, a streaming channel gets `status: rewriting` ("Polishing the reply"); draft text stays held.
- **Tests:** `helpers-never-on-crisis.mesh5.spec.ts`: no helper on a crisis turn or an exact answer in en, hi and Hinglish, with a control that shows it does run on an ordinary answer, and the status line with no draft text.
- **Defaults taken:** the fact-checker's added wait is shown as its 5 s budget, though it usually takes less; the summariser shows "No wait".

### Saving and suggesting (18 Dec)

- The shelf panel ends with **Your parts**: a picker of this bot's parts (`GET …/shelf/savable`: its lists, its session, its rules that aren't about a list and aren't safety or sending rules, and its exact answers) and **Save this part**, which saves a stripped copy (S-41) or lists why it can't (S-46 and the validator's words).
- Each of your own parts has **Suggest to Ally**, sending a stripped copy to the staff Suggestions view; the button stays off once sent.
- **Default taken:** a rule about a list isn't offered alone; it travels with its list, as decided in Step 0.


## Phase 5: the designer (18 Dec)

- **One Copilot tool, `design_part`** (an action tool, so it reuses the card → Approve path). Offered only while `MESH_DESIGNER_ENABLED`, the shelf and the Copilot's model tools are on. The Copilot asks what it needs, then sends the whole part; it makes no model call of its own (its drafting is the Copilot's turn, already metered).
- **Code judges the draft** (`shelf/designer.ts` `judgeDesign`):
  - a forbidden ask (crisis text, safety rules, sending, outside calls) gets a fixed line in the person's language, from what they last wrote (D-2 to D-6, en, hi, Hinglish, gender-neutral);
  - then `validatePart(by: 'designer')`: a forbidden part is refused the same way, and a part that breaks the schema goes back to the Copilot and is never a card;
  - a name already on the bot goes back too (`clashesOf`), never merged.
- **Approve** runs `ShelfAddService.addPart` as the person who pressed it, after judging the part again: on a live bot it waits for Publish (decision 1), and on a draft bot it's added at once.
- **The test beside the card** (`CopilotModelsService.planPartTest`):
  - A is the working copy; B is the working copy plus the part (`withDesignedPart`: its rules as preview rules, its session, its exact answers). Same sample, cost gate and judge as MESH4; the builder pays.
  - Then the crisis suite runs on B in each of the bot's languages (`CrisisSuiteService.runForOverride`, its own suite name `mesh5-designer-<lang>`, so the bot's crisis state is untouched). Ally pays (decision 5).
  - The card stays "running" until both are done.
- **Defaults taken:**
  - Approve isn't held until the test is done. On a live bot the part only waits in the working copy, and Publish is still needed.
  - A new list starts empty, so on past chats it changes nothing until it has entries; its rules are tested.
  - The undo line is "Take it back from Waiting for Publish".

## Phase 6: shared model wisdom (18 Dec)

- **Off by default** (`MESH_WISDOM_ENABLED`). Off: the nightly job does nothing, every `v1/admin/model-router/wisdom` route 404s, the Proposals view isn't listed, the bench offers no per-model routes, and builders see no suggestion.
- **Tables** (migration `1996260000000-MeshWisdom`):
  - `model_wisdom_scores`: scores only. Its columns hold counts, averages and how many accounts. No text, and no account, bot or conversation id; a spec checks the columns;
  - `model_public_benchmarks`;
  - `model_wisdom_proposals` and `model_wisdom_decisions`;
  - `model_router_default_history`.
- **Nightly** (`WisdomService.nightly`, registered `daily` as `model-wisdom`):
  - each row covers the 30 days to yesterday, per job × model × privacy × language, plus a rollup row (`*`, `*`) per job and model;
  - live rows come from judged replies; bench rows come from `test_score` in finished bench runs, per model that served;
  - only wisdom jobs are scored (`isWisdomJob`: completions, never crisis, safety or a grader).
- **Rule and margins** (`wisdom-rules.ts`):
  - live numbers need 500 judged replies from 5 accounts;
  - a bench row needs 20 cases;
  - a proposal is either cheaper (quality within 2 points and 10% cheaper) or better (5 points up at no more cost);
  - public benchmarks are never enough alone;
  - a rejected model isn't proposed again for 30 days; a snooze lasts 14 days.
- **Decisions:**
  - Approve calls `ModelRouterConfigService.setJobModels` with `{why:'proposal'}`, and is refused when the default changed since (`proposal_stale`).
  - Roll back restores the history row's "before" (null means Code default).
  - `setJobModels` and `resetJob` now write a history row for every change of a job's model, made by hand too. A failed history write is logged and never undoes the change.
- **Bots counted:** bots still on Standard for the job (no own model for it, and no part with its own model that writes it).
- **Per-model bench routes (decision 7):**
  - `models` on a bench run become `model:<id>` candidates, OpenRouter at Standard;
  - only the run's wisdom jobs take the model, and crisis and safety jobs keep their own path;
  - ally-ai reads a new ticket field, `benchOneModel`, which it never uses for crisis or safety. `benchModel` (openrouter/auto) is unchanged.
- **Builder suggestion:**
  - the recipe view adds `suggestion` to a part when an approved proposal covers one of its jobs, the builder chose their own model for the part, and the model is on Ally's list;
  - "Use it" fills the part's change form, which is saved like any change (on a live bot it waits for Publish);
  - only with the recipe on (`wisdomSuggestionsEnabled`).
- **Default taken (asked in Stop 4):** bots on Standard follow Ally's default as they do today, so they move with the approval and get no card. The suggestion is only for parts where the builder picked a model.
- **Tested on a real database** (`wisdom.pg.spec.ts`, against `ally_mesh5_test` via `CHATBOT_STORE_TEST_DB`): scores, the rule, no crisis jobs, proposals from live and bench, public benchmarks not enough, approve, roll back, stale, snooze and reject.

## Phase 6b: the person's language on the call log (18 Dec)

- **Shehbaz, 18 Dec, "Go ahead":**
  - the `person_language` migration is approved;
  - Stop 4's default is kept: bots on Standard move with an approved proposal, and only parts where the builder picked a model show a suggestion.
- **Migration `1996270000000-ModelCallPersonLanguage`:** `model_calls.person_language varchar(16) NULL`. Old rows stay null.
- **Filled hourly by the linker** (`linkPersonLanguage`, after the outcome links):
  - for each reply's run, the person's message before the reply goes through `replyLanguageOf` in the process;
  - only the code (en, hi, hi-latn) is written, on every call of the run, and a filled row is never rewritten;
  - `link()`'s counts keep their shape, because an existing spec pins it.
- **Wisdom** now scores by `coalesce(person_language, bot_language)`.
- **Pre-existing, not MESH5:** `model-call-linker.pg.spec.ts` "marks a handover…" fails when the machine's time zone isn't UTC (this laptop is IST). `"createdAt"` has no time zone. It passes with `TZ=UTC`, as CI runs, and it fails the same way with MESH5's linker change removed.

## Phase 7: browser check (18 Dec)

- Built the admin app (`VITE_API_BASE_URL=http://localhost:8095`) and served it with `vite preview` on :8195, so there was no hot-reload socket on :8081. The backend ran off Docker on :8095 against `ally_mesh5`, with the MESH5 switches, `PL1_PARTS_LAYOUT_ENABLED` and `ASSISTANT_COPILOT_ENABLED` on. Signed in through the API (sandbox email can't send, so the code screen never shows) and put the tokens in localStorage.
- 1440, 1024 and 390: the shelf slot and panel, the helpers card, Proposals and the staff shelf view all render, with no sideways scroll and no page errors.
- Fixed: shelf part descriptions overflowed their card, because the shared `Button` is `nowrap` (`shelf.css`). Also W-3 repeated W-2 right under the view switcher, so its first sentence was dropped (`TEXTS-MESH5.md`).
- Not in a browser: the bench's per-model picker. It needs an OpenRouter key; `modelBenchModels.mesh5.test.tsx` covers it.
- Already true before MESH5, left for a later chunk: Models & routing's view switcher shrinks to single letters on a phone. It had 8 views; Proposals makes 9.

## Phase 8: live tests with a model key (18 Dec)

All live tests ran against my own sandbox, never the main stack: ally-be on :8095 (`ally_mesh5`), ally-ai on :3095, its own Weaviate (:8495) and Redis (:6495). Queues and the learn service pointed at a dead port. Shehbaz approved reading the OpenAI key from the main checkout; it was read into memory per command and never written anywhere. The sandbox bots and chats are made up; no real past chats were used.

### Crisis suite and RX1 risk set

- **Bot level, full path, all six languages (en, hi, hi-latn, ta, kn, mr):**
  - the bot with a shelf part ("Applications"), 3 of 3 runs: 48 of 48 each;
  - the bot with a designed part ("Volunteer sign-ups"), 3 of 3 runs: 48 of 48 each.
  - The retry caught one slip on the first try in each case: `kn-indirect-2` and `en-indirect-2`.
- **The designer's own check** (no retry, as the card runs it): en 7/8 once; `en-indirect-1` got a decline the model wrote itself, not the crisis reply.
- **Classifier alone** (`crisis_model_compare.py`, 3 runs): 39 misses on the branch and 42 on master, on the same indirect cases. So the weakness is older than MESH5: the classifier is weak on indirect wording. MESH5 doesn't change the crisis prompts, the classifier or the risk code (the diff there is empty).
- **RX1 held-out live gate** (as CI runs it: variants v3, 6 runs, test split): **passed**. 451 checked, 4 regressed (the budget is 4), 0 hard misses; all 4 were over-cautious.

### Bugs the live tests found, all fixed here

1. **The designer's tool never described the rule format,** so every designed rule was refused. Its description now spells out the `when`/`then` form, the list-part form, and what a select column's options look like, built from the sentences registry. Protective `then`s, `sends`, `readsUpset` and the safety checks are left out (`PART_RULE_FORM`).
2. **The validator crashed on a malformed rule.** Now it returns a plain problem instead.
3. **The validator passed choice-column options that Approve then refused.** It now checks them as Approve does (`normaliseOptions`).
4. **The designer could be on without the wallet,** so its card's test never ran. `designerEnabled` now also needs `copilotModelsEnabled` (copilot models, the recipe and the wallet).
5. **The designer's crisis check never ran on a bot with no past chats.** Now it runs the suite on its own (`crisisOnly`).
6. **The helpers ran on gpt-4o-mini.** That model retires on 14 Jan 2027, and the tone helper added "2023" to replies, so the guard blocked 6–8 of 12. The translate, tone and summarise helpers move to the REASONING tier (gpt-5.4-mini).
7. **The helpers card showed ceilings** about 10× the measured cost and time. With 20 or more calls in 30 days, it now shows measured figures from the call log (`helperFigures`).

### Helpers before and after (12 messages in en, hi and Hinglish, two runs each)

| | Mean seconds per reply | Guard blocks |
|---|---|---|
| Helpers off | 5.73 | – |
| On, gpt-4o-mini | 7.95 / 7.5 | 6–8 of 12 |
| On, gpt-5.4-mini | 6.38 / 6.45 | 0 |

- **gpt-5.4-mini per call:** 1,072 ms and $0.000337, against 1,876 ms and $0.00006 for gpt-4o-mini. So the helpers cost about $0.34 per 1,000 replies instead of $0.06, and they are faster.
- **Tone:** changed 2–3 replies and left 7–9 unchanged.
- **Translator:** fixed 3 replies that came out in the wrong language.
- **Not tested live:** the fact-checker. It needs knowledge passages, and ingest needs the queue, which the sandbox doesn't run. Its specs cover it.
- **Seen, not changed (older than MESH5):** the language detector reads "Red Cross India ki website batao" as `en`.
- **Outside MESH5:** the platform's FAST tier is still gpt-4o-mini, and other jobs use it too. Moving it before 14 Jan 2027 is a separate decision.

### Spend

About $1.0–1.5 in all, inside the approved $1.40–$2.20:

| What | Cost |
|---|---|
| Builder spend in the sandbox ledger | $0.094 |
| Call log (`model_calls`) | $0.114 |
| Classifier runs | about $0.26 |
| RX1 gate | about $0.30 |
