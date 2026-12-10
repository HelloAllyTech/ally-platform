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
  - migration `1995600000000-AddBlueprintBlocks`: up, up again and down on a copy of `ally_te1`, with schema and data identical after down.
- **Changed from the spec:** People tables are created lazily, not by the migration (plan §3.3).
- **Pre-existing on this branch's base:** `migration-timestamps.spec.ts` fails its watermark check. Master fixed it in `b74a8a78a`; master is merged in at the start of the build.

### Stop 3 (10 Dec 2026, Shehbaz): approved

1. People tables are created only when first needed.
2. The sorter replaces today's fact extraction; existing facts carry over as kept items. **Before the old extraction is removed:** run both on the phase 1b test sites and show Shehbaz that the sorter finds everything the old one did, plus what it adds. Passages keep answering as today throughout.
3. I propose the five sites and five documents: prefer ones already in our eval suites (so results compare with earlier rounds), covering an NGO, a clinic, a school, a helpline and a workshop or events page. Public pages only.
4. Where the question counter is below 95% in a language, "one question at a time" stays a soft instruction there. The rule's card tells the owner it's enforced in some languages and only asked for in others.
5. §2 checks 8 and 9 are marked "from phase 5/6" for phase 1's templates.
- The template dry run may run against `ally_local`, read-only (no writes, no migration there).
- Merge master before building. Both switches stay off. Next: Stop 4 (the mock), then `TEXTS-TE1.md`.

### After Stop 3: master merged (10 Dec, 179 commits), and what it changed for TE1

- **Good Bots deleted 12 built-in templates** (`8b99bcc5c`): Clinic, Salon, Restaurant, Real estate, Store, Coaching, Gym, Mental-health practice, Finance or legal, Customer support, Staff handbook, and Reach more communities.
  - Bots made from them keep what they were given; their "Set up from" line goes.
  - Built-ins are now **21** (30 forms with the session versions and Loneliness), not 33 (42).
- Effects on TE1 decisions:
  - Q1's "9 hidden business templates" no longer exist.
  - Q2's merge of Practice into Helpline and retirement of Reach more communities are already done by deletion. What's left of Q2 is Helpline's "Do you also book sessions?" question and the two language sentences in the shared base.
  - Q5's Clinic no-regression check is gone. No built-in takes bookings now; First appointment (appointment requests) and Workshops (registrations) cover booking-like steps.
  - Phase 1's Staff handbook is gone. Staff onboarding covers "answer from the guides only".
- **Good Bots' levers and recipes** (phases 1–5) overlap with TE1's registry and skills:
  - an 83-lever catalogue (`assistant-copilot/levers`);
  - 8 recipes (`assistant-copilot/recipes`), which a template may declare;
  - template "About", starter documents, and a new builder screen.
  
  The blueprint now carries `recipes`, `meta.about` and `knowledge.starter_documents` (round-trip proved). The plan for fitting the two together is in `PLAN-TE1-PHASE1.md` §8.
- Words: "assistant" is retired in anything a person reads ("good bot", "bot"). Design: Good Bots' locked design system (serif, ivory and clay, square corners). The mock and `TEXTS-TE1.md` follow both.
- The migration is renumbered `1995600000000-AddBlueprintBlocks`, above master's newest (`1995550000000`). The timestamp guard passes.

### Template dry run on `ally_local` (read-only, 10 Dec)

- Connection: `default_transaction_read_only=on`; nothing written.
- **Templates:** 30 forms checked, 30 unchanged through the blueprint. **Install plans compared:** 122, all identical.
- **Bots with an install:** 88.
  - 61 made from a template that still exists: same plan, 0 differences.
  - 27 made from templates deleted on master (Clinic 12, Salon 4, Reach more communities 3, Real estate 2, Store 2, Finance or legal 2, Practice 2). Their blocks stay as installed; their blueprints are read from the blocks, with `from` naming the deleted key.
  - 11 Appointments lists differ from today's list: they lack `booked_for`, which Q4 added after they were installed. That's an older version, not an owner edit. Their blocks keep `changed: true`.
