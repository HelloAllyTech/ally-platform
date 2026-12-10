# Chunk TE1 notes: templates that work

> In progress. Branch `feat/agents-v2-te1` from master `429d5c3ea` (10 Dec 2026; OX1 #537 in it).
> Stop 1: `TE1-FINDINGS.md`, `TE1-TEMPLATE-SHEETS.md`. Stop 2: `ENGINE-SPEC.md`.
> The code map, how to test and open questions are written per phase.

## Decisions

### Stop 1 (10 Dec 2026, Shehbaz): approved

- **Q1, scope.** The §2 bar applies to the **24 templates on the Create tab plus Care team**. The 9 hidden business templates (clinic, salon, restaurant, real estate, store, coaching, gym, finance or legal, customer support) move to the new format with no change in behaviour and aren't scored now. Booking, registration and callback are built generically so they gain from it.
- **Q2, tidy-ups.** All three:
  - Merge "Helpline and crisis support" and "Mental-health helpline or practice": a "Do you also book sessions?" setup question adds the booking lists.
  - Retire "Reach more communities". Its two language rules ship with every template.
  - Mark one suggested template per group (proposed in `ENGINE-SPEC.md`).
  - Assistants already made from a merged or retired template keep working unchanged.
- **Q3, per-person answers.**
  - Guided sessions stay anonymous: only their place and state are kept per person.
  - Everything else stores answers per person.
  - Steering needs answers during a run. For anonymous sessions and anonymous surveys, answers are held in the run's state only, then stored without identity when it ends.
  - Each template declares which it is, and the person is told before the first question.
- **Q4.** `Ally Assistants Design.md` is skipped: it was a 3 Dec survey of the code that the reading of master replaces.
- **Q5, proof set.** Clinic is swapped for the merged helpline-and-practice template. Clinic stays as a no-regression check for the booking steps. Proof set:
  1. Small steps for low mood
  2. First appointment and waiting list
  3. Team wellbeing pulse
  4. Workshops and events
  5. Helpline and crisis support (merged)
  6. Services and eligibility
- **Q6, Create flow.** Not in phases 1–4: the setup questions stay the way in. **OX1 gap, logged:** Create stays on the 7-step setup even with `ASSISTANT_COPILOT_ENABLED` on. Revisit in phase 5.
- **Fix in phase 1:**
  - The Skills section shows raw values (`documents_only`, `en`).
  - Template hints point to a "Tools" section that doesn't exist.
  - Nothing after setup shows what the template added or what will happen later ("Here's what I'll do" covers this).
- **New requirement: §3b, buttons (chips) and approved WhatsApp messages.** The brief was re-copied. Stop 2's spec must:
  - cover action, choice and control buttons, when code allows an action button, and the numbered fallback;
  - confirm Meta's and Gupshup's current limits for reply buttons and list messages, and how they're enforced;
  - cover the approved-message lifecycle;
  - build on what the chat page and WhatsApp support today;
  - add "buttons" to the §2 scorecard checks.

### Stop 2 (10 Dec 2026): sent, waiting

- `ENGINE-SPEC.md`:
  - the format;
  - the registry;
  - tables;
  - steps;
  - when → then;
  - the run order mapped to `decide()`;
  - state;
  - buttons (§3b) with Meta's and Gupshup's limits as checked on 10 Dec;
  - approved messages;
  - instructions;
  - the safety boundary;
  - privacy (Q3);
  - data and migration;
  - simulation;
  - versions;
  - the owner's view;
  - the six engine tests;
  - the scorecard with a 12th check (buttons);
  - walk-throughs (the six proof templates, a course, two children on one phone);
  - ten decisions in §20.
- Research for §8: today's buttons, mapped from code (BT1 parts and tokens, SS1 choices, suggested questions, WhatsApp parsing for Meta and Gupshup, WA-B payloads, crisis suppression), and the providers' current limits from their docs. Gupshup's session tap payloads are undocumented; record a real tap before relying on them (phase 2).
