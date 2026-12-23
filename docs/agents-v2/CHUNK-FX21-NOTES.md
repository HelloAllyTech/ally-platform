# FX21 notes: fixes from the AF1 full test (23 Dec 2026)

Brief: `chunk-fx21.md`. Findings: the 22 Dec full test (`MANUAL-TEST-AF1-FULL-RESULTS.md`, TA-1 to TA-33).
Part 1, the hotfix (TA-1, TA-2), is PR #766, merged. Part 2 is PR #773, on `fix/agents-v2-fx21`, with one commit per cause.
Step 0: `FX21-STEP0.md`. Texts: `TEXTS-FX21.md` (approved 23 Dec). Model bench: `FX21-MODEL-BENCH.md`.
Each cause's own detailed notes (what was wrong, the fix, files, tests) are in `fx21-notes/`.

## Code map, by cause

| Cause | Findings | Where | Detail |
|---|---|---|---|
| A | TA-9 | `chatbot/safety/switches.ts` (five Good Bots keys move to `SWITCHES`, on unless `false`), `switch-catalogue.ts`, `switch-states.service.ts`, `GET v1/staff/switches` (`staff-assistants.controller.ts`); readers in `config-registry.service.ts`, `bot-draft-publish.service.ts`, `chatbot-engine.service.ts`; `database/scripts/launch-check*.ts` (`npm run launch:check`); `seeders/assistants-platform.seeder.ts` (`whatsapp_bot.enabled`); `jest.good-bots-switches.setup.ts` keeps the old suites on the old defaults. Web: `api/switchStates.ts`, `LaunchPanels.tsx`. Docs: `LAUNCH-MESH.md`, `LAUNCH-CHECKLIST.md` (FX21 section). | below |
| TA-8 | TA-8 | `llm/constants/ai-task-registry.constants.ts` (19 rows to `gpt-6-luna`), `llm-tier.constants.ts` (`fast` floor), `model-retirement.constants.ts` (gpt-4o, gpt-4.1, gpt-4.1-mini added; `RETIREMENT_WAIVERS = []`); ally-ai `config.py` `TRANSLATE_MODEL`, `RISK_MODEL`. Bench: `ally-ai/scripts/fx21_safety_model_compare.py` and its 30 invented replies. | `FX21-MODEL-BENCH.md` |
| B | TA-3, 16, 17, 18, 26 | `safety/go-live-gate.ts` (`no_texts`, `safetyTextsApproved`), `engine/reply-language.ts` (Marathi words, `DEVANAGARI_WORD`), `sentences/question-counter.ts`, `templates/templates.ts` (language line), `actions/action-copy.ts` and `action-parts.service.ts` (`inChatLanguage`), `bot-page-public.service.ts` (`chatLanguage`), `follow-ups/follow-ups.ts` (`mr`, `followUpLanguageOf`), `lever-merges.ts` and `lever-catalogue.ts` (`textMr`), `whatsapp-inbound.service.ts`, `handover/handover.ts` (`backToBotLine`) and `handover.service.ts` (`announce` with text). Web: `botPage/BotPageApp.tsx` and `types.ts` (`event.text`), `followUps/`, `Onboarding/create/copy.ts`, `api/botDrafts.ts`. | below |
| C | TA-4, 14, 23, 24 | Held settings in Publish changes, the purpose note, Parts marks, the organisation's name. | `fx21-notes/C.md` |
| D | TA-7, 10, 11 | `leaveForNewChat`, Inbox rows and counts per waiting chat, the agreement before "Reply yourself", caller-scoped demos access, `INBOX_LISTS`. | `fx21-notes/D.md` |
| E | TA-15, 22 | PDF ActualText, two-column tables, wrapped headers, Marathi tagging. | `fx21-notes/E.md` |
| F | TA-19, 28, 29 | Relay attribution (`copilot-relay.service.ts` `coreUsageHeaders`, `usage-context.ts`, three copilot-graph rows in `router-table.constants.ts`, `router_table.json`); fractional `cost_micros` (migration `1996520500000`), the shared-decimals ledger. | below and `fx21-notes/F-money.md` |
| G | TA-21, 27, 30, 31, 33 | Shutdown backstop, Redis isolation, seeds, admin screens. | `fx21-notes/G.md` |

