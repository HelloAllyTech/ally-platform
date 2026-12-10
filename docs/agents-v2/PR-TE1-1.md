# [TE1] Phase 1: owner rules, Here's what I'll do, Put back, and the phase 1 templates

Brief: `docs/agents-v2/chunk-te1.md`. Plan: `PLAN-TE1-PHASE1.md`. Notes: `CHUNK-TE1-NOTES.md`. Scorecard: `TE1-SCORECARD.md`.

**Both switches stay off** (`ASSISTANT_SENTENCES_ENABLED`, procedures). With them off:
- conversations are unchanged;
- the new rules and prompt routes answer 404;
- the screens that call those routes hide their parts.

**This phase is not done.** The §2 scorecard has no template passing yet. The conversation suites are written but not recorded, because that needs a running ally-ai. See "Not done" below.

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

## Flags for the reviewer

- **Setup limit:** template setup questions are now allowed to be 2–5 (was 2–4), because Helpline has 5.
- **Copy needing approval:** the Free times and Booked sessions list lines are marked `COPY: needs approval`.
- **Plan card with the switch off:** "Here's what I'll do" and Put back show even with the switch off. They describe what the bot has today.
- **Pre-existing pg spec failures, same on base `81e102f3c`:** lists-owner, template-install, first-uses and outbound-sender.

## Not done

- **Check 2:** the suites aren't recorded, so there are no recorded replies in CI.
- **Checks 4 and 11:** same-path replays, and the axe and 1440/390 screen passes.
- **Deferred to phase 2** (the full list is in the notes):
  - the `tell_staff` and `set_cell` actions;
  - triggers on rows;
  - the model check for instruction conflicts;
  - the Lists screen's formulas and views (needs the list API first);
  - the copilot route for rules.

## How to test

See "How to test" in `CHUNK-TE1-NOTES.md`.

Manual: proposal 4eb8a4c2-c304-4a73-b1e5-7aae52cb21ea

🤖 Generated with [Claude Code](https://claude.com/claude-code)
