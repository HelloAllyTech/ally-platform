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

## Stop 2: texts, mock, memory migration (waiting for OK)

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

**Memory migration** `ally-be/src/database/migrations/1996460000000-AddCopilotMemoryFiles.ts`. It is not applied anywhere: migrations don't run at start (`migrationsRun: false`), and AF1's database hasn't been migrated. The dry run was on `ally_af1` (a copy of `ally_local`), in one transaction rolled back at the end:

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

## For the fix pass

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

### The four shared pieces: interfaces

_To be published here at the start of Part C, before any of their code (see AF1-LOOP-DESIGN.md §7)._
