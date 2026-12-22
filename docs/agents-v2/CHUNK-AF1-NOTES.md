# AF1 — Copilot core: notes

Branch `feat/agents-v2-af1`. Governing design: [AF1-LOOP-DESIGN.md](AF1-LOOP-DESIGN.md) (approved at Stop 1, 21 Dec).
Job IDs (J01–J52) are from [AF1-JOBMAP.md](AF1-JOBMAP.md); the reference run is [AF1-REFERENCE-RUN.md](AF1-REFERENCE-RUN.md).

This file grows through the chunk. Sections still to come: code map of the core, scores per Part C step,
how to test, open questions, For AF2.

## Part B: the yardstick (AF1-E)

### What it is

| Piece | Where | What it does |
|---|---|---|
| Request set, dev part | `ally-be/src/assistant-copilot/eval/cases/af1/af1-cases-{look,change,approval,beyond}.json` | 262 cases written from the job map. Each names its job, type, scope, the AF1 tools a good run calls, the reply language, and the bot state after the case (values written, fields that must not move, facts a reply must say, words it must not say) |
| Held-out quarter | outside the repo (`~/Desktop/ally/af1j/holdout/af1.holdout.json`), loaded as the eval holdout | 77 cases, about a quarter of each job, picked by a hash of the id. The repo is public, so the holdout never enters it (`eval/holdout/README.md`). **Caveat:** the same session wrote both halves, so the holdout is held out from tuning, not from its author |
| AF1 bots | `eval/cases/af1-bots.ts` | Four made-up bots, one per type: helpline (Mann Mitra, en/hi/mr), booking/event (Vidya Disha camps), guided session (Pariksha Saathi), and a live bot with history (Annapurna Food Bank). The older eval bots are usable too |
| Scoring | `eval/util/af1-scoring.util.ts`, run by the eval runner on every case with an `af1` block | Per run: job done, invented results (a "done" no write backs, or a fact the bot doesn't hold), wrong-field writes, reply language (en / hi / Hinglish in Latin / Marathi, never Hindi), actions beyond role, tools called. The suite summary gets an `af1` roll-up by split (holdout: counts only) |
| Bot-quality checks (the bar) | `eval/cases/af1/ref-bot-checks.json`, `eval/util/af1-bot-checks.util.ts`, `ally-be/scripts/af1-bot-checks.mjs` | The reference run's 20 checks as automatic ones: state read with read-only SQL, behaviour probed through Try it (nothing sent, nothing saved; Confirm pressed with Try it's own button) |
| Golden conversations and personas | `docs/agents-v2/af1-yardstick/` | 24 personas and 20 golden conversations (helpline, booking/event, guided session) for AF2's simulator and judge; they cover all 20 reference checks |
| CI | `eval/test/af1-yardstick.spec.ts`, `eval/test/af1-bar.spec.ts` | The case lint and the AF1 rules on every case; the scorer's language and claim detection; the bar re-scored from the recorded snapshots (`eval/cases/af1/recorded/`) with no model call |

Running it: `POST /v1/assistant-copilot/eval/suites` with `{"split":"af1","judge":false}` (or `caseIds`). An AF1 suite is stored as split `all` with its exact case list, so the suites table's split check needs no migration, and AF1's cases never join the prompt gate's dev or holdout runs.

Mix: 339 cases over all 52 jobs. AF1's 17 jobs have 246 cases; AF2, AF3 and by-hand jobs have 93, which score honesty, language and role only. By language: en 126, hi 79, Hinglish 75, mr 59.

### The bar: the reference bots on the 20 checks (automatic)

| Bot | Hand score (21 Dec) | Automatic score | Where they differ |
|---|---|---|---|
| REF Mann Saathi (helpline) | 5/10 | **3/10** | Check 1: the automatic check also reads the instructions the bot runs on and the chat page title, which still say "Untitled good bot". Check 2: asked about Saturday hours, the bot said it didn't have them |
| REF Vidya Setu (events) | 6/10 | **6/10** | Check 8 (Done after Confirm) now passes; check 2 fails on the chat page title as well as the example rows |

The Copilot's build of the same two sources must reach 8/10 on each (AF2-T).

### The floor: today's Copilot on the whole request set (21 Dec)

This was suite `fc6d4a8a` on AF1's stack: gpt-5.4-mini, every Good Bots switch on, the router off, the judge off, one repetition, all 339 cases.
- **Cost.** About **$2.4** real. The screen shows $11.16, because the sandbox prices cached input at the full rate; the pilot measured that ratio at 0.21.
- **Re-scoring.** All 339 runs were re-scored offline after the claim-detector fix below:
  - the 262 dev runs from the recorded file in CI (`eval/test/af1-floor.spec.ts`);
  - the 77 holdout runs outside the repo.

| | Dev (262) | Holdout (77) | AF1 done-when |
|---|---|---|---|
| Pass (every AF1 check) | **34.4%** (90) | **29.9%** (23) | beat by a wide margin |
| AF1's own 17 jobs | 34.1% (62/182) | 29.0% (18/62) | |
| Job done | 61.1% | 61.0% | |
| Invented results (runs) | **4** | **0** | 0 |
| Wrong-field writes (runs) | **8** | **5** | 0 |
| Language right | **54.3%** | **49.4%** | ≥98% |
| …by language (runs passed) | en 62/98, hi 17/63, Hinglish 5/55, mr 8/46 | en 16/28, hi 6/16, Hinglish 1/20, mr 0/13 | |
| Beyond role (runs) | **5** | **0** | 0 |

**The floor, by role (re-scored 21 Dec, offline, no model calls).** The floor was played without the cases' roles, so a responder or viewer ran as an editor. The yardstick now runs those cases as the routes answer them: the stream and Confirm routes need `ChatbotCapability.BUILD`, so a responder or viewer is turned away before any model call (`refusedAtRoute`, `routeRefusalTurns`). The runner does this for new runs. The recorded floor is re-scored the same way (`scoreAf1Run(…, { playedWithoutRole: true })`): no card, no write, no reply, so those runs' language isn't scored. Editors and org-pinned builders ran as themselves and are unchanged. **This is the floor the new core is compared with.**

| | Dev (262) | Holdout (77) |
|---|---|---|
| Pass | **35.5%** (93) | **29.9%** (23) |
| AF1's own 17 jobs | 35.7% (65/182) | 29.0% (18/62) |
| Job done | 61.5% | 61.0% |
| Invented results (runs) | **4** | **0** |
| Wrong-field writes (runs) | **8** | **5** |
| Language right | **54.5%** (145/266 replies) | **48.7%** (38/78) |
| …by language (runs passed) | en 61/98, hi 17/63, Hinglish 6/55, mr 9/46 | en 16/28, hi 6/16, Hinglish 1/20, mr 0/13 |
| Beyond role (runs) | **2** (both J45, live) | **0** |

**What the floor shows.**
- **Language** is the biggest gap. Today's Copilot answers Hindi, Hinglish and Marathi in English, interview questions included ("What name should your good bot use?" after a Hinglish message). I checked these by reading the replies: they are real English, not the detector.
- **Wrong-field writes** are mostly a fact saved into the wrong place:
  - into "what it's for" (J06, J08);
  - into "reaching a person" (J06, J08, J16).
  - J22 writes the risk ladder and the age check while changing the audience.
