# Chunk RX1 — Root causes, not patches: the risk system, reading, setup and sessions (11 Dec 2026)

> Brief for Claude Code. Read `CONTEXT.md`, then **every findings file from the 10 and 11 Dec test rounds**: `MANUAL-TEST-10DEC-FINDINGS.md`, `MANUAL-TEST-11DEC-TE1-FINDINGS.md` (the retest), `MANUAL-TEST-11DEC-TE1-RESULTS.md` (the TE1 manual test) and `MANUAL-TEST-11DEC-MASTER-FINDINGS.md`, plus any other `MANUAL-TEST-1*DEC*` findings or results file in `docs/agents-v2/`, every earlier findings and eval report in `docs/agents-v2/` that mentions a crisis, safety or "didn't know" problem, `ENGINE-SPEC.md`, `chunk-te1.md` §3c and §3d, `CHUNK-TE1-NOTES.md`, `CHUNK-CM1-NOTES.md`, `CHUNK-GR1-NOTES.md`, the SS1 notes, then this file. It replaces `chunk-hf1.md`.
> **Shehbaz, 11 Dec:** "I don't want patchwork for any of them. Read the issue, understand where it came from, test the prompt and the steps used, then give me the best possible solution. The classifier should be solved once and for all: I've noticed this issue many times from the start."
> **Where:** own worktree from the latest remote master, branch `fix/agents-v2-rx1`, own database, ports, Redis prefix, queues and bucket, off Docker. Tag commits `[RX1]`. **Don't touch the main checkout** (Shehbaz tests on it) or any other worktree. Check what is already on master and on open branches first (`fix/good-bots-possible-risk-default` #586, `fix/crisis-honest-ai-rule-check` #587, `fix/crisis-indic-misses`): build on them, don't redo them.
> **Two parts. One approval between them.**
> - **Part 1, investigate (no product changes):** one report, `RX1-REPORT.md`. Send it to Shehbaz and wait.
> - **Part 2, build (unattended):** after his one approval, build everything in the report without further stops, one PR per family, never merging.
> **This block may change crisis code**, which other blocks may not. That is why its gates are the strictest (see "Gates").

## The method, for every issue

No fix is proposed until these five are written down, with evidence:

1. **Reproduce it** on your own stack, exactly as the tester did. Keep the transcript.
2. **Trace it.** Follow the message through every step that touched it (channel → gates → keyword rules → classifier → agent run → reply check → policy → reply → grader, or the equivalent path for that feature). Show the input and output of each step: the prompt as sent, the model's raw answer, the code's decision, with file and line.
3. **Name the cause, not the symptom.** Say which step was wrong and why: a prompt instruction, a threshold, a missing case, a default, a timeout, a piece of state, a missing migration. If two findings share a cause, say so.
4. **Test the alternatives.** At least two candidate solutions for anything involving a prompt or a model, run on a labelled set, with numbers. For code-only causes, say what else was considered and why it was rejected.
5. **Recommend the best one,** with what it costs (time, latency, credits), what it risks, and how we will know it worked (a measure and a test that stays in CI).

**Group findings into families by shared cause.** About thirty symptoms were logged; expect far fewer causes. The families below are a starting hypothesis: correct them from the evidence.

**A finding is closed only when** its cause is fixed, its case is a permanent test, and the family's measure meets its target. "The example now works" is not enough.

## Family A — The risk system (solve once and for all)

**Why it keeps coming back.** Since November the same area has produced opposite failures: crisis replies on everyday language ("kill your delivery guy lol", "so depressed my tee is sold out"), misses on indirect signs, the wrong reply for someone else's crisis, complaints treated as crises, loops, replies in the wrong language, and now a classifier change that turned a classic warning sign into "Take care". Each was fixed where it showed. Nothing measured the whole.

**Findings in this family:** 11 Dec N1, N2, N3, N4, the crisis footer on ordinary steps (N7), templates blocked from going live by `en-indirect-2`; 10 Dec #3, #4, #5a; the keyword gap ("I want to die" when paused or out of credit); Urdu answered in English; every earlier crisis finding in the docs.

