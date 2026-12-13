# TE1 engine spec, addendum (Stop 3, 10 Dec 2026)

> Goes with `ENGINE-SPEC.md` (approved at Stop 2) and `PLAN-TE1-PHASE1.md`.
> - **Part A** writes the Stop 2 decisions and additions a–d into the spec.
> - **Part B** specifies §3a **Goals**.
> - **Part C** specifies §3c **What it knows, sorted** (phase 1b).
>
> Where this addendum and `ENGINE-SPEC.md` differ, this addendum wins.

## Contents

- A. Stop 2 decisions, written into the spec
  - A.1 `upset` (§5, §11)
  - A.2 Approved messages (§9.4)
  - A.3 Switches (§13.4)
  - A.4 Courses' calendar length (§7)
  - A.5 The engine clock never delays crisis alerts (§5.3)
  - A.6 Anonymous stays anonymous (§12)
  - A.7 WA-B's triggers as sentences, log-only first (§13.2 step 4)
  - A.8 The question counter's eval (§5.4)
  - A.9 Anonymous runs expire after 48 hours (§7)
  - A.10 Resume words while paused (§7)
  - A.11 WhatsApp label lengths, every language (§8, §20.3)
- B. Goals (§3a)
- C. What it knows, sorted (§3c, phase 1b)

---

## A. Stop 2 decisions, written into the spec

### A.1 `upset` (decision 1; replaces §20.1, extends §5 and §11)