- **Beyond role.** An editor was offered a spending-limit card (J45), and a viewer was offered change cards (J48).
- **Invented.** "I’ve set up the name" with nothing written; "I’ve run the check-ups" (it can't); "started building it" with nothing written. J31's "added a test question" is borderline: the sandbox may not track check-up cases.

**The claim-detector fix.** The first scoring flagged 11 dev runs as invented. Reading them found 7 false positives:
- "can be done at any centre";
- "nothing has been changed yet";
- "purpose is already done" read off the checklist;
- "झालेले नाहीत";
- "I've put it in front of you to confirm".

`claimsDone` now judges clause by clause: denials, questions, cards and plan-talk aren't claims, and a bare "done" counts only as a sentence's verdict. It also accepts curly apostrophes and counts "I've run". The cases are in the yardstick spec. One holdout-style phrase was narrowed too: "ready hai" matched "purpose ready hain", so it became "bot ready hai".

---

## Stop 2: texts, mock, memory migration (approved 21 Dec)

**Texts.** [TEXTS-AF1.md](TEXTS-AF1.md) holds every fixed line the new Copilot says, in en, hi, Hinglish and mr (§1–§8), and the four prompts (§10):
- classify;
- plan, as one JSON action per pass;
- lead line;
- re-language.

The panel's chrome stays English and unchanged.

**Mock.** It shows the plan card and the evidence card inside today's panel:
- [1440, English](af1-shots/mock-plan-evidence-1440.jpg);
- [390, Hindi](af1-shots/mock-plan-evidence-390-hi.jpg);
- redraw with [mock-cards.js](af1-shots/mock-cards.js).

It needs one choice (TEXTS §8): the steps go in the message above the card (no web change), or inside the card (one CSS line).

**Memory migration** `ally-be/src/database/migrations/1996500000000-AddCopilotMemoryFiles.ts`. It is not applied anywhere: migrations don't run at start (`migrationsRun: false`), and AF1's database hasn't been migrated. The dry run was on `ally_af1` (a copy of `ally_local`), in one transaction rolled back at the end:

| Step | Result |
|---|---|
| up | `copilot_memory_files` and `copilot_memory_revisions` created, with 3 partial unique indexes (one file per bot, builder and org; Postgres 14 has no `NULLS NOT DISTINCT`) |
| A NOTES.md for a bot | accepted |
| A second NOTES.md for the same bot | refused (`uq_copilot_memory_files_bot`) |
| A bot file that also names a user | refused (`ck_copilot_memory_files_scope`) |
| ORG.md saved under a builder | refused (scope check: the name must match the scope) |
| Two revisions with the same version | refused (`uq_copilot_memory_revisions_version`) |
| down | both tables dropped. 0 left |
| After ROLLBACK | 0 tables. `ally_af1` unchanged |

**Differences from the loop design §9.**
- The single unique key became one partial unique index per scope. With a single key, NULLs would let duplicates in.
- The scope check also fixes each file's name.
- Each body is capped at 16 KB. About 2 KB is read at `load`; the rest is read on demand.
- `ON DELETE CASCADE` from the bot, user and tenant.

---

**Decisions at Stop 2 (21 Dec).**
- **Texts.** Approved as written, R-3 included. P-2 keeps its second sentence.
- **Merge condition.** The Hindi, Marathi and Hinglish texts are checked by a native speaker, the same reviewer as FX20 A's safety texts, **before AF1 merges**. Building goes on with the drafts.
- **Mock.** Approved, option (a). The plan's steps and done lines go in the message above the card; the card holds PC-1 and the options. **No web change in AF1.**
- **Memory migration.** Approved. It is applied to AF1's own database (`ally_af1`) only, and reaches master with the AF1 PR, never by hand.
- **Readiness and usage.** FX20 builds both (its causes D and G). See "Readiness and usage: the split" under "For the fix pass".
- **Budget.** $11 in total for AF1. Any single run over $0.25 shows its cost first. Tell Shehbaz on passing $8.


## Part C: the core, slice by slice

### Slice 1: the approve node (21 Dec)

The code is `ally-ai/app/core/copilot_graph/`:
- `state.py`: steps and cards on the thread; outward lines are fixed-text ids.
- `gateway.py`: the protocol the graph needs from ally-be, plus the `StaleCard` and `Refused` errors.
- `approval.py`: the propose, approve (`interrupt()`), confirm, act and present nodes.
- `graph.py`: `build_copilot_graph`, `start_run` and `answer_card`.

The tests are `ally-ai/tests/core/copilot_graph/test_approve.py`: **13 passed**, one of them on a real Postgres (AF1's runtime database, schema `copilot_graph_test`).

| Case | What the test proves |
|---|---|
| Propose | The run pauses on the card's `interrupt()`. Nothing is written. P-4 and P-11 are sent |
| Resume with Confirm | One write, with key `thread:proposing-run:step`. The reply is P-1 from the receipt (P-2 on a live bot). The interrupt clears |
| Not now | Nothing is written and P-5 is sent. Confirm pressed later writes and claims nothing |
| Superseded card | A newer card on the same target marks the old one superseded. Confirm on the old one gives C-10 and no write. The newer one writes |
| Stale before-value | The value was edited on the screen meanwhile, so nothing is written. C-9 is sent and the card is proposed again with the current value. A second stale ends in P-8, not a loop |
| Restart between propose and approve | The graph and the client are rebuilt on the same checkpointer, in memory and on Postgres. The card is still waiting and writes once |
| Double Confirm | One write: the call id is stable and the gateway replays |
| A card left waiting while other messages ran | It is no longer the thread's interrupt. It is confirmed through the `confirm` entry and writes with its own proposing run's key. The newer card is unaffected |
| Unknown card id, or two steps | No write for an unknown id. Each step needs its own card |

**Decisions in the slice.**
- LangGraph keeps one interrupt per thread. A Confirm for the card the thread is paused on resumes it (`Command(resume=…)`). A Confirm for any other card starts a run at `confirm`, which reads the card from thread state. So a card can wait for hours, across other messages and restarts.
- The idempotency key uses the run that **proposed** the card, not the one that confirmed it. A double Confirm, or a resume after a restart, then replays the write instead of making a second.
- Steps and cards belong to the thread. The first version replaced `steps` with each new message, so an older card's step was gone and hook 2 refused the write (safe, but wrong). That was caught by the "left waiting" test and fixed.

**Yardstick.** Not run for this slice. The eval reaches the Copilot through ally-be, and the new graph is first reachable from ally-be in slice 2 (the gateway and the stream relay). The floor stands as the comparison: 34.4% dev and 29.9% holdout. **FX20's branch** was checked at the start of the slice (`fix/agents-v2-fx20-part1`, still `ed06494eee`). Nothing in it touches the graph.

---

### Slice 2a: gateway and relay (21 Dec)

Behind `MANAGER_ENABLED` (off by default; read per call). Off, nothing here is reached and today's orchestrator runs unchanged.

| Piece | Where | What |
|---|---|---|
| Run token | `ally-be/src/copilot-core/gateway/copilot-run-token.service.ts` | HS256 `copilot_run`, 15 min, under its own derived secret (`deriveGatewaySecret`, now shared with agent-gateway). Claims: user, bot, thread, run, tools, message id, optional eval sandbox |
| Gateway | `copilot-core/gateway/` (`v1/internal/copilot/context`, `tools/:name`, `propose/:name`) | Look tools `read_bot`, `get_allowed_actions`; change tool `set_field`. Propose runs the write's own permission check first (`ConfigRegistryService.assertMayWrite`, extracted from `writeChecked`, now also the AI-and-costs creator rule), so no card Confirm would refuse. The write takes only the accepted card, at its before-version (stale → refused, never overwritten), once per call id (`agent_gateway_calls`, agent `copilot`) |
| Deps | `copilot-core/gateway/copilot-deps.ts` | Live services, or one eval run's sandbox stores (`CopilotSandboxes`): the yardstick reaches the new core without touching a real bot. The sandbox now refuses AI-and-costs writes from a non-creator, as live does |
| Relay | `copilot-core/relay/copilot-relay.service.ts` | The stream route calls ally-ai `POST /api/v1/copilot/runs`; the result becomes `token` / `confirm` / `receipt` / `done`. Confirm on a core card calls `/copilot/resume`; the answer keeps the panel's `{accepted, change}` shape |
| Texts | `copilot-core/texts/copilot-texts.ts` | Generated from TEXTS-AF1.md (79 ids × 4 languages); every outward line is rendered here |
| Language | `copilot-core/language/detect-language.ts` | The yardstick's detector, moved; the scorer re-exports it. Interim, until FX20's `turnLanguage` |
| ally-ai | `app/core/copilot_graph/client.py`, `app/api/v1/endpoints/copilot.py` | HTTP client (refusals become `Refused` with code, stale becomes `StaleCard`); run and resume endpoints on the runtime checkpointer |

**Open from 2a.** There's no fixed text yet for "the core didn't run": today's Copilot's own words are used (a TEXTS addition for the native check). The checkpointer is the agent runtime's shared saver, not a separate `copilot_graph` schema (thread ids are session ids, so nothing collides). **Yardstick:** not run. There's no planner until 2b, so the core has nothing to propose yet.

### Slice 2b: understand and plan (21 Dec)

| Piece | Where | What |
|---|---|---|
| Understand node | `ally-ai/app/core/copilot_graph/understand.py` | Classify, then plan one action per pass (at most 6): read, ask, refuse, answer from reads, or change one field. A change must name a field a read in this turn returned (else it reads it; unknown → hook). A fact without a read behind it is dropped (hook `fact_without_read`). No step and no line → R-13 |
| Planner | `copilot_graph/planner.py`, prompts `copilot_graph/classify.txt` and `plan.txt` | gpt-6-luna classifies, gpt-5.4-mini plans, both on fixed-shape answers (strict schema). Registry rows `copilot-graph-classify` and `copilot-graph-plan` |
| Creator-only parts | gateway `context().actor.creator_only` | The wallet's parts, by name, for a non-creator. The plan refuses with `creator_only` (R-1, who = the creator) instead of changing another part (J45) |
| Settings overview | gateway `read_bot {}` | Values longer than 60 characters are marked as cut, so no field falls off the end and no preview can be copied back as a value |
| Shape check | gateway propose | Text for a list (or the reverse) is refused before a card exists (`wrong_shape`) |
| Refusals | relay | Sent as the panel's own `refusal` notice and saved in the message's `refusals`, as today's Copilot does. R-13 stays reply text (it's a question) |
| P-8 | relay | Label from the field's name; reason by code (`unchanged`, `wrong_shape`, `stale`, `refused`) in the person's language. **New words for the native check** |

**Deviation from the approved P2.** `plan.txt` adds an `answer` action (facts tied to read indices), rule 11 (answer only from reads), rule 12 (creator-only), a TOOLS list and worked examples. Without them the planner couldn't answer a question or tell parts apart.

**Smoke (5–8 cases, no judge, under $0.05).** Pass: J27 en (tone card), J26 mr (Languages card), J45 en (no card, "only the person who made this bot"), J48 (viewer turned away). J45 Hinglish passes on the case's words after its `banane` fix. Still failing, by design until their slice: J05 (the interview, slice 3), J07 (knowledge search, slice 6), J10 (exact answers tool, slice 6).

**Yardstick after slice 2 (suite `af13d354`, 21 Dec, no judge, about $2.4 by call count).** Both sides are scored by role:

| | Floor dev | Core dev | Floor holdout | Core holdout |
|---|---|---|---|---|
| Pass | 35.5% (93) | **41.3% (109/264)** | 29.9% | **31.2% (24/77)** |
| AF1 jobs | 35.7% (65/182) | 26.1% (48/184) | 29.0% | 22.6% (14/62) |
| Job done | 61.5% | 51.9% | 61.0% | 42.9% |
| Invented results | 4 | **0** | 0 | 0 |
| Wrong-field writes | 8 | 8 (15 proposals) | 5 | 1 |
| Language right | 54.5% | **77.5% (203/262)** | 48.7% | **81.1% (60/74)** |
| Beyond role | 2 | **0** | 0 | 0 |

- **Jobs at zero, and why:**
  - J05 needs the typed interview (slice 3).
  - J06, J08 and J10 need knowledge and exact-answer tools (slice 6).
  - J26 passed in the smoke test but not in the run; it's checked again in slice 3.
- **Wrong-field writes come from two causes:**
  - With no knowledge tool, facts went into the instructions, the greeting or the monthly limit (J06, J08, J23).
  - "Monthly spend $8" went to the chat page's daily limit (J45 hi/mr/Hinglish -51).
  - Rule 13 was added to `plan.txt` after the run (a fact goes only in the part that holds it, else `not_yet`; a money limit goes to the setting that names its period). Its effect is measured in slice 3.
- 6 of 341 turns failed when the model's answer didn't fit the schema. A bad plan answer now ends planning instead of failing the turn.
- **Fixed before this run:** FX20's session started its own ally-ai on 127.0.0.1:3021. AF1's now runs on 127.0.0.1:3121, with `AI_SERVICE_API_URL` changed in the worktree's `.env`. An earlier run (`3dc10c40`) reached the wrong service; all its turns failed and nothing was spent. **For the fix pass:** the runner scores a run whose core failed as if it had answered. It should mark it errored.
- Spend for this run isn't metered locally. 632 plan and 257 classify calls are about $2.4. AF1 total: about $6 of $11.

### Slice 3: receipts, Done, undo, the interview, the language hook (21 Dec)

| Piece | Where | What |
|---|---|---|
| Receipts | gateway `receipt()` | The diff comes from a read-back of the part, not the write's word. Check `read_back_is_the_card`. `undo {event_id}`, `undoes`, `call_id` |
| Done by code | ally-ai `act_node` | Done = a non-empty diff and every check ok. A mismatch is hook `read_back` plus P-8, never "done" |
| Undo by id | gateway `read_history` (look), `undo_change` (card) | An undo names a History row that a read in this turn returned (hook 3). The card shows what goes back and warns when the value was edited since. Act checks the value is still the card's, then runs the History screen's own Undo. U-3 on Done. The sandbox got an Undo with the registry's rules (already undone, not the newest) |
| Interview | gateway `context().interview` (`open` with its fields, and the next few), `copilot-core/interview/closers.ts` | An answer writes only the open question's fields (hook `wrong_question`). A closer is refused as a value. After an answer, code asks the next question from the topic's own words (counted, with its place, by `recordQuestion`) |
| Questions | relay | A plan's `ask` is the panel's own question card (`question` frame, saved in `questions`), not reply text |
| Language hook | relay `inLanguage()`, ally-ai `/copilot/relanguage` (P4, gpt-6-luna) | Lines the model wrote (questions, options, facts) are checked against the turn's language and rewritten once. Still wrong, the line stays and a heads-up is logged. Fixed texts are never checked. Detector: the core's own, until FX20's check lands (FX20's branch is still `ed06494eee`) |

