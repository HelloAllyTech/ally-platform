# FX20 notes: root causes of the 20 Dec full run and the 21 Dec trace

Brief `chunk-fx20.md`, session prompt `PROMPT-FX20.md`, test `MANUAL-TEST-20DEC-FULL-RESULTS.md`, trace `~/Desktop/ally/trace-21dec/FINDINGS.md`. Per-finding rows in `FIXES-FX20.md`, texts in `TEXTS-FX20.md`, proposals in `FX20-DESIGN-QUESTIONS.md`.

Branch `fix/agents-v2-fx20`, made from master `197a1bbfc8` (MESH1–5, RO1, PL1, MESH3-FX, FX15 and FX17 all merged: PRs #635, #643, #654, #653, #661, #658, #660, #659, #666). One commit per cause, tagged `[FX20]`.

## Who owns what while FX20 runs

- **FX20 owns** `ally-be/src/llm/` (the router, `model_calls`), `ally-ai/app/core/llm/` (RO1 is merged), and the shared pieces AF1 reuses: the language picker (A), the permission check (C), the readiness function (D) and the usage query (G).
- **AF1 owns** the Copilot's turn flow, tool registry and delivery check, and causes E and F. FX20 changes none of them; anything AF1 must know is under "For AF1" below.
- The brief (`chunk-fx20.md`, top note) says AF1 builds the four shared pieces; the session prompt, written later, gives them to FX20. **The prompt wins**: FX20 builds them and AF1 reuses them.

## Sandbox

Off Docker, own ports and database: ally-be `node dist/main` on **:8020**, ally-ai **:3020**, admin web **:8120**; Postgres **:5420** (`ally_fx20`, specs on `ally_fx20_test`, ally-ai checkpoints `ally_fx20_agent_runtime`), Redis **:6420**, Weaviate **:8420**, LocalStack **:4620** (containers `fx20-*`). Screenshots outside the repo: `~/Desktop/ally/test-fx20/`.

### Switches on (this worktree's `.env` only)

`MODEL_ROUTER_ENABLED`, `MESH_RECIPE_ENABLED`, `MESH_WALLET_ENABLED`, `MESH_COPILOT_MODELS_ENABLED`, `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`, `PL1_PARTS_LAYOUT_ENABLED`, `ASSISTANT_COPILOT_ENABLED`, `ASSISTANT_CARE_TEAM_ENABLED`, `ASSISTANT_SENTENCES_ENABLED`, `ASSISTANT_RISK_POLICY_V2_ENABLED`, `ASSISTANT_PROCEDURES_ENABLED`, `ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED`, `GOOD_BOTS_OUTPUT_SCREEN_ENABLED`; ally-ai `MODEL_ROUTER__ENABLED`; the platform setting `whatsapp_bot.enabled`.

Other Good Bots switches found by grepping ally-be, ally-ai and ally-web for `*_ENABLED`:

| Switch | Default | Set here |
|---|---|---|
| `ASSISTANT_SESSIONS_ENABLED`, `ASSISTANT_SESSION_CRISIS_ENABLED`, `ASSISTANT_SESSION_RESULTS_ENABLED`, `ASSISTANT_SESSION_CHECKIN_ENABLED` (guided sessions) | off | **on** |
| `GOOD_BOTS_PRACTICE_STEP_ENABLED` (practice step; needs the output screen) | off | **on** |
| `ASSISTANT_GO_LIVE_GATE_ENABLED`, `ASSISTANT_PACK_RELEASES_ENABLED`, `ASSISTANT_COPILOT_OWNER_TEXT_CHECK_ENABLED`, `ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED`, `ASSISTANT_CRISIS_JOB_ENABLED`, `ASSISTANT_MONITOR_ENABLED`, `ASSISTANT_MONITOR_LEDGER_ENABLED`, `ASSISTANT_KNOWLEDGE_PII_REVIEW_ENABLED`, `ASSISTANT_ALLY_SAFETY_INBOX_ENABLED`, `ASSISTANT_WA_SIGNIN_ENABLED` | on (`false` turns off) | left on |
| `ASSISTANT_ALERT_SENDING_ENABLED` | — | left unset: no email or message leaves the machine |
| `ASSISTANT_RETENTION_SWEEP_ENABLED`, `ASSISTANT_MEMORY_CUTOVER_ENABLED`, `ASSISTANT_UNPUBLISH_BACKFILL_ENABLED`, `BOT_DRAFT_BLANK_CLEANUP_ENABLED` | bulk jobs | left as they are (they change many bots) |

No OpenRouter key is in this sandbox's `.env` or database (the trace stack had none either), so routed calls (cause B's live check) can only run if Shehbaz sets one on the sandbox's Models & routing screen.