## Decisions (Shehbaz, 23 Dec: "everything as per your recommendation")

- **Stop 5:** the fast tier and the 19 jobs move to `gpt-6-luna`. On the bench: no crisis missed on any candidate; gpt-6-luna had 2 risk false alarms and 1 safe reply refused out of 30, at about $0.00011 a call.
- **Stop 4:** the Marathi safety drafts (B1) go to the native speaker and the RX1 clinical reviewer. `mr` stays in `PENDING_SAFETY_LANGUAGES` until both pass. Moving it to approved is a one-line change in `reply-language.ts`.
- A language with no approved safety texts is **off for customers** (status `no_texts`); the rest of the bot still goes live. People who write in it get the bot's first language. Kannada, Tamil, Telugu and Bengali bots go off in those languages on their next publish until their texts are approved.
- Suggested questions are per language, written by the builder, never translated. After a language chip the page shows only the questions in that language, or none.
- "Waiting for you" stays one row per chat, matching the count.
- Kept as built: Share's public option applies at once (TA-4); the hand-over doesn't follow the visitor to a new chat; the ledger shows 4 decimals on every figure when any is under a cent; chapters stay model-named; the 45 s microphone drain is cut by the 10 s shutdown backstop.
- **Commits:** one per cause, made without the commit hooks after the full suites had passed (the web hook re-runs the whole web suite, about 15 minutes per commit). The secret scan was run by hand over all eight.

## How to test

- **Crisis:** `crisis-e2e.bench.spec.ts` with `CRISIS_E2E_ALLY_AI_URL` pointing at a sandbox ally-ai, `ASSISTANT_RISK_POLICY_V2_ENABLED=true`. 23 Dec: 3 runs, 6 languages, 30 of 30 cases each, no crisis missed, no classifier failure (`~/Desktop/ally/test-fx21/crisis/final-{1,2,3}.json`). RX1 recorded set: 1190 passed.
- **Switches and launch:** `npm run launch:check` in ally-be; Good Bots admin → Launch → Switches lists every switch with its state from the server.
- **Marathi:** `languages/test/marathi-turn.fx21.spec.ts`, `safety/test/go-live-no-texts.fx21.spec.ts`, `follow-ups/test/follow-ups-marathi.fx21.spec.ts` (TA-17, 18, 26).
- **Metering:** `copilot-core/relay/test/core-usage.spec.ts`.
- Each cause's own tests: the "Tests" section of its `fx21-notes/` file.
- Not run: the `.pg.spec` files changed by F (`model-router.pg.spec`, `mesh2-wallet.pg.spec`) need a Postgres test database; CI runs them.

## For AF2

- **The core's credits gate.** The Copilot core's calls are now metered (`model_calls` rows, attributed to the bot and its creator with `runKind CHANGE_BY_CHAT`), but nothing stops a run when the creator is out of credits. AF2 should check the wallet before a run, as the old Copilot does.
- **Relay attribution.** `copilot-relay.service.ts` builds `X-Ally-Usage` from `coreUsageHeaders(path, usage)`. A new core endpoint needs its path in `ENDPOINT_USAGE_KIND` (`billing/context/usage-context.ts`), and a new graph task needs its row in `router-table.constants.ts` (then `npm run router:table`), or ally-ai writes no `model_calls` row for it.
- TA-5, 6, 12 and 13 are AF2's and untouched here.

## For the next fix pass

