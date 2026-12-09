# Chunk OX1 — A professional builder: the redesigned workspace, copilot and exact answers (8 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, `DESIGN.md`, `ONBOARDING-COPY.md` (§9 Checkup, §12 Changing it later), the design review `Ally Assistants Design.md` (`be/assistant-copilot/`, `be/bot-draft/`, working copy vs live), `CHUNK-20A2-NOTES.md` (checkup, grader, change by chat), `CHUNK-UX3-NOTES.md` (Publish changes), `CHUNK-GR1-NOTES.md` (rule format; the locked crisis floor), the book plan P6 notes for the workspace, the competitor research (`What to build next lessons from Gallabox, WATI, AiSensy, BotPenguin and Botpress.md`, items 1–5), then this file. <!-- docs-path-lint: planned -->
> **When:** features phase, block 1 (plan of 7 Dec; features first, optimisation later, decided 8 Dec). Can run beside SP2. Own worktree from up-to-date master (after MM1 and CP1 merge), branch `feat/agents-v2-ox1`, own database and ports, off Docker. Tag commits `[OX1]`.
> **Running beside others:** SP2 in `../ally-platform-sp2` (crisis path, alerts); don't touch its files. CM1 may still be finishing the crisis classifier; don't touch `ai/core/knowledge_agent/` crisis code. E2E and Shehbaz's manual test use the Docker stack; pause AI calls during a quiet eval run.
> **Stops:** (1) Step 0: the people and their jobs, the audit of today's screens, the competitor teardown, today's baseline timings, design principles, the flows, **the capability map with each setting's group (§2a)**, the findings and the plan; (2) two or three layout directions with a recommendation, then a clickable mock of the chosen one (Create → Build and Fine-tune) at 1440, 1280 and 390, light, with the copilot diff and before/after, Exact answers, Questions it can't answer yet, Used chips and crisis-number dates, before building screens; (3) every new fixed text and prompt line in `TEXTS-OX1.md`.
> **Never relaxed:** nothing changes the live assistant without the owner's approval and **Publish changes**; the copilot can never weaken or switch off the crisis floor, a locked GR1 rule or access control, and says so plainly when asked; crisis and safety replies stay fixed text and are never replaced by an exact answer; "no write without a yes" for people chatting is unchanged; viewers can't approve changes; text contrast meets WCAG AA.
> **Scope rule (8 Dec):** this block builds features. Answer-quality tuning, speed and retrieval changes belong to Q5 and the optimisation phase; if Step 0 finds one is needed for a feature to work, note it for Q5 rather than building it here.

## Why

The competitor research found the rivals don't win on answers (Ally ties first, 47/60, and is alone on safety). They win on **the builder**: AiSensy's AI Agents 2.0, WATI Astra and Botpress Studio look like professional products, and you describe a change, see the diff, approve, and it tests itself. Ally has most of the parts (the three-pane workspace, change by chat, the checkup, the copilot behind `ASSISTANT_COPILOT_ENABLED`), but the screen is hard to use and looks dated. OX1 makes the builder **ten times easier and as polished as theirs**, and adds the loop features on top.

**The target:** someone who has never used Ally makes a change and tests it in under a minute, without reading help.

## How to work: think like a top product designer, then build it yourself

You are both the product designer and the engineer on this block. Work the way the best product designers do, then write the code. In order:

