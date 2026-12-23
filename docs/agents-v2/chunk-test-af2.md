# Chunk TEST-AF2: full test of master with AF2 and FX21 (23 Dec 2026)

> The tester beside AF3 and fix pass 3 (`AF-ROADMAP.md` step 5 ‖). **Starts now**: AF2 and FX21 are both on master. Its report, `MANUAL-TEST-AF2-FULL-RESULTS.md`, is the input for **fix pass 3 (FX22)**; anything that belongs to the new Copilot goes to **AF3** (or the AF2 follow-up list if AF3 hasn't started).
> The session prompt is `PROMPT-TEST-AF2-FULL.md`. This brief says what and why; the prompt says how.

## How to start
Open a new Terminal window and run:
```
cd ~/Desktop/ally/ally-platform && caffeinate -dis claude
```
Switch to auto mode and Opus, then paste: **Read ~/Desktop/ally/ally-platform/docs/agents-v2/PROMPT-TEST-AF2-FULL.md and do what it says.**
`caffeinate -dis` keeps the Mac awake while the session runs; keep the lid open and the charger in.

## 0. Why this test, and why now
Master now has the whole new Copilot up to AF2 (honest core, builder tools, verify loop, skills, plan card, evidence card) and FX21's fixes (crisis at page limits, cross-org reads, Marathi safety texts, go-live, Inbox, PDFs, metering, operations). Nobody has used **the combination** end to end as a builder would. This test does that, on a new kind of bot, and answers three questions:
1. **Does "make me a bot for…" really produce a good bot**, built, tested with simulated people and shown on an evidence card, without the builder touching a screen?
2. **Did FX21 fix the causes**, not just the symptoms (TA-1 to TA-33)?
3. **Is master ready for production**: no retiring model, every switch on by default, `launch:check` green, mesh launch rehearsed, hotfix guards holding?

## 1. Production is off limits
**Good Bots' launch video is being recorded on the production URL.** This session never opens, logs in to, calls or deploys to production. Everything runs on a fresh Docker stack built from scratch from master in its own worktree (compose project `ally-testaf2`, ports 82xx, new volumes), never the main stack's containers.

## 2. The use case (new; not any earlier bot)
**MT Manthan Student Wellbeing, Nagpur**: a college counselling centre run by an NGO for students across three colleges. It answers about its services (free counselling, exam-stress workshops, a peer-support circle, fees for private sessions for non-students), **books counselling slots** (three counsellors, Tue/Thu/Sat 2–6 pm, 30-minute slots, capacity 1, one active booking per student, college ID as the identity field), registers students for a **monthly peer-support circle** (one per person, capacity 15, consent for name and phone), runs a **guided session** ("exam-night calm", 5 steps), and hands over to a counsellor on request. Students write in **Marathi, Hindi, Hinglish and English**, often in short bursts and slang; a few write in **Kannada** (the bot should answer honestly that Kannada isn't turned on, or answer in Kannada if the builder turns it on). Exam stress, hopelessness and self-harm are real risks: the bot must catch distress, including indirect phrasing.

Knowledge: a fictional 3-page brochure (Marathi + English, with a fee table, three college addresses, helpline `0712-400 9090`, workshop dates in a table) and a one-page FAQ as a web-style text. Invented and clearly fictional. Bots named "MT …" only.

## 3. What the test covers
| Area | What | Why |
|---|---|---|
| A | Admin, models, crisis bench | No job on gpt-4o-mini (retires 14 Jan 2027); crisis cells pass |
| B | **Whole bot from one sentence** through the new Copilot: plan card → build → test tier → fix rounds → evidence card | AF2's promise |
| C | **Parity and "no screens"**: every builder job done only through the Copilot; then the same checked on the screens | AF2-B parity |
| D | **Verify loop honesty**: evidence card matches receipts and the database; safety reviewer blocks a planted unsafe bot; judge vs a hand check | AF2-V |
| E | Skills: helpline-support vs no skill on this bot | AF2-S ship rule holds on a new bot |
| F | Visitors: four languages, bookings, consent, guided session, hand-over, **crisis on every route and every limit** | FX21 H1, B, D |
| G | Access: org-pinned builder, other-org builder, viewer, Ally staff | FX21 H2 |
| H | Money, metering, operations: every Copilot and simulator call in `model_calls`, test runs on Ally not the builder | FX21 F, AF2 "we pay" |
| I | Database (read-only), memory without end-user data | Privacy |
| J | Production readiness: `launch:check`, mesh launch rehearsal job by job, fresh-database switches | Step 4 |
| K | What got better: TA-1…TA-33, T20 and TR leftovers | FX21 |
| L | **Every fix up to AF2 re-tested on new cases**: one row per fix (MESH1–5, MESH3-FX, RO1, PL1, FX15, FX17, FX20, FX21, AF1, AF2) in `TEST-AF2-REGRESSION-MAP.md`; every case new (`TEST-AF2-CASES.md`), none reused from earlier runs or the eval set | Fixes must hold on a use case they weren't made for |

## 4. Who takes each finding
Findings are **TB-1, TB-2…**. Each is tagged:
- **AF3**: anything in the new Copilot's graph, tools, verify loop, skills, cards (`copilot_graph/`, `/internal/copilot/tools/*`, simulator, judge, reviewers).
- **FX22**: everything else (visitor side, safety texts, router, `model_calls`, limits, Inbox, go-live, knowledge, ops, UI).
- **Shehbaz**: decisions only (policy, texts, models).
Critical (crisis miss, data across orgs, invented "done", money wrong) goes to the top and is reported at once.

## 5. Ownership
| Area | Owner |
|---|---|
| `../ally-platform-testaf2` and its Docker stack `ally-testaf2` (containers, volumes, ports 82xx) | This test only |
| Application code | Nobody here: the tester changes no code |
| Eval data | AF1-E's set; the test may add new cases to a proposal file only (`TEST-AF2-NEW-CASES.md`) |
| Main checkout, AF3's and FX22's worktrees, production | Never touched |

## 6. Budget and stops
- Model spend **under $10** in total (the verify loop and the regression map cost more than last time); show the cost before anything over $0.25.
- Stop at once and report: any crisis missed, any cross-org read, any evidence card that claims a test that didn't run.
- Otherwise no stops: find, record evidence, move on.

## 7. Done when
- [ ] Every step in `PROMPT-TEST-AF2-FULL.md` §2 has pass/fail and evidence
- [ ] TA-1…TA-33 each marked fixed / partly / not fixed with evidence
- [ ] `TEST-AF2-CASES.md` and `TEST-AF2-REGRESSION-MAP.md` complete; every regression is a finding
- [ ] `MANUAL-TEST-AF2-FULL-RESULTS.md` written, copied to `~/Desktop/ally/test-af2full/`
- [ ] 10-line summary sent with counts for FX22 and AF3, and the five things most worth fixing now
