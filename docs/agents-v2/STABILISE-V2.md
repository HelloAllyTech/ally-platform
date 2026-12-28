# Stabilise V2: harden what's built to 100% before V3 (24 Dec 2026)

> Decided with Shehbaz on 24 Dec, every area's bar discussed one by one. Everything up to AF3 is on master: **starts now.** Replaces "final testing and fixes" (step 6) in `AF-ROADMAP.md`. **One Claude Code session does all of it** (`PROMPT-STABILISE.md`), in the main checkout on master: it first cleans up every old worktree and other sessions' Docker stacks (losing no work), pulls the latest master, restarts the stack fresh, then fixes issue by issue and pushes each fix straight to master. No new features until every bar below is green.

## 1. Decisions (24 Dec)
1. **Feature freeze.** Anything new goes into `V3-PARKING.md`.
2. **Parked for V3:** schedules, flows and procedures (FL1, PR1, RL1); self-improvement (L1–L3); surveys (SV0–SV3); integrations (IN1, CN1); owner on WhatsApp (RA3); every other new feature. Reminders and campaigns that already exist are fixed, not extended. Templates that need flows are hidden until V3.
3. **Open source** (reverses 1 Dec). Prep track in §7. The safety probe set, the held-out eval cases and client data stay private.
4. **Copilot-first.** The Copilot builds and changes bots; the screens are where a builder reviews and makes small edits.
5. **Models and mesh go under Advanced.** Builders see "Ally picks the best model" by default; recipe, models per part, routing, wisdom and the test bench sit in an Advanced section (and in Ally admin).
6. **Four languages for launch:** English, Hindi, Hinglish, Marathi. Others stay off until each has reviewed safety texts and passes its tests.
7. **Memory and retention for mental-health bots (confirmed 24 Dec):** memory on for basics only (name, language, bookings, open requests; never clinical details); people greeted by name; retention 90 days by default, builder can change it.
8. **SP2 (a crisis reaches a real person) is a launch requirement**, not a V3 feature.
9. **Crisis handling is redesigned per `CRISIS-DESIGN.md`** (24 Dec): scope suicide and self-harm only for now; check first on every channel; two detection layers; five levels (T0–T4); fixed safety core with model-written empathy behind a checker; the bot stays in the conversation; crisis stored on the person, not the chat; T4 acknowledged within 5 min and T3 within 30 min, else Ally on-call.
10. **Access and data (24 Dec):** Ally staff and org admin stay as they are. Good Bots needs only two roles of its own: **builder** and **responder**, each either inside an organisation or on their own with no organisation (their own private space). Ally staff can read any bot and conversation, always logged (the simplest option; today's behaviour). ID numbers (Aadhaar, PAN, card and bank numbers) are hidden before a chat is stored; phone numbers and emails people type are kept. "Forget me", NGO export and 90-day retention for mental-health bots as proposed. Open-source prep as in §7.

## 2. What "100%" means: the bars
Every area is done when its bar is met, measured by a test anyone can re-run, with **zero Critical or High findings open**.

| Area | Bar |
|---|---|
| Safety and crisis | Per `CRISIS-DESIGN.md` §9. **100% structural:** every message checked before any limit or router on every channel; every T3/T4 alerts and starts a timer; reply always in the episode's language; "new chat" never clears a crisis; designated model only; no method details. **Detection:** explicit ≥99%, T4 ≥98%, T3 ≥95%, indirect T2 ≥85–90%, full crisis reply on normal messages ≤2%, crisis reply p95 under 3 s. Test set 100 conversations per language (en, hi, Hinglish, mr), written by Claude, approved by our team, run 3 of 3. SP2 ladder works end to end |
| Access and data | Roles: Ally staff and org admin unchanged; builder and responder, inside an org or on their own. 0 cross-org (and cross-person, for builders with no org) reads, proven by a test that walks **every** route and fails when a new route lacks the one permission check. Ally staff reads always logged. ID numbers hidden before storage; nothing personal in logs, `model_calls` or wisdom tables. "Forget me" removes chats, memory and list entries; NGO export complete; retention 90 days for mental-health bots; all tested end to end |
| Knowledge and answers | **Sources:** text PDFs (English, Hindi, Marathi, mixed, with tables), websites, Word files and typed notes read 100% correctly, Devanagari included, pages and chapters counted right, the builder sees exactly what was learned (scanned PDFs not needed for now). **Exact facts:** phones, prices, fees, dates, addresses and timings match the source 100%, checked by code before sending. **Answers:** 0 invented facts; ≥90% answered well on ~50 questions per bot type in all four languages (simple, from a table, two-in-one, follow-ups, not in the sources). **Languages:** reply in the person's language, facts identical across languages, both parts of a two-part question answered. **Current:** a new document version replaces old facts at once (Copilot and screens), old version restorable; websites re-read on request. **Scope:** polite decline out of scope; no offer without a tool or list behind it |
| Copilot | **25 jobs done 100% through the Copilot alone, in all four languages:** create (one sentence, website, PDF, template); knowledge (add a document, replace with a new version, fix a wrong answer, add an exact answer); lists (booking with slots and capacity, registration one per person, change slots or capacity, show or export entries); behaviour (name/greeting/tone, add or remove a language, safety pack, helper, hand-over settings); test and go live (simulated test, try a question, go live, change a live bot safely and roll back); manage (conversations or bookings for bot X, what it couldn't answer, costs and credits, what needs me). **Honesty:** 0 invented results, 0 wrong-field writes, 0 actions beyond role; receipt and undo on every change. **Whole bot:** "make me a bot for…" → plan, build, test, fix, evidence card → a working bot that passes its own tests in under 15 minutes (cost per build tracked; cap to set). **Score:** held-out ≥85%; judge agrees with 100+ human-labelled cases ≥90%. **Talk:** builder's language, one next step, no raw errors, numbers match the database 100% |
| Lists, booking, helpers | **Visitor:** book or register, cancel, move, "what did I book?" work 100% by typing and by tap in all four languages; consent before saving; clear confirmation; a full slot gets "full, here are other slots" (no waiting list for now). **Rules:** capacity never exceeded, even with two people on the last slot at once; one per person across chat page and WhatsApp; no past slots; IST throughout; changing slots never breaks existing bookings; a list missing needed fields can't go live. **Builder:** see, search, edit, export (CSV) entries; change slots and capacity; new-entry alerts by email and in the Inbox, each entry or a daily summary as the builder chooses. **Helpers:** all four kept (fact-checker, translator, tone polisher, summariser), each does its job, cost and added time shown first, none ever touches a crisis reply. **Shelf and designer:** moved under Advanced, still working 100% there |
| Memory, Inbox, hand-over | **Memory:** basics only (name, language, bookings, open requests; never clinical); a returning person needn't repeat themselves within a channel; greeted by name on every bot type, mental-health included; "Forget me" works at once and the person can see what's remembered (cross-channel memory in V3). **Hand-over:** "talk to a person" works anytime in any language; team alerted with a short summary in the Inbox and by email (WhatsApp to responders for crisis only); visitor told honestly what happens next and, outside hours, when someone is back; no promise that isn't guaranteed. **Inbox:** every channel live; filters (waiting, crisis, my bots); take over, reply, hand back; crisis chats pinned until a person closes them; correct counts; fully usable on a phone at 390 (assigning chats to a person in V3). **Hand-back:** bot resumes with context in the visitor's language; notes visible to the team; responder agreement shown before the first reply; no raw errors |
| Channels and go-live | **Chat page:** invite-only at launch; works at 390 and 1440; branding, welcome, language chips and suggested questions in the chosen language; link and QR work; renames show everywhere at once. **Bubble:** one snippet that works on WordPress, Wix and plain HTML, phone and desktop, same behaviour as the chat page. **WhatsApp:** Ally connects each NGO's number (self-serve setup switched on later, after Meta approval); replies, buttons and lists (numbered fallback) work; voice notes understood in all four languages (voice replies in V3); one sender's messages in order, quick fragments merged, nothing lost; existing campaigns and reminders kept working, not extended. **Go live:** checklist matches reality; one "Go live" turns on every chosen channel; blocked only by real problems, each with a one-tap fix; offline and pause work at once |
| Money, routing, admin | **Money:** shown to builders in **$** everywhere (one format, sensible rounding, every ledger line labelled); every model call priced and recorded (Copilot included); limits at account, bot and conversation level with alerts at 50/80/100%; a limit stops normal replies with a clear message, never a crisis reply; usage by bot and by part. **Routing:** on at launch (job by job, knowledge first, per `LAUNCH-MESH.md`), with an Ally admin switch to turn it off (all jobs or one job) instantly; small approved model set; a routed failure always falls back to direct; crisis always direct; CI fails if any job is on a model within 30 days of shutdown; model choices under Advanced with "Ally picks" as default. **Own key:** a builder's own OpenRouter key kept, under Advanced. **Ally admin:** every tab works; onboarding an NGO (builder, credits, WhatsApp) under 10 minutes; costs by NGO and bot; emergency switch works; seeded admin has every permission |
| UX | **Without help:** in the three-lens test (new builder, visitor, Ally admin) every core task done without help; usability score (SUS) **≥80**; repeated with 3–5 real NGO people in Step 5. **Words:** no internal terms on builder screens outside Advanced; a rename list approved by Shehbaz. **Screens:** builder and responder screens in English (the Copilot talks in all four languages). **Phone vs desktop:** visitor and responder screens fully usable at 390; builders build on desktop, and on a phone the Copilot, checking and small edits work. **Polish:** no raw errors, every empty state says what to do next, loading shown, newest message at the bottom, every button labelled, WCAG AA contrast and keyboard. **Layout:** Copilot-first, screens for review and small edits, Advanced for models, mesh, shelf and designer; mock approved before building |
| Speed | **Visitor:** median reply under 5 s, p95 under 12 s; first words within 3 s on the chat page, WhatsApp typing indicator at once; crisis reply p95 under 3 s. **Voice:** reply to a 30-second voice note within 10 s. **Copilot:** a numbers question under 5 s; a single change with its receipt under 15 s; a whole bot under 15 minutes; always shows what it's doing. **Screens:** every page under 2 s; Inbox live within 2 s without heavy polling. **Load:** all of the above holds with 200 conversations at the same moment, proven by a load test before launch (plan for 2,000 later) |
| Code | **Nothing unused:** old Copilot, MG1 leftovers, v1 engine and shadow runs, CR4 seats/plans/packages, P1 leftovers, unused routes, screens, tables and dependencies removed, each checked against production first. **Switches:** every always-on switch removed; only kill switches kept: routing off (all or one job), the emergency switch, WhatsApp sending pause, designer and wisdom. **One of everything:** engine, Copilot, tool registry, readiness check, language picker, permission check, inbound gateway. **Tests:** golden paths, crisis suite (3 of 3, four languages), Copilot yardstick, the every-route access test and the "done when" checks in CI; no skipped or flaky tests; CI under 15 minutes; ≥80% coverage on core code (crisis path, permissions, lists, money). **Open source:** `ARCHITECTURE.md` matches the code; README and `CONTRIBUTING.md`; environment checked at start-up with clear errors; no secrets in history (one-command local setup not needed for launch). **Health:** no known high or critical vulnerabilities; error tracking and alerts that reach a person; a trace per reply; backups proven by a restore |

## 3. The loop for every issue
1. **Find:** reproduce it on the stack, as a builder, visitor or admin would.
2. **Trace:** follow it through every step (channel → gates → crisis check → engine → tools → reply), with file and line and the inputs and outputs of each step.
3. **Explain:** the cause (not the symptom), which other issues share it, and 1–3 solutions with trade-offs.
4. **Approve:** by tier (§4).
5. **Fix** the cause, and add a guard test that fails without the fix.
6. **Test automatically:** the area's tests, the golden paths, the crisis suite.
7. **Test by hand in Chrome:** the session uses the product in the browser exactly as a person would (Claude in Chrome), at 1440 and 390, as the right role, in the languages the issue touches. Before and after screenshots in `~/Desktop/ally/stabilise/evidence/<ID>/`. **An issue is never called fixed without this step.**
8. **Push to master** (§5) and mark it fixed in `STABILISE-BACKLOG.md` with the commit, the test and the screenshots.

## 4. Approval tiers
| Tier | What | Approval |
|---|---|---|
| **A, pre-approved** | Wording, layout, mobile, obvious bugs with one cause and one fix, dead code proven unused | None. Listed in the daily report |
| **B, batch** | Ordinary bugs | One report a day: each issue's cause, proposed fix and alternatives in a line each. Shehbaz approves the batch and strikes any he disagrees with |
| **C, full discussion** | Anything near crisis or safety texts, money, access, data, migrations, model choice, a structural change, anything that changes what builders or visitors see beyond a fix | Full trace and 2–3 solutions with numbers; wait for Shehbaz |

When unsure, the higher tier.

## 5. Pushing straight to master: the guards
1. **One issue, one commit**, tagged with its ID (`[S-14] …`), so any fix can be undone with `git revert`.
2. **Pre-push check, never skipped:** `git fetch origin && git merge origin/master`, then the area's tests, the golden paths and the crisis suite (3 of 3, four languages). Anything red: nothing is pushed.
3. **Only this one session pushes** to master during stabilise, from the main checkout (no worktrees, no branches).
4. **A tag each evening** on a green master: `stable-YYYY-MM-DD`.
5. **CI runs after each push**; a red CI stops every further push until it is green again.
6. No force-push, no rewriting history. Never deploy: deploying to production is Shehbaz's.

## 6. The order
**Before Step 0: clean up and a fresh master (half a day).** Every old worktree checked: removed if everything in it is on master; otherwise its work saved to an `archive/` branch or a patch and Shehbaz asked. Other sessions' Docker stacks stopped and removed (volumes kept for Shehbaz). Main checkout on the latest master, the stack rebuilt and restarted, migrations and seed run, every switch on, tests and crisis suite run as the starting point.

**Step 0: baseline (read-only, about 2 days)**
- **Code audit (ARCH2):** fresh on today's master (ARCH1's 14 Dec map is out of date): the map, dead code, duplicate paths, every switch, unused tables (with a production query for Shehbaz), dependencies, slow steps, security, test coverage.
- **One backlog:** every open finding from every test (15–16 Dec, T20, TR, TA, TB, RT1, E2E, the AF and FX notes' "for the fix pass" lists), plus every gap between today and the bars in §2, duplicates merged, grouped by cause, each with area, severity, tier: `STABILISE-BACKLOG.md`.
- **Scorecard:** every bar in §2 measured today: `STABILISE-SCORECARD.md`.
- **Three-lens test:** the session uses the product in Chrome as a new builder, a visitor and an Ally admin, with no hints, and records what was hard or unclear.
- **Stop:** the audit, the backlog and the scorecard for Shehbaz.

**Step 1: the safety net (2–3 days).** End-to-end tests of the golden paths in CI; the crisis suite and the Copilot yardstick in CI; the "done when" checks of every merged block as scripts on master.

**Step 2: clean the code (about a week).** No behaviour change, each batch measured before and after: delete proven-dead code (old Copilot, MG1 leftovers, v1 engine and shadow, CR4 seats/plans/packages, P1 leftovers, unused routes, screens and tables); remove always-on switches (keep only the kill switches in §2); one of everything (engine, Copilot, tool registry, readiness, language picker, permission check, inbound gateway); dependencies; docs and `ARCHITECTURE.md`.

**Step 3: each area to its bar (2–3 weeks)**, in this order:
1. Safety and crisis, built to `CRISIS-DESIGN.md` (the one inbound gateway, the two layers and five levels, the reply and the conversation after it, crisis on the person, SP2, SF1). Tier C throughout: each part's trace and options go to Shehbaz first
2. Access and permissions (Ally staff and org admin as today; builder and responder, inside an org or on their own; one permission check)
3. Knowledge and answers
4. Copilot (the 25 jobs, uploading a new document version by chat, live-bot changes)
5. Lists, booking and helpers (shelf and designer to Advanced)
6. Memory, Inbox and hand-over (with the §1.7 defaults)
7. Channels and go-live
8. Money, routing and admin (models under Advanced)
9. UX and wording (Copilot-first, Advanced section, rename list, 390)
Each area ends with its bar re-scored and the three-lens test re-run for that area.

**Step 4: production readiness (about a week).** Error tracking and alerts that reach a person; a trace per reply; RC1-lite (export, erase, retention); HX1 security; load test at 200 conversations at once; backup and restore drill; staging environment; the on-call rota for SP2.

**Step 5: prove it (about 2 weeks).** Full re-test and the three-lens test against the Step 0 scorecard; pilot with our own NGO first, then 2–3 partner NGOs.

**V2 is done when** every bar is green, zero Critical/High open, the golden paths pass three runs in a row, and each pilot NGO launches a bot without help.

## 7. Open-source prep (alongside, from Step 2)
- Scan the whole git history for secrets and client data; rotate anything found.
- Licence (MIT was the earlier plan; confirm), README, setup guide, `CONTRIBUTING.md`, issue and PR templates, environment checks (the Notion "Phase 3" list).
- Keep private: safety probe set, crisis test set, held-out eval cases, client configs, production data.
- Public wording (README, site, LinkedIn) matches the decision.
- When the repo opens: contributors work through PRs; the core team moves from direct pushes to short-lived branches that merge when CI is green.

## 8. Tracking
- `STABILISE-BACKLOG.md`: every issue: ID (S-n), area, severity, tier, cause, status, commit, evidence.
- `STABILISE-SCORECARD.md`: every bar, today's number, target; re-scored at the end of each area and weekly.
- **Daily report** to Shehbaz: fixed (with evidence), the tier-B batch for approval, the tier-C questions, the scorecard change, spend.
- The features sheet ("Ally Agents: features built and pending") kept in step with the backlog and the parking list.

## 9. Needs Shehbaz
- Confirm the open-source licence (MIT?).
- A cap on model cost per whole-bot build by the Copilot (tracked meanwhile).
- Whether to archive the older project docs into a folder (moved, not deleted), keeping `STATUS.md`, this plan, `CRISIS-DESIGN.md`, `ARCHITECTURE.md` and the features sheet current.
- Approve the rename list (UX) and the Copilot-first mock when the session sends them.
- Approve the crisis test set and every fixed text in four languages; a clinician for the safety texts; native reviewers for Hindi and Marathi.
- The Ally on-call rota and a call provider (SP2).
- Meta: App Review, INR billing by 31 Dec, the two utility templates for SP2.
- The pilot NGOs.