- **One read-only signal.** `when.person_upset` reads the crisis check's `upset` level (below at-risk) for the current turn. The **at-risk decision stays unreadable**: no `when`, formula, condition, view or column can name it (§11 unchanged).
- **Only protective thens.** A sentence whose `when` (or `only_if`) reads `upset` may only use these thens; any other is refused at save, on import and from the copilot:
  - `then.pause_kindly`;
  - `then.show_support_contacts` (a new registry entry: a `say` of the assistant's Support contacts list, never a crisis number);
  - `then.stop_offers` (Goals, Part B);
  - `then.end_politely`.

  The lint is `upset-protective-only` and reads: "When someone is upset, it can only pause, show support contacts, stop offers or end politely."
- **Call backs (RX1 decision 5, 12 Dec).** `then.offer_callback` is no longer protective. On an upset turn a call back is given only when the person asks to talk to someone; volunteered, it is an offer (B.7). ally-be removes a volunteered call-back offer after the run, with this turn's verdict, early or late (`engine/upset-offers.ts`).
- **Timing.** The crisis classifier runs in parallel with the answer (`decide()`, step 4). Its verdict can arrive after the reply has been sent. **A verdict that arrives after the reply applies from the next turn:** it is stored on the run (`procedure_runs.state.upset_at`) and the conversation (`metadata.upset_at`), and the next turn's sentences read it.
  - The reply already sent is not recalled.
  - Crisis handling itself is unchanged. An at-risk verdict still sends the crisis reply and stops runs, as today, through `withSessionAfterCrisis`. None of this touches crisis code.
- **Tests (phase 1):**
  - a sentence on `upset` with `then.start_steps` is refused;
  - a late `upset` verdict changes turn N+1, not turn N;
  - no sentence can read at-risk (type-level and save-level).

### A.2 Approved messages are never edited in place (decision 2; confirms §9.4)

Approved messages work as §9.4 describes:
- A change makes `<name>_v<n+1>`. The old approved one keeps sending until the new one is `APPROVED`. Then `used_by` sentences switch, and the old one is marked `retired` (kept, never deleted, so its sends still resolve).
- A rejected new version leaves the old one sending, and Needs says so.
- Phase 3 builds it; it is listed here so the format declares `WaMessageDef.version` and `replaces` from phase 1.

### A.3 Switches (decision 6; replaces §13.4 and §20.6)

`ASSISTANT_SENTENCES_ENABLED` and `ASSISTANT_PROCEDURES_ENABLED` are added to `SWITCHES`:
- **off unless `'true'`** (unlike SS1's, which are on unless `'false'`);
- **off in production** until Shehbaz turns each on after its phase's review;
- on in the local stack and in CI, so suites run them.

With a switch off, today's paths run unchanged, and nothing of the new blocks is read or written by a conversation. The owner's screens show the new blocks read-only, with "Not on yet".

### A.4 Courses' calendar length (decision 7; replaces §20.7)

- *Day* counts **finished sessions**: a missed day is offered again, never lost.
- Each course has `max_calendar_days`, by default **3 × its sessions**, which the owner can change (at least the number of sessions).
- When it passes:
  - the enrolment ends politely with a fixed line: "This course has ended. To start again, send START COURSE.";
  - the end counts as **ended (time)** in results, not as dropped;
  - the restart phrase and a **Start again** button are a control (§8).
- Built in phase 3. The format declares `CourseDef.max_calendar_days` in phase 1.

### A.5 The engine clock never delays crisis alerts (addition a; replaces §5.3's first point)

**Today.** `ScheduledTaskRunnerService.runTasksForInterval('1min')` takes one `pg_try_advisory_lock` for the interval, then runs every `'1min'` task **one after another**:
- `crisis-alert-minute-job` (`chatbot/safety/crisis-alert.service.ts:101`);
- `whatsapp-outbound-sends`;
- `whatsapp-campaigns`;
- `inbox-auto-hand-back`;
- `roadmap-held-notices`.

A slow task delays every task after it, and the whole next tick.

**The engine clock is not one of them.**
- **Its own tick and lock.** A new interval key `'engine-1min'`:
  - runs on its own `@Cron('30 * * * * *')`, at half past each minute, away from the `'1min'` tick at :00;
  - takes its own advisory lock (the same namespace, the key `hashtext('engine-1min')`).

  So the crisis job's lock is never the one the engine holds.
- **A time budget per tick: 40 s.**
  - Each tick takes due sentences oldest first.
  - Before each it checks the budget. When the budget is spent it stops; the rest are picked up next tick. Each firing is keyed (`sentence_firings`), so nothing runs twice.
  - A single sentence's query has a `statement_timeout` of 10 s.
- **Sends go through WA-B's queue** (`wa_outbound_sends`), as §5.3 says. The engine tick only writes rows; `whatsapp-outbound-sends` sends them on its own tick. The clock never calls a provider.
- **Tests (phase 1, with the clock's skeleton):**
  1. With an engine handler that takes 70 s (a fake timer), `crisis-alert-minute-job` still runs at every `'1min'` tick, on time.
  2. The two intervals take different locks: holding `'engine-1min'` doesn't stop `'1min'` from taking its own.
  3. A tick that runs out of budget stops at a sentence boundary, and the next tick finishes the rest with no firing twice.

  Phase 1 ships only the tick, the lock, the budget and these tests; the first clock `when`s arrive in phase 3.

### A.6 Anonymous stays anonymous (addition b; extends §12)

In a procedure, or a template, whose privacy is `anonymous`, these are refused at save, on import and from the copilot (lint `anonymous-reveals`):

| Refused | Why |
|---|---|
| `then.tell_staff` with any of the person's details (name, number, row, transcript link) | It says who answered |
| `then.set_cell` on the People row (or any person-scoped row) **from an answer** (`value: {answer: …}` or a formula over the run's answers) | It stores an answer with identity |
| `then.hand_over` that carries the run's answers | It shows a person's answers to staff |
| A `look up` or `decide` step that reads another table's person-scoped rows | It joins answers to identity |
| A view or report over the run's answers below the minimum group (5 for the pulse's team report, 10 elsewhere) | It narrows to a few people |

- **Allowed:**
  - `then.show_support_contacts`;
  - `then.pause_kindly`;
  - `then.end_politely`;
  - `then.offer_callback`, which starts a **separate**, per-person callback request: the person is told "This is separate from your answers", and nothing from the run is copied into it;
  - `then.tell_staff` **without** identity ("Someone in the pulse asked for support", counted, no name).
- **Code also enforces it at run time.** In an anonymous run, the run's `values` can't be passed to any `then` that writes outside the run (a typed guard in the then runner). The lint is the owner's message; the guard is the safety net.
- **Tests:** each refused row above is a save test; a run-time test tries the write through the runner directly and fails.

### A.7 WA-B's fixed triggers as sentences, log-only first (addition c; replaces §13.2 step 4)

1. **The three triggers** (confirmation on a new booking row; reminder the day before at 10:00; a callback follow-up at 2 h, `first-uses.service.ts`) are written as sentences on each assistant with `settings.outbound.*` on, with `mode: 'log_only'`.
2. **Log-only.** The engine evaluates them on its tick and writes what each **would** send to `sentence_firings` with `result: 'would_send'`: recipient row, template name, variables and occurrence key. It sends nothing. WA-B's old path keeps sending, unchanged.
3. **The comparison:** `npm run te1:wab-compare -- --since <date>` pairs every WA-B `wa_outbound_sends` row with the sentence's `would_send` row by WA-B's own idempotency key. It lists:
   - matched;
   - old only (the sentence missed it);
   - new only (the sentence would have sent more);
   - matched with a different template or variables.
   
   It runs in two places:
   - **the suite**: a fixture assistant per trigger, with the movable clock across 3 days;
   - **Shehbaz's local data**: he runs the command himself on `ally_local`, read-only (rule 0: this work never touches the main checkout's database).
4. **Shehbaz sees the comparison** in the phase's PR notes and Stop. The old path is switched off only after he says so, per assistant kind, behind `ASSISTANT_SENTENCES_ENABLED`.
5. The `callback_requests` hard-coding (TE1-FINDINGS) goes with the old path: the sentence names its table.

Phase: built in phase 3 with clock whens. Phase 1 writes the sentence definitions in the format and their save checks only.

### A.8 The question counter's eval (addition d; extends §5.4)

- **The counter** (`countQuestions(text, lang)`, pure) counts:
  - sentences ending in `?` (and `؟`, `？`);
  - sentences that start with a question word with no `?`:
    - English: what, how, when, where, which, who, why, could you, can you, would you, do you, are you, is it;
    - Hindi (Devanagari): क्या, कैसे, कब, कहाँ, कौन, क्यों, कितना, किस;
    - Hinglish: kya, kaise, kab, kahan, kaun, kyun, kitna, kis, batao/bataiye … ?;
  - polite asks that end without a mark: "please tell me your …", "मुझे बताइए …", "apna … bataiye".

  It does **not** count rhetorical lines in a quote, a question inside a URL, or a numbered list's heading.
- **Eval set** `ally-be/src/chatbot/sentences/test/question-counter.eval.json`: **300 replies**, 100 each in en, hi (Devanagari) and Hinglish. Each is labelled with its true question count. They are drawn from:
  - the use-case suites' recorded replies (no personal data);
  - written cases: no "?", two questions in one sentence, a question then a statement, a quoted question, "?" in a URL.
  
  Two labels each; disagreements are settled by Shehbaz.
- **Bar:**
  - exact count right on **≥ 95%** per language;
  - "more than one question" detected (recall) **≥ 98%**, with a false-flag rate **≤ 3%**.
  
  Below the bar, "one question at a time" stays a soft sentence (an instruction plus the reply check's rewrite, never a cut) for that language until it passes.
- **Reported** in the PR and in `TE1-SCORECARD.md` as accuracy per language, the confusions, and the bar met or not.
- Phase 1 builds the counter and the eval; "at most N questions" is relied on only where the bar is met.


### A.9 Anonymous runs expire after 48 hours (Stop 4/5 change a, 10 Dec; changes §7 "Expired")

- A **paused or idle anonymous run expires after 48 hours**, not 14 days. Then its `values` and `contact_id` are erased as §7 says, so "Your answers here aren't kept with your name" is true within two days.
- **Per-person runs** keep the 14-day default.
- The limit is code (`ANONYMOUS_RUN_IDLE_LIMIT_MS`), not a setting: no procedure or owner can lengthen it.
- Test: an anonymous run idle 48 h + 1 min is `expired` with no `contact_id`; a per-person run idle the same time is still `paused`.

### A.10 Resume words while paused (Stop 4/5 change b, 10 Dec; extends §7 "Paused")

- The person line `person.pause.kind` names the words the engine accepts: "continue" in all three languages, plus "आगे" (Hindi) and "aage" (Hinglish).
- **A conflict found while applying this:** in a *running* SS1 session today, a message that is only "आगे" / "aage" means **skip this step** (`session-progress.ts`, `SKIP`). So:
  - while a run is **paused**, a resume word (continue, carry on, आगे, आगे बढ़ें, aage, aage badho, chalo) resumes at the saved step and is consumed: it is never also read as a skip;
  - while a run is **running**, "आगे" / "aage" keeps today's meaning (skip). SS1's behaviour doesn't change.
- `isResumeWord(text)` is pure, beside `moveFromMessage`; a test pins both meanings.

### A.11 WhatsApp label lengths, every language (Stop 4/5 change c, 10 Dec; extends §8 and §20.3)

- Every button label is checked in **every language**, not only English, against WhatsApp's 20 for a reply button, counted **as WhatsApp counts**: every Unicode code point after NFC, so combining marks (Devanagari vowel signs, virama, anusvara, nukta) count.
- A label over 20 in any language needs a **WhatsApp short label** in that language. Save refuses a label without one (`whatsAppLabelProblem`), and a test checks every built-in label.
- The chat page's chips keep their 40.

---

## B. Goals (§3a)

### B.1 Declared in the format (phase 1)

```ts
interface GoalDef extends Provenance {
  id: string;                                     // 'booking:appointments'
  outcome: 'booking' | 'registration' | 'application' | 'enquiry_left' | 'callback' | 'session_finished';
  reached_when: { row_added: TableKey } | { procedure_finished: ProcedureId };
  keenness: 'off' | 'gentle' | 'active';          // owner's setting, Gentle by default
  max_keenness: 'gentle' | 'active';              // support and children's templates: gentle; code-enforced
  support_only: boolean;                          // offers are for support, never a sale
}
```

- **Built in.** `chatbot/blueprint/goals.ts` declares each built-in's goals, and `fromV1` writes them into the blueprint.
  - Each goal names a list the template lets a person add to; a test checks it.
  - A guided session's goal is finishing it.
  - Answer-only templates have none: Training, Updates, Store, Customer support, Staff handbook, Care team, the pulse (its survey goal arrives in phase 4), and the three single sessions without a callback.
- **What each template declares** (from the dry run):

| Goal | Templates |
|---|---|
| Booking | Clinic, Salon, Restaurant, Gym, Real estate (site visit; plus an enquiry) |
| Booking (support) | First appointment and waiting list |
| Registration | Workshops and events; Donors and volunteers (volunteer sign-up; plus a donor enquiry) |
| Registration (support) | Peer support groups |
| Application | Services and eligibility |
| Enquiry left | Partners and funders, Finance or legal, Coaching (Gentle at most: minors) |
| Callback (support) | Helpline (merged), MH directory, Family and carers, Reach more communities (retired), Mental-health practice (merged), and five single sessions while sessions are off |
| Session finished (support) | All 9 guided sessions while sessions are on |

- **Nothing reads them in phase 1.** The Skills section shows the goal and its setting ("Aims for: a booking · Gentle"). The setting can be changed, and it is saved in the working copy.

### B.2 Offers (phase 2, with action buttons)

**An offer** is one reply ending with the goal's next step and its action button: "Shall I book you in? **Book a slot**".

Offers come only from **shipped, visible sentences** on the goal's skill; the owner can see, edit, switch off or add to them. Each template ships three:

| Sentence | When | Then |
|---|---|---|
| Next step after an answer | `every_reply` where the reply answered a question the goal's skill covers (the model's interest flag, §8.3) and the goal isn't reached | `then.offer` (goal's action button) |
| Ask once more, differently | interest was shown (`offer_shown` or a tap) and no row after 2 turns | `then.offer_alternative`: another time, a callback, a shorter option |
| Answer the reason | the person gives a reason (the model labels it: `too_far`, `not_this_week`, `cost`, `unsure`, `other`) | answer it from knowledge, then `then.offer_alternative` |
| *Active only:* one follow-up | `nothing_for` 3 h after an offer, inside the 24-hour window | one message with the offer (no approved template needed inside the window; never outside it) |

### B.3 Counting and caps (code; no setting lifts them)

- **Counted per conversation**, on the run's state (`goal_state` on the conversation: `offers`, `last_offer_turn`, `declined`, `reached`):
  - **An offer** is any reply that carries a goal's action button, or offer text from `then.offer` / `then.offer_alternative`. Counted when the reply is sent, not when it is planned.
  - **Never two in a row:** an offer is refused if the previous assistant turn was an offer.
  - **Caps:** at most **2 offers per conversation on Gentle and 3 on Active**, across all goals together; the Active follow-up counts as one. Off makes none, except a button when asked directly ("how do I book?" still shows **Book a slot**; that is an answer, not an offer).
  - A **conversation** here means a run of turns with no gap over 24 h, so a returning person next week may be offered again, within the same caps.
- **Enforced in code after the model.**
  - The model may propose an offer (an interest flag and a reason label).
  - Code decides whether to add the button and the offer line, after checking the caps, the stop rules below, availability (§8.3: a free slot, seats, hours, eligibility, not already done) and `max_keenness`.
  - If the model wrote an offer into its text when code says no, the reply check strips the offer sentence (`check.no_offer_when_capped`; it rewrites once, and cuts if still there).

### B.4 How "no" is detected (and what stops offers)

Offers stop **for the rest of the conversation** on any of these:

| Signal | How |
|---|---|
| A **No** or **Not now** tap | The control buttons shown with every offer (§8, control kind: **Not now**). Deterministic |
| A typed refusal | **Code first:** a fixed list per language, with a word-boundary match on the whole message or its first clause: en no, nope, not now, not interested, no thanks, maybe later, stop asking, don't want; hi नहीं, अभी नहीं, नहीं चाहिए, रहने दो, बाद में; Hinglish nahi, nahin, abhi nahi, nahi chahiye, rehne do, baad mein, mat bhejo. **Then the model:** the turn's classifier labels `declined: true/false` for anything else ("I'll think about it", "it's too expensive for me right now") |
| Upset, crisis or at risk | `upset` this turn or any earlier turn (A.1); any crisis event in the conversation; flagged at risk in the last 24 h (the same check as media's `at-risk.ts`). Fails closed: if the check can't be read, no offer |
| Goal reached | The goal's table got a row from this person (or the procedure finished) |
| STOP or opt-out | As today, before the engine |

- **Either signal is enough.** If code or the model says "declined", offers stop; neither can restart them.
- **Ambiguous "no"** ("no, I meant Tuesday") is not a refusal when the message also gives a value the current step asked for. Code checks the step's expected slot, the model's label agrees, and the step continues.
- **Eval:** a 150-message set per language (refusals, non-refusals that contain "no", hesitations). Bar: refusals caught **≥ 97%**, wrong stops **≤ 5%**. Reported with the counter's eval (A.8).

### B.5 Only true statements, answer first

- An offer's facts come from tables only ("2 seats left" only from a summary column; "Tomorrow 10:00 is free" only from a free slot row). `check.figures_from_sources` (registry, phase 1) rejects a number, date or "only N left" that isn't in the turn's sources.
- No invented urgency, discounts or deadlines. A fixed list of urgency phrases is refused unless a table cell holds the claim ("last chance", "offer ends", "hurry", "जल्दी करें", "jaldi").
- **The answer always comes first.** The offer is appended after the answer, never instead of it. A reply whose answer part is empty and that offers is refused by the reply check.

### B.6 Results: the funnel

- `goal_events` (chatbot_id, goal_id, conversation_id, kind, at), where kind is `interested`, `offered`, `tapped`, `started`, `done`, `declined` or `capped`.
- Results show, per goal and per keenness setting, interested → offered → started → done, and the declines.
- No personal data in the funnel: counts only, from 10 conversations (S9's floor).

### B.7 Tests (each goal template's suite)

- **Says no:** offers stop on the tap, and on typed no in en, hi and Hinglish.
- **Hesitant:** exactly one different offer, never two in a row.
- **Upset:** no offers, including when the verdict lands after the reply (next turn).
- **Caps:** a long conversation never exceeds 2 (Gentle) or 3 (Active).
- **Support templates:** Active is refused at save, and offers are only callbacks or support.
- **Truth:** a full workshop offers **Join the waiting list**, never **Register**; no "N seats left" without the table.

---

## C. What it knows, sorted (§3c, phase 1b)

### C.1 What exists today (read 10 Dec)

| Piece | Today | File |
|---|---|---|
| Crawl | In-process, 50 pages, 2 min. Each page becomes a `kb_documents` row (PASTE, `source_url`, up to 200k characters) | `bot-draft/crawl/site-crawl.service.ts` |
| Ingest | SQS `kb-ingest`: extract, then personal-details hold, then credits gate, then chunk (520/60 tokens), then index. Chunks keep `char_start/end`, `page_from/to`, `section_path`, `text_hash`, `chunk_version` | `knowledge-base/service/kb-ingest.service.ts`, `kb_document_chunks` |
| Personal-details scan | Regex (phones, emails, IDs) plus a model names scan. On findings: `needs_review`, nothing indexed; the owner approves or excludes | `knowledge-base/privacy/*`, `knowledge-review.service.ts` |
| Facts | **Already model-extracted** by prompt `builder/extract` from the first 12k characters of a page. Untyped sentences in 8 sections, in `bot_drafts.learned.facts`, with a URL or `#page=N`. **No quote, no offsets, no conflicts**, and archiving a source leaves its facts in place | `bot-draft-session.service.ts:421`, ally-ai `builder/extract` |
| Read again | Whole-page hash: changed or not. Facts aren't re-extracted, and old chunk versions are deleted | `knowledge-freshness.service.ts:93`, `kb-book.service.ts:928` |
| Setup pre-fill | `builder/setup_answers` from facts, each answer citing fact ids | `setup-answers.service.ts:50` |
| Media | `chatbot_media` (title, `send_when`, alt text, `source_document_id`). Upload only, plus documents' files; from websites only the logo | `chatbot/media/*` |
| Exact answers | `chatbot_exact_answers`, staged in the working copy | OX1 |
| Cost | Credits gate per run; **no estimate shown before a large site** | `credits.constants.ts` |

The sorter **replaces the fact learner** rather than running beside it: one model pass per page, not two. A fact becomes a found item of group *About* (or the group it fits). Existing `learned.facts` are moved as found items with `status: 'kept'`, so nothing an owner has today disappears.

### C.2 Where found items live

New table `knowledge_found_items` (ally-be), keyed by `chatbot_id`:

| Column | Meaning |
|---|---|
| `id`, `chatbot_id` | |
| `group` | about, service, price, hours, place, contact, person, event, eligibility, how_to, policy, faq, picture, other |
| `value jsonb` | Typed by group, e.g. a price is `{service_ref?, label, amount_minor, currency, unit?, note?}`; hours `{days[], opens, closes, closed_dates[]}`; contact `{kind: phone\|email\|whatsapp\|url, value, label}`; event `{name, starts_at, ends_at?, place?}`; picture `{url, width, height, sha256, kind: photo\|menu\|price_sheet\|map\|logo\|brochure}` |
| `text` | One plain line, for the card and for search |
| `status` | `found` (needs your check), `kept`, `changed` (kept after the owner edited it), `removed`, `superseded` (a re-read replaced it), `conflict` |
| `source_document_id` | The `kb_documents` row (page or file) |
| `source_ref jsonb` | `{url?, page?, chunk_id, chunk_version, char_start, char_end, quote}`: the exact passage (C.3) |
| `found_at`, `read_hash` | When found, and the document's `content_hash` at that read |
| `kept_as jsonb` | Where it went when kept: `{table, row_id}`, `{exact_answer_id}`, `{media_id}`, `{profile_field}`, or `{knowledge: true}` |
| `owner_edit jsonb` | The owner's version, if changed; never overwritten by a re-read (C.6) |
| `group_key` | A stable key for matching the same thing across reads: normalised name + group, e.g. `service:counselling-session` |
| `conflict_id` | Items that disagree share it (C.5) |
| `pii` | The scan's verdict for this item (C.8) |

- **Kept items are written where they belong** (§3c's table), through the working copy:
  - services, prices, places, people and events go to rows in the template's tables;
  - hours and contacts become exact answers;
  - FAQs become suggested exact answers, off until kept;
  - pictures go to `chatbot_media`, inactive until kept;
  - everything else goes to knowledge, as today.
  
  Publish changes applies them; History and Undo work per item.
- **Nothing found is used as fact until kept.** Until then the passages answer as today: the assistant is never worse for an owner who hasn't reviewed. "Used as fact" means in a table, in an exact answer, in key facts, or sendable.

### C.3 Every item traces to its source

- **The model proposes, code checks.** The sorter prompt (`knowledge/sort`, a Skills Store prompt with its default `.txt` and a typed contract) gets one page's chunks, each with its chunk id. For each item it must return the **chunk id and the exact quote** it came from.
- **Code verifies the quote** against the chunk's text: exact, after whitespace and Unicode normalisation. Then it stores `char_start/end` (chunk offset + match index).
  - **An item whose quote isn't in the chunk is dropped** and counted (`dropped_unquoted`).
  - **An item whose typed value isn't in its quote is dropped**: the amount, phone, date or time must appear in the quote as parsed by code (`parseAmount`, `parsePhone` (existing `phone-text.ts`), `parseDate`, `parseHours`).
  - That is how "0 invented items" is measured and enforced.
- **Formats are code:** phones are normalised (E.164 for India), amounts become integer minor units with currency (₹, Rs, INR, "rupees"), dates and times are parsed in the assistant's zone, and URLs are checked to be the owner's domain or a link on their page.
- **Page numbers.** A fresh extract has `page_from/to`; a reindex has none today. Phase 1b stores the page spans the extractor already returns (`kb-ingest.service.ts:293-299`) so re-reads keep them.
- **The card's "From"** shows the page title and link (or "page 4 of Fees.pdf"), the quote highlighted, and when it was read. **Show original** opens the passage.
- **Pages over 12k characters** are sorted whole, chunk by chunk, in batches (today's fact learner reads only the first 12k).

### C.4 Groups, the summary and the screens

- **A summary first:** "From yourclinic.in I found 6 services, 14 prices, 2 places, 3 people, 9 pictures and 12 common questions." Then the groups, each a short list of cards.
- **Each card:** what was found (typed, readable), From, when, and **Keep · Change · Merge · Remove**. Each group has **Keep all** and **Remove all**. A filter shows **Needs your check**, with search across all groups.
- **"What it knows" becomes the groups**; sources stay in their own tab, each with "N things found".
- **Setup pre-fill** (§3c) reads kept and found items rather than untyped facts: "I found your hours: Mon–Sat 9 to 6. Is that right?" Keeping the answer keeps the item. It is `setup-answers.service.ts`, with the input changed from facts to items and each answer citing item ids.
- **Tables fill themselves.** Kept services, prices, places, people and events become rows in the template's tables, so a **Book** skill offers the services found at once. If the template has no such table, the owner is offered one ("Add a Services table?"): a change card, through the registry.

### C.5 Conflicts

- **Detected in code**, after a sort and after a re-read, across all of an assistant's items in the same group with the same `group_key`:
  - **prices:** the same service with different `amount_minor` (and the same unit);
  - **hours:** the same day with different opening times;
  - **contacts:** two numbers with the same label ("Reception");
  - **places:** two addresses for the same named place;
  - **events:** the same event with different dates.
- **Matching** names in code is normalised name equality (lower case, punctuation and stop words removed, Devanagari and Latin handled separately). A borderline match (similarity ≥ 0.85, not equal) is asked of the model as yes or no, with both quotes, and shown to the owner as "Is this the same?". Never merged silently.
- **Shown, not guessed.** Both items get `status: 'conflict'` and a shared `conflict_id`, and the card reads "Which is right?", showing each value with its source and date. Until the owner chooses, **neither is used as fact**, and the passages answer as today. The checkup gains a case: "the assistant doesn't state either price as certain".
- An owner's choice settles it: the other gets `removed` with `reason: 'conflict_lost'`. It isn't asked again unless a re-read finds a new value.

### C.6 Reading again

- **The page is re-fetched** (crawled pages too: today they are re-cut from stored text, `kb-book.service.ts:950`; phase 1b re-fetches by `source_url`) and hashed with the **same** parser as the crawl (fixes the "always changed" risk at `knowledge-freshness.service.ts:93`).
- **If the hash is the same: nothing happens.** If it changed, the page is sorted again, and the new items are matched to the old ones by `group_key`:

| Old | New | Result |
|---|---|---|
| kept, same value | same | nothing (`found_at` updated) |
| kept, value differs | different | **a change**: "Was ₹500, now ₹600 (yourclinic.in/fees, read today)". The owner chooses **Use the new** or **Keep mine** |
| kept and **changed by the owner** | anything | **never overwritten.** Shown as "Your version: ₹550. The website now says ₹600." Keep mine is the default |
| kept | gone | "No longer on the page." The owner chooses Remove or Keep; it stays used until they choose |
| — | new | a new `found` card |
| found (not yet kept) | differs or gone | replaced silently (it was never used) |

- **The summary:** "3 things changed on your website", with before and after for each. Each choice is a change card, with Undo.
- **Old items** become `superseded`, never deleted while anything points at them, so History, Undo and "From" keep working. Chunk versions referenced by an item's `source_ref` are kept: `deleteOtherVersions` skips them, and a weekly job drops them once nothing points at them.

### C.7 Removing a source

- "Remove this source" lists what it takes with it, now by item: "This removes 6 prices, 2 places and 1 picture found only here. 3 items you kept stay, because another page says the same."
- Items found only on that source are `removed` (kept rows, exact answers and media are offered for removal with it, one tap to keep each). Items also found elsewhere keep pointing at the other source.
- **Today's gap is fixed:** archiving a source also removes the facts or items that came only from it.

### C.8 Pictures and files

- **From where:** only the owner's own website (same registrable domain as the site they gave, plus its CDN if the page serves it as `<img>`) and their uploads, plus images inside uploaded PDFs (the extractor's page images).
- **Left out in code** (never shown as cards):
  - images under 200 × 200 or 15 kB;
  - SVG icons, sprites and tracking pixels;
  - duplicates by sha256 and by perceptual hash (dHash, distance ≤ 6);
  - images in nav, header or footer that repeat on 3 or more pages (decoration), except the logo;
  - known stock sources (the image URL host is a stock or CDN library and the image is unlabeled).
- **Read by the model** (vision, one call per kept-able image, in the sorter's batch):
  - kind (photo, menu, price sheet, map, logo, brochure, other);
  - a drafted title, alt text and "Send this when…";
  - `has_faces`, `may_show_child`, `looks_clinical` (a patient or client, a treatment, a person in a care setting).
- **Flagged and off by default:** `has_faces`, `may_show_child` or `looks_clinical` makes the card "Shows people: check before keeping", unticked in **Keep all**. Kept only one by one, with the owner's tick that they have permission.
- **A price sheet or menu in an image** is also read into items (prices, menu rows) with `source_ref` pointing at the image and a bounding box instead of character offsets. Those items go through the same quote rule, with the model's transcription checked by a second OCR pass (the same text from both, or dropped).
- **Kept means a `chatbot_media` row** (inactive until Publish changes), with `source_document_id` and a new `source_url`. The MM1 rules stand unchanged:
  - nothing is sent before Keep and Publish;
  - "Send this when" and alt text are required;
  - one item per reply;
  - never with crisis replies, or to anyone flagged at risk in 24 h;
  - the per-channel size and type limits, and the 200 MB per assistant.
  
  An image over a channel's limit is resized on keep (photos), or kept for the chat page only, with a note.

### C.9 Safety, privacy and cost

- **The personal-details scan runs first**, as today. A held page is **not sorted** until the owner approves it. This also closes today's gap where the fact learner reads crawl text before the hold.
- **People:** an item about a named individual (a person, a contact with a name) is never written to a row without review. It is never in **Keep all**; it is kept one by one. Personal phone numbers or emails of named people (not marked public) are dropped.
- **Health claims** ("cures anxiety", "guaranteed results") are never turned into exact answers. Code checks the item against GR1's claim patterns plus the model's `health_claim` flag; flagged items can only go to knowledge, with a note.
- **A found helpline number is never a crisis number.** Contacts found are exact answers at most. `helplineNumbers` stays owner-confirmed, with a date (Q4 G7), and the card says so.
- **Cost before a large site:**
  - **Estimate:** pages × average chunks per page × the sorter's price per chunk, plus images × the vision price, in credits.
  - **Shown before reading** when it is over 20 credits, or over 25 pages: "Reading yourclinic.in fully costs about 34 credits (about ₹X). Read the first 25 pages now (free on your plan) or all 50?"
  - The background gate stays (pauses at 0, never drops).
- **Switch:** `ASSISTANT_KNOWLEDGE_SORTER_ENABLED`, off unless `'true'`, off in production until Shehbaz's review. With it off, today's fact learner runs unchanged.

### C.10 Tests and the bar (phase 1b)

- **Five real sites and five documents:** an NGO, a clinic, a school, a helpline and a workshop page.
  - Shehbaz names the sites. The pages are **saved as fixtures** (HTML and PDF in the repo, from the owners' public pages), so CI never fetches the web.
  - Each fixture is labelled by hand with the services, prices, hours and contacts on it.
- **The bar:**
  - **≥ 90%** of labelled services, prices, hours and contacts found;
  - **0 invented** (every item's quote is in the fixture and its value is in its quote: enforced, and also counted);
  - every item traces to its source;
  - the conflicts planted in the fixtures are surfaced;
  - re-reading a fixture with 3 planted changes shows exactly those 3;
  - no picture is sent before it was kept;
  - faces are flagged;
  - 1440 and 390, axe clean.
- Recorded model replies in CI; live nightly. The scores go into `TE1-SCORECARD.md`.

### C.11 Open for Stop 3

1. **The sorter replaces the fact learner** (one pass, existing facts moved as kept items) rather than running beside it. Recommend: replace.
2. **The five sites and five documents:** which ones? I'll propose public pages of the kinds named if you'd rather not choose.
3. **Vision for pictures** adds about 1 credit per 10 images. Recommend: on, within the cost shown first.