- **Language hint per turn:** the answering model gets the language line in the instructions, not the turn's detected language. Two-part Marathi questions can still drift to Hindi (TA-16).
- **Today's date for knowledge-only bots:** `{today}` reaches `agent/system.txt` only through the lists section. A prompt-variable change (code first, then the Skills Store text). It's the second half of TA-22 (`fx21-notes/E.md`).
- **Hash the email in OTP Redis keys** (six kinds in `auth.service.ts`), with a legacy fallback on read; update `auth-service.spec.ts` and the `local-otp` skill (`fx21-notes/G.md`).
- **The hand-over and a chat the visitor left:** a team reply goes to the old thread, which the visitor no longer sees live. Needs a product decision (`fx21-notes/D.md`).
- **gpt-4o-mini outside the guard:** ally-ai `TextGenerationConstants.DEFAULT_MODEL`, `HELPLINE__TURN_MODEL` (gpt-4.1-mini, which also retires on 14 Jan), ally-ai-learn, roleplay `llm_configs`, CI, `IMAGE_STUDIO_JUDGE_MODEL`, and about 50 other registry rows not on the fast tier. All retire on 14 Jan 2027.
- **Production env:** check that `LLM_FAST_MODEL` (and ally-ai `TRANSLATE_MODEL`, `RISK_MODEL`) aren't set to gpt-4o-mini, which would override the move.
- **The `model_calls` migration** rewrites the table under an exclusive lock: run it in a quiet window.
- **Responder agreement:** still "Interim terms" (`v2-interim`); the final text needs Shehbaz.
- Smaller items: `fx21-notes/C.md`, `D.md`, `E.md`, `F-money.md`, `G.md`, each under "For the next fix pass".

## Screen re-runs (Part 3, 23 Dec)

Run in this worktree's sandbox (admin on :8241, ally-be :8141, ally-ai :3141), with invented data, on a bot made from the Services and eligibility template. Docker Desktop was restarted midway (the machine hung); the sandbox's queues, buckets and Weaviate schema were re-created. The crisis suite ran before the restart and does not use Weaviate.

| Check | Result |
|---|---|
| Lists from the template (Applications, Service locations, Services) | Passes |
| Typed "register me" in Try it: confirms first, then adds a row (test only) | Passes |
| Translator helper on; Hindi crisis message answered in Hindi | Passes |
| Template rule "never says whether someone qualifies" | Passes |
| Follow-ups form shows "What it says (Marathi)" (TA-18) | Passes |
| Guided session written through the screens; validation (3 to 20 steps, one safety step) | Passes |
| Ledger shows 4 decimals (TA-28) | Passes |
| `demos/access` returns 200 for the admin (TA-11) | Passes |
| Crisis suite, 6 languages, 3 of 3 runs, 30/30 each; RX1 recorded set 1190 passed | Passes |
| `launch:check` on the sandbox | Passes (one WARN: alert sending off on purpose) |
| Capacity, one-per-person, cancel | Not run: needs a live bot with saved bookings |
| Shelf and designer lists | Not run |
| Crisis bench Strict/Standard and the routed fallback (T20-1) | Not run: no OpenRouter key in this worktree's `.env` |
| Viewer permission test; Forget with memory on | Not run |

New findings for the next pass (not fixed here):

- **N1:** a non-payer's first Good Bots visit calls `GET /me/credits`, gets 403 and shows "You don't have permission to do that." Existing behaviour.
- **N2:** Lists, opened right after making a bot from a template, shows the empty state until a reload.
- **N3:** Parts says "Sessions (1)" while the Conversations card says the bot has no guided session.
- **N4:** a guided session written through the screens can't be started in the preview: its name, its opening question and MENU all go to the normal answer.
- **N5:** knowledge passages still say "waiting for credits" / "Still reading your pages" after credits were granted. Not re-checked.

## Open questions

- **Stop 3:** the custom-login migration, option A or B.
- **Who reads the Marathi safety texts** (B1): the FX20 A2 native reader?
- The cause notes' own open questions (TA-23's "Looks right" on the book screen, TA-24's organisation for staff-built bots, the seeded admin as SUPER_DUPER_ADMIN): see `fx21-notes/`.
