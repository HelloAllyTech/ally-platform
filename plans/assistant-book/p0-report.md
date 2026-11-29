# P0 report: spikes and design-sprint kit

Engineering and documentation parts of plan phase P0, run on 28 Nov 2026 on the local stack
only. Production was not read or touched. **The design sessions have not happened.** This
contains the kit for running them, not their results.

## Decisions this report gives

| Question | Answer | Confidence |
|---|---|---|
| Does a `state = live` filter match objects written before the migration? | **No**, not until they are backfilled. With a cursor backfill, yes. Proven on Weaviate 1.28.3, the production version | High, for the behaviour. Production backfill time unmeasured |
| Go or no-go on embedding chapter titles with chunks | **GO for P2, behind the flag.** It does not make the decline gate worse, and it ranks topical pages higher. **Not yet for P7**: re-run on the larger set first | Medium-low. Thin local data |
| Can one model call chapter a document? | **For names, languages and descriptions, yes. For placing chunks, no.** Assignment must be done and checked in code | High, for the coverage failure |
| Does masking hold before text reaches the model? | **Yes, for the patterns ally-be has** (email, phone, Aadhaar, PAN, passport): 0 left in 32 prompts. **Names are not masked** | High, for the patterns. Names are an open gap |
| Are QuestionCard and the split pane ready for the new screens? | **No.** 5 card fixes before P5, and 2 split fixes before P6 | High, for the listed behaviour. A real screen-reader pass was not done |

## 1. Weaviate state filter

Detail and the exact steps for migration 011: [weaviate-state-spike.md](weaviate-state-spike.md).

- After `add_property`, old objects read `state = null`. `state == "live"` matched **0 of 60**
  before the backfill and **60 of 60** after.
- The backfill is a cursor scan that writes only null rows (the migration 006 pattern). It is
  idempotent, takes about 0.5 ms an object locally, and **keeps every vector**.
- **Never use `not_equal`:**
  - `state != "retired"` matched every null object;
  - `aggregate` and `near_vector` disagreed on its count (74 vs 70).
- **`is_none` is impossible.** It needs `indexNullState`, and turning that on later is refused
  with a 422.
- **New id-like and enum properties must use `Tokenization.FIELD`.** With word tokenisation,
  `equal("live")` matched "not live".
- **Write default must be `"live"`.** ally-ai ships before ally-be, so a closed default would
  hide every document indexed in between.

## 2. Retrieval baseline

Detail: [retrieval-baseline.md](retrieval-baseline.md). Numbers:
[spikes/retrieval/baseline.results.md](spikes/retrieval/baseline.results.md).

Setup:

- Three local assistants: Live Love Laugh (1,541 chunks, English and Hindi), Sunrise Listening
  Line (9) and Sunrise Yoga (8).
- 44 answerable and 14 out-of-scope questions.
- Hybrid search is the production path. The thresholds are unchanged at 0.35 and 0.42.

| | Bare | Chapter-titled |
|---|---|---|
| False declines (answerable) | 8 of 44 (18%) | 7 of 44 (16%) |
| Correct declines (out of scope) | 13 of 14 | 13 of 14 |
| Right document ranked first | 31 of 44 (70%) | 38 of 44 (86%) |
| Right document in top 5 | 41 of 44 | 43 of 44 |
| Median top similarity, answerable | 0.576 | 0.582 |

- Five gate decisions flipped: 3 Hindi questions were fixed, and 2 English ones broke (one sat
  on the 0.42 line).
- No threshold retune is indicated.
- **Data is too thin to gate P7.** The smallest set that would gate it: 5 assistants (web, PDF
  with headings, PDF without, mainly Hindi, owner facts), each with at least 40 chunks and 30
  answerable plus 10 out-of-scope questions, about 200 in all, labelled at **chunk** level. The
  "right document" metric used here partly favours the titled run.

## 3. Chaptering prototype (10 documents)

Detail: [chaptering-prototype.md](chaptering-prototype.md). Results:
[spikes/chaptering/results.md](spikes/chaptering/results.md).

- **Language:** script detection matched the model on 10 of 10. All titles were in the
  document's script, with Hindi documents getting Devanagari titles.
- **Descriptions:** 54 of 54 were one sentence. The English ones are formulaic and need the
  story's "What this covers:" form.
- **Stability:**
  - Same input twice: title overlap 1.00 on 6 documents and 0.60–0.86 on 4.
  - As the book grew to 10 documents: 15 of 15 titles kept on re-run.
  - With the map in context: 32 titles reused.
