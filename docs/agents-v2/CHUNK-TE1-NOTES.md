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

### Stop 2 (10 Dec 2026, Shehbaz): approved

§20 decisions:
1. **Distress.** Sentences may read **`upset`**, but only with protective thens: pause kindly, show support contacts, stop offers, offer a callback, end politely. Any other then on it is refused at save. A verdict that arrives after the reply applies from the next turn. The at-risk decision stays unreadable.
2. **Approved messages are never edited in place.** A change is a new version; the old one keeps sending until the new one is approved.
3. **Limits.** The stricter channel limits apply everywhere: no emoji in WhatsApp labels, chat-page chips at most 40 characters.
4. **WhatsApp buttons.** Mixed buttons are allowed in one WhatsApp reply, within 3.
5. **Course exit.** "Leave the course" ends one enrolment; STOP stays the full opt-out.
6. **Switches.** `ASSISTANT_SENTENCES_ENABLED` and `ASSISTANT_PROCEDURES_ENABLED` **stay off in production** until Shehbaz turns each on after its phase's review.
7. **Missed course days.** A course counts finished sessions. It also has a maximum calendar length (default 3× its sessions, owner can change); after that it ends politely and says how to restart.
8. **Minimum groups.** 5 for the pulse's team report, 10 elsewhere.
9. **Suggested templates.** The five suggested templates are agreed.
10. **Phase 1 order.** Agreed, with the additions below.

Additions:
- **a.** The engine's clock never delays the crisis alert minute job: it gets its own lock or a time budget, plus a test that a slow tick doesn't hold up crisis alerts.
- **b.** Anonymous stays anonymous. In an anonymous procedure, these thens are refused at save:
  - "tell a staff member" with identity;
  - setting a cell on the person's row from an answer.
  
  "Show support contacts" and "pause" are fine.
- **c.** WA-B's fixed triggers become sentences in **log-only mode** first, beside the old path. Compare what each would send, on the suite and on Shehbaz's local data, and show him before the old path is switched off.
- **d.** Before "one question at a time" is relied on, the question counter gets an eval set in English, Hindi (Devanagari) and Hinglish, including questions with no "?". Report its accuracy.
- **e.** The brief changed again:
  - §3a "Goals" (Off / Gentle / Active, as visible sentences with hard caps in code). Goals are declared in the format in phase 1; offers ship in phase 2 with action buttons.
  - §3c "What it knows, sorted", a new **phase 1b** after tables.
  
  A spec addendum for both is sent with phase 1's plan.

Next: phase 1, Stop 3 (the plan and the blueprint dry run), then the mock and `TEXTS-TE1.md`.

### Stop 3 (10 Dec 2026): sent, waiting

- `PLAN-TE1-PHASE1.md`: the phase 1 plan (7 steps, migrations, code map, the Stops after it, 6 open questions).
- `ENGINE-SPEC-ADDENDUM.md`:
  - A: the Stop 2 decisions and additions a–d written into the spec;
  - B: Goals;
  - C: What it knows, sorted (phase 1b), built on a reading of today's ingestion, fact learner, re-read and media code.
- Written and run:
  - `chatbot/blueprint/` (`fromV1`/`toV1`, goals, the dry-run lib, 54 tests);
  - `npm run te1:blueprint-dry-run`: 42 templates and 85 install plans unchanged; output in `te1/blueprint-dry-run.txt`;
  - migration `1995110000000-AddBlueprintBlocks`: up, up again and down on a copy of `ally_te1`, with schema and data identical after down.
- **Changed from the spec:** People tables are created lazily, not by the migration (plan §3.3).
- **Pre-existing on this branch's base:** `migration-timestamps.spec.ts` fails its watermark check. Master fixed it in `b74a8a78a`; master is merged in at the start of the build.