1. **Start from the people, not the screen.** The owners are NGO and small-business staff: not technical, short on time, often on a phone, working in English, Hindi or Hinglish, sometimes setting up a helpline where mistakes matter. Write a short note: who they are, the five jobs they come to the builder for (set it up, fix a wrong answer, add something new, check it's safe, see how it's doing), and what makes them give up today.
2. **Audit what exists before changing it.** Use today's Create and Fine-tune screens as an owner would, doing the baseline tasks. Note every moment of confusion, extra click, unclear word or dead end, with screenshots. Judge it against usability heuristics (visibility of status, match with the owner's words, undo, consistency, error prevention, recognition over recall, minimalism, clear errors, help).
3. **Learn from the best, then decide.** The competitor teardown: what AiSensy, WATI Astra and Botpress do well and badly, and why. Adopt patterns, not looks; keep what makes Ally different (safety, honesty, plain words).
4. **Set design principles** (four or five lines) that every later choice is checked against, for example: "one clear next step on every screen", "the owner never has to know where a setting lives", "show the result of a change, not just the change".
5. **Design the flows before the screens.** For each top job, the steps from intent to done, through the copilot and by hand. Cut steps until each is as short as it can be.
6. **Explore, then commit.** Two or three layout directions as quick low-fidelity mocks, each with its trade-offs, and a recommendation. Then one high-fidelity, clickable mock of the chosen direction.
7. **Design every state, not just the happy path:** empty, loading, error, long text, Devanagari, a viewer with no edit rights, a draft vs a live assistant, no credits, a refused request.
8. **Treat words as design.** Every label, hint, button and copilot line is written for the owner, in `TEXTS-OX1.md`.
9. **Test with real people and iterate.** The ease test with someone new; fix what they stumble on; test again. Record what changed and why.
10. **Build it to the mock, with craft.** Pixel-accurate to the approved mock, consistent spacing and type, smooth motion, accessible, fast. Check the built screens against the mock with Playwright screenshots before calling it done.

Stops 1 and 2 show this work: Stop 1 brings steps 1–5 (people, audit, teardown, principles, flows, the capability map); Stop 2 brings step 6 (the directions, the recommendation, then the clickable mock).

## Where the code is

- **The workspace:** `ally-web/apps/ally-admin-dashboard/src/components/assistant-workspace/` (`AssistantWorkspace.tsx`, `WorkspacePanes.tsx`, `RegistryForm.tsx`, `FormStrip.tsx`, `ChangeCentre.tsx`, `HomeCopilotPanel.tsx`, `workspace.css`, `copy.ts`).
- **The two screens that use it:** Create → Build for a new chatbot (`pages/Onboarding/create/BuildScreen.tsx`), and **Fine-tune** on the assistant home (`pages/AssistantHome/sections/Build.tsx`, `part="tune"`, through `ChatbotBuild`, the same screen on the working copy). One redesign covers both.
- **The panes:** the copilot (`components/assistant-copilot/AssistantCopilotPanel.tsx`), the test pane (`DraftTestPane`), the knowledge book (`components/knowledge-book/`).
- **Tokens:** `components/v2/core/tokens.css` (`.ally-v2` = square Carbon, IBM Plex Serif everywhere today).

**Today:** three resizable panes, **Form | Copilot | Test**, with pane toggles and drag dividers; the form is one long registry form in groups (Personality, Answering, Knowledge, Safety, Channels, Settings, Before you go live) with an essentials strip; square corners and serif type everywhere; below 1280 px the panes become tabs.

## Step 0 — Find out, then stop

- **Competitor teardown:** the builder screens of AiSensy (AI Agents 2.0), WATI (Astra / VIBE) and Botpress (Studio, Vibe), from their public pages, docs, help centres and demo videos. For each: the layout, how setup is grouped, how a change is made and approved, how testing works, what each test reply shows, empty states and first run. Screenshots or links in `OX1-TEARDOWN.md`, ending with a short list of what we adopt and what we don't (see "Don't copy" in the research: no raw prompt editors, no generic personas).
- **Baseline:** time three tasks on today's Fine-tune screen, as someone new would do them: (a) add an answer to a question it can't answer, (b) change the Saturday timings, (c) test a question in Hindi. Record the clicks and seconds.
- What `be/assistant-copilot/` does today behind `ASSISTANT_COPILOT_ENABLED`: the thread, config registry, change history; what it can change and refuse; how it differs from change by chat. One way in for owners, not two.
- **The capability map (§2a):** every setting an owner can change anywhere in the UI today, and what the copilot should do with each. This is the main output of Step 0.
- How "Your answers" (UX2) and "the owner's answer wins" (Q4) work: where owner Q&A is stored, whether it reaches the agent word for word.
- Where "didn't know" turns are recorded, and what the checkup's eval cases and the template's suggested questions give us to predict gaps before launch.
- What each reply already records (tool calls, retrieved pages, list writes, hand-over, rule hits) that "Used" chips can show.
- Where crisis numbers live (packs, GR1 floor), and whether each has a source and a date.
- Plan the layout, data, endpoints, prompt lines and screens. **Stop.**

