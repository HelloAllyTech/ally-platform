# Chunk AF1: the Copilot's core, designed from the builder's jobs (21 Dec 2026)

> Part 1 of 3 of the new Copilot. **Read `AF-ROADMAP.md` first**: it has the whole sequence (AF1 beside FX20 → merge → AF2 beside fix pass 2 → launch → AF3 beside fix pass 3), what each later part builds on AF1, and who owns which code. Design AF1 so AF2 (builder tools, verify loop, skills) and AF3 (all bots, sandbox, reports, live-bot updates) plug into it without rework. The design reference is `HARNESS-AF1.md` (Claude Code-style harness: LangGraph in ally-ai, receipts, Done set by code, simulator and judge, skills, bot-as-files view, hooks). The rules in `chunk-af1.md` (§2: parity, one set of actions, answers are views, four action levels, it speaks first) still hold; its phases are replaced by `AF-ROADMAP.md`.
> **Principle (Shehbaz, 21 Dec):** today's Copilot is not the model. **First map everything a builder does, then design the loop from that.** Today's Copilot is scored once, as a floor to beat. Nothing in it shapes the design unless the job map says it should.
> **Order:** AF1-J (job map and loop design, read-only) → stop for approval → AF1-E (yardstick) → AF1-C (core). **FX20, the fix pass, runs beside AF1** in its own worktree (one PR; it pushes its branch after every cause). **AF1 owns the four shared pieces** (language picker, permission check, readiness function, usage query): it writes their interfaces under "For the fix pass" in `CHUNK-AF1-NOTES.md` early and pushes them, and FX20 uses them, or builds a piece at that interface and tells AF1 the commit. Never two of anything. Both merge to master; then AF2 starts beside the next fix pass.
> **Where:** AF1-J pulls latest master in the main checkout, turns every Good Bots switch on, restarts the stack and runs the reference run there (Shehbaz's request; see `PROMPT-AF1J.md` §0); its documents go on a docs branch. Building sessions (AF1-E, AF1-C) each use their own worktree from up-to-date master, own database and ports, off Docker, with every Good Bots switch on. Never another session's worktree. Never push to master; never merge.

## 1. What AF1 gives a builder
A new Copilot core that does the builder's AF1 jobs (picked from the job map) and:
- never claims a result, a change or "All done" without the tool call and receipt behind it;
- answers in the language the builder used;
- saves an answer only to the question it answers (closers are never values);
- undoes the change it names, by id;
- may do only what the person's role allows, on each bot, including org-pinned NGO builders;
- shows what's left from one readiness function, and money from one usage query.

## 2. AF1-J: Builder job map → loop design (first; read-only; stop)

### 2a. The job map (`AF1-JOBMAP.md`)
**Every job a builder does, end to end.** At least:
- **Create:** from scratch, a template, a website, a PDF; the setup questions.
- **Knowledge:** add, check, fix, re-read; exact answers; what it doesn't know.
- **Doing things:** lists and bookings (fields, capacity, one per person, who the person is, consent), start cards, guided sessions and steps, if→then rules, follow-ups.
- **Safety:** the safety pack, the crisis reply and numbers, what it must never do.
- **Languages and tone.**
- **Parts and AI:** shelf parts, save a part, designer, helpers, a part's model and cost.
- **Testing:** Try it, test on past chats, compare, Why this answer.
- **Going live:** checklist, chat page and looks, bubble, link and QR, WhatsApp setup, invite-only.
- **Running it:** Inbox and hand-over, take over and hand back, memory and Forget, campaigns and reminders, questions it didn't know, how it's doing, limits and alerts, usage.
- **Changing a live bot:** small fixes, new parts, rolling back.

For **each job**, record:
- what the builder starts with (a website, a PDF, a sentence, a problem they saw);
- the steps and decisions, in order;
- what "good" looks like (the bot's behaviour, not the screen);
- how to check it worked (a code check, a simulated conversation, a list row written, a number matching a source);
- what went wrong in tests (cite the finding IDs from the 15–20 Dec runs and the 21 Dec trace);
- how often builders do it, and how much it matters (first day, weekly, rare);
- today's route and service function, and whether today's Copilot can do it (yes / badly / no).

**Sources:** every builder screen and the routes it calls; the manual tests (`MANUAL-TEST-15DEC-*`, `MANUAL-TEST-16DEC-*`, `MANUAL-TEST-17DEC-*`, `MANUAL-TEST-20DEC-FULL-RESULTS.md`); the trace (`~/Desktop/ally/trace-21dec/FINDINGS.md`, `HOW-IT-WORKS.md`, `PROMPTS-INVENTORY.md`) when it exists; the templates and shelf parts; the NGO use cases in `Ally Agents the complete plan` (2 Dec) and `AGENT-FIRST-RESEARCH-BRIEF.md`; competitor builders (`COMPETITOR-BENCHMARK-4DEC.md`, the harness research).

### 2b. The reference run (`AF1-REFERENCE-RUN.md`)
The quality bar the Copilot must beat: **Claude Code with Claude in Chrome builds two bots through the screens**, the way Shehbaz does today, logged step by step (what it read, what it decided, what it built, how it tested, what it fixed).
- Bot 1: a mental-health helpline (Strict pack, en/hi/mr), with session bookings and a guided session.
- Bot 2: a non-health NGO with registrations and if→then rules (pick one not used in earlier tests).
- Invented data only, bots named "REF …". Record the time taken, the steps, the cost, and a quality score for each bot on the job map's "good" checks.
- Note every place where the screens made it hard, and every judgement call it made that a Copilot would also need to make.

### 2c. The loop design (`AF1-LOOP-DESIGN.md`)
From the job map and the reference run:
- **Job types:** which jobs are quick look-ups, which need plan → build → verify → fix, which need the builder's approval (money, publish, safety), which are by hand only.
- **The loop** for each type, and where `HARNESS-AF1.md`'s graph (understand → plan → act ⇄ hooks → verify → fix → present → approve → publish) fits, and **what in it changes**.
- **The tools** each job needs: name, what it does, its level, its receipt, its undo, the service function it calls. Mark each **new**, **reuse the service** or **by hand only**. Tools are written new where today's Copilot tool is wrong; they always call the screens' service functions (one set of actions).
- **The verify checks** for each job (code checks, simulated conversations, list-state checks, numbers against sources, safety and language).
- **AF1's jobs vs AF2's:** AF1 takes the jobs needed for an honest core (the loop, receipts, Done, undo, interview, language, permission, the four shared pieces, and the most-used small edits). AF2 takes building whole bots with the verify loop and skills. Say which jobs go where and why.
- **Decisions for Shehbaz:** tool calling (provider tool calling vs a structured action plus tool search; test both quickly on 10 jobs and report), models for the orchestrator, judge and simulator, and anything else the map raises.

**Stop.** Send a short summary of the three files and wait for approval.

## 3. AF1-E: The yardstick (after AF1-J is approved; beside AF1-C)
- A request set of 300+ written **from the job map** (English, Hindi, Hinglish, some Marathi), with a held-out quarter; each case says the job, the expected tool calls and the expected bot state.
- Golden conversations and personas per bot type (helpline, booking/event, guided session) for the simulator AF2 builds.
- Bot-quality checks per job (from the job map's "how to check").
- Today's Copilot scored once on the set, as the floor. The reference run's two bots scored on the same checks, as the bar.
- Lives in the repo; a recorded run in CI; a live run on the held-out quarter becomes the merge gate for the Copilot.

## 4. AF1-C: The core (after AF1-J is approved; beside AF1-E)
- **The graph** in `ally-ai/app/core/copilot_graph/`, shaped by the loop design: classify the message once (request / answer / closer / correction), pick the reply language, check permission, plan (a plan card with testable "done" lines), act (the only writer; every write a change card with a receipt), hooks before and after each tool (safety, crisis text and sends refused; consent before lists with personal data; budget), a light verify (code checks), present from receipts, approvals through LangGraph `interrupt()`.
- **Gateway** routes in ally-be (`/internal/copilot/tools/:name`) that call the screens' service functions; the existing stream route relays the graph so the web panel doesn't change.
- **Receipts and Done:** each tool returns `{receipt_id, part, diff, checks}`; the final message is built from receipts by code; "All done" only with a receipt, a non-empty read-back diff and passing checks.
- **Undo by id:** names change-event ids from this thread, newest first, with a preview.
- **The four shared pieces, owned by AF1, built once:** the language picker (FX20 cause A extends it: the Marathi/Hindi split, Kannada and other scripts, short replies inheriting the last language), the permission check with the list of allowed actions (fixes the org-pinned 403), the readiness function (a list is Done only with fields, an identity field and usable abilities), the usage query (with FX17 G1's scope rules). **First thing in AF1-C:** write their interfaces and folders under "For the fix pass" in `CHUNK-AF1-NOTES.md` and push the branch, so FX20 can build on them. Before building each piece, check FX20's branch (`fix/agents-v2-fx20` or `fix/agents-v2-fx20b`) and its `CHUNK-FX20-NOTES.md` "For AF1": if FX20 already built it at your interface, merge that instead of writing a second one. The screens are wired by FX20.
- **Memory:** NOTES.md per bot (plan, build contract, open issues), BUILDER.md per builder (confirmed preferences), ORG.md per org (facts with sources). Never end-user data. Needs a migration (stop).
- **Tools for AF1's jobs** (from the loop design), behind `MANAGER_ENABLED` (off). The old Copilot keeps running until AF2's switch-over.

## 5. Stops (pause for Shehbaz)
- AF1-J's three files (the only stop before building).
- Tool calling and model choices.
- `TEXTS-AF1.md` (every new fixed text and prompt) and a small mock of the plan card and evidence card in today's panel, at 1440 and 390.
- Any migration (show the dry run).
- Anything near safety or crisis.
- Model spend over $0.25 in one go. Budget for AF1: **$8** (the reference run and the yardstick need real runs).

## 6. Always
- Every Good Bots switch on up to MESH5 in each session's own `.env`: `MESH_RECIPE_ENABLED`, `MESH_WALLET_ENABLED`, `MESH_COPILOT_MODELS_ENABLED`, `MESH_SHELF_ENABLED`, `MESH_HELPERS_ENABLED`, `MESH_DESIGNER_ENABLED`, `MESH_WISDOM_ENABLED`, `PL1_PARTS_LAYOUT_ENABLED`, `ASSISTANT_COPILOT_ENABLED`, `ASSISTANT_CARE_TEAM_ENABLED`, `ASSISTANT_SENTENCES_ENABLED`, `ASSISTANT_RISK_POLICY_V2_ENABLED`, `ASSISTANT_PROCEDURES_ENABLED`, `ASSISTANT_GUPSHUP_OWN_SETUP_ENABLED`, `GOOD_BOTS_OUTPUT_SCREEN_ENABLED`, the platform setting `whatsapp_bot.enabled`. Router off.
- Invented data only. Keys never shown, logged or sent to a model. Tests on past chats send nothing, write nothing and use masked data.
- Crisis suite and RX1 risk set 3 of 3, every language, before any PR.
- Keep branches current: `git fetch origin && git merge origin/master` (merge, never rebase).
- Each session ends with its notes, its PR (`gh pr create`, CI watched with `gh pr checks --watch`), and the Progress row. **Never merge, never force-push.**

## 7. Done when (AF1 as a whole)
- [ ] Job map, reference run and loop design approved
- [ ] Yardstick in the repo, floor and bar scored
- [ ] The core does AF1's jobs: beats the floor by a wide margin and comes close to the reference run on AF1's jobs; 0 invented results, 0 wrong-field writes, language right ≥98%, 0 actions beyond role; crisis suite 3 of 3
- [ ] The four shared pieces exist once (built by AF1, or by FX20 at AF1's interface), written up under "For the fix pass"; FX20's "For AF1" notes answered
- [ ] `CHUNK-AF1-NOTES.md`, `PR-AF1-*.md`, the Progress row; PRs open, CI green
