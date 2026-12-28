# Chunk AF3: the manager for every bot (23 Dec 2026)

> Part 3 of 3 of the new Copilot. **Read `AF-ROADMAP.md` first**, then `chunk-af2.md`, and from master `CHUNK-AF2-NOTES.md` ("For AF3"), `PR-AF2.md`, `AF1-JOBMAP.md`, `AF1-LOOP-DESIGN.md`, `CHUNK-FX21-NOTES.md` ("For AF2"/"For AF3"). AF3 builds on AF1's core and AF2's tools and verify loop; it never rebuilds them.
> **Starts now**: AF2 and FX21 are on master. **The full test of master (`PROMPT-TEST-AF2-FULL.md`) runs beside AF3** in `../ally-platform-testaf2`; its findings tagged "AF3" come to this session, the rest go to **fix pass 3 (FX22)**, which starts from the test's report in its own worktree.
> **Order: X first, then M, then R, then L**, one after another in one worktree (M, R and L all touch the Copilot graph). The sandbox's infrastructure may be prepared while waiting at Stop 1.
> **Production is off limits** while the launch video is recorded there, and in any case: AF3 never deploys.

## How to start
Open a new Terminal window and run:
```
cd ~/Desktop/ally/ally-platform && caffeinate -dis claude
```
Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-AF3.md and do what it says.**
`caffeinate -dis` keeps the Mac awake for as long as the session runs; keep the lid open and the charger in.

## 0. What AF3 gives a builder
**One Copilot across all their bots.** They can ask anything about any of their bots and get real numbers, tables and charts with an "Open" link to the screen; they get scheduled updates, watches and a "needs you" list in the Copilot thread; and they can change a **live** bot safely: see how its behaviour would change before publishing, publish an immutable release, and roll back in one step.