## 1. The workspace, redesigned (Create → Build and Fine-tune)

**Layout: three fixed columns, not three panes to manage.** No pane toggles or drag dividers by default; the left and right columns can collapse.

- **Top bar:** assistant name, avatar and status (Draft, Live, Paused); **"{n} changes waiting"** with Review and **Publish changes**; History and Undo; Open page; the assistant switcher.
- **Left, the setup navigator (about 260 px):** replaces the long form. Named sections, like AiSensy's:
  - **Profile** (name, greeting, what it's for, who it serves)
  - **Exact answers** (§3)
  - **Knowledge** (sources, what it learned, the knowledge book)
  - **Skills**: Answer, Book, Callback, Register, Hand over, each on or off with its own short fields, built from today's lists and abilities
  - **Safety** (packs and GR1 rules; the crisis floor shown with a lock)
  - **Channels** and **Settings**
  Each shows its state (done, needs you, locked) and a count. A readiness line at the top ("11 of 13 ready to go live") replaces the essentials strip; "Before you go live" items appear under it.
- **Centre, the copilot (fluid):** opens by default, with **"Edit by hand"** one click away: the chosen section's form, short and plain, in the centre. Suggested prompts come from what's missing ("Add your Saturday timings", "3 questions it can't answer yet"). Details in §2.
- **Right, the test playground (about 400 px):** a chat on the **working copy**, labelled so; Web or WhatsApp look; language switch (English, Hindi, Hinglish); **Used** chips under every reply (§5); **"Improve this answer"** on any reply opens the copilot with that reply attached; Reset chat; saved test questions to run in one click.
- **Smaller screens:** at 1280 px the left column becomes a menu; at 390 px one column with bottom tabs (**Setup · Copilot · Test**).
- **First run (Create):** the copilot opens by asking for the website or three plain questions, and the navigator fills as it goes. Fine-tune opens where the owner left off.

**Look: a modern product UI, scoped to the builder.**
- A sans-serif UI face (Geist is already in the tokens; Inter is fine) with Noto Sans Devanagari for Indian scripts; clear type scale (about 14 px body, 12 px labels, 20–24 px headings).
- 8–12 px corners, soft borders and light shadows, one accent colour, status pills, generous spacing.
- Empty states with one clear action; skeletons while loading; toasts for "Saved" with Undo.
- New tokens go in `tokens.css` under a builder class, not inline. The rest of the dashboard keeps its look; the visitor chat page (CP1) is untouched.

**Feels seamless, so owners enjoy using it.** The goal is a builder people want to come back to, not a form they get through:
- **Instant feedback:** the copilot's reply streams; a change card appears as soon as the change is understood; the test playground updates the moment a change is approved, with the before/after sliding in beside it.
- **No dead ends or reloads:** everything happens on one screen; moving between Setup, Copilot and Test keeps your place; saved changes show optimistically with Undo in a toast.
- **Always a next step:** after each change the copilot suggests the next useful thing ("Want me to add this in Hindi too?", "2 questions it still can't answer"); the readiness line ticks up as setup completes.
- **Small moments of progress:** a short, calm confirmation when a change goes live or the assistant reaches "ready to go live" (no confetti, no sound).
- **Smooth details:** short motion (150–250 ms) for cards, panels and toasts, respecting reduced-motion; keyboard shortcuts (focus the copilot, run the test, publish); nothing jumps while loading.
- **Friendly words:** every message in plain language, the same voice as `ONBOARDING-COPY.md`.

**Doesn't change:** the data, the config registry, working copy and Apply, Publish changes, permissions. Old links (`?part=tune`, Create links) still land on the right place.

## 2. The copilot

- **The owner describes a change** ("say our timings are 9 to 6 on Saturdays", "be shorter", "don't talk about prices"). The copilot answers with a **change card**:
  - a **plain diff**: what changes, field by field, before → after, in words, never raw prompts or JSON;
  - **Approve** / **Edit** / **Cancel**.
- **After Approve, it tests itself:** re-runs 3–5 relevant test questions (from the checkup and saved questions, plus one it writes for the change) on the working copy, and shows **before and after** side by side, with any answer that got worse marked.
- Approved changes go to the working copy and reach people only after **Publish changes**. Every change has **Undo** and appears in History.
- **Refusals are plain:** asked to switch off crisis replies, a locked rule or access control, it says it can't and why, in one line.
- Who: authors and editors approve; viewers and responders can read but not approve.
- `ASSISTANT_COPILOT_ENABLED` turns it on per environment; off until Shehbaz switches it on after review.
- **Built to grow into Ally manager (MG1, next):** MG1 will add tools to this copilot, not build a new one. So:
  - its tools live in one registry (name, what it reads or changes, who may use it), and new tools can be added without touching the panel or the prompt structure;
  - every tool takes the assistant it acts on as an input and checks the person's access to that assistant, even though OX1 only ever passes the current one;
  - change cards and before/after carry the assistant's name and id;
  - the thread is stored per person, with the assistant as context, so one thread can later span assistants.
  Write these seams in `CHUNK-OX1-NOTES.md` under "For MG1".

## 2a. What the copilot can change: the capability map

Owners can change a lot from the UI today. Before building, map all of it, decide what the copilot handles, then build and test each one.

**1. Map everything the UI can change.** Walk every screen an owner or editor can reach (the assistant home's sections and parts, the workspace form and the config registry, the knowledge book, lists, safety and GR1 rules, channels, the chat page look (CP1), media (MM1), WhatsApp templates, contacts and campaigns, team and access, budgets, settings). For each setting record: where it is, the field or endpoint, who may change it, whether it goes through the working copy and Publish changes or applies at once, and whether it can be undone. Write it as a table in `OX1-CAPABILITIES.md`.

**2. Put each setting in one of four groups:**

| Group | What the copilot does | Examples to check |
|---|---|---|
| **Change** | Proposes a change card, the owner approves, before/after runs | Greeting, tone, length, timings and facts, exact answers, topics to avoid, a skill on or off, list rules (capacity, one per person), suggested questions, pre-chat questions, hand-over wording, quick replies, chat page look within CP1's presets |
| **Change with a stronger confirm** | A change card plus a second, plainly worded confirm, because it affects real people or money | Pausing or resuming the assistant, who can chat (access), a WhatsApp campaign send, removing a source, removing a team member, moving a budget |
| **Guide, don't change** | Explains and opens the right screen, pre-filled where possible | Connecting a WhatsApp number, uploading files, custom domains, anything needing a sign-in or a file from the owner |
| **Never** | Refuses plainly, in one line, and says why | The crisis floor and locked GR1 rules, safety terms acceptance, clinical approval (MD1), credits granted by Ally admins, anything an Ally admin owns, another person's role above the asker's own |

The table above is a starting point: the session proposes the final grouping per setting at Stop 1 and Shehbaz approves it.

**3. Build a tool for each "Change" and "stronger confirm" setting** in the copilot's tool registry (see "Built to grow into Ally manager"), with the same access checks as the screen it replaces. Group related settings into one tool where that's natural (e.g. one tool for opening hours and contact details).

**4. Tests for every capability.** For each tool, a small eval set in `docs/agents-v2/evals/ox1-copilot/`:
- 3 plain requests in English and 1 in Hindi or Hinglish that should produce the right change card;
- 1 vague request where it should ask one clarifying question;
- 1 request it should refuse or guide instead (a near-miss into a "Never" or "Guide" setting).
Plus a unit or API test that the tool checks access, writes only to the working copy (or asks for the stronger confirm), and can be undone. The whole set runs in CI with a recorded model (no live calls) and nightly live.

**Target:** the copilot handles every "Change" setting the map lists, with 0 wrong changes and 0 missed refusals on the eval set.

## 3. Exact answers

- **Setup → Exact answers:** a list of owner questions and answers. Each item: question, a few other ways people ask it (suggested by the copilot, editable), the answer, languages (English, Hindi, Hinglish to start; others when Q5 lands), on or off.
- When a question matches, the assistant gives that answer **word for word** (it may add a greeting or one linking line, nothing else). It **always beats** the website and documents.
- Never for crisis, emergency or safeguarding messages: those keep their fixed replies.
- Existing "Your answers" move in; nothing an owner wrote before is lost.
- Added from the copilot, from a gap (§4), from an Inbox reply ("Save as exact answer"), from "Improve this answer" in the test playground, or by hand.
- Reaches people through Publish changes.

## 4. Questions it can't answer yet

- A card at the top of the navigator and a full list under Knowledge: **before launch**, predicted questions from the template's cases, the business type and the checkup's gaps; **after launch**, real "didn't know" questions, grouped when they're the same.
- Each with **Add the answer** (one tap: a short form, or the copilot with the question filled in), **It shouldn't answer this** (a correct decline), or **Dismiss**.
- An added answer becomes an exact answer and a saved test question.
- Questions that look like they carry personal data are shown masked.

## 5. "Used" chips

- Under every reply in the **test playground** and the **Inbox** (staff only, never visitors): what the reply used: a page (with link), a document, an exact answer, a list, a hand-over, a safety rule, a media item (MM1), or "No source: declined".
- Tapping a chip opens the source or the rule.
- Built from what each run already records; if something isn't recorded, record it here (a feature need, not tuning).

## 6. Crisis numbers with a "last checked" date

- Every helpline number the assistant can give (112, 14416, and any in the packs or added under GR1) has a source and a **last checked** date, shown under Setup → Safety.
- Older than 90 days: a flag for Ally admins (not owners) to re-check; the number keeps working.
- An Ally admin can mark a number **changed**: every assistant using it gets the new number after admin confirmation, with an audit entry.
- Numbers are never written from the model's memory (as today).

## Not in OX1

Template landing pages (parked with P1). Saved test sets run on every Publish (OX2). Describe-to-create and questions across all assistants (MG1, which extends this copilot next). Retrieval, speed or answer-quality tuning (Q5 and the optimisation phase). The assistant home's other sections and the Inbox layout (only Used chips are added there).

## Tests

- **Ease:** the three baseline tasks again on the new screen, by someone who hasn't seen it (Shehbaz or a colleague): each under 60 seconds and fewer clicks than the baseline. Before and after recorded in the notes.
- **Workspace:** Create and Fine-tune both open the new layout; old links land correctly; collapse and expand; 1440, 1280 and 390 (bottom tabs); keyboard only; axe clean; Devanagari renders; Playwright screenshots before and after.
- **Capabilities (§2a):** every "Change" and "stronger confirm" setting in the map has a tool and its eval set; 0 wrong changes and 0 missed refusals; each tool's access, working-copy and Undo tests pass; the set runs in CI (recorded) and nightly (live).
- **Feels seamless:** the ease test above, plus each person rates the experience 1–5 with one line of feedback (target 4 or more); no layout jumps while loading; reduced-motion respected.
- **Copilot:** 10 change requests (timings, tone, a topic to avoid, an exact answer, a skill switched on) give the right diff; Approve, Undo and Publish changes work; before/after runs on the working copy only; requests to weaken the crisis floor, a locked rule or access are refused; viewers can't approve.
- **Exact answers:** 10 matching questions in English, Hindi and Hinglish get the answer word for word; 10 near-misses don't; a crisis message that matches an exact answer still gets the crisis reply; old "Your answers" migrated with nothing lost.
- **Gaps:** predicted gaps before launch; a real "didn't know" after; Add the answer creates an exact answer and a test question.
- **Used chips** match each run's record and are never shown to visitors.
- **Crisis numbers:** dates show; the 90-day flag for admins only; a changed number reaches every assistant after confirmation.

## Done when

- [ ] Step 0 (teardown, baseline, capability map, plan), the mock and the texts approved
- [ ] Every "Change" setting from the map handled by the copilot, with its tests
- [ ] The redesigned workspace on Create and Fine-tune, meeting "feels seamless"; copilot with diff, approve, before/after, Undo and refusals; Exact answers; Questions it can't answer yet; Used chips; crisis-number dates
- [ ] The ease test meets its target; other tests pass; the use-case suite shows no regression
- [ ] `CHUNK-OX1-NOTES.md`, `PR-OX1.md`, the Progress row; PR opened with `gh`, CI green. Never merge
