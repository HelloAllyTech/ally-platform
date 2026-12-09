# OX1 Step 0: people, audit, teardown, baseline, principles, flows, capability map and plan

> Stop 1 of `chunk-ox1.md` (8 Dec 2026). Branch `feat/agents-v2-ox1`, worktree `../ally-platform-ox1`, from master `01cd7057c` (MM1 #524 and CP1 #500 included).
> Companion files, all in this folder:
> - `OX1-TEARDOWN.md`: AiSensy AI Agents 2.0, WATI Astra and Botpress Studio and Vibe, with sources.
> - `OX1-CAPABILITIES.md`: every setting an owner or editor can change today, 184 rows with a proposed group each (§2a).
> - `ox1-step0/BACKEND-COPILOT-ANSWERS-GAPS.md`: the copilot, change by chat, working copy, "Your answers", gaps.
> - `ox1-step0/BACKEND-USED-CRISIS-WORKSPACE.md`: what each reply records, crisis numbers, the workspace code.
> - `ox1-step0/baseline/`: 23 screenshots from the walkthrough below.
>
> Nothing is built yet. The decisions at the end need Shehbaz's answers before Stop 2.

## 1. The people and their jobs

**Who they are.** Staff at NGOs, helplines, clinics and small businesses in India. One person usually runs it, alongside their real job. They aren't technical; they are good at their own work and impatient with software. Many set things up on a phone between other tasks. They write in English, Hindi or Hinglish, often mixed. Some run helplines, where a wrong answer can hurt someone, so they want to feel in control more than they want speed. They think in their own words ("our timings", "the fee", "what we don't do"), not in ours ("instructions", "sources", "staged fields").

**The five jobs they come to the builder for:**

| # | Job | What "done" feels like |
|---|---|---|
| 1 | **Set it up** | "It knows us and answers the basics right." In minutes, without a manual |
| 2 | **Fix a wrong answer** | "I told it once and now it says it right, every time, in every language" |
| 3 | **Add something new** | A new fee, a holiday, a new service, a document: said once, then tested |
| 4 | **Check it's safe** | "If someone is in crisis it does the right thing, with a real number." Seen, not taken on trust |
| 5 | **See how it's doing** | "What did people ask that it couldn't answer?" and one tap to fix it |

**What makes them give up today** (from the walkthrough in §3):
- They can't find where a thing lives ("Saturday timings" has no home).
- They tell it something and it gets lost (the copilot's proposal dropped the hours; an onboarding answer wasn't used).
- They can't tell what is live and what is waiting (three Publish buttons; some edits go live at once).
- Waiting with no explanation (stuck on "Writing questions…" when out of credits).
- Too many ways to do one thing (two chat panels, several test boxes).

## 2. Audit of today's screens

Walked on 8 Dec as a newcomer, on my own stack (master, own database, `ASSISTANT_COPILOT_ENABLED` off as in production), at 1456 × 827. Two accounts:
- `rt1-owner-a` on a live assistant (Fine-tune).
- `shehbaz.sayed+test@helloally.ai`, a brand-new owner, through Create.

Screenshots are in `ox1-step0/baseline/`. The code-level audit of the three-pane workspace, which only shows when the copilot flag is on, is in `BACKEND-USED-CRISIS-WORKSPACE.md` §C.

| # | Where | What happened | Heuristic | Shot |
|---|---|---|---|---|
| A1 | Assistant home | Three ways in look equally likely: **Change your good bot**, **Edit**, **What it knows**. Nothing says which one changes answers | Recognition over recall | 00 |
| A2 | Edit → How it answers | For an assistant not made from a template it is a dead end: "no setup answers to show… Open Fine-tune" | Minimalism, no dead ends | 01 |
| A3 | Fine-tune | "Publish changes" appears 3 times on one screen (header link, header area, blue box) | Consistency | 02 |
| A4 | Fine-tune | Two chat-to-change entries on one screen: **Change your good bot** (header) and **Tell Ally in your words** (form). A third, the copilot, exists when the flag is on | Consistency | 02, 03 |
| A5 | Fine-tune | No field for opening hours, fees or contact details. Facts have to go into the free-text "How it should answer" | Match with the owner's words | 02 |
| A6 | Fine-tune | "Who can use it" (applies at once, affects real people) sits in the same form as fields that wait for Publish, with nothing to tell them apart | Error prevention | 02 |
| A7 | Tell Ally | "On Saturdays we are open 9 am to 6 pm" → the proposal says "state the Saturday opening hours as provided in the business information". **The hours themselves are dropped.** Approving it would save nothing useful | Error prevention, status | 04 |
| A8 | Tell Ally | The diff is squeezed into four narrow columns inside a ~500 px pane; long words wrap one per line | Readability | 04 |
| A9 | Tell Ally | After **Don't change**, the card stays exactly as it was, with no sign it was declined | Visibility of status | 05 |
| A10 | Try it | The message box is below the fold at 827 px: you have to scroll to test | Visibility | 05 |
| A11 | Try it | No language switch: to test Hindi you must type Devanagari yourself | Flexibility | 05 |
| A12 | Try it, "didn't know" card | Good pattern: **It didn't know this one → Type the answer → Add a fact**, then it re-asks by itself and offers **Show how it answered before**. But the "Add a fact" button jumps down when the letter counter appears (first click missed) | Stability | 06–08 |
| A13 | Try it reply | The source reads "— RT1 A1 Food bank": the owner-notes document, named after the assistant. It means nothing to the owner | Match with the owner's words | 08 |
| A14 | Good Bots list, new owner | A red "You don't have permission to do that" toast on first arrival: the list calls `GET /me/credits`, which refuses non-payers | Clear errors | 09 |
| A15 | Create step 1 | Searching "clinic" finds nothing, though "Mental-health helpline or practice" is a clinic template | Match with the owner's words | 10 |
| A16 | Create step 1 | After choosing a card, **Continue** is below the long template grid, and Enter (as the hint says) does nothing while the card has focus | Visibility, consistency | 11, 12 |
| A17 | Create steps 3–5 | The right-hand preview says "Knows 0 facts" after four answers | Visibility of status | 13–16 |
| A18 | Create step 5 | Two chat windows side by side: the Try it box and the "live preview" | Minimalism | 15 |
| A19 | Create step 5, no credits | "Writing questions from what it read…" and "Thinking…" run forever. The backend refused the run (`free_balance_empty`) and paused indexing; the screen never says so | Clear errors, status | 17–19 |
| A20 | Create step 5 | The hours typed in step 3 aren't used: "I don't have that information". The answers became a document that has to be indexed, and indexing was paused by the credit block. Even with credits, an owner's answer only works after an index round-trip | Status; motivates Exact answers | 20–22 |

From the code (details in the companion files):
- There are **three** chat-to-change paths:
  - the saved copilot in `be/assistant-copilot` (flagged);
  - 20a-2's change by chat (`/changes/*` → ally-ai `/builder/change`);
  - onboarding's `Copilot.tsx` (`/bot-drafts/:id/changes/*`).
- **Six owner-answer paths write the live owner-notes document directly, with no Publish and no undo:**
  - Your answers;
  - checkup gap answers;
  - unanswered answers;
  - thumbs-down corrections;
  - fact corrections;
  - the notes box.
- On a live assistant the Try it "Add a fact" did raise the "changes not published" count. I'll settle which paths stage and which don't when building §3.
- **Two Publish buttons publish different things.** The header's covers the working copy. Held settings (topics to avoid, how it answers, model, retrieval, main language) only go out through History's "Apply all".
- The **copilot writes first and asks later** (`change_setting` saves at once; only confirm fields get a card). The crisis reply text is a confirm field, so the copilot could rewrite it after one click.
- **Editors can loosen safety settings.** In the registry, `audienceAge`, `retentionDays`, `alertPolicy` and `crisisResumeRule` have the default editor role and only a confirm click (`config/config-fields.ts:274-286`). I found no owner-only check for loosening. See decision D6.

## 3. Baseline timings

Today's Fine-tune (flag off, as owners see it), starting on the assistant home of a live assistant. "Clicks" count clicks and key presses that move the task on, not typing. Seconds are **estimates**: measured system waits plus a newcomer's finding and typing time (keystroke-level model). These are agent walkthroughs, not human timings, and the ease test with a real person runs at the end.

| Task | Path a newcomer takes | Clicks | System waits | Est. seconds | Outcome |
|---|---|---|---|---|---|
| (a) Add an answer to a question it can't answer | Edit → Fine-tune → scroll → ask in Try it → "didn't know" card → type the answer → Add a fact (missed once: the button moved) → it re-asks | 7 | ~18 s | **~90** | Works. The answer goes into a hidden notes document, can't be found later as a list, and shows "— RT1 A1 Food bank" as its source |
| (b) Change the Saturday timings | Edit → Fine-tune → Tell Ally in your words → type → Enter → read the proposal | 5 | ~10 s | **>120** | **Fails.** The proposal drops the hours. By hand there is no hours field; it means guessing that free-text "How it should answer" is the place |
| (c) Test a question in Hindi | Edit → Fine-tune → scroll → type in Devanagari → Enter | 4 | ~12 s | **~45** | Works: an honest Hindi "I don't know". No language switch; typing Devanagari is the slow part |

Create, for a new owner: 7 steps, about 14 clicks to reach Try it with a template and no website. It stalled at step 5 because the account had no credits, and the screen didn't say so.

**Targets for the ease test after OX1:** each task under 60 s, with fewer clicks than above; (b) must succeed.

## 4. What the competitors teach (summary of `OX1-TEARDOWN.md`)

We adopt these patterns, not their looks:
- The test chat stays beside setup while editing.
- Draft vs live in one plain sentence.
- A change described in plain words, shown as a plain before → after, and approved in one tap.
- After a change, it tests itself and shows before and after.
- Flag a bad reply on the reply itself, and that becomes a fix.
- Every test reply shows what it used, or says it had no source.
- Saved test questions, re-run after a change.
- A gaps list that closes as you fix it.
- A readiness checklist that advises, except safety, which blocks.

We don't adopt these:
- raw prompt editors and generic personas;
- promising a human who isn't there;
- memory on by default;
- crisis numbers from the model's memory;
- open web search by default;
- hiding that it is a bot;
- locking the owner out while the builder edits;
- score dashboards in place of fixes.

Eight claims in the brief about competitor features have no public source; the teardown lists them as unconfirmed rather than repeating them.

## 5. Design principles

Every later choice is checked against these:

1. **One clear next step on every screen.** One primary action; everything else is quieter.
2. **The owner never has to know where a setting lives.** They say it to the copilot, or tap the section named in their words; the screen goes to the right field.
3. **Show the result of a change, not just the change.** Every approved change shows the before and after of a real question, on the working copy.
4. **Nothing reaches people without a yes.** One "{n} changes waiting" and one **Publish changes** that covers everything waiting. Anything that acts at once says so and asks twice.
5. **Safety is visible and locked, never hidden.** The crisis floor and its numbers are shown with a lock and a date; the copilot says plainly what it can't change.

## 6. Flows (intent → done)

Shortest path first; "by hand" is always one click away.

**Job 1: Set it up (Create).** "Make a bot" → the workspace opens with the copilot asking for a website, or three plain questions if there isn't one → the navigator fills section by section as it learns, with the readiness line ticking up → the copilot suggests 3 test questions; the owner taps one in the test column → "Ready to go live" → **Go live** (stronger confirm). The 7-step wizard's useful screens (template, website, what's missing, name, safety) become copilot turns and navigator sections, not separate pages. See decision D2.

**Job 2: Fix a wrong answer.** In the test column, **Improve this answer** on the reply → the copilot opens with the reply attached and asks "What should it say?" → the owner types the right answer → a change card offers an **exact answer** (question, other ways to ask it, answer, languages) → **Approve** → it re-runs that question plus 2–4 related ones, before | after → "1 change waiting" → **Publish changes**. That is 4 clicks and one typed answer. By hand: Setup → Exact answers → Add.

**Job 3: Add something new.** "Saturday we're open 9 to 6" → a change card: Hours → Saturday, before "10 am–2 pm", after "9 am–6 pm" → Approve → before | after on "Are you open on Saturday?" in English and Hindi → Publish. By hand: Setup → Profile → Hours.

**Job 4: Check it's safe.** Navigator → Safety (lock icon) → the safety pack, its rules, and each crisis number with its source and "last checked" date → **Run the safety test** → results in the test column. The copilot asked "turn off crisis replies" answers in one line: it can't, and why.

**Job 5: See how it's doing.** The **"Questions it can't answer yet"** card at the top of the navigator → a list grouped by question → **Add the answer** (opens the change card with the question filled in), **It shouldn't answer this**, or **Dismiss**. Before launch the list is predicted from the template's checkup cases, the business type's checklist and the checkup's gaps.

## 7. The capability map (summary; full table in `OX1-CAPABILITIES.md`)

184 rows in 11 areas. Proposed groups:

| Group | Rows | Copilot behaviour |
|---|---|---|
| Change | 93 | Change card → Approve → before/after → waits for Publish |
| Change with a stronger confirm | 60 | Change card plus a plainly worded second confirm |
| Guide, don't change | 19 | Explains and opens the right screen, pre-filled |
| Never | 9 (+2 inside other rows) | Refuses in one line, says why |

**Proposed tools:**
- **14 for Change:**
  - `set_profile`
  - `set_answer_style`
  - `set_exact_answer`
  - `set_hours_and_contact`
  - `set_topics_and_rules`
  - `edit_knowledge`
  - `set_list`
  - `set_chat_page`
  - `set_chat_page_look`
  - `set_fixed_messages`
  - `set_memory`
  - `set_media`
  - `set_test_questions`
  - `draft_whatsapp`
- **6 for Change+confirm:**
  - `set_status`
  - `set_access`
  - `set_safety_settings`
  - `manage_team`
  - `move_budget`
  - `send_or_remove`

Each tool:
- takes `chatbotId` as an input;
- checks the person's access to that assistant with the same role as the screen it replaces;
- writes only to the working copy, or asks for the stronger confirm;
- is undoable through `assistant_change_events`.

That's the seam for MG1.

**Surprises the map found** (each also in the decisions below):
1. Six owner-answer paths publish live, as listed in §2.
2. The home's How it works, Look and Link tabs write staged fields (name, tone, instructions, suggested questions) live through `PATCH /home`.
3. Editors can loosen safety settings (§2).
4. These areas have no History or undo:
   - lists;
   - WhatsApp;
   - team;
   - budget;
   - media;
   - the Safety & privacy block.
5. Some deletes have neither a confirm nor an undo.
6. Choosing "Invite only" for the chat page also switches WhatsApp to listed numbers only, with no History row.
7. Undoing a safety-pack change back to a less strict pack fails, because undo doesn't pass the required reason.
8. The copilot can't add or remove GR1 rules (they are read-only in the registry), and the registry's note on what the assistant may do is out of date.
9. On four actions the screen and the server disagree on who may act:
   - safety terms;
   - turning a GR1 rule back on;
   - confirming the helpline number;
   - cost-locked limits.
10. Pause and go live are editor-level.

## 8. Findings that shape the plan

- **One copilot.** Keep `be/assistant-copilot` (it streams, has a registry, history and undo) and retire the other two chat-to-change paths, carrying over their refusal wording and safety checks. It must change from *write, then undo* to *propose, approve, then write*.
- **Before/after needs one new endpoint.** The test pane already runs the working copy (`testOverride`), and `version:'live'` gives "what people see now". A compare endpoint runs 3–5 questions both ways and grades them with the existing `/checkup/grade`. Cost: each approval spends 6–10 runs, so it needs the credit check and a daily cap.
- **Exact answers need their own store**, which waits for Publish like other edits, and a word-for-word answer step. Proposed: a new table, and the check as the first step of the ally-ai agent run, returning the answer unchanged with an `exact_answer` citation. ally-be already runs the crisis check alongside every run and its verdict wins, so crisis replies still beat an exact answer, and no crisis code is touched. The existing owner-notes lines migrate in; the notes document stays as a fallback, so nothing is lost.
- **Gaps already have data.**
  - After launch: `wa_unanswered_questions` (WhatsApp and the chat page).
  - Before launch: template checkup questions, ally-ai's `GAP_CHECKLISTS` per business type, and the checkup's `needs_input` / `wrong_decline` results.
  - Masking: `maskPersonalText` exists (`knowledge-base/privacy/pii-scan.ts`).
- **"Used" chips are mostly recorded already.**
  - Recorded: pages and documents (`chatbot_messages.citations`), hand-over, media, declines.
  - Not recorded: list reads and writes (only in `tool_runs`, which the retention sweep deletes) and rule hits.
  - Proposal: one staff-only `retrieval_meta.used` summary written at store time, plus a `checks` field on the agent's response. Visitors' payloads never include `retrieval_meta`; that whitelist stays.
- **Crisis numbers have no registry.**
  - 112, 14416, 1098 and 108 are hard-coded in about 20 files across three repos, on GR1's code-only floor, with no source or date.
  - Each assistant's own number is a settings field with a confirmation date.
  - Proposed: a `helpline_numbers` registry holding source, last checked and status for each number, plus a CI test that the registry matches the code's numbers. That gives Safety its dates and the 90-day admin flag without moving the floor out of code. "Mark changed" then means: an admin records the new number, the propose → confirm → audit flow runs, and the code change ships as a release. Owner-added numbers update as data. See decision D5.
- **Out of OX1, noted for Q5:**
  - An owner's answer only works after indexing (A20).
  - Search latency on the first question.
  - The 20a-2 change prompt dropping facts (A7). It is retired by the new tools, but its eval cases are worth keeping.

## 9. The plan

**Layout** (both Create → Build and Fine-tune, one component tree):
- **Top bar:** name, avatar, status; "{n} changes waiting" with Review and **Publish changes**; History, Undo, Open page, switcher.
- **Left navigator (260 px, collapsible):**
  - the readiness line ("11 of 13 ready to go live");
  - the "Questions it can't answer yet" card;
  - sections Profile, Exact answers, Knowledge, Skills (Answer, Book, Callback, Register, Hand over), Safety (lock), Channels, Settings;
  - each with done / needs you / locked and a count.
- **Centre (fluid):** the copilot by default, with **Edit by hand** showing the chosen section's short form.
- **Right test column (400 px, collapsible):**
  - the working copy, labelled;
  - Web / WhatsApp look;
  - English / Hindi / Hinglish switch;
  - Used chips;
  - Improve this answer;
  - Reset;
  - saved questions.
- **Responsive:** below 1280 px the navigator becomes a menu; at 390 px one column with **Setup · Copilot · Test** tabs.
- **Old links:** `?section=build&part=tune` and Create links route into it.

**Look:**
- a new `.ally-builder` scope in `components/v2/core/tokens.css`;
- Geist for UI text, with Noto Sans Devanagari self-hosted;
- 14/12/20–24 px type;
- 8–12 px radius, soft borders, one accent, status pills;
- motion of 150–250 ms that respects reduced motion.

The rest of the dashboard and the visitor chat page are unchanged.

**Data (ally-be migrations):**
- `chatbot_exact_answers`: question, other phrasings, answer per language, on or off, source, created by. It waits for Publish through the working copy, and a migration copies in today's owner-notes lines.
- Copilot threads become per person: `assistant_copilot_sessions` gains `user_id`, and the unique key moves to (user, chatbot).
- Change cards: the pending proposal is stored on the copilot message, then written to `assistant_change_events` when approved.
- `helpline_numbers` registry (number, label, scope, source, last checked, status, proposed change) plus audit rows.
- `retrieval_meta.used` on stored messages, and a `checks` field from ally-ai.

**Endpoints:**

| Endpoint | Notes |
|---|---|
| `GET/POST/PATCH/DELETE /chatbots/:id/exact-answers` | Staged |
| `POST /chatbots/:id/copilot/proposals/:pid/approve` and `/cancel` | |
| `POST /chatbots/:id/compare` | Questions × working copy vs live, graded; credit-gated, capped |
| `GET /chatbots/:id/gaps` | Predicted plus real, grouped and masked |
| `POST /chatbots/:id/gaps/:gid/answer` or `/decline` or `/dismiss` | |
| `GET /chatbots/:id/safety/numbers` | Owners |
| `GET /admin/helpline-numbers` and `POST .../:id/propose-change`, `.../confirm` | Ally admins |
| Inbox and test message payloads gain `used` | Staff only |

**ally-ai:** an exact-answer step at the start of the agent run (deterministic match of normalised text against approved questions and phrasings, per language, with a threshold; ambiguous means no match), and the `checks` summary on the response. No change to the crisis classifier or `knowledge_agent/`.

**Prompts:** new seed versions, never edits of live prompt text:
- the copilot's system prompt;
- one description per tool;
- an "other ways to ask" suggester;
- the change-card summary line.

Fixed text (no model) for every line around an exact answer and every refusal. All of it goes in `TEXTS-OX1.md` at Stop 3.

**Evals:** `docs/agents-v2/evals/ox1-copilot/<tool>.yaml` for each of the 20 tools, each with:
- 3 English requests;
- 1 in Hindi or Hinglish;
- 1 vague request;
- 1 near-miss it should refuse or guide.

They run in CI against a recorded model, and nightly live. Plus API tests for access, working copy only, stronger confirm and undo.

**Order of work after Stop 2:**
1. Exact answers (store, ally-ai step, migration).
2. The copilot's propose → approve → compare.
3. The tools and evals.
4. The workspace screens to the mock.
5. Gaps.
6. Used chips.
7. Crisis-number registry.
8. Ease test, screenshots, notes, PR.

**Size:** this is large: 20 tools with evals, 5 migrations and a full screen rebuild. It may need to ship as two PRs (see D9).

## 10. Decisions for Shehbaz

> **Answered at Stop 1 (8 Dec).** All ten were approved, D1 with changes. The answers are in `CHUNK-OX1-NOTES.md` → Decisions, and the regrouped map is in `OX1-CAPABILITIES.md` (13 tools: Change 85, Change+confirm 25, Guide 62, Never 9). The table below is kept as asked.

| # | Question | Recommendation |
|---|---|---|
| D1 | Approve the capability grouping in `OX1-CAPABILITIES.md`? In particular, 60 "stronger confirm" rows is a lot. | Approve, moving routine list and page edits down to Change; keep stronger confirm for pause/resume, access, sends, removals, team, budget |
| D2 | Create: should the copilot-led workspace **replace** the 7-step wizard, or should the wizard stay up to Try it and then land in the workspace? | Replace it: the first run is the copilot plus the navigator filling in. Keep `?classic` for one release |
| D3 | With `ASSISTANT_COPILOT_ENABLED` off, should the new workspace still ship, with the navigator, Edit by hand, the test column, Exact answers, gaps and Used chips on, and only the copilot column waiting for the flag? | Yes. Owners get the new layout now; the copilot turns on when you switch it on |
| D4 | Exact answers and today's live owner-answer paths: route all six through the staged store, so "Answer it" waits for Publish? This changes today's behaviour. | Yes, with a "1 change waiting · Publish" toast right where they answered |
| D5 | Crisis numbers: registry for source and date plus a CI parity test (a changed national number still ships as code), or make national numbers data? | Registry plus parity. It keeps GR1's code-only floor; owner numbers update as data. It avoids SP2's crisis path |
| D6 | Editors can loosen four safety settings through the registry: fix it inside OX1 (owner-only to loosen) before adding tools, or as a separate hotfix? | Fix in OX1, first commit after Stop 2; it's a small change to the registry roles |
| D7 | Make copilot threads per person (migration)? | Yes; MG1 needs it |
| D8 | Pause and go live: stay editor-level, or owner only? | Keep editor, behind the stronger confirm |
| D9 | One PR or two? (a) exact answers, the copilot loop, tools and evals; (b) workspace screens, gaps, Used chips, crisis dates | Two PRs on the same branch line, (a) first; each is reviewable |
| D10 | Who does the ease test (someone who hasn't seen the screens)? | A colleague who has never used Ally; you as a second |

## 11. Local setup used (off Docker)

| Part | Where | Notes |
|---|---|---|
| Postgres 16 | `localhost:5495` | `ally_ox1` is a read-only dump of `ally_local`; `ally_ox1_agent_runtime` holds checkpoints |
| ally-be | `:8011` | Built on the host; own `ox1-*` LocalStack queues; Redis prefix `ally_ox1` |
| ally-ai | `:3011` | Own `.venv`; Weaviate shared read-only |
| Admin | `:8091` | `vite preview` |

- Nothing used `:8001`, `:8081`, `:3001` or `ally_local`. No documents were indexed.
- The test owner was given 20 credits in `ally_ox1` only.
- Mail doesn't send locally; the sign-in code was read from Redis.