- **Coverage fails:** 64 of 218 passages were left out and 8 were doubled in run A. It was worst
  on long pages (28 of 66). **P2: the model names chapters, and code assigns, merges small
  chapters and validates.**
- Footers and navigation became chapters, and with the map in context one was shared across
  documents. **Strip boilerplate before chaptering.**
- **PDF with no headings:** 2 sensible chapters. **PDF with headings:** 9 chapters for 11
  passages, which is too fine. Merge in code.
- **Masking:**
  - 0 pattern matches in any prompt, title or description;
  - planted fake contact and ID numbers were all masked;
  - the planted **names reached the model**. They did not appear in any output, but nothing
    stops them. Run the existing names scan before chaptering, and reject titles that contain a
    found value.

## 4. Accessibility fixes needed

Detail and evidence: [accessibility-spike.md](accessibility-spike.md). axe-core reported 0
violations. Every problem is behavioural.

**Before P6 (split pane):**

- **S1 (high):** crossing 1280px, which happens at 200% zoom on a laptop, remounts both panes and
  loses typed text and focus.
- **S2:** name the panes as regions.
- Fold in S3 (divider `aria-controls` and `aria-valuetext`) and S4 (visible grip).

**Before P5 (QuestionCard):**

- **Q1 (high):** group the options under the question.
- **Q2 (high):** focus falls to `<body>` after an answer.
- **Q3 (high):** no live announcement of new questions or replies, here or in the agent-chat
  feed.
- **Q4:** free text is named by its placeholder.
- **Q5:** autofocus pulls focus in pane mode. Make it explicit and only in the full-screen
  interview.
- Fold in Q6 (a refused send unlocks silently), Q7 (disabled options leave the tab order), Q8
  (compact descriptions on hover only), Q9 and Q10.

Already right: the tab pattern, the divider's keyboard support, reduced motion, and Recommended
and Answered are not shown by colour alone.

## 5. Design-sprint kit (for human sessions, not run)

- [Prototype spec](design-sprint/prototype-spec.md): screens P0–P9, the locked form L1, and
  failure states E1–E3. It also covers the phone variant.
- [Copy for every state](design-sprint/state-copy.md): starting, interview, locked form and
  preview, first win, plain long-job steps, errors (including AI down and credits out with the
  emergency exit), empty states and the safety card. It has **not** been checked against the
  Context Library (see below).
- [Moderator script](design-sprint/moderator-script.md): the roles, the wizard rules and reply
  bank, the tasks, failure states in sessions 4–6, the debrief and the results sheet.
- [Recruiting note and pass bar](design-sprint/recruiting-and-pass-bar.md): 5–6 helpline and NGO
  authors, including one phone session. The pass bar is 4 of 6 reaching a shareable preview
  within 10 minutes unaided, and the note defines each term.

## Open items

1. **The real Ally contact address for story A0** ("…or write to Ally at ___"). It is not in
   the code: the admin app has only test-fixture addresses. Product needs to supply it before P1.
2. **Context Library:** it was down for the whole of P0, so it was **not searched**. The state
   copy, the pass-bar wording and the essentials order should be checked with `search_context`
   before P5. Nothing here claims what the library does or doesn't hold.
3. **Production `KnowledgeChunk` size**, for the 011 backfill estimate. It was not read, because
   P0 was local only.
4. **The larger retrieval set** (section 2), before P7.
5. **The names gap** in masking (section 3), a P2 design point.
6. **A real screen-reader pass and a 200% zoom pass in a browser**, which X6 puts in every
   screen phase's done-when.
7. **Design sessions:** the thank-you amount, the recording retention period, and a clinical
   review of the sample safety reply. All are marked in brackets in the kit.

## How to reproduce

- Weaviate: `docker exec -i ally-ai-app-1 sh -c 'cd /app && poetry run python -' < spikes/weaviate/state_property_spike.py`
  (and the same for `state_property_followup.py`).
- Retrieval: `spikes/retrieval/run_baseline.sh`.
- Chaptering:
  1. `python3 spikes/chaptering/prepare_inputs.py <out.json>`
  2. `docker cp <out.json> ally-ai-app-1:/tmp/book_spike_chapter_inputs.json`
  3. pipe `chapter_prototype.py` into the container the same way as the Weaviate spike, keeping
     the output after the `===JSON===` marker in a file
  4. `python3 spikes/chaptering/score_chapters.py <that file>`

  The raw output was kept out of the repo because it quotes website text.
- Accessibility: `spikes/a11y/run_probe.sh`. It needs `ally-web/node_modules`.

All the spikes use scratch collections or temporary files, and clean up after themselves. The
only model calls were `text-embedding-3-small` and `gpt-4o-mini`, using the local stack's key.
