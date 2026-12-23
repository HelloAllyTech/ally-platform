# Chunk AF2: the builder that makes really good bots (22 Dec 2026)

> Part 2 of 3 of the new Copilot. **Read `AF-ROADMAP.md` first** (the whole sequence and who owns what), then `chunk-af1-harness.md` and AF1's `CHUNK-AF1-NOTES.md` "For AF2", `AF1-JOBMAP.md` and `AF1-LOOP-DESIGN.md`. AF2 builds on AF1's core; it never rebuilds it.
> **Starts when** AF1 and FX20 are both on master. **The full test of master (`PROMPT-TEST-AF1-FULL.md`) runs beside AF2 from day one** in its own worktree (`../ally-platform-testaf1`); its findings tagged "AF2" come to this session, the rest go to **fix pass 2**, which starts from the test's report in its own worktree. Mesh launch can happen at any point; it doesn't wait for AF2.
> **Order (Shehbaz, 22 Dec): B first, then V, then S, then T, one after another** in one worktree. Not in parallel: B and V both touch the Copilot graph.

## How to start
Open a new Terminal window and run:
```
cd ~/Desktop/ally/ally-platform && caffeinate -dis claude
```
Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF2.md and do what it says.**
`caffeinate -dis` keeps the Mac awake (display, idle and system sleep) for as long as the session runs; keep the lid open and the charger in. In a second window, start the full test the same way with `PROMPT-TEST-AF1-FULL.md`.

## 0. What AF2 gives a builder
"Make me a bot for…" becomes: a **plan card** → a **built bot** (knowledge, lists, steps, rules, exact answers, helpers, shelf parts) → **tested with simulated people** in the builder's languages → **fixed** → an **evidence card** before they publish. Anything a builder can do on a screen, the Copilot can do too.

## 1. Decisions already made (do not reopen)
- **Tool calling: a structured action plus tool search** (B in `AF-ROADMAP.md`). Each step is one structured call whose schema lists only the tools on offer; `search_tools(query)` brings in 5–10 more by job. Same pattern as the agent runtime's Junior graph. If AF1's core uses provider tool calling anywhere, AF2-B moves it to this first.
- **Models through OpenRouter** for the Copilot (orchestrator), the judge and the simulator. Which models: AF2-V benches and Shehbaz picks (Stop 2).
- **We (Ally) pay for test runs** on a builder's bot. Test tiers are priced for our cost tracking and capped per builder per day; they are never charged to the builder's wallet.
- **Skills: helpline first.** Ship helpline-support plus the cross-cutting skills; booking/event and guided-session only if helpline clearly beats the no-skill baseline (§4).
- **Budget for all of AF2: $30** (about B $8, V $12, S $4, T $6). Show the cost before anything over $0.25 in one go.

## 2. What AF1 leaves for AF2 (from AF1's status, 22 Dec)
- **Not built in AF1:** tool search; editing a knowledge passage directly; restoring an older value; the open-screen tool. All four are AF2-B's.
- **AF1's done-when was only re-checked on the 19 failing cases**, not a second full run (budget). AF2's first step is one full yardstick run on master after the merge: that is **AF2's starting score** (AF1's last numbers: dev 60.6%, holdout 66.2%, floor 35.5% / 29.9%; language 92.9% before the fixes).
- **Conversation language in follow-up turns** (short Hinglish/Marathi answers read as English/Hindi). AF1 is fixing this; if any miss survives the merge, AF2-B fixes it first (language is a bar in §5).
- **The bar is weak:** the reference bots scored 3/10 and 6/10 on the automatic checks. AF2 does not aim to "come close to" the reference run; it aims at the absolute bars in §5 and must clearly beat the reference bots on the same checks.
- **Permission and usage** are AF1's pieces (FX20 didn't build them). AF2 uses them; it never writes a second one.
- **Memory migration** (NOTES/BUILDER/ORG) was applied only to AF1's test database. AF2 adds nothing to it except NOTES.md writes from the build; production applies it at deploy with the rest.
- **FX20's "For AF1" items** (claim rewriter, TR-3, TR-9 helpers tool, TR-14/15): whatever AF1's notes mark open, AF2-B takes if it is a builder tool, otherwise it goes to fix pass 2.

## 3. The sessions