## 1. Decisions already made (do not reopen)
- Tool calling: a structured action plus `search_tools` (AF2's pattern). New AF3 tools are found through tool search, never all loaded at once.
- Models through OpenRouter; the orchestrator, judge and simulator AF2 picked. AF3 adds no new model role without a stop.
- Ally pays for test runs (AF2). The same holds for behaviour diffs in AF3-L: priced to Ally, capped per builder per day.
- The four shared pieces (language picker, permission check, readiness, usage) are AF1's. AF3 uses them; never writes a second one.
- UI comes last: everything lives in today's Copilot panel. The canvas builder and an agent-first home screen stay parked.
- Old Copilot code removal is fix pass 3's, not AF3's.

## 2. Decisions AF3 needs (stops)
1. **Sandbox runtime: Incus container or microVM** (Firecracker/Cloud Hypervisor). AF3-X Step 1 writes a one-page comparison (isolation, start time, memory, ops cost on our servers, how it runs locally on a Mac) and a recommendation. Shehbaz picks.
2. **L2: may small draft changes ever be applied without approval?** AF3-L asks with a concrete list of which changes would count as small. Until answered: never.
3. **Who owns the safety probe set and calibration labels** (still open from AF2). AF3-L's behaviour diff uses them; it records whose they are.

## 3. The sessions

### AF3-X: Code sandbox (first)
1. **Stop 1:** the runtime comparison above. While waiting, build what doesn't depend on it: the `analyze` tool's interface, the masking step, the result format.
2. **The runtime:** self-hosted, locked down. **No network** (no outbound at all), read-only base image with a fixed set of Python packages (pandas, numpy, matplotlib or plotly, openpyxl), CPU, memory, disk and wall-time limits, a non-root user, fresh per run, nothing kept between runs except the outputs. One org's data never in the same run as another's.
3. **Masking:** files go in **masked**: visitor names, phones, emails, college or member IDs and free text replaced by stable tokens before they enter the sandbox; counts, dates, categories and numbers stay. Unmasking happens only in Ally's code, only for the builder's own org, only when the answer needs it.
4. **`analyze` tool:** the Copilot writes code; the code runs in the sandbox over masked files; out come tables (CSV/JSON) and charts (PNG/SVG plus the data behind them). Numbers in the Copilot's answer are taken **from the outputs by code**, never retyped by the model. Every run has a receipt (inputs, code, outputs, cost, time).
5. **Spreadsheet import:** a builder's spreadsheet (lists, FAQs, slots) goes through the sandbox to be read and checked; the result is a **change card** (what will be added or changed, row counts, problems found), applied only on approval through AF2's tools.
- **Done when:** a hostile-code suite (network, file system escape, fork bomb, huge output, long run, reading another run's files) is all refused or killed; masked data never contains a seeded name or phone; numbers in answers match the outputs 100%; local and CI run the sandbox the same way.

### AF3-M: Across all bots (after X)
1. **Scope first:** every cross-bot question runs through AF1's permission check with the builder's org and role; Ally staff only through the staff path (which writes a staff-view row). **TA-2's lesson:** a test that a restricted builder can never get another org's bot into any answer, chart, file or tool result.
2. **Ask and show:** "which bot had the most crisis flags this month", "bookings by area across my bots", "where are people dropping off", "what does each bot cost me" — answered with a short text, a table or chart from `analyze`, and an **Open** link per bot to the right screen. Questions about one bot work the same.
3. **Read tools** across bots, reusing the screens' queries (usage, conversations counts, lists, scorecard, checklist, go-live state). No raw conversation text leaves the database unless the builder opens it on a screen.
4. **Action log:** one place (in the thread and as a screen section) listing every change the Copilot made across all bots, with receipts and undo where possible.
- **Done when:** a new yardstick part of 60+ cross-bot questions (held-out quarter) answered with numbers matching SQL 100%; 0 cross-org results; 0 invented numbers.

### AF3-R: Reports (after M)
1. **Scheduled updates:** a builder asks "every Monday, tell me how my bots did" → a schedule (stored, shown, editable, stoppable by asking or on a screen). Built on the existing scheduler with a **lock so one run happens once** even with two backends (TA-21's lesson).
2. **Watches:** "tell me when the health camp is full", "if crisis flags go above 5 in a day", "when credits drop below ₹500". Checked by code, not by a model.
3. **"Needs you"** in the thread: bookings waiting, hand-overs unanswered, go-live blockers, failed tests, limits near. Each with an Open link.
4. **Morning brief:** off by default; the builder turns it on.
5. **Never** sends anything to visitors; never replaces crisis alerting (crisis alerts stay where they are, immediate, and are only *mentioned* in reports). Outputs go to the Copilot thread; email only if a builder turns it on and FX22 confirms the mail path.
- **Done when:** schedules fire once each under two backends; watches fire on seeded events within one check interval and not otherwise; every number in a report matches SQL; turning a schedule off stops it.

### AF3-L: Live-bot updates (last)
1. **Working copy vs live:** a live bot is never edited in place. Changes go to its working copy (AF2's).
2. **Behaviour diff before publishing:** run the same simulated conversations (golden conversations for the bot type, the safety probe set, and the bot's own recent topics, masked) on live and on the working copy; show what changes: answers that differ, lists and steps that behave differently, safety results. A safety regression blocks publish (no override, as in AF2).
3. **Immutable releases:** publishing makes a numbered release (content, settings, safety pack, models); a running conversation finishes on the release it started on (or the doc says otherwise and why).
4. **Roll back** to any earlier release in one step, by the Copilot or a screen; it's a change card with a receipt.
5. **Stop 2 (L2)** before anything applies without approval.
- **Done when:** a planted behaviour change shows in the diff; a planted safety regression blocks publish; roll back restores the exact earlier behaviour (re-run the diff: empty); releases can't be edited.

## 4. Stops (only these)
1. The sandbox runtime choice (AF3-X Step 1).
2. `TEXTS-AF3.md` (every new fixed text and prompt) and a mock in today's panel at 1440 and 390: a cross-bot answer with a chart and Open links, the "needs you" list, a schedule card, the behaviour-diff card, the release list with roll back.
3. L2 and the safety probe owner (AF3-L).
4. Any migration (dry run first), anything near safety or crisis, spend over $0.25 in one go.
While waiting at a stop, carry on with work that doesn't depend on the answer. **Budget for all of AF3: $25** (about X $3, M $8, R $4, L $10).

## 5. Done when (AF3 as a whole)
- [ ] Sandbox hostile-code suite green; masking proven; runtime documented in `SANDBOX.md` (how to run locally, in CI, on our servers)
- [ ] Cross-bot yardstick part: numbers 100% vs SQL, 0 cross-org, 0 invented
- [ ] Schedules once-only under two backends; watches correct; morning brief off by default
- [ ] Behaviour diff, immutable releases, one-step roll back; safety regression blocks publish
- [ ] The full yardstick (AF1 + AF2 parts) not worse than AF2's final score; crisis suite and RX1 3 of 3 in every language
- [ ] `CHUNK-AF3-NOTES.md` (with "For the fix pass" and "For the final test"), `PR-AF3.md`, the Progress row; PR open, CI green

## 6. Ownership while AF3 runs
| Area | Owner |
|---|---|
| `copilot_graph/`, `/internal/copilot/tools/*` | AF3 |
| Sandbox runtime, `analyze`, masking | AF3-X |
| Scheduler lock and report jobs | AF3-R (FX22 owns the scheduler itself; coordinate through notes) |
| Releases and roll back | AF3-L |
| Router, `model_calls`, safety texts, limits, Inbox, go-live screens, old Copilot removal | FX22 |
| Eval data | AF1-E's set; AF3 adds the cross-bot part through it |
| `../ally-platform-af3` | AF3 only; never touches `../ally-platform-fx22` or `../ally-platform-testaf2` |

## 7. Always
- Own worktree `../ally-platform-af3`, own database, ports 83xx and **own Redis**; any Docker only as compose project `ally-af3` (never the test's `ally-testaf2` or the main stack's); every Good Bots switch on; router off; `MANAGER_ENABLED` on.
- Invented data only; keys never shown, logged or sent to a model; nothing real leaves the sandbox unmasked; simulated conversations never reach a real person or channel.
- The Copilot never edits crisis texts or helpline numbers and never sends messages to visitors.
- Crisis suite and RX1 risk set 3 of 3, every language, before any push.
- `git fetch origin && git merge origin/master` (merge, never rebase). **Never merge to master, never force-push, never deploy.**
