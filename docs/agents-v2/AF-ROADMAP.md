# The Copilot in three parts: AF1, AF2, AF3 (21 Dec 2026)

> Decided with Shehbaz on 21 Dec. The design is `HARNESS-AF1.md` (Claude Code's docs PR, from the harness research). Each part ends with something a builder can use, is measured against the same yardstick, and is what the next part builds on. Old Copilot stays behind its switch until AF2's switch-over.

## AF1: The core that tells the truth
**Principle (Shehbaz, 21 Dec):** today's Copilot is not the model. **First map everything a builder does, then design the loop from that.** Today's Copilot is scored only as a floor to beat; nothing in it shapes the design unless the job map says it should.

**A builder gets:** a new core, designed from the builder's real jobs, that never claims what it didn't do, answers in their language, saves answers to the right field and undoes the right change.

| Session | What | Runs beside |
|---|---|---|
| AF1-J **Builder job map → loop design** (first; read-only, then stop) | **Every job a builder does**, end to end: create (from scratch, a template, a website, a PDF), add and fix knowledge, lists and bookings, guided sessions and steps, if→then rules, exact answers, languages, safety pack, helpers, shelf, models and money, Try it and tests, go live (chat page, bubble, WhatsApp), Inbox and hand-over, campaigns, reading how it's doing, updating a live bot. Sources: every screen and route; the manual test runs (15–20 Dec) and the 21 Dec trace (`FINDINGS.md`, `HOW-IT-WORKS.md`); the templates; the 2 Dec plan's NGO use cases; competitor builders. **Plus a reference run:** Claude Code with Claude in Chrome builds two bots through the screens, logged step by step, as the quality bar the Copilot must beat. For each job: what the builder starts with, the steps and decisions, what "good" looks like, how to check it worked, what went wrong in tests, and how often builders do it. **Then the loop design:** which jobs are look-ups, which need plan → build → verify → fix, which need approval; the tools each job needs; how `HARNESS-AF1.md` maps onto them, and what in it changes | — |
| AF1-E **Yardstick** (from the job map) | Request set of 300+ written from the job map (held-out quarter), golden conversations and personas per bot type, bot-quality checks per job; today's Copilot scored once as the floor | AF1-C |
| AF1-C **Core** (after AF1-J's design is approved) | LangGraph graph in ally-ai (`copilot_graph/`) shaped by the job map; gateway routes in ally-be, stream relayed (no web change); receipts, Done set by code, undo by id, typed interview, language hook, permission check, hooks for safety/consent/budget; the four shared pieces (language picker, permission check, readiness, usage), owned by AF1 and built once, interfaces published early for FX20; NOTES/BUILDER/ORG memory (migration); the tools for AF1's jobs, written new where today's are wrong, reusing the screens' service functions. Behind `MANAGER_ENABLED` | AF1-E |

**Decided in AF1-J / AF1-C Step 1 (stop):** tool calling (provider tools vs structured action plus tool search), models for orchestrator/judge/simulator.
**Done when:** the new core does AF1's jobs from the job map, beats the floor by a wide margin and comes close to the reference run; 0 invented results, 0 wrong-field writes, language right ≥98%; crisis suite 3 of 3.
**Beside AF1:** FX20, the fix pass, in its own worktree: one PR, pushed after every cause, ending with every Good Bots switch on by default and the mesh launch prepared (`LAUNCH-MESH.md`). AF1 publishes the four shared pieces' interfaces early; FX20 uses them, or builds a piece at that interface and tells AF1. Both merge to master before AF2 starts.

**The pattern for every part (Shehbaz, 21 Dec):** each AF part runs beside a fix pass in its own worktree; both merge to master; then the next pair starts. AF1 ‖ FX20 → AF2 ‖ the fix pass for what AF1 and FX20 leave open → AF3 ‖ the fix pass after AF2 → final testing and fixes.

## AF2: The builder that makes really good bots
**A builder gets:** "make me a bot for…" turns into a plan card, a built bot (knowledge, lists, steps, rules, answers, helpers, shelf parts), tested with simulated people in their languages, fixed, and shown on an evidence card before they publish.

| Session | What | Runs beside |
|---|---|---|
| AF2-B **Builder tools** | Full parity: sessions/steps, if→then rules, list abilities, helpers, shelf, designer, start cards, limits, go-live; bot-as-files read view; list checker; parity CI check | AF2-V, the next fix pass |
| AF2-V **Verify loop** | Simulator over the working copy with list-write capture; judge; safety reviewer (Ally's suite, not editable); language reviewer; priced test tiers; the evidence card; fix rounds (≤3, stop when nothing improves) | AF2-B, the next fix pass |
| AF2-S **Skills** (after B and V) | Skill format (Guide's), three bot types (helpline-support, booking/event, guided-session) and cross-cutting (list-design, consent, indic language style); each with a test pack; ships only if it beats the no-skill baseline | — |
| AF2-T **Test and switch over** | Full request set plus bot-quality bars (actions 100%, language ≥98%, numbers 100%, crisis 3 of 3); 20 "no screens" jobs; the same two bots as AF1-J's reference run, built by the Copilot and judged side by side with Claude Code's; manual run; old Copilot switched off and its code listed | — |

## AF3: The manager for every bot
**A builder gets:** one Copilot across all their bots: ask and see anything with real numbers and charts, updates and "needs you", and safe changes to live bots.

| Session | What | Runs beside |
|---|---|---|
| AF3-X **Code sandbox** (infra can start early, any time) | Self-hosted locked-down runtime; `analyze` tool: masked files in, tables/charts out; spreadsheet import becomes a change card | anything |
| AF3-M **Across all bots** | Ask and show across bots (answers with Open, tables, charts from the sandbox); action log | AF3-X |
| AF3-R **Reports** | Scheduled updates, watches, "needs you" in the thread, morning brief (off by default) | AF3-M |
| AF3-L **Live-bot updates** | Behaviour diffs before publishing a change to a live bot; immutable releases with roll back | AF3-M |

## The whole sequence, start to finish

| # | What | Brief / prompt | Starts when | Ends with |
|---|---|---|---|---|
| 0 | Trace runs (two traced bots, every prompt logged) | `PROMPT-TRACE-RUNS-21DEC.md` | Now | `~/Desktop/ally/trace-21dec/` (FINDINGS, HOW-IT-WORKS, PROMPTS-INVENTORY) |
| 0 | Harness docs PR | (Claude Code, done separately) | Now | `HARNESS-AF1.md` |
| 1 | **AF1** complete: job map, reference run, loop design → yardstick → core | `chunk-af1-harness.md`, `PROMPT-AF1-FULL.md` (or `PROMPT-AF1J.md` for Part A only) | Now | AF1 PR: honest core and the four shared pieces |
| 1 ‖ | **FX20** the fix pass, **beside AF1** in its own worktree | `chunk-fx20.md`, `PROMPT-FX20.md` | Now (the trace is done: TR-1 to TR-30) | One PR: all causes, every Good Bots switch on by default, `launch:check`, local dress rehearsal, `LAUNCH-MESH.md`; retiring model moved before 14 Jan 2027 |
| 2 | Merge AF1 and FX20 to master; short re-test | to write | Both PRs green | Master with the new core and the fixes |
| 3 | **AF2**: builder tools and verify loop side by side, then skills, then test and switch over | to write | Step 2 done | The Copilot builds and tests whole bots; old Copilot off |
| 3 ‖ | **Fix pass 2**, beside AF2: what AF1 and FX20 left open, and what the re-test finds | to write | Step 2 done | Merged with AF2 |
| 4 | **Mesh launch**: Shehbaz deploys, runs `launch:check`, switches routing on job by job from `LAUNCH-MESH.md` (knowledge first, crisis always direct) | FX20's `LAUNCH-MESH.md` | FX20 merged; can sit between steps | Routing on in production |
| 5 | **AF3**: sandbox first (Stop: Incus or microVM), then across all bots, reports, live-bot updates; one after another, budget $25 | `chunk-af3.md`, `PROMPT-AF3.md` | AF2 and FX21 merged (23 Dec) | One Copilot for every bot |
| 5 ‖ | **Full test of master (AF2 + FX21)**, beside AF3 from day one, own worktree `../ally-platform-testaf2`; new bot MT Manthan Student Wellbeing; whole bot from one sentence, evidence card cross-checked, TA-1…TA-33 re-checked, mesh rehearsal; findings TB-n tagged AF3 or FX22; never touches production | `chunk-test-af2.md`, `PROMPT-TEST-AF2-FULL.md` | 23 Dec | `MANUAL-TEST-AF2-FULL-RESULTS.md` |
| 5 ‖ | **FX22, fix pass 3**, beside AF3: from the test's report plus AF2/FX21 leftovers; removes the old Copilot's code | to write from the test's report | The full test is done | One PR, merged with AF3 |
| 6 | Final full test and fixes | to write | AF3 merged | — |
| 8 | Then | `PLAN-21DEC.md` §Then | — | RC1-lite before pilots, SP2, Q5/T3, template phases (RL1, PR1, FL1), voice, connections |

**Parked:** the canvas builder and an agent-first home screen. UI comes last; the Copilot lives in today's panel.

## Ownership while sessions run side by side
| Area | Owner |
|---|---|
| `ally-ai/app/core/copilot_graph/` | AF1-C; AF2-V adds the verify nodes |
| Gateway routes `/internal/copilot/tools/*` | AF1-C creates; AF2-B adds parity tools |
| The four shared pieces | AF1 owns and publishes the interfaces early; FX20 uses them or builds at that interface; never two |
| The main checkout and AF1's worktrees | AF1 (FX20 never touches them) |
| FX20's worktree `../ally-platform-fx20` | FX20 (AF1 never touches it) |
| Simulator and judge | AF2-V |
| Router, `model_calls`, safety texts, limits | FX20 |
| Eval data and golden conversations | AF1-E; others add cases through it |
| Sandbox | AF3-X |

## Decisions waiting on Shehbaz
1. Tool calling approach (AF1-C Step 1).
2. Models for orchestrator, judge and simulator.
3. Sandbox runtime: Incus container or microVM (AF3-X Step 1).
4. Who pays for test runs on a builder's bot.
5. Owner of the safety probe set and the calibration labels.
6. Whether auto-apply of small draft changes (L2) is ever allowed.