- No list key starts with `_` (the People table's reserved prefix).

### Stop 4 and Stop 5 (10 Dec 2026): sent, waiting

- **Mock:** `te1/mock/index.html`, and `te1/mock/phone.html` for 390. 8 screens, built inside today's Good Bots screens (Fine-tune's Form groups, the Create tab's five gallery tabs). axe is clean on every screen at 1440 and 390, with no sideways scroll at 390.
- **Texts:** `TEXTS-TE1.md`. Owner strings are English; lines people chatting see are in en, hi and Hinglish.
- **Phase 1b test sources, proposed** (from our eval suites; public pages):
  - Sites:
    - NGO: goonj.org (use-case suite o3);
    - clinic: dragarwal.com (b1);
    - helpline: icallhelpline.org (o1);
    - school: Bright Minds Academy (onboarding fixture site, fictional; no real school is in our suites);
    - events: Prana Yoga Studio (onboarding fixture; classes and workshops).
  - Documents:
    - `evals/usecases/fixtures/tfi-staff-handbook.md`;
    - `fixtures/checkups/sunrise-mind-clinic.pdf`;
    - `plans/assistant-book/spikes/chaptering/fixtures/jalraksha-no-headings.pdf`;
    - plus a helpline and an events document to choose: none exists in our suites yet.
- Checked against the code while writing the texts:
  - only 1 "Tools" hint remains after master's deletions;
  - there are two answer modes, which already have names;
  - the bot's Hindi uses both verb genders (a question for Shehbaz).

### Stop 4 and Stop 5 (10 Dec 2026, Shehbaz): approved, with answers and changes

Answers:
1. **Helpline keeps "Do you also book sessions?"** Its goal stays "a call back"; booking offers stay Gentle.
2. **Hindi is gender-neutral everywhere:** "हम … कर सकते हैं" (Hinglish "hum … kar sakte hain") instead of "मैं … सकता/सकती हूँ". Applied to every line TE1 adds and to the 8 existing lines. All changed lines are listed for the Hindi reader in `TEXTS-TE1.md` §10.
   - The consent and notice wording versions are **not** bumped: the meaning is unchanged, and bumping `NOTICE_WORDING_VERSION` would re-ask everyone who has already seen the notice.
   - **Open:** ally-ai's knowledge-answer prompt (`app/prompts/agent/system.txt`) uses "मैं मदद कर सकता हूँ" as its example of matching the script, so the model's own Hindi still says "सकता हूँ". Changing it is a Skills Store prompt version. Asked in the PR; not changed.
3. **The two missing documents, chosen** (public; one with a table, one scanned):
   - helpline, **scanned**: the Lok Sabha annexure on Tele-MANAS cells (`sansad.in/getFile/loksabhaquestions/annex/1714/AU1021.pdf`). Three image-only pages: a text extractor returns almost nothing, so it needs OCR. The pages hold a state-wise table, so it also tests a scanned table;
   - events, **with a table**: the TAS 2026 conference agenda (`tas-2026.com/assets/images/Agenda PDF.pdf`), a mental-health conference in India on 12 Nov 2026; its programme is a time-slot table.

Changes:
- **a.** A paused or idle **anonymous run expires after 48 hours**, not 14 days. Per-person runs keep 14 days. Addendum A.9; `runIdleLimitMs` in `blueprint/person-lines.ts`, with a test.
- **b.** `person.pause.kind` names "आगे" / "aage" as well as "continue". **Conflict found:** in a running SS1 session today, "आगे" / "aage" alone means *skip this step*. Resolved in addendum A.10: while a run is **paused**, a resume word resumes and is consumed, never also read as a skip; while it's **running**, "आगे" keeps meaning skip. A test pins both.
- **c.** Button labels are checked in **every language** at WhatsApp's 20, counted as WhatsApp counts (every code point after NFC, combining marks included). "Join the waiting list" is over in all three (21 / 23 / 24), so each gets a WhatsApp short label: "Join waiting list" (17), "वेटलिस्ट में जुड़ें" (19), "Waitlist mein judein" (20). `whatsAppLabelProblem` refuses a long label with no short one at save. Addendum A.11.
- **d.** `person.privacy.per_person` names the erase phrase the existing feature recognises (`erase-intent.ts`) in each language: "forget me", "मुझे भूल जाओ", "mujhe bhool jao". A test runs each through `isEraseRequest`.
- **e.** Phase 1b sites: goonj.org, dragarwal.com and icallhelpline.org stay. The two fictional ones are **replaced** by:
  - school: Silver Oaks International School, Bachupally (`silveroaks.co.in/campus/bachupally-hyderabad`): fees by term, admissions steps, contacts and hours;
  - workshops or events: TAS 2026 (`tas-2026.com`), the conference whose agenda is the events document. A site and its own document together also test conflicts between sources (C.5).
  
  The fictional fixtures stay in the onboarding tests, where they are now.
- **f.** **The brief's "For businesses" table (§6) is out of date.** Master deleted every business template, plus Mental-health practice, Staff handbook and Reach more communities (Good Bots, 10 Dec). The "For businesses" group still exists but holds no built-in. **TE1 now covers the 21 built-ins on master:**
  - For organisations (12): helpline, services, supporters, training, updates, wellbeing_pulse, mh_directory, support_groups, carers, waitlist, workshops, partners;
  - guided sessions (8): ssi_small_steps, ssi_you_can_change, ssi_be_kind, ssi_worried_child, ssi_session_prep, ssi_stress_can_help, ssi_values, ssi_reaching_out;
  - For care teams (1): care_team.

  §6's business rows (clinic, salon, restaurant, real estate, store, coaching or school, gym, finance or legal, customer support) and the Staff handbook row have no template to apply to. Booking, registration and callback are still built generically. The **27 local bots** made from deleted templates keep working as installed: Put back shows "The template it came from isn't offered any more" (`putback.gone`).
- **Plan step 6 shrinks:** `practice` and `languages` were deleted on master, so there's nothing to merge or retire. Step 6 is now Helpline's question, the two language sentences in the shared base, the suggested mark per gallery tab, and `on_create_tab` in the manifest.

### Brief re-copied (10 Dec): §3d "Reading that understands", phase 1c

- New §3d, built as **phase 1c after 1b**, with its own Stops 3–5:
  - layout-aware reading: tables kept whole, OCR for scans, text in pictures, transcripts for audio and video;
  - a label and a "where this is from" line on every piece;
  - splitting by meaning;
  - structured-first, filtered, cross-language search.
  
  It shares one pass over each source with §3c's sorter. PDF reading and cross-script search move here from Q5. The brief's size is now 14–19 weeks with 1b and 1c.
- **Before phase 1c**, the spec addendum gains a Part D. It covers:
  - what today's extract, chunk and index steps do;
  - the proposed reader and OCR, and their cost;
  - how labels are stored and used in search;
  - how existing sources are re-read with a before/after check;
  - the baseline numbers for §3d's measures, **measured first**.
- **Order:**
  1. Phase 1's PR.
  2. Part D, with the baseline measured on my own stack. It comes before phase 1b's plan, because the sorter and the reader share one pass, so 1b's design has to know 1c's.
  3. Then 1b.
- **Already mapped (read-only, 10 Dec)**, for Part D's "today" section:
  - Extract is pdfjs (text only, no layout, **no OCR anywhere**; a scanned PDF fails), mammoth for Word, and a sanitize-html walk. Table cells become newlines.
  - The personal-details scan holds a document for review; it doesn't change the text.
  - Chunks are 400 tokens (320–520, 60 overlap), cut at section, then paragraph, then sentence.
  - Weaviate `KnowledgeChunk` uses `text-embedding-3-small`, hybrid search at alpha 0.5, top_k 8, and no reranker.
  - There's no transliteration step, and no top-k retrieval metric for bots.
  - Pictures, audio, video and CSV aren't knowledge today.
- **Where the brief's numbers come from:**
  - 78% is `evals/usecases/results/2026-12-03-fx1-part2-quiet.md` (66/85, 9 sets, 3 Dec). Non-English in that run was 62% (18/29).
  - 53% is Q4's non-English figure (23 Nov, older grader; 66% under today's grader).
  - Part D re-measures all of them on one grader and one day, so the targets compare like with like.