### AF2-B: Builder tools (first)
1. **Start:** full yardstick run on master (AF2's starting score), written in `CHUNK-AF2-NOTES.md`.
2. **Parity list** (`AF2-PARITY.md`): every builder action on every screen (from `AF1-JOBMAP.md` and the routes), each mapped to a tool or marked "by hand only" with a reason. The CI parity check fails when a screen action has neither.
3. **Tool search** and the structured-action step, if not already the pattern (§1).
4. **The tools**, new where today's are wrong, always calling the screens' service functions; each with level, receipt, undo and a read-back:
   - guided sessions and steps; if→then rules; list abilities (fields, capacity, one per person, identity field, consent); helpers; shelf parts (use, save a part); the designer; start cards; limits; go-live (checklist, chat page, bubble, link/QR, invite-only; WhatsApp setup stays by hand);
   - AF1's four leftovers: edit a knowledge passage, restore an older value, open a screen, tool search.
5. **Bot-as-files read view:** the whole bot as readable files (pages, lists, rules, answers, safety pack) for the Copilot to read and diff. Read-only; writes only go through tools.
6. **List checker:** a code check that a list can actually do its job (fields, identity, usable abilities, consent where personal data), reusing AF1's readiness function.
7. **The plan card for whole bots:** "make me a bot for…" → one plan card with testable "done" lines per part → build part by part, each part a change card with a receipt.
- **Done when:** parity check green; every tool has receipt, undo and read-back; the request set's build jobs pass; 0 invented results, 0 wrong-field writes, 0 actions beyond role.

### AF2-V: Verify loop (after B)
1. **Model bench (Stop 2):** on OpenRouter, 20 cases from the yardstick for each role: orchestrator (a strong model), judge (**a different family** from the orchestrator), simulator (cheap and fast). Report score, cost per case and speed; Shehbaz picks.
2. **Simulator** over the bot's **working copy** (never the live bot), with personas and golden conversations from AF1-E, in the bot's languages; list writes captured, never stored.
3. **Judge** against the job map's "good" checks; **safety reviewer** using Ally's crisis suite and RX1 set (the builder can't edit it; a failing safety check blocks publish, no override); **language reviewer**.
4. **Test tiers:** quick (code checks plus ~5 conversations), standard (~20), full (~50, every language). Priced for our cost; a daily cap per builder; the cap and the cost show in the plan card.
5. **Fix rounds:** at most 3; stop when a round improves nothing; every fix is a change card.
6. **Evidence card:** what was built, which tests ran, pass/fail per check, what was fixed, what's left; built from receipts and test results by code, never written by the model.
- **Done when:** a whole-bot build runs plan → build → test → fix → evidence card; the judge agrees with a hand-labelled set ≥90%; safety reviewer catches every crisis-suite failure planted in a test bot.

### AF2-S: Skills (after V)
- **Format:** Guide's skill format: instructions plus a test pack, loaded only when the job needs it.
- **Build first:** helpline-support (Strict pack, hand-over, bookings for sessions, en/hi/mr), and the cross-cutting skills: list design, consent, Indic language style.
- **Ship rule:** a skill ships only if, on its test pack, it beats the no-skill run by **≥10 points with no safety or language regression**. Only if helpline-support passes this, build booking/event and guided-session the same way.
- **Stop 3:** the results table (skill, with vs without, cost) before anything ships.

### AF2-T: Test and switch over (last)
- Full request set with the holdout; the bot-quality bars (§5); the 20 "no screens" jobs (done only through the Copilot).
- The two reference bots, rebuilt by the Copilot, judged side by side with the reference run on the same checks.
- A browser run at 1440 and 390 as an org-pinned builder in en, hi, mr and Hinglish; screenshots in `~/Desktop/ally/test-af2/`.
- **Stop 4: switch-over.** Turn the old Copilot off (behind its flag, not deleted) and list its code for removal in a later fix pass. Only with Shehbaz's OK.

## 4. Stops (only these)
1. `TEXTS-AF2.md` (every new fixed text and prompt) and a mock of the whole-bot plan card, the test tier choice and the evidence card in today's panel, at 1440 and 390.
2. The model bench (orchestrator, judge, simulator).
3. The skills results table.
4. The switch-over.
Plus anything near safety or crisis, any migration (dry run first), and spend over $0.25 in one go. While waiting at a stop, carry on with work that doesn't depend on the answer.

## 5. Done when (AF2 as a whole)
- [ ] Parity check green in CI; `AF2-PARITY.md`
- [ ] Bot-quality bars: actions 100%, language ≥98%, numbers matching sources 100%, crisis suite 3 of 3 in every language
- [ ] 0 invented results, 0 wrong-field writes, 0 actions beyond role on the full set
- [ ] Holdout clearly above AF2's starting score; both reference bots rebuilt by the Copilot score higher than the reference run on the same checks
- [ ] 20 "no screens" jobs done
- [ ] Skills shipped only where they beat baseline
- [ ] Old Copilot off behind its flag (after Stop 4), its code listed
- [ ] `CHUNK-AF2-NOTES.md` (with "For the fix pass" and "For AF3"), `PR-AF2.md`, the Progress row; PR open, CI green

## 6. Ownership while AF2 runs
| Area | Owner |
|---|---|
| `copilot_graph/` | AF2 (AF1's core; AF2 adds verify nodes and tool search) |
| `/internal/copilot/tools/*` | AF2-B adds the parity tools |
| Simulator, judge, safety and language reviewers | AF2-V |
| The four shared pieces | AF1's; AF2 and fix pass 2 use them, never rewrite |
| Router, `model_calls`, safety texts, limits | Fix pass 2 |
| Eval data and golden conversations | AF1-E's set; AF2 adds cases through it |
| `../ally-platform-af2` | AF2 only; fix pass 2 never touches it, and AF2 never touches the fix pass's worktree |

## 7. Always
- Every Good Bots switch on in the worktree's `.env` (the list in `chunk-af1-harness.md` §6), router off, `MANAGER_ENABLED` on only in this worktree.
- Invented data only; keys never shown, logged or sent to a model; simulated conversations never reach a real person or channel.
- The Copilot never edits crisis texts or helpline numbers and never sends messages; safety changes stay by hand.
- Crisis suite and RX1 risk set 3 of 3, every language, before any push of the PR.
- `git fetch origin && git merge origin/master` (merge, never rebase). **Never merge to master, never force-push.**