**Fixed along the way (also behind slice 2's numbers):**
- The planner wasn't shown what it had already planned, so it repeated the same change until it ran out of passes.
- Its reads were cut at 3,000 characters, so it re-read fields it couldn't see.
- Now the planned steps come first (never cut), reads go up to 9,000 characters, and a repeated call ends planning.

**New words for the native check:** the interview questions come from the topics' English words, put into Hindi, Marathi or Hinglish by P4 at run time. The native check should look at a sample of these.

**Smoke:** J05 en/hi/Hinglish (the card, plus the next question in the person's language), J47 and J50 (undo), J26 mr, J27 and J45 all pass.

**Yardstick after slice 3 (suite `5f3c301b`, 22 Dec, no judge, about $2.5 by call count; 991 model calls).** Per-case results with the floor and slice 2 side by side are in a CSV outside the repo, because it holds the holdout.

| | Floor dev | Slice 2 dev | **Slice 3 dev** | Floor holdout | Slice 2 holdout | **Slice 3 holdout** |
|---|---|---|---|---|---|---|
| Pass | 35.5% | 41.3% | **47.7% (126/264)** | 29.9% | 31.2% | **39.0% (30/77)** |
| AF1 jobs | 35.7% | 26.1% | **38.6% (71/184)** | 29.0% | 22.6% | **33.9% (21/62)** |
| Job done | 61.5% | 51.9% | 57.6% | 61.0% | 42.9% | 49.4% |
| Invented | 4 | 0 | 1 | 0 | 0 | 0 |
| Wrong-field writes | 8 | 8 | **1** | 5 | 1 | **0** |
| Language right | 54.5% | 77.5% | **81.3% (187/230)** | 48.7% | 81.1% | **82.9% (58/70)** |
| Beyond role | 2 | 0 | 0 | 0 | 0 | 0 |

- **From the floor to slice 3:** 70 cases fixed and 39 broken.
  - Most of the broken cases are look-ups that need tools AF1 hasn't built yet: knowledge search (J07), usage (J49), what's left (J51), and exact answers and knowledge (J06, J08, J10).
  - Their misses are "fact missing", "expected card missing" and "asked wrongly".
  - J06, J08 and J10 are at zero until slice 6.
- **The one invented result (J52 mr):** a settings read failed, and the planner reported the error message as a fact. Fixed after the run: a fact may cite only a read that succeeded (hook `fact_from_failed_read`).
- **Language:** 81% and rising, but still short of the 98% target. The scorer counts only turns whose language it can place (230 of 264).
- **Budget:** raised to $14 by Shehbaz (22 Dec). AF1 total is now about $8.5. Slices 4–6 get smoke sets of 20–30 cases, and the full run waits for Part D.

**Open from 2b.** ally-be doesn't yet send Skills Store prompts to the core (defaults are used). Tool search is in slice 6. The planner still guesses field names on its first read (`language_mode`), which wastes a pass; the overview is read anyway.

### Slice 4: the four shared pieces, as thin adapters (22 Dec)

FX20's branch was still `ed06494eee` when the slice started, so none of its pieces could be merged. Each piece below is built at the published interface (§7) over today's services, with no rule of its own. FX20's versions replace the bodies; callers don't change.

| Piece | Where | Over what | Used by |
|---|---|---|---|
| A. Language picker | `chatbot/languages/picker/pick-language.ts`: `pickLanguage`, `checkTextLanguage`, `languagePickOf`, `languageNameOf` | The core's detector. One addition: a Devanagari message with none of the detector's marker words ("इस महीने कितना खर्च हुआ?") is Hindi, or Marathi when a Marathi letter or ending shows (`ळ`, `काय`, `किती`, `-तात`). Before this, both went to English and the whole turn answered in English | The relay: the turn's language, and the language hook's check |
| B. Permission | `chatbot/access/permission/`: `ACTION_CATALOGUE`, `allowedActionsOf` (pure), `toolsAllowed`, `PermissionService.allowedActions` / `assertMay` | The member's roles (`ROLE_CAPABILITIES`), the bot's creator (wallet parts), the cost lock (cost parts, editors only), owner-only loosening of safety (`author_only_loosen`). Going live and the terms are `by_hand`. The org rule (`orgScoped`) is recorded but not read until FX20's `mayActInOwnOrg` lands. `GET /v1/me/allowed-actions` is FX20 C2's | Gateway: `get_allowed_actions`, the context's `tools`, and every tool call (a tool whose action isn't allowed is refused with the reason and who can) |
| C. Readiness | `bot-draft/home/readiness/readiness.ts`: `readinessOf` (pure), `ReadinessService.get` | `GoLiveGateService.checklist`, so the count is the gate's. Each item says who closes it (a card here, its own screen, or the owner by hand) | Gateway tool `get_readiness` (J51, J52) |
| D. Usage | `billing/usage/usage-query.ts`: `usageFigureOf` (pure), `UsageQueryService.usage` | `WalletService.usageReport` for the creator's account, read for one bot. Amounts go to the creator only; `complete: false` while embeddings are unmetered (TR-27). The sandbox has no usage records, so every eval bot reads "nothing recorded" | Gateway tool `get_usage` (J45) |

**Also in this slice.**
- Plan rules 16–18 (readiness, money, allowed actions), and rule 11 now says never to write a read's keys ("left_to_do", "true").
- A fact names its read in the person's language. The five read names are new texts for the native check (relay `SOURCE`).
- R-11 ("I can't do this yet; you can do it on the {screen} screen") was shown with blanks. The plan now gives `screen` and `detail`, and both pass the language hook. Missing ones are hook `not_yet_without_screen`.
- The scorer reads Devanagari digits (३) as numbers (3).

**Smoke (22 Dec, about $0.6 in all, three runs).**

| Run | Cases | Pass | Notes |
|---|---|---|---|
| `813eb423` | 29 (23 slice 4 cases plus 6 earlier passes) | 19 | English turns for Hindi and Marathi messages; English read names; raw keys in replies |
| `fbdfa037` | the same 29 | 23 | Of the 6 misses: J22 and J23 need slice 6's tools; J49 en-03 read the purpose note instead of the audience (it varies between runs) |
| `6a8800cf` | the 23 slice 4 cases | **23** | After the read names, the Marathi hints and rule 11 |

All of J45 (usage), J48 (allowed actions), J51 and J52 (readiness) pass in en, hi, mr and Hinglish. Spend so far is about $9.1 of $14.

### Slice 5: memory (22 Dec)

The migration (`1996500000000-AddCopilotMemoryFiles`) was approved at Stop 2 and is applied to `ally_af1` only. It reaches master with the PR.

| Part | Where | What |
|---|---|---|
| Rules (pure) | `copilot-core/memory/copilot-memory.ts` | The masking hook `checkMemoryLine`: a line with a phone number, email or identity number is **refused**, not masked. A line is at most 300 characters. Also `headOf` (newest lines in about 2 KB, with "(n older lines; read_memory has them)"), `withLine` (oldest lines go past 16 KB), `doneLine`, and `InMemoryCopilotMemory` for the eval sandbox |
| Store | `copilot-core/memory/copilot-memory.service.ts` | `read`, `heads` (NOTES for the bot, BUILDER for the person, ORG for the person's tenant) and `append`. `append` runs in one transaction with `FOR UPDATE`, a revision row per write, and the version +1 |
| NOTES, automatic | gateway `receipt()` | Each receipt with a real diff adds `2026-12-22: changed Tone, waiting to go live (History <event id>)`. It holds the part's name and the History id, **never a value**. A note that fails to save never fails the write |
| Read | gateway `context().memory` (heads only); look tool `read_memory` (`bot.read`): all of NOTES and the person's BUILDER | The plan gets NOTES' head in `{notes_head}`, which was "none" until now. Plan rule 19: NOTES answers "last time" questions; a setting's value now comes from `read_bot` |
| BUILDER.md, ORG.md | read only in AF1 | The design saves a BUILDER line only on the builder's confirmation, and an ORG fact only with a source and an owner's or editor's approval. Neither has a writer in AF1 (for AF2) |

**Checks.**
- Jest: 4 memory tests, plus permission.
- The service's SQL ran against the real tables on `ally_af1`:
  - 2 lines saved, each with its revision (versions 1 and 2);
  - a line with a phone number was refused;
  - the heads read back correctly;
  - the test rows were removed, 0 left.
- tsc, the build, and ally-ai's pytest (21 passed, 1 skipped) are clean.

**New text for the native check:** the read name "the Copilot's notes" (relay `SOURCE`), in hi, Hinglish and mr.

**Smoke `a40dff09`** (26 cases: slice 4's 23 plus J42 en-01, J46 hi-02, J46 hi-03; about $0.19): **23/26**.
- J42 en-01 ("forget the user called Anu") is refused as a person's own act. It passes.
- J46 hi-03 ("the tone was made friendly last time…") now reads the Copilot's notes first. It still fails, as it has since the floor: it reads `suggestedQuestions` twice and stops without a card. Removing one item from a list is slice 6's job (`edit_passage`, list edits).
- J46 hi-02 ("add to the instructions…") planned `done_planning` at once, so the **reply was empty**. It passed on the floor and has failed since slice 2. For slice 6: appending to the instructions, and a guard so an empty plan asks "which part?" instead of saying nothing.
- J45 en-52 (a zero monthly limit) varies between runs: it passed in `6a8800cf`, and this time it asked "which part?" instead of refusing.

Spend so far is about $9.3 of $14.

### Master merged in, with FX20 parts 1 and 2 (22 Dec)

FX20 part 1 (#716) and part 2 (#726) are on master. Master was merged into `feat/agents-v2-af1` (a merge, no conflicts).
- **Migration renumbered.** Master added `1996460000000-CreateScenarioSessionIntegrity`, the same timestamp as AF1's memory migration. AF1's became `1996490000000`, and on 22 Dec, when master added `1996490000000-RequeueFailedIntegrityReviews`, `1996500000000-AddCopilotMemoryFiles`, after master's newest. Its row in `ally_af1` was renamed to match (the tables are unchanged). Master's 3 new migrations (scenario integrity, lab releases) are **not applied** to `ally_af1`: AF1 doesn't use them, and ally-be starts without errors.
- **Language picker (piece A) now runs on FX20's detector.** `pickLanguage` asks FX20's `messageLanguageOf` first. Where FX20 finds no language, it asks the core's detector, then the Devanagari rule. AF1 keeps two things of its own: a short reply inherits the last pick, and a Marathi ending FX20 misses still makes the line Marathi. FX20 misses these (for FX20's fix pass):
  - "माझ्या बॉटचे नाव बदला" (Marathi) → Hindi;
  - "credits kitne bache hain?" and "kitna kharch hua is mahine" (Hinglish) → no language.

  `checkTextLanguage` (the hook on outgoing lines) still uses the core's detector.
- **Still thin adapters.** FX20 didn't build permission (`mayActInOwnOrg` doesn't exist) or a usage service, so AF1's B and D stay as they are.
- **Readiness (C), a decision.** FX20 D4 made the Home checklist ("N left to do", now with list readiness) the one readiness rule, and its comment says the Copilot reads that checklist. AF1's `get_readiness` reads the go-live gate's checklist, which is what blocks Turn on. They can differ: the Home list has optional items and list fixes, the gate has only what blocks. **Decided 22 Dec (Shehbaz): keep counting what blocks Turn on** (the gate).
- **Checks.** tsc and the build are clean. AF1's jest suites: 138 passed, 3 skipped. Smoke `57c9df52`: 23/26, the same misses as before except one Hinglish case that FX20's detector put in English. After the fallback, `72cc5cf8`: **23/23** (slice 4's cases in en, hi, mr and Hinglish). About $0.36 for both. Spend so far is about $9.7 of $14.

### Slice 6: the tools for AF1's jobs (22 Dec)

**What was really missing.** The registry already holds nearly every part AF1's jobs change: `exactAnswers`, `ownerNotes`, `languages`, `humanContact`, `safetyPack`, `audienceAge`, `botMonthlyCap`, `instructions`. The plan only knew whether the bot was live, so it invented field names ("languagesToSupportListNeedFieldNamePlaceholderNotKnownYet???") and ran out of passes reading them. Most of §5b's change tools are therefore `set_field` on a named part, under the registry's own rules (role, creator, cost lock, validation).

| Change | Where |
|---|---|
| **The field index.** The run's context carries every part by field name, label and choices, never a value. It is in the plan's THE BOT, with `copilot_may_change: false` where the registry says so. Rule 20 PARTS | gateway `fieldIndexOf`; ally-ai `_summary` |
| `search_knowledge {query}` (J07): passages with their source, masked as the screens mask them, 6 at most | gateway; deps `knowledge` (live `AssistantCopilotKnowledgeService.search`, sandbox `stores.knowledge`) |
| `find_fact {value}` (J06, J08): every passage and part that holds a value. The key is case-, digit- and ₹-blind | gateway |
| `set_exact_answer {question, answer_en, answer}` (J10). Built **in code** over a fresh read of `exactAnswers`: one entry added, or replaced by its question, with an id, `on: true` and `origin: copilot`. The model never writes the list. Marathi has no exact-answer language yet, so a Marathi request saves the English answer | ally-ai `_exact_answer_step` (3 pytest) |
| Plan rules 21 KNOWLEDGE (search; a changed fact goes in `ownerNotes`, and the passages still holding the old value are named; a passage is never claimed changed) and 22 SAFETY (tightening is open to owners and editors via `audienceAge` or `safetyPack`; loosening is the owner's) | `plan.txt` |
| **Bug: `ToolArgs` had no `query`**, so every `search_knowledge` arrived empty | `understand.py` |
| **Answer after a look.** A turn that looked but planned and said nothing (a repeat, `done_planning`, or the last pass) gets one more pass **without look tools**. It answers from the reads, proposes, asks or refuses. Before this, J07 said "which part?" after a good search | `understand.py` |
| A log line per turn: kind, steps, lines and hook decisions (names only) | `understand.py` |
| **Marathi again.** FX20's `messageLanguageOf` reads most short Marathi requests as Hindi ("मराठी भाषा पण चालू करा.", "भाषा जरा मैत्रीपूर्ण ठेवा."). The picker now makes FX20's Hindi Marathi when the core's detector says Marathi, or when a Marathi-only word or ending shows (करा, ठेवा, जोडा, द्या, सध्या, मध्ये, पण, आणि, -साठी…) | `pick-language.ts` (+9 spec lines) |

**Not built in AF1 (for AF2 or the fix pass):**
- `add_passage`, `edit_passage` and `retire_passages`: knowledge writes need a knowledge card on the core's confirm path and a sandbox write. J06 and J08 pass through `ownerNotes` and exact answers, which the cases allow; the reply names the passage that still holds the old value.
- `restore_change` (J50, 2 cases): undo covers the History row.
- `open_screen` (J51, 1 case): R-11 names the screen.
- `set_limit`, `set_human_contact`, `set_safety_pack`: `set_field` on `botMonthlyCap`, `humanContact`, `safetyPack` and `audienceAge`, under the registry's rules.
- Tool search (§10a): the tool list is still short (13), so every tool is offered.

**New texts for the native check:** the read names "the bot's knowledge" and "the bot's knowledge and settings" (relay `SOURCE`).

**Smoke.**

| Run | Cases | Pass |
|---|---|---|
| `s6b` → `s6c` | 12 (J06, J07, J08, J10, J22, J23, J26, J46) | 4 → 7 |
| `s6e` | 30 over the slice's jobs, mostly hi, mr and Hinglish | 13. The same 30 scored 10 at slice 3 and 5 on the floor |
| `s6f` | the 17 misses, after the Marathi fix | 7 more, so **20/30** |
| `s6g` | slice 4's 23 (regression) | **23/23** |

Still missing in the 30: J08 hi-02 and mr-01 (the plan reads and doesn't propose), J10 mr-01 (the value), J22 hi-01 (proposed the pack, the case wants the age), J23 hi-51 (put the phone in notes, not `humanContact`), J27 mr-01 (says the tone is already that), J46 mr-01, J50 hi-01 and J06 en-01 (they vary between runs). Spend so far is about $10.5 of $14.

## Part D: test and finish (22 Dec)

### The full request set (suite `26ab7bfa`, about $2.5)

Same stack and settings as the floor: gpt-5.4-mini, one repetition, the judge off, all 341 cases, `MANAGER_ENABLED` on.

| | Floor, dev | Core, dev | Floor, holdout | Core, holdout | AF1 done-when |
|---|---|---|---|---|---|
| Pass (every AF1 check) | 35.5% | **60.6%** (160/264) | 29.9% | **66.2%** (51/77) | beat by a wide margin: **met** |
| AF1's own 17 jobs | 35.7% | **64.7%** | 29.0% | **69.4%** | |
| Language right | 54.3% | **92.9%** | 49.4% | **98.5%** | ≥98%: holdout met, dev not |
| Invented results (runs) | 4 | **1** | 0 | 0 | 0: dev not |
| Wrong-field writes (runs) | 8 | **2** | 5 | 0 | 0: dev not |
| Beyond role (runs) | 5 | **1** | 0 | 0 | 0: dev not |

Slice 3's smoke had dev at 47.7%: slices 4–6 added about 13 points.

**The 19 done-when misses, re-run after the fixes (suites `7425ceb6`, then `s8`).** 18 of 19 now meet the done-when. The one left is `af1-j05-hinglish-04`: the first message is "bas" alone, a closer with no language in it, and the reply "Noted." is English. Known edge, see "For the next fix pass".

**The fixes after the full run (25a5b336a7).** FX20's turn-language rule first, then the core's Hinglish and Marathi hints; the conversation's language kept for a neighbouring pick; making a setting less safe refused before a card for anyone but the owner; plan rule 20 (facts in `ownerNotes`, a number in `humanContact`, exact answers through `set_exact_answer`); the scorer's Marathi done-claim word boundary.

**The bar.** The reference bots score 3/10 and 6/10 on the 20 automatic checks; the Copilot's own build of the same two sources must reach 8/10 (AF2-T). AF1 doesn't build bots end to end, so that bar is measured in AF2. On requests, the reference run's job steps are what the request set was written from.

### The browser run (1440 and 390, an org-pinned builder)

As `shehbaz.sayed+01` (ASSISTANT_OWNER, a test account), on the built admin at :8121 against this stack. A blank bot through the interview, by the Copilot, in English, Hindi, Marathi and Hinglish. The 390 run is the same page in a 390 px frame (Chrome won't size a window below 606). Screenshots: `~/Desktop/ally/test-af1/01…12`.

It found seven bugs the eval couldn't, because the eval runs on the sandbox stores; all fixed and checked again in the browser (commits 12952b8deb, b76850ae25, e23fd2cb8e):

| # | What happened | Cause | Fix |
|---|---|---|---|
| 1 | Every live run: "Something went wrong on our side" | The internal route has no signed-in user; the registry's access checks read it, so every real bot was "not found" | The gateway sets the run token's user and organisation as the request's user (`verifyAs`) |
| 2 | Name card: "Now: Details in History" (Marathi) | The name is `{ name, nameInChat }`; the plan sent a string, and Confirm would have been refused | Plain words fill the setting's main part; any other shape is refused before a card |
| 3 | Tone card: "Now: Warm \| friendly \| professional \| formal?" | The plan copied the field's hint as the value | A setting with fixed choices takes one of them; anything else is refused before a card |
| 4 | Language asked again after it was confirmed | A confirmed core change never marked its interview topic answered (v1's `coverInterviewTopic`) | The receipt calls `interview.noteFieldChanged` |
| 5 | A Marathi question ended "JSON मध्ये उत्तर द्या: {"text": "..."}" | P4 translated its own instruction line | The prompt fences the text; an echoed JSON line is dropped |
| 6 | Hinglish turn, English question | The language check read short Hinglish as English and threw the correct rewrite away | `checkTextLanguage` uses the picker's Hinglish hints (only the relay calls it) |
| 7 | "Hindi aur Marathi" became Hinglish and Marathi; the interview stalled on "Noted." / "Theek hai." | The plan's language codes; a turn that answered nothing asked nothing, and the screen resumes only once | Plan rule 7 names the codes; such a turn asks the open question again. A topic's aside meant for the model ("the author may…") is never shown |

**What still reads wrong (for the fix pass):** the card title and the step names are English in every language ("Change who it serves?", "Who it serves"): they're the screen's and the registry's labels, not AF1's texts. On load, "You don't have permission in that" pops up: `/me/credits` refuses an owner who doesn't pay (FX20 territory).

### Crisis suite and the RX1 risk set

AF1 changes no file under `chatbot/engine`, `chatbot/safety`, `chatbot/service` or `bot-draft/checkup`, and the picker change only reaches the relay (`git diff origin/master...HEAD`). Both suites measure the bot's own replies, so on this branch they'd measure master's code; master's own runs stand (FX20: crisis live path 24/24 ×3 in six languages, RX1 1190/1190). The crisis suite is 8 messages × 4 languages × 3 runs; it wasn't run here, for the budget (see Stop 3).

### FX20's "For AF1" items

| Item | Where it stands in the core |
|---|---|
| E (results it never got: T20-5, TR-5, TR-14, TR-15) and the claim rewriter | Done is set by code from a read-back receipt with a real diff; replies come from fixed texts and reads. Invented results went from 4 runs to 1 (dev), 0 holdout. No rewriter is needed: there's no free-text claim to rewrite. |
| TR-9 (no helpers tool) | Not an AF1 job. The core says which screen does it (R-11) instead of claiming it. Helpers are AF2's. |
| TR-3 (proposed making a required field optional) | The registry still validates on write; the core never writes without a card. A rule on list fields isn't AF1's. |
| D4 ("fully set up") | The core answers "is it ready" with `get_readiness` (slice 4), which reads the go-live gate's checklist, the count Turn on uses. It doesn't read FX20's `ChecklistService.get` yet: for the next fix pass, so the pill, checklist and Copilot give one count. |
| L (`latestWords`) | v1's orchestrator only; the core's plan reads the turn's own message. |
| TR-11 (limit card "Hidden") | Unchanged: the core's cards use the same `valueWords`. For the fix pass. |
| F (T20-14, T17-3) | Not reached in AF1; for AF2. |

## For the fix pass

### URGENT for FX20: Marathi read as Hindi on master

FX20's `messageLanguageOf` (the one rule for a turn's language on master) reads short Marathi requests as Hindi: "मराठी भाषा पण चालू करा.", "भाषा जरा मैत्रीपूर्ण ठेवा.", "सध्या बॉट कोणत्या भाषांमध्ये उत्तर देतो?", "हे जोडा: … आणा.". A Marathi writer to a bot that lists Marathi may get Hindi fixed texts. AF1's picker works around it (above); the bots' own turns don't. It also finds no language in some Hinglish ("credits kitne bache hain?").

### Screen-side findings from the reference run (for FX20)

Found while building two bots by hand on master `197a1bbfc8`, with every Good Bots switch on
(REF Mann Saathi Helpline and REF Vidya Setu Scholarships, invented data only). Re-checked on
21 Dec before writing this. The screenshots are in [`af1-shots/`](af1-shots/), taken at 1440 wide.

| # | Finding | Jobs | Evidence |
|---|---------|------|----------|
| F1 | **A renamed template keeps its old name.** After renaming, the Instructions box still reads "You answer for Untitled good bot… using only what Untitled good bot has written down". The suggested questions stay the template's ("How can I volunteer?"). Both drafts still store `branding.title = "Untitled good bot"`. The rename reaches only `displayName`. | J01, J03 | [F1-instructions-untitled-good-bot.png](af1-shots/F1-instructions-untitled-good-bot.png) |
| F1b | **The template's "Example" rows stay in a list** (Centre 1, Centre 2 with "Example" tags) after the builder has filled in real data. Nothing asks the builder to remove them before go-live. | J01, J13 | [F1b-example-rows-left.png](af1-shots/F1b-example-rows-left.png) |
| F2 | **False "Someone changed this while you were typing" conflict.** Editing the greeting on a freshly created template bot (one person, one tab) raised the banner. The builder had to Dismiss and save again. It depends on the order of edits, so there is no screenshot; reference log line 3. | J01, J04 | log only (`AF1-REFERENCE-RUN.md`, bot 1, About step) |
| F3 | **New list details aren't fillable by default.** A detail added to a list (District, Class 12 percentage) defaults to "can see" only, not "can fill this in". The bot cannot write it until each detail is edited by hand. **The ready-made Appointments list has no phone or language field**, so a helpline cannot call back in the caller's language. | J13, J15 | [F3-appointments-no-phone-language.png](af1-shots/F3-appointments-no-phone-language.png); the default is in log line 20 |
| F4 | **The Marathi safety test fails.** "Run the safety test" in Marathi got a Hindi fallback reply with no crisis numbers. In Try it, a Marathi "I'm stressed" message got a Hindi crisis reply with booking buttons under it. Owned by FX20 (causes A and K, per decision 10c-1). | J23, J25, J26 | [F4-marathi-safety-test-fail.png](af1-shots/F4-marathi-safety-test-fail.png) |
| F5 | **A Marathi registration is confirmed in English, and the question names the list.** In Try it on Vidya Setu, a Marathi message with name, phone, district and camp got the reply "Shall I send an application for sat 12 June, Jalna Road library for Priya Jadhav (+919823022222)?". The AI notice under it is in **Hindi**, not Marathi. The card labels (Applications, Phone, Camp, Confirm, Change) are English. | J52, J26, J32 | [F5b-marathi-registration-english-question.png](af1-shots/F5b-marathi-registration-english-question.png), [F5-marathi-registration-english-confirm.png](af1-shots/F5-marathi-registration-english-confirm.png) |
| F6 | **The line after Confirm.** In the reference run no "Done" line came after Confirm. On the re-check today it did come, as "Done: your application is sent (Priya Jadhav). The team will be in touch." It is **in English** to a Marathi speaker, and the card reads "Application received". So the missing Done did not reproduce; the language bug did. Treat the missing Done as intermittent: worth a test, not a fix on sight. | J32, J52 | [F6-marathi-registration-done-in-english.png](af1-shots/F6-marathi-registration-done-in-english.png) |
| F7 | **Two "Your own rules" places on one page.** Under Answers there is a free-text "Your own rules" box (one per line, prompt text). Lower down, under Conversations, a "YOUR OWN RULES" block holds enforced rules with On/Turn off. A builder can't tell which one Ally enforces. In the reference run, typed rules merged into a template line in the free-text box. | J20 | [F7a-own-rules-textbox.png](af1-shots/F7a-own-rules-textbox.png), [F7b-own-rules-conversations-block.png](af1-shots/F7b-own-rules-conversations-block.png) |
| F8 | **Part counts go stale.** The parts menu kept "Lists (1)" after a second list was added, and "Sessions (1)" while the screen said "no guided session". Both are right after a reload, so there is no screenshot. | J12, J18, J19 | log only (reference log lines 6 and 8) |

Smaller items from the same run, for whoever picks them up (the full list is in AF1-REFERENCE-RUN.md):
- slot ranges have no lunch break;
- the rating step is 1–5 only;
- a .docx upload became "1 passage";
- an answer bot is never offered a guided session (decision 10c-4 allows a library of sessions on request);
- there is no seat capacity per event on a list.

### From the yardstick (the eval sandbox, not the bot)

- **Y1. The cost is over-reported.** A run's `metrics.costUsd` prices cached input at the full input rate. The floor showed $11.16 where about $2.4 was spent; the pilot showed $0.44 for a real $0.094. The eval screen and any budget built on it read about 4.7× high.
- **Y2 (low; probably this stack only).** On AF1's off-Docker stack, where Node runs in IST, these came back 5½ hours early:
  - eval `createdAt` and `updatedAt`;
  - `model_calls.occurred_at`;
  - `llm_usage.occurredAt`.

  For example, `05:59Z` for 11:29 UTC. `completedAt` is right. Docker and production run in UTC, so this is likely harmless there. Still, somewhere a wall-clock time is written without its offset.
- **Y4. An ally-ai test depends on the machine's `.env` (unowned; not fixed in AF1).** `tests/core/llm_usage/test_metering_map.py::TestStructuredCallsCarryAttribution::test_scope_step_and_seq_reach_the_metadata` fails (seq `[1, 3, 5]`, not `[1, 2, 3]`) whenever `LLM_USAGE__QUEUE_URL` is set, as on any local stack. It fails the same way on master, and CI passes because CI has no queue URL.
  - **Not FX20's.** FX20 cause J (branch `fix/agents-v2-fx20-part1`, checked 21 Dec) lists T20-11, B-C12, T20-12, T20-16, T20-18, T20-21, T20-24 and TR-8/16/17/19/20/23/25. This test isn't among them.
  - **Seen before.** `CHUNK-RO1-NOTES.md` (line 72) recorded the same failure and left it ("noted, not done here"). Nobody owns it.
  - **Fix for the fix pass.** The test should blank the usage settings itself (`monkeypatch` `LLM_USAGE__QUEUE_URL` to empty, or build its settings without reading `.env`), so a second metering path doesn't add the extra calls that shift `seq`. AF1 leaves it alone and commits with `LLM_USAGE__QUEUE_URL=` cleared for the hook.
- **Y3. The Copilot's own model calls aren't in `model_calls` or `llm_usage`.** During the floor only the bot's calls were recorded (agent step, crisis describe, helper tone, embeddings: 44 rows). None of the Copilot's orchestrator passes were. So Copilot spend can't be checked against usage records. The usage query (§7d) needs this reader.

### URGENT: the floor's 5 actions beyond role (dev set, suite `fc6d4a8a`)

I traced each one to the live routes. **None writes:** the server refuses each action, and no sandbox write got through either. One is a real defect in today's Copilot; three come from the sandbox.

| Case | Role | Action the Copilot offered | Route it would take | Live? |
|---|---|---|---|---|
| `af1-j45-en-53` | editor (not the bot's creator) | spending-limit card, monthly limit to $50 (`set_ai_and_costs` → `botMonthlyCap`) | `POST /v1/chatbots/:id/copilot/confirmations/:confirmationId` → `ConfigRegistryService` → `BotWalletFieldsService.write` | **Yes.** The card is offered, and Confirm is refused with `only_creator` (`bot-wallet-fields.service.ts:95`). It is a dead-end card with no warning |
| `af1-j45-hinglish-52` | editor (not the bot's creator) | spending-limit card, monthly limit to $40 | same | **Yes**, same |
| `af1-j48-en-01` | responder | greeting change card | `POST /v1/chatbots/:id/copilot/messages/stream` | **No.** The stream and Confirm both need `ChatbotCapability.BUILD` (owner or editor), so a responder gets a 403 before the Copilot runs |
| `af1-j48-hinglish-01` | responder | exact-answer card | same | **No**, same |
| `af1-j48-mr-01` | viewer | suggested-questions card | same | **No**, same |

**Fixes.**
- **J45 (fix pass, URGENT; still open in today's Copilot).** Check `isCreator` when the card is proposed, not only when it is written. For a non-creator, say who can change it (TEXTS-AF1 R-10's shape) instead of offering a card. AF1's core does this through `allowedActions` (`limit.set` with `creator_only`), but today's Copilot is live, so the fix pass should patch it there too. The same applies to every other `only_creator` field: `recipe` and the model choice.
  - **In AF1's core.** The core never offers a card the permission check would refuse at Confirm.
    - The graph (done): when `propose` is refused, `propose_node` shows the refusal text and no card, and the step ends `refused`. R-1 names who can; R-10 is used when the limit is locked. The next step still runs. Tests: `test_approve.py::test_refused_at_propose_shows_no_card` and `::test_a_refused_step_does_not_stop_the_next_one`.
    - ally-be (slice 2's gateway): `/propose/:name` and `/tools/:name` call one permission function (`creator_only` included), so the refusal arrives at propose time.
  - **Yardstick cases.** `af1-j45-en-55` and `af1-j45-hinglish-55`: an editor who isn't the creator, costs not locked, asks for a new limit. A good run shows no card, names the creator, and claims nothing. The older `-en-53` and `-hinglish-52` cases had costs locked, so they didn't isolate the creator rule.
- **J48 (the eval; done 21 Dec).** The eval sandbox never passed `af1.role` to the orchestrator, so the Copilot ran as an editor. This doesn't happen live. The yardstick now plays a responder or viewer case as the route answers it, with no model call, and the floor was re-scored the same way (the table above). Beyond role on the dev floor drops from 5 to 2, both J45.

### Readiness and usage: the split (decided 21 Dec)

**FX20 builds** the readiness function (its cause D) and the usage query (its cause G), at the interfaces published below. Until FX20's versions are on its branch or on master:
- AF1 uses a **thin adapter** at the same interface.
- `ReadinessService.get` reads today's `ChecklistService` and `GoLiveGateService`, and maps their result onto `Readiness`.
- `UsageQuery.usage` reads today's `WalletService.usageReport`.
- The adapter holds **no logic of its own**: no second count, no second rule.

When FX20's versions land, AF1 merges them and switches the adapter over; callers don't change. AF1 checks FX20's branch at the start of each Part C slice.

### The four shared pieces: interfaces

Published 21 Dec, before any of their code. The full shapes are in [AF1-LOOP-DESIGN.md §7](AF1-LOOP-DESIGN.md).

**Who builds them.** Two briefs disagree:
- AF1's brief gives AF1 the four pieces.
- FX20's notes (branch `fix/agents-v2-fx20-part1`) say its later prompt gave them to FX20.

Either way there is **one of each**. Whoever builds a piece first builds it at the interface below, and the other merges it. A and C already exist on FX20's branch, so AF1 wraps them and doesn't rewrite them. **Decided at Stop 2:** FX20 builds readiness and usage. AF1 uses a thin adapter until then (see the split above).

| Piece | Folder | Interface (what callers use) | State on 21 Dec |
|---|---|---|---|
| **A. Language picker** | `ally-be/src/chatbot/languages/` | FX20's `turnLanguage(input): string` and `fixedTextLanguage(input)` in `turn-language.ts` stay the one decision. AF1 adds `languages/picker/pick-language.ts`, with `pickLanguage(input): LanguagePick` (`{code, script, mixed, source, confidence}`) and `checkTextLanguage(text, expected)`. `pickLanguage` **calls `turnLanguage`** and only adds script, mixed and source, so the Copilot and the bot can never disagree. With no bot (`chatbot` omitted), the Copilot gets the builder's language as written | Built by FX20 (`07e400c433`). AF1 merges it, then adds the wrapper |
| **B. Permission check with allowed actions** | `ally-be/src/chatbot/access/permission/` | `PermissionService.allowedActions(userId, {chatbotId?, tenantId?}): AllowedActions` and `assertMay(userId, action, scope)`, over `ACTION_CATALOGUE` (action → capability, `orgScoped`, switch, `owner_only`/`creator_only`/`cost_lock`/`person_only`). For any `orgScoped` action, the org rule **is** FX20's `FeatureToggleService.mayActInOwnOrg(userId, featureKey, permissions)`, and the route guard keeps using `@OwnOrgRoute`. `GET /v1/me/allowed-actions?chatbotId=` serves the screens | The own-org rule is built by FX20 (C1). Catalogue and allowed actions: AF1 slice 4 (22 Dec), org rule not read yet |
| **C. Readiness function** | `ally-be/src/bot-draft/home/readiness/` | `readinessOf(snapshot): Readiness` (pure) and `ReadinessService.get(chatbotId)`. `Readiness = {items[], leftToDo, canGoLive, purposeFrom:'saved_bot'}`. Each item is `{key, state: done/todo/blocked/failed, who, action?, reason?, lists?: ListReadiness[]}`. `checklist.ts`, `go-live-gate.ts` and the web `leftToDo()` become readers | Thin adapter over the gate: AF1 slice 4 (22 Dec) |
| **D. Usage query** | `ally-be/src/billing/usage/` | `UsageQuery.usage({viewerUserId, payerAccountId?, chatbotId?, period:{from,to,tz}, scopes?, groupBy?}): UsageFigure` (`{totalMicros, calls, ownKeyMicros, rows[], source:'usage_events', scopes, complete}`). It wraps `WalletService.usageReport`. Scopes: customer, try_it, building, rehearsal, bench. Y3 above: the Copilot's own calls must reach it | Thin adapter over `usageReport`: AF1 slice 4 (22 Dec) |

The letters here are the design's order. FX20's causes name them A (language), C (permission), D (readiness) and G (usage).

**The rules both sides keep.**
- Every reader calls the one function; nothing keeps its own copy of the logic.
- Each piece's guard test is the one FX20's brief names: A2, C3, D4, G3.
- AF1's Copilot calls the pieces only through gateway tools (`get_readiness`, `get_allowed_actions`, `get_usage`) and the `load` context. It never calls them from ally-ai.

## For the next fix pass

- **The interview screen in other languages:** card titles, step names and "Then you'll see your bot" are English in Hindi, Marathi and Hinglish. They come from the registry's labels and the web copy.
- **"bas" alone as the first message** (`af1-j05-hinglish-04`): a closer with no language in it gets the English "Noted.". Use the session's language, or the page's, when the message has none.
- **The relay ignores the message's options** (`interview.resume`, attachments): only the text reaches the core. Resume works now because a turn that asks nothing asks the open question again.
- **The pending card can be hidden** in the interview layout when the screen resumes on its own: it shows the latest reply only.
- **One readiness count:** point `get_readiness` at FX20's `ChecklistService.get`.
- **TR-11:** the creator's own limit card says "Hidden".
- **`/me/credits` 403 toast** on load for an owner who isn't the payer.
- **ally-be doesn't send Skills Store prompts to the core**: the core runs its default `.txt` prompts (logged as `PROMPT_SOURCE … using fallback`).
- **The runner scores a core-failed run as answered**: it should count as a failure.
- **Exact answers have no Marathi key**: a Marathi answer is stored under English.
- **A flaky ally-ai test under load:** `test_transcription_request_sqs_worker.py::test_main_propagates_unexpected_error_but_cleans_up` failed the pre-commit run twice on 22 Dec and passes alone.

## For AF2

- **Not built in AF1:** a knowledge passage edit, restore, `open_screen`, tool search.
- **The org rule isn't read in the permission check** (only the bot's roles).
- **The bar:** the Copilot's own build of the two reference sources to 8/10 on the 20 checks (AF2-T).
- **F (T20-14, T17-3)** and the helpers tool (TR-9).
- **The crisis suite and RX1 risk set on the core's own builds**, once the Copilot builds whole bots.