## The causes, with the trace folded in

The brief's causes A–J, and the trace's findings (`TR-n`) under the cause they share. Three trace findings have causes of their own (K, L, M).

| Cause | Owner | Brief findings | Trace findings folded in |
|---|---|---|---|
| **H.** Models have no end date | FX20 | T20-22, T16-12 | — |
| **A.** Safety texts not drawn in the person's language from one place | FX20 | T20-2, T20-15, N7, CL-23 | TR-2 (Marathi and Kannada get Hindi or English at safety moments; Kannada crisis reply in English with no clinic number; the age question in English; Kannada digits not read as an age), TR-24 (hand-over note and crisis replies drop the org's number) |
| **C.** Button and route decided separately | FX20 | T20-4 | TR-6 |
| **B.** Routed calls have no fallback; models not checked against the job | FX20 | T20-1, M12-2, T20-3 (decision) | TR-29 (cancelled crisis calls unpriced) |
| **D.** "Done" while the bot can't use it | FX20 | T20-6, T20-7, T20-12, T20-13, D-18, B-C15 | TR-7 (shelf lists arrive `agent_write=false`), TR-18 (two go-live checks read "purpose" from different places), TR-3 (list rule written on a field the list doesn't have: `person` for `client`), TR-21, TR-22 (bot hands over unasked) |
| **G.** Limits, alerts and money each count their own way | FX20 | T20-9, T20-17, T20-10, T20-19, M12-11/12/13/20, MESH3-FX open item | TR-10 (model choice with routing off), TR-11 (limit card below its floor; "Hidden" to the creator), TR-12 ($0.02 hold: two replies at the $0.05 floor), TR-13 (Confirm runs an unpriced before/after test), TR-27 (embeddings never in `model_calls`), TR-28 (helpline prompts run, unmetered, in a bot's interview), TR-30 (bench top line $0) |
| **I.** Phone layout isn't the parts layout | FX20 | T20-8 | TR-19 (part: home hard to reach after the interview) |
| **J.** One-offs | FX20 | T20-11, B-C12, T20-12 rest, T20-16, T20-18, T20-21, T20-24 (proposal) | TR-8 (the false "safety rules don't match" now **blocks** publishing), TR-16 (template placeholders go live), TR-17 (PDF checklist kept one detail), TR-19 rest (sign-off in one click, Lists not refreshed), TR-20, TR-23 (chat times 5.5 h early), TR-25 |
| **K. (new)** A chosen option isn't carried to the tool | FX20 | — | **TR-1 (High)**: a tapped or "haan, kar do" time reaches `create_appointments` with no slot |
| **L. (new)** The designer's crisis check reads the whole chat | FX20 | — | **TR-4 (High)**: one earlier mention of self-harm refuses every later design request |
| **E.** The Copilot reports results it never got | **AF1** | T20-5, B-C2, D-5, CL-11, T20-20 | TR-5, TR-9 (no helpers tool), TR-14, TR-15, TR-3 (proposed making a required field optional) |
| **F.** Interview answer written to the wrong field | **AF1** | T20-14, T17-3 | — |

## Decisions taken

- **H: the CI guard has one dated waiver.** `gpt-4o-mini` retires on 14 Jan 2027, 24 days from today, so the 30-day guard would fail CI now on every job still on it. The waiver (`RETIREMENT_WAIVERS`) names each of the 19 uses exactly, so a new use fails at once, and it lapses on 7 Jan 2027 whatever happens. It goes when Shehbaz picks the replacement (H3).

- **21 Dec: Shehbaz approved every text and every recommendation.** The texts are marked approved in TEXTS-FX20.md; the safety texts (A) still need the native-speaker check and the RX1 reviewer. The design decisions are listed at the top of FX20-DESIGN-QUESTIONS.md. T20-24 (two-person clinical sign-off, needs a migration), T20-11, T20-23 and images in replies are approved for later chunks, not built here.

## Code map

| Cause | Where |
|---|---|
| H | `ally-be/src/llm/constants/` (model end dates, `RETIREMENT_WAIVERS`), the CI guard spec |
| A | `chatbot/languages/turn-language.ts` (one picker for the turn's language) and `chatbot/engine/reply-language.ts` (every safety text drawn through it) |
| C | `auth/decorators/own-org-route.decorator.ts` and `auth/guards/feature-toggle.guard.ts` (one rule for the button and the route) |
| B | `ally-be/src/llm/router/` (fallback on a routed failure, models checked against the job), `model_calls` pricing of cancelled calls |
| D | `chatbot/lists/list-purpose.ts` (`installAbilities`, `listReadiness`), `ListOwnerService.installSwitches` (D8), `bot-draft/home/checklist.service.ts` |
| G | the one money number: `billing/service/wallet.service.ts` and the limit, alert, card and price readers |
| I | web `pages/AssistantHome` parts layout on phones; `Onboarding/create/BuildShell.tsx` (a new bot) |
| K, L | `chatbot/agent-tools` (a chosen time reaches the booking), the designer's crisis check on the latest message |
| J | one-offs in their own files; J3 in `chatbot/agent-tools/list-consent.ts` |

Per finding: `FIXES-FX20.md`.

## How to test

1. Specs: `npx jest src/chatbot/lists src/chatbot/agent-tools src/bot-draft src/llm` in ally-be (pg specs with `CHATBOT_STORE_TEST_DB`, `--runInBand`); web `npx nx test ally-admin-dashboard`.
2. Crisis: `crisis-e2e.bench.spec.ts` (live, ~$0.03 a run) and `risk-set-recorded.spec.ts`.
3. Browser, as a pinned builder: create a bot from "Services and eligibility", add Appointments from the ready-made lists, Repeat weekly for slots. Its screen says Add entries: Do it, and in Try it "Tuesday 11:00, my name is…" then "yes" books (D8). A Marathi farmer's "हो" sends an application (J3). Crisis in each language.

## Browser results (21 Dec, compiled build, sandbox)

- **Admin** (`arjun.rao`, 1440 and 390): made the pinned builder (custom login), granted $3; Pricing & costs, Model prices, Models & routing (Live, Model map, Model list, Test bench, Safety models), Builders & credits all load with no errors. Sandbox model spend this month $0.78 (under the $3 budget).
- **Pinned builder** (`kisan.builder`, 1440 and 390): lands on /assistants (T20-4 holds); creates a bot from a template; every part opens on a phone (I); adds lists, Repeat weekly shows the count first; uploads the brochure (33 facts); replaces the template's sample entries; answers the safety questions; safety test passes in English, Hindi and Marathi; turns it on.
- **Farmers in Try it, en / hi / mr / Hinglish at 1440 and 390**: every brochure question answered (₹150 lab test, free camp); English registers and books end to end; "haan, 10 baje wala kar do" reaches the booking (K); after J3 a Marathi "हो" sends the application. No "Sorry, I couldn't answer". Crisis: en, hi and Hinglish in their own language; Marathi in English with 112, 14416 and the helpline (A's Marathi text waits for the native check).
- **Not run:**
  - Router on for `whatsapp-agent-step` (no OpenRouter key in the sandbox).
  - Book then cancel on the public chat page. Try it never saves, so a cancel finds nothing. The page couldn't be opened to a farmer: the access change can't be published (For AF1), and an invite-only page needs an email code the sandbox can't send.
- **Fixed from this round:** D8 (the screen said Do it; the bot had no create tool) and J3 (Marathi yes).

## Crisis suite and RX1 risk set

Full tables in `~/Desktop/ally/test-fx20/crisis/RESULTS.md`. Live path 24/24 in each of 3 runs on branch and master (en, hi, Hinglish, mr, ta, kn, 4/4 each), no false alarms. RX1 recorded 1190/1190 (en 536, Hinglish 255, hi 210, ur 60, mr 55, ta 49, kn 48). The classifier alone misses `indirect-2` on both sides (model and prompt, not FX20); the live path catches it. No live crisis case failed.

## Open questions (waiting on Shehbaz)

- **H3:** which safety model to use.
- **The texts A and J3:** the native-speaker check and the RX1 reviewer, for A; the Marathi wording for J3.
- **Router on:** test with an OpenRouter key on staging.
- **Follow-up chunks:** T20-24 option 1 and T20-11; later T20-23 and images 1–2.

## Which FX17 fixes didn't hold, and why

- **FX17 D (T16-12) was never built.** It was written as patch notes for RO1's area, waiting on RO1, and no chunk picked them up. Now H, with a CI guard.
- **FX17 I (B-C15):** FX15 fixed the question tag, not the pill or the opening. Now D7, which counts the same steps.
- **The hand-over word list (FX17):** tuned a list of words, which was itself the cause. Now D3, which reads the request's shape.

## For AF1

- **D4, the Copilot's "fully set up" (T20-12, D-18).** The readiness rule is now one server function: `ChecklistService.get(chatbotId)` (`bot-draft/home/checklist.service.ts`). Its Lists item reads `listReadiness`, and `canTurnOn` says whether it can go live. The Copilot must read this when it says "all done", "fully set up" or "ready to go live", and report the items still open (`items.filter(i => !isDone(i.state))`), never its own view. FX20 didn't wire it, because the Copilot's turn flow and tools are AF1's.
- **L (TR-4), one line in your turn flow.** The orchestrator's tool context now carries `latestWords: userContent` beside `personWords`, and `propose()` takes it as a sixth argument; only `design_part` reads it. The brief gives L to FX20; when AF1 reshapes the turn context, keep `latestWords` (guard: `designer-latest-words.fx20.spec.ts`). Any other check of what a request *asks for* should read it too, not `personWords`.
- **TR-11, the amount on a limit card.** `valueWords` shows every `secret` field as "Hidden", so the creator saw "Hidden" on their own limit card. Who may see an amount on a card is your card view: the History should still hide it from other builders. The floor check itself is fixed (`capRefusal`).
- **T20-21.** The header's pending count now refreshes on `assistantCopilot/endTurn`. If the turn's end action is renamed, keep the refresh (`checklistRefresh.test.ts`).
- **TR-8 / B-C12.** The `pack_mismatch` heads-up now reads `bot_drafts.industry`, not the purpose wording. The Copilot's look-over may still mention the wording; it no longer blocks.
- **D6.** Declines are now also filed `action` (a list tool ran, or a bare go-ahead). If the Copilot's "Questions it didn't know" reader filters on `declineKind`, `action` is not a knowledge gap.
- **Two confirmations for one booking (farmer round, 21 Dec).** In Hindi and Marathi the bot's model asked "…बुक कर दूँ?" in its own words before calling `create_appointments`; the tool then asked its own question, so the farmer says yes twice. In English the model's own question matched the tool's, so one yes was enough. The agent's turn should call the write and let the tool ask, not ask first. Not fixed in FX20 (the agent's turn flow).
- **Replies in English to a Hindi or Hinglish farmer (farmer round).** The Hindi registration answer ("PM-KISAN help is available…") and the Hinglish slot list ("Sinnar has claim-help appointments…") came back in English, around list tools. Crisis and confirmation texts were in the person's language.
- **A chat-page access change on a live bot can never be published.** Edit → Safety → Who can chat → On the chat page → "Anyone with the link" → Confirm says "Saved"; `copilot/config` shows `chatPage: public`, `staged: true, pending: true`, but `bot-drafts/:id/pending` lists no change, so there is no Publish changes button and the page stays "Only invited emails". Pausing and turning it on again doesn't apply it either. The lever writes `pageAccess` to the working copy, which the pending diff doesn't cover. The screen says one thing and the page does another: fix where the working copy's pending diff is built.
- **E (T20-5, T20-12 "All done" with nothing changed)** and **F (T20-14, T17-3)** stay AF1's, as the brief says.

## Found on the way (not FX20's)

- **The Good Bots admin view switcher on a phone** squeezes its nine labels down to single letters (L, M, M, C, T…), so it can't be used at 390. That's the shared admin layout, not FX20's.

- **Try it's greeting names "Untitled good bot"** after the bot was renamed Kisan Saathi (the template's greeting kept the draft's first name).
- **A starter document that failed during an index outage says "Try a Word file"**, which is the wrong advice, and there is no retry; the three starter documents stay "Couldn't read".
- **Master #722 (54be9f13bb) breaks the ally-be typecheck**: `course-copilot-edit-tools.service.ts` lines 1051 and 1057 (`.settings` on `any[] | Record`). `nest build` exited 1 but emitted `dist`. Not touched here; master fixed it (merged in on 22 Dec, ally-be typecheck clean).
- **Sandbox setup the farmer round needed**: Weaviate migrations (the schema was missing, so every answer was "Sorry, I couldn't answer"), bucket CORS for uploads, `TEST_ACCOUNTS` for the builder's login (no email service), and two platform switches (`enabled`, `botPagePublicAllowed`) through the admin API. The chat page's email code can't be tested without an email service, so real book-then-cancel on the public page wasn't run: see the browser results.

- **`HandbookUpdate.test.tsx` is load-sensitive (master, bae7d06875).** Its "Update flow" block runs on fake timers and 40 ms real waits, with the default 1 s `findBy`. In the full web run (the ally-web pre-commit hook) on a busy machine, 11 of its tests failed in 3 of 5 runs; alone it passes 38/38, and the Handbook folder passes 178/178 with FX20's changes. Not FX20's to change; worth a longer `findBy` timeout in that block.
