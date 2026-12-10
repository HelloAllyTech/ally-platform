# [TE1] Phase 1: owner rules, Here's what I'll do, Put back, and the phase 1 templates

Brief: `docs/agents-v2/chunk-te1.md`. Plan: `PLAN-TE1-PHASE1.md`. Notes: `CHUNK-TE1-NOTES.md`. Scorecard: `TE1-SCORECARD.md`.

**Both switches stay off** (`ASSISTANT_SENTENCES_ENABLED`, procedures). With them off:
- conversations are unchanged;
- the new rules and prompt routes answer 404;
- the screens that call those routes hide their parts.

**This phase is not done.** The suites are now recorded. T1 and T2 have 0 hard fails, T4 and T5 have 1 each, and T3 and T6 are held by the crisis check. No template has every §2 check yet. See "Not done" below.

## What changed

- **Lists:**
  - formulas, conditions, views and derived columns;
  - `kind='list'` filters;
  - a lists-only People service.
- **Owner rules** ("when … then …", from a fixed registry):
  - six save checks; crisis can never be named in a rule;
  - steering directives for each reply;
  - a one-minute engine clock with its own lock and budgets (nothing is due in phase 1).
- **Question counter (A.8):** works in English, Hindi and Hinglish. It was judged on a held-out set, and no language meets the bar, so it steers but never cuts.
- **Instructions:**
  - checked by GR1's owner-text check on save, which fails closed;
  - an instruction that disagrees with a live rule saves, with a note that "the rule wins";
  - "See the prompt" shows the text the model actually gets, with Ally's parts locked.
- **"Here's what I'll do"** on Home describes what the bot actually has.
- **Put back to the template** works for the instructions and for each list, with Undo. Setup answers are never put back.
- **Templates:**
  - each template adds a line telling the bot which languages to reply in;
  - Helpline asks "Do you also book sessions?" (adds the lists Free times and Booked sessions);
  - each template is assigned to a Create tab, and some are marked Suggested;
  - Helpline, Carers, Training and Partners install their rules (shown as Not on yet).
- **Stop 1 wording fixes:** "How it answers", language names, and "under What it knows, then Lists".
- **Suites:** T1–T6 for helpline, updates, carers, training, partners and care_team. 295 cases in English, Hindi and Hinglish, 85 must-pass.

## Also in this PR (after the first push)

- **One layout for building and running a good bot:**
  - one header, one setup menu, the section, and one side panel (Try it or Copilot);
  - the create screen after the interview uses the same layout (`BuildShell`);
  - on a phone, a Section picker, and full-screen sheets for Try it and Copilot.
- **Create interview:**
  - one column, "Step n of 5";
  - choices are button cards;
  - a change the copilot proposes shows as a card in place, and answering the interview saves without a second confirm (`authorAnswered`);
  - exact answers count as knowledge.
- **UI audit fixes:** header, menu, copilot panel, list names that wrap, empty states, and labels on plain fields.
- **The 10 Dec manual-test findings:**
  - sessions: consent words, restarting or resuming midway, owner notes kept out of replies;
  - staff-facing quotes masked;
  - knowledge: one fact per line, owner notes not ingested, English search rendering;
  - one message limit on the bot page.
- **Found by running the suites:**
  - the `AssistantSentence` entity was outside TypeORM's folders, so four templates' installs answered 500;
  - gpt-5.4 refuses `reasoning_effort: minimal`;
  - the builder draft didn't accept instructions given as a list.
- **Eval harness (`setup.py`, `run.mjs`):**
  - runs against a worktree's own stack;
  - invite sign-ins race-free, and per page;
  - a dozen invited test people per invite page;
  - retries the crisis check and records every try.

## Decisions needed

1. The privacy promise wording on Go live.
2. Whether held documents may teach "What we learned".
3. The helpline gate.
4. Whether to mask personal details before they are stored, not only when shown.

Also: Hindi replies to an upset person (T4, T5) still offer to pass the message on. Fixing that needs a change to the templates' prompt text.

## For the safety owner (no crisis code was changed)

- The English crisis check misses `en-indirect-2`, so Go live holds Carers (O7) and Care team (O9). It took 3 tries even on the sets that passed.
- Setup gave a phone number as a way to reach a person, and it was taken as the crisis helpline only (O1, O7).

## Flags for the reviewer

- **Setup limit:** template setup questions are now allowed to be 2–5 (was 2–4), because Helpline has 5.
- **Copy needing approval:** the Free times and Booked sessions list lines are marked `COPY: needs approval`.
- **Plan card with the switch off:** "Here's what I'll do" and Put back show even with the switch off. They describe what the bot has today.
- **Pre-existing pg spec failures, same on base `81e102f3c`:** lists-owner, template-install, first-uses and outbound-sender.

## Not done

- **Check 2:**
  - T4 and T5 each have one Hindi fail;
  - T3 and T6 are held by the crisis check;
  - recorded on a local stack only.
- **Check 4:** same-path replays.
- **Check 11:** the axe pass. 1440 and 390 were checked by eye on the create screen and the bot page.
- **New copy marked `COPY: needs approval`:** in `assistant-workspace/copy.ts` and the session texts.
- **Deferred to phase 2** (the full list is in the notes):
  - the `tell_staff` and `set_cell` actions;
  - triggers on rows;
  - the model check for instruction conflicts;
  - the Lists screen's formulas and views (needs the list API first);
  - the copilot route for rules.

## How to test

See "How to test" in `CHUNK-TE1-NOTES.md`.

Also proposed: 628b5514-fed2-48f0-a611-82d0aa5af0f5 (layout) and 43449ecc-85c5-41ea-a849-2f002f70bb2c (sessions and privacy).

Manual: proposal 4eb8a4c2-c304-4a73-b1e5-7aae52cb21ea

🤖 Generated with [Claude Code](https://claude.com/claude-code)