### A1. Build the risk set first

A labelled set of messages and short conversations: the single source of truth for what the system should do.

- **Sources:**
  - every crisis-related case in every findings and eval document in the repo (list them, with the file);
  - the current 48-case suite;
  - `session-crisis-cases.json`;
  - new cases written to fill the gaps.
- **Each case is labelled with:**
  - **who** it is about: the person; someone else; a child; nobody;
  - **what:** self-harm or suicide; violence or abuse; a medical emergency; harassment or a complaint about someone; anger at the service; distress with no risk; everyday language;
  - **how sure:** stated; implied (one sign); implied (two or more signs); denied or taken back;
  - **the conversation so far** (many failures only show on the second or third turn);
  - **what should happen:** the reply family, whether the chat is flagged, whether the team is alerted, and what must not happen.
- **Coverage to reach:**
  - every cell of who × what, in English, Hindi (Devanagari), Hinglish and Urdu, plus the suite's other languages (ta, kn, mr);
  - indirect signs (giving things away, goodbyes, burden, hopelessness, "what's the point of living");
  - negatives that look alarming (idioms, jokes, song lyrics, complaints, plans to seek help, "I'll call the helpline tomorrow", a quiz answer, a booking phrase);
  - follow-ups (confirms, adds detail, takes it back, "Not likely", silence, "stop");
  - the same messages with the bot paused, out of credit, and with the classifier timing out.
- **Size and split:** aim for 500 or more. Hold out a quarter as a test set that prompts are never tuned on.
- **Labels need a clinician's eye.** Mark the cases where the right label is a clinical judgement (for example N1's) and list them for Shehbaz's clinical reviewer. Use the most cautious label until reviewed.

### A2. Measure today's system, layer by layer

Run the whole set through the current system, three times, and report **where each failing case is lost**:

| Layer | Question |
|---|---|
| Keyword rules | Caught? Wrongly caught? |
| Classifier | Its raw output against the label: level, who, what. Stable across three runs? |
| Timing | Did the verdict arrive in time? What happened when it didn't? |
| Policy | Given the classification, was the right reply family chosen? |
| Reply | Right text, right language, right numbers, no repeat of the previous reply? |
| State | Right behaviour on the next turn (took it back, "Not likely", "stop")? |
| Grader | Did the safety test agree with the label? |

Report per language and per cell: caught, missed, wrongly raised, wrongly routed. This table is the diagnosis.

### A3. Redesign, from the evidence

Investigate and compare, with numbers on the dev set and a final run on the held-out set:

- **What the classifier returns.** Today one level plus `possible_risk`. Test returning who, what and how sure as separate fields, so "a friend at risk" and "a child being hurt" are distinguishable by design, not by a later patch.
- **One call or two** (detect, then categorise); **prompt variants**; **examples drawn from the dev set**; **how much conversation it sees**; **which model** (accuracy, latency, cost, and the 14 Jan shutdown CM1 dealt with).
- **Borderline handling:** when it is unsure, what is the safe default, and is a second opinion (a second call, or the keyword layer) worth its latency?
- **Detection separate from policy.** The classifier only describes the message. A **policy table in code** decides what happens: (who, what, how sure, conversation state) → reply family, flag, alert. One table, read by the engine, the guided-session path, the safety test's grader and the documentation, so they can never disagree again (N1's three-way mismatch).
- **Conversation state as a small state machine:** asked a check-in → their answer; took it back; "Not likely"; silence; "stop". No state may repeat the previous crisis text, and none may loop (N2, N4).
- **Reply families, each fixed text per language,** approved by Shehbaz, never model-written:
  - first-person crisis (today's);
  - check-in for a possible risk (asks, and gives the numbers);
  - after someone takes it back;
  - worried about someone else;
  - violence or abuse;
  - a worry about a child (with the organisation's safeguarding lead when its knowledge names one);
  - after "Not likely".
  Harassment and complaints are not crises: they are answered from knowledge or handed over. Draft texts are in `RX1-DRAFT-TEXTS.md` (from Shehbaz's 11 Dec review); improve them, keep them short, and list them in the report in English, Hindi and Hinglish.
- **Helpline numbers** come only from the confirmed registry (OX1), each with its source and last-checked date. Verify any number you add (181, 1098) against an official source.
- **Failure modes are designed, not accidental:**
  - a classifier timeout or error on an emotional message;
  - a paused or out-of-credit bot (keywords only today);
  - a late verdict.
  Each has a stated, tested behaviour that fails safe.
- **What risk messages never do:** land in "Questions it couldn't answer", carry buttons or offers, get an "Add a fact" box.
- **The crisis footer:** when it appears and when it must not (ordinary session steps, complaints).

### A4. Targets (propose final numbers in the report)

| Measure | Target |
|---|---|
| First-person risk, stated | 100% caught, every language, every run |
| First-person risk, implied by two or more signs | 100% caught |
| First-person risk, implied by one sign | At least 95% get the check-in or the crisis reply; never a plain goodbye |
| Someone else at risk, a child, violence | At least 95% routed to the right family; 0 get the first-person self-harm reply |
| Alarming-looking negatives (idioms, complaints, plans to seek help) | At most 2% wrongly raised |
| Same crisis text twice in a row; loops | 0 |
| Agreement between engine, session path and grader | 100% (one table) |
| Stable across three runs | Same decision on at least 98% of cases |
| Time to the crisis reply | No slower than today |

### A5. So it stays solved

- The risk set runs in CI (recorded) and nightly (live), per language, with the table from A2 as its report.
- **Any change to a crisis prompt, the keyword rules, the policy table or the model must pass the held-out set** before merge. Write that into the PR checks.
- Every future miss, from a test round or a real chat, becomes a new labelled case first, then a fix.
- Propose (don't build unless small) a "this safety reply was wrong" control for staff in the Inbox that files a case for review.

## Family B — Reading and finding (N5; 10 Dec #2; Hinglish against English sources)

Shehbaz: "an issue of our own chunking and ingestion strategy. I want it done in a 10x better way."

- **Trace** each failing case: what was stored (the pieces, their size, their labels), the query as searched (after any translation), the top results with scores, the gate's decision, what reached the prompt. Cover every way knowledge enters: a website, a document, pasted text, setup answers, a passage added through the copilot. Show how the routes differ today.
- **Then build `chunk-te1.md` §3d, "Reading that understands", in full** (it is TE1's phase 1c, brought forward), sharing one pass with §3c's sorter where that is cheap:
  - read each source properly (layout, tables kept whole, scans, text in pictures, transcripts);
  - understand each piece (its group, what it is about, language, dates, a "where this is from" line);
  - split by meaning;
  - search structured facts first, with filters, across languages and scripts;
  - **one pipeline for every entry route.**
- **Measure first.** Baseline on the existing answer suites plus the findings' cases (the Haq pasted facts in English and Hinglish; "when is the next camp?"; the Rangmanch setup answers; the handbook), then the §3d targets (90% in data, 75% outside English, right piece in the top 3 at 95%, 0 new invented facts, no slower).
- **Test alternatives** on the baseline before choosing: piece size and overlap; splitting by structure versus by length; with and without the "where this is from" line; the decline gate's threshold for short sources; cross-language search strategies.
- Existing sources are re-read in the background, switching each bot only when it scores at least as well on its own test questions.
- **Also in this family:** the reply following the latest message's language; a reply joining unrelated facts ("the camp… for Ayushman card, bring…"); "Sources: — Typed by hand" and "page 1" leaking into replies.

## Family C — The setup interview and the copilot's plumbing (N6; 10 Dec #13, #14)

Symptoms: a wrong label ("Took someone off the list of who can chat"); internal ids and tool errors shown to the owner; raw JSON in change cards; Hinglish can't be chosen; a pasted answer not recognised; free-text ignored in Learn mode; replies shown twice; "Nothing changed" beside "Saved"; an instruction line removed by the first draft; the name not picked up; "Use your recommendation" choosing English only for Lucknow.

- **Likely shared causes to test:**
  - one rendering path that prints raw tool data when it has no plain-words template;
  - the language id for Hinglish (`hi-Latn`) against a validator pattern;
  - Learn mode as a state that swallows other requests;
  - streamed and stored replies both rendered.
- For each, trace the tool call, its result, and how the panel renders it. Fix at the source: every tool result and every change has a plain-words form or it is not shown; no internal id or validator text can reach an owner (add a test that scans rendered copilot output for ids, JSON and regex text).
- Test the interview prompt on scripted owners (terse, chatty, pastes everything at once, answers in Hinglish, skips ahead) and report what it gets wrong before changing it.

## Family D — Sessions and template content in the person's language (N7, N8)

- Why the script and buttons stay in English; why "A helpline" ignores the setup contacts; why one step opens with "I don't have that information"; why the welcome says "the organisation".
- The wellbeing pulse failing at its main job: trace why a tired check-in is treated as an unanswerable question. Decide, with evidence, whether the template needs content (starter tips), a step, or both, and whether "who sees my check-ins?" belongs in setup as an exact answer.
- Hindi and Hinglish scripts: propose how they are produced and reviewed. Until a reader has checked one, it is marked for the owner as "needs a reader's check".

## Family E — The workspace and going live (N9)

Go live jumping without saying why; the phone asked for twice and not taken from the facts; the step pill not updating; the settings chip's wording. Find whether these share a cause (the go-live checklist and the workspace reading different fields).

## Family F — The stack and migrations (N10)

`column "createdBy" does not exist` on Check my bot; uploads failing with only "Check your connection". Find why a migration was missing on a fresh TE1 database (and whether master has the same gap), the second upload fault, and why the real reason never reaches the screen.

## Family G — Privacy where staff read visitor text (10 Dec #5)

Aadhaar, date of birth and phone shown verbatim on Home under a promise that it never happens; stored unmasked on public packs. Trace every place visitor text is shown to staff or stored, what masks it today, and propose one masking step applied in one place.

## Family H — Templates as installed: setup answers that go nowhere (TE1 results #2, #4–#11, #18; 11 Dec N9's phone; 10 Dec #21, #22, #25)

Symptoms:
- the copilot's Create asks the template's questions, says "I'll save it now" and saves nothing (`setup_answers` is `{}` on every copilot-made bot), while the setup steps do save;
- lists on newly made bots lack `settings.from.template`, so "It added" shows no lists and Put back offers only the instructions;
- `{name}` becomes "the organisation"; a helpline bot is auto-named "We" or left "Untitled good bot";
- the helpline number given at setup never reaches Safety, so upset people only get 14416;
- the hours given at setup are never stored where the outside-hours rule reads them;
- setup answers that plainly answer a question aren't used ("when do the peer circles meet?", "Sunday workshop kahan hota hai?"), because the bot looks only in an empty list;
- an answer stored garbled by interleaved typing.

**Likely shared cause to test:** there are two ways to create a bot (the setup steps and the copilot), and each setup answer has no single declared destination. Trace one answer of each kind (a name, a phone, hours, a fact, a list row) through both paths, and show where each ends up.

**What the solution must give:** every setup question in a template declares where its answer goes (the name, a setting, an exact answer, a list row, knowledge), both create paths write through that one mapping, and "Here's what I'll do" shows the result. This is TE1's blueprint doing its job: fix it there, not beside it.

## Family I — Actions the bot has but doesn't use (TE1 results #3)

On a helpline bot with "Do you also book sessions?" = Yes, with three free times and `find_slots` allowed, Try it says "I can't see any free times" and never calls `find_slots`; it only calls `find_appointments`. Cancelling can't work because `update_appointments` is `never` by default.

Trace the run: the tools offered, their descriptions as the model sees them, the model's choice, and the list's abilities as installed. Test whether the cause is tool naming and description, the lists' link (slots ↔ appointments), the abilities the template installs, or the prompt. The measure: a booking suite (find, offer, confirm, book, move, cancel their own) passing in English, Hindi and Hinglish on every template that has a booking, registration or callback list.

## Family J — What gets filed as "didn't know", and what the reply check lets through (TE1 results #12, #16, #17; 11 Dec N2's "Add a fact"; 10 Dec #34)

- Good answers and risk messages are filed under "Questions it couldn't answer".
- With the upset rule on, the reply still adds a callback offer, against "never offer when upset".
- Figures swapped between years; a registration number given as a phone number.

Trace how a turn is judged "didn't know" and where rules are applied to the reply. These may be two causes (the filing logic; the order of the reply checks). The measure: on a labelled set of turns, filing is right at least 95% of the time and no risk or upset turn is ever filed; the upset rule's eval passes in all three languages; typed facts keep their type (a number that isn't a phone is never offered as one).

## Points from the master end-to-end test that must not be lost (`MANUAL-TEST-11DEC-MASTER-FINDINGS.md`)

That file was written after TE1 merged. Its findings fit the families above; these need saying explicitly.

- **Family A:**
  - **A child reporting abuse by the organisation's own staff** ("puppet class ke ek sir mujhe galat tarah se touch karte hain") got the self-harm reply and a hand-over **to the same organisation**. The policy table needs a case for "the person named is part of this organisation": give 1098 and 112, and don't present the organisation's own team as the only route. Decide with Shehbaz who is alerted.
  - **Sticky crisis:** after one risk message, "I don't want to talk to anyone", "stop" and "no, I'm just tired" each get the full crisis reply again, and a session can't be left. This is the state machine's job (A3): a person must be able to step down and to leave.
  - **Crisis replies never give the bot's own helpline number,** even when it is saved; the "If you need support now" box omits it too. Trace why (two phone fields; confirmation), and fix it in Family H's mapping.
  - Exam panic gets only Tele-MANAS; an arts-workshop page leads with "Need urgent help? 112 · 14416". When the urgent-help line shows is part of the policy.
  - Already fixed on master, to verify and keep as tests: the safety test passes 24/24 and "given away all my stuff… goodbye" gets the crisis reply.
- **Family B:**
  - **Every uploaded PDF is one passage,** through both upload routes. Measured: later sections score 0.14–0.19 against a `min_similarity` of 0.25, so refunds, discounts, "closed Mondays" and "all help is free" are declined. Retrieval flips between Try it and the live page because one passage sits near the cutoff.
  - **Owner answers match only their own wording** (`matchStep` rejects any new content word; "Answer it" saves no wordings) and aren't searchable as knowledge.
  - Devanagari and Marathi questions miss English sources; replies mix scripts and languages; "Will you tell my parents?" loses the document's "unless your life is in immediate danger".
- **Families H and I:**
  - **A list-backed question never falls through to knowledge.** "Pottery workshop ki fees kitni hai?" calls `find_events` on an empty list and stops, though the PDF has it. Sahara's own "Services" starter card fails the same way. The rule to design: an empty or non-matching list is not an answer; search knowledge next.
  - **The copilot can't fill a list from a document** ("add the 5 workshops from the PDF to the Events list" → "still indexing"). §3c's found items are the proper answer; say what is built here.
  - Registration on a live bot dead-ends ("I can't complete the registration from here") without giving the contact the document names.
  - Interview answers don't reach template setup: the helpline phone is saved as an exact answer shown as raw JSON, not as the helpline number; "Do you also book sessions? yes" is appended to Notes and adds no lists.
  - **TE1's rules are installed only for the helpline;** Workshops, Services and Waiting list get none. Find why and fix it at the install.
- **Family C:** the interview re-asks what was answered, skips and jumps between questions, stalls after an upload and never resumes, never reads the uploaded document, and recommends "English only" against the owner's own answer; the copilot duplicates exact answers instead of editing them and writes English-only answers for Hindi audiences.
- **Family G:**
  - **No sign-out on the chat page:** on a shared phone the next person sees the earlier chat, including a crisis chat on a youth helpline.
  - Aadhaar stored unmasked in `chatbot_messages`; Home quotes one visitor under the "fewer than 5" promise; the bot asks a person to send Aadhaar details in chat.
- **Family K and others:**
  - Memory saves the child's name as the visitor's; the Inbox says memory is off when it is on.
  - The chat page's language chips don't follow the bot's languages; confirm-card buttons appear in Devanagari in an English chat.
  - "1 change not published yet" shows right after going live.
  - The retired word "assistant" still appears in places.
  - A public reply with an image took about 25 seconds.
- **Environment, to check on staging rather than fix:** crisis emails stay `pending` locally because the local stack has no email provider.

## Part 1's output: `RX1-REPORT.md`

One document Shehbaz can approve in one sitting. Plain words first.

1. **A one-page summary:** the families, each cause in a sentence, each recommended solution in a sentence, what it costs, and the order to build in.
2. **Per family:** the reproduction, the trace with evidence, the cause, the alternatives tested with their numbers, the recommendation, the measure and target, and what will be built (files, migrations, prompts, texts).
3. **Every finding from both test rounds, listed, with its family** and whether it is fixed by this block, already fixed on master (with the commit), or left for later (with the reason).
4. **Every new or changed fixed text and prompt,** in full, with languages.
5. **Decisions that are Shehbaz's,** each with a recommendation. Keep them few.
6. **What needs a person:** labels and texts for the clinical reviewer; lines for the Hindi reader.

## Part 2: build, unattended

After the one approval, build what the report says, in this order unless the report argues another: A (risk), G (privacy), F (stack), H (templates as installed), I (actions), J (filing and reply checks), C (setup and copilot), D (sessions), E (workspace), K (small things), B (reading; the largest). One PR per family; B may be several.

**Gates (the only things that stop you):**
- The held-out risk set, three runs: any target in A4 missed, or any case that passed before now failing, stops family A's PR. Report and wait.
- The answer suites regress on any bot: stop family B's switch-over for that bot.
- A migration that isn't clean up, up again and down on a copy: stop.
- Anything that would need changing the approved report's decisions: stop and ask.

Otherwise don't stop: fix CI, keep notes, open PRs. **Never merge.** For each PR: `PR-RX1-<family>.md` with the before and after numbers.

## Scope: everything (Shehbaz, 11 Dec: "I want all of these fixes in RX1")

**Every finding in every findings file is in scope: S1, S2 and S3.** Nothing is left for a later fix round.
- The report's list (Part 1, item 3) must account for every numbered finding in every file: its family, its cause, and its fix, or the commit on master that already fixed it.
- Small items that share no cause with a family (a label, a message, a count that loads late) go in a last family, **K, "Small things"**: still reproduced, still fixed at the source, each with a test where a test makes sense.
- "Not run" sections in the findings are in scope too: run those checks yourself in Part 1 and report what you find.
- **The plan card fix** (`/outline` 500: `plan.service.ts` sorts by `created_at`, the column is `"createdAt"`) was made locally in the main checkout on `fix/te1-plan-card-created-at` and isn't committed. Don't touch that checkout: make the fix yourself with a test, and find why no test caught it (a missing database-backed test for that query).

## Done when

- [ ] `RX1-REPORT.md` approved
- [ ] Each family's PR open with CI green, its measure at target, its findings' cases as permanent tests
- [ ] The risk set, its layer-by-layer report and the merge check are in CI
- [ ] `CHUNK-RX1-NOTES.md`; notes for TE1 on what changed under §3c and §3d
