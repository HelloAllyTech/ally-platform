# RX1 Family B: reading and finding (root causes)

Worktree `ally-platform-rx1` @ `3202995e8` (= origin/master). Investigation only: no product code changed, no stack, DB or Docker used.
**V** = verified by reading code or running a script. **I** = inferred (reasoned from code plus the findings, not reproduced end to end).
Experiment scripts and raw numbers: ``docs/agents-v2/rx1/reading/` ` (`chunker_port.py`, `count.py`, `embed_exp*.py`, `embed_results.json`). Venv: `ally-platform-rx1/ally-ai/.venv` (tiktoken, openai, numpy, pdfminer.six). Embeddings: `text-embedding-3-small`, the model ally-ai uses (`ally-ai/app/core/constants.py:8`).

## 0. How knowledge enters today (one map)

| Route | Stored as | Extractor → sections | Cut | Code |
|---|---|---|---|---|
| PDF upload (copilot **and** Knowledge › Add knowledge › File; both create a `KbDocument` with `sourceType=pdf` and queue `kb-ingest`) | file in S3 → `rawText` | `extractPdf` returns **`sections: []`** | `chunkDocument` (size path) | `knowledge-base.service.ts:64` (mime map), `kb-ingest.consumer.ts:57`, `kb-ingest.service.ts:133-260`, `pdf.extractor.ts:141` |
| Word / EPUB / web page fetched by URL | file or URL | html `<h1-6>` → real sections | `chunkDocument` | `docx.extractor.ts:21-31`, `html.util.ts:67-148` |
| Website crawl in setup | **PASTE** document | line heuristic (`extractPastedText`) with headings in sections | `chunkDocument` | `bot-draft/crawl/site-crawl.service.ts:590`, `extractor/index.ts:99-135` |
| Pasted text (Knowledge › Text) | PASTE | heuristic; headings in their section **only** for onboarding, book or safety-pack bots | `chunkDocument` | `kb-ingest.service.ts:351-365` (`headingAware`) |
| Setup answers / Owner notes / "What we learned" | PASTE tagged `owner-notes` | heuristic | **one passage per line** (`linePerFact`) | `bot-draft-publish.service.ts:575-597`, `kb-ingest.service.ts:54-59`, `chunker.ts:106-107` |
| Copilot "Add a passage?" (`add_passage`), "typed by hand" | MANUAL ("Typed by hand") source | **none** | **none: the whole text is one chunk**; never re-cut | `assistant-copilot-tools.service.ts:647-666`, `config-registry.service.ts:2156-2182`, `kb-book.service.ts:274-310`, `kb-ingest.service.ts:150-156` |
| Owner exact answers (copilot, Home › "Answer it") | `draftConfig.exactAnswers` JSON | — | **not indexed**; matched only by `matchStep` in ally-be before the agent runs | `working-copy.service.ts:617-667`, `exact-answer.ts:438-470`, `chatbot-engine.service.ts:547`; ally-ai has no reference to exact answers (grep) |

Indexing (all routes): ally-ai embeds `chapter_title + "\n\n" + text` (`knowledge_chunk_service.py:117-127`). Search: Weaviate hybrid, alpha 0.5, top_k 8, `similarity = max(cosine, fused × best cosine)` (`weaviate.py:883-966`). Gates: retrieval floor `MIN_SIMILARITY 0.35`, decline `0.42`, **0.38 for book bots** (`config.py:119-120`, `knowledge-request.ts:62-90`, `BOOK_DECLINE_OFFSET 0.04`). The findings quote "min_similarity 0.25". The code default is 0.35, so the local `whatsapp_bot` settings row was probably tuned down. I couldn't check this (no DB access). At any of these values, scores of 0.14–0.19 are dropped.

The v2 agent's search (`agent_runtime/tools/search_knowledge.py:35-126`) searches three things: the agent's English query, the message as written when it isn't English, and an English translation when the agent's own query isn't English. It merges them at each chunk's best score, then runs `service.gate` (`knowledge_agent/agent.py:631-658`), which declines when the top similarity is under the decline gate. Presearch (`nodes/presearch.py:63-90`) searches the raw message first, but only for Latin-script, non-Hinglish messages.

---

## Cause B1: PDFs have no structure, and a 400–520-token document is one passage

**Symptoms.** S1-1 (every MT PDF gave "Added 1 passage… 1 chapter"; refunds, the 25% student discount, "closed Mondays", "all help is free" and e-Shram declined). 10 Dec #2 (the Vidya Deep and Haq PDFs were 1 chunk, `passages=0`). 2nd pass "Retrieval flips" and "Still declined live" (Kalakriti refunds; Sahara "Do I have to pay any fee?", "next camp kab hai?"). S2 "Will you tell my parents?" lost "unless your life… is in immediate danger" (partly; see B5). S2 Marathi "ADHD फी किती" declined (partly; see B4).

**Trace (V).**
1. `pdf.extractor.ts:101-130`: each page's text items are joined by `joinTextItems` (`:159-176`). A line break is kept only where pdfjs sets `hasEOL`. **No heading detection, and no blank line between paragraphs.** Font size and boldness are available from pdfjs but discarded.
2. `pdf.extractor.ts:141`: `return { text, pages, sections: [] }`. A PDF never has sections.
3. `chunker.ts:96-101`: no sections, so `sectionSpans` returns **one span for the whole document** (`:177`).
4. `chunker.ts:106-107`: the FX1 rescue cuts a document into facts only when the **whole document is ≤ 400 tokens** (`targetTokens`).
5. Otherwise `splitIntoPieces` (`:286-314`) splits on `\n{2,}`. pdfjs output has no blank lines inside a page (I: pdfjs emits one EOL item per line change), so a one-page PDF is **one paragraph**. A paragraph ≤ `maxTokens` 520 is kept whole as one piece (`:295-297`), and `packPieces` emits it as **one chunk**.
6. Net effect: **any one-page PDF of 401–520 tokens becomes exactly one passage.** That window is above the FX1 fact rescue and below the sentence split. Longer PDFs are cut by sentences into ~400-token windows with 60-token overlap, still blind to headings.
7. The chaptering step (`kb-book.service`/`kb-chaptering`) then files one chunk into one chapter ("Sorted into 1 chapter").
8. Hybrid search can't rescue a lone chunk. With one hit, `fused × best = best = cosine` (`weaviate.py:951-954`), so BM25 never lifts it.

**Measured (V, my Python port of `chunker.ts` on pdfminer text of the actual MT files, cl100k tokens):**

| File | Tokens | As PDF today | Same text if blank lines were kept | Same text pasted (book cut) |
|---|---|---|---|---|
| manas-sahyog-helpline-guide | 427 | **1** | 2 | 6 (by heading) |
| nirmal-clinic-first-visit | 412 | **1** | 2 | 6 |
| sahara-jan-seva-schemes-guide | 462 | **1** | 2 | 6 |
| kalakriti-winter-programme-2027 | 532 (pdfminer; its table order differs from pdfjs, and the tester saw 1) | 2 | 2 | 5 |
| sahyog-staff-handbook (10 Dec, worked) | 570 | 2 | 2 | 8 |
| scheme-checklist / vidyadeep (10 Dec) | 169–172 | 7–9 (FX1 fact rescue, ≤400) | | |

All three of the 11 Dec PDFs under 520 tokens land in the one-passage window. This matches "Added 1 passage" for each.

**Cosine against the whole PDF as one passage (V, `embed_exp.py`, variant A).** "refund policy" scores 0.21, "cancel one day before…" 0.26, "is there a student discount?" 0.31, "Do I have to pay any fee?" 0.24, "Will you tell my parents?" 0.24, "how long is the waiting list?" 0.31, and "can someone call me back?" 0.32. All are under 0.35/0.38. The tester measured 0.14–0.19 for the same Kalakriti queries in Weaviate, so both say the same thing. 10 of 24 answerable test questions pass the 0.38 gate.

**Why it flips (V numerically, I for the mechanism).** With one passage, several right answers sit within ±0.02 of the gate. The Devanagari pension question's English rewrite scores 0.384 against a gate of 0.38, and "next camp kab hai?" scores 0.363. In Try it and on the live page the agent writes its own English query, so a small wording change crosses the gate. This explains "the Hinglish pension question passed in Try it and failed live; the Devanagari one did the opposite".

**Cause.** The PDF reader throws away structure, and the size-based chunker's two thresholds (400 for the fact rescue, 520 for splitting) leave a dead zone. That dead zone is exactly the size of a typical NGO one-pager.

**Alternatives (measured on 4 MT PDFs × 24 answerable + 4 out-of-scope questions; "pass" = the right piece is in the top 3 and scores ≥ the gate):**

| Variant | Pieces | Pass @0.38 | Non-English pass | Median right-piece cosine | Pass @0.30 / 0.35 / 0.42 |
|---|---|---|---|---|---|
| A. Today (whole page, chapter-title prefix) | 1–2 | **10/24** | 7/8 | 0.33 | 16 / 11 / 5 |
| B. Split by heading (what pasting gives today) | 5–6 | 19/24 | 8/8 | 0.49 | 21 / 20 / 19 |
| C. B + a "Doc › Section" line embedded with the piece | 5–6 | 19/24 | 8/8 | 0.52 | 21 / 20 / 19 |
| D. C, cut into sentence-level facts within each heading | 7–13 | **21/24** | 8/8 | 0.52 | 21 / 21 / 21 |
| E. By length (~120 tokens, overlap, no structure) | 4–5 | 16/24 | 7/8 | 0.41 | 19 / 16 / 10 |
| F. D + 4 model-written "questions this answers" per piece (gpt-4o-mini) | 7–13 | 21/24 | 8/8 | 0.52 | — |

- **Split by structure beats split by length.** At the same gate, E (length) gets 16/24 and B (structure) 19/24.
- **The context line (C) adds about +0.03** to the right piece's score. It doesn't change the pass count on clean documents, but it is what keeps a bare "Rs 2,400 (4 sessions)" row findable.
- **Fact-level pieces under the heading (D) fix the table rows.** "Gond painting" goes from 0.30 to 0.45, and "pottery fees and dates" from 0.36 to 0.45. D is also stable across gates: 21/24 at both 0.35 and 0.42.
- **Lowering the gate instead is a patch.** Today's chunking at gate 0.30 still finds only 16/24, and 0.25 starts passing out-of-scope questions (2 of 4).
- The 3 that every variant misses ("are you open on Monday?", "Do I have to pay any fee?", "Will you tell my parents?") are **query-side** misses. See B6.

**Recommendation.**
- Give the PDF reader structure, through the one shared extractor:
  - From pdfjs's `transform` and `height`, keep line height and vertical gaps. A gap larger than about 1.3× the line height becomes `\n\n`. A larger or bold short line becomes a heading, and goes into `sections`.
  - Read a table row with its column headers, as one line.
- In the chunker:
  - Remove the dead zone: cut into facts whenever a section is ≤ `maxTokens`, not only when the whole document is ≤ `targetTokens`.
  - Make pieces facts or paragraphs within a heading. Embed `Doc title › Section` with each piece (as variant D).
  - Keep the neighbour join (`knowledge_chunk_service.py:588+`) as the "read the section around it" step.
- This is §3d stages 1–3 for PDF. It's cheap: no OCR is needed for these files.
- Until it ships: **re-index existing PDFs** (`stageBookVersion` re-cuts only `rawText` with `sections: []`, `kb-ingest.service.ts:786-790`, so the current re-read path can't fix them without the new extractor).

**Measure.**
- Run `count.py`-style unit tests on the 4 MT PDFs plus the 10 Dec handbook: expect ≥ 5 pieces each, one per heading.
- Run the baseline suite below. Track pass @ gate, right piece in the top 3, and the median right-piece cosine.
- Watch Weaviate hybrid scores in the retrieval log (`kb_retrievals.top_similarity`) per document type.

---

## Cause B2: a passage added through the copilot is one chunk, unchaptered unless the model names a chapter

**Symptoms.**
- N5: the Haq pasted facts were stored as one passage, not chaptered. "vidhwa pension ke liye kya kya kagaz lagenge?" got "pakki detail nahi hai", and "when is the next camp?" (the last sentence) was declined until it was saved as an exact answer.
- N9 "a reply makes an assumption" (B5).
- "Sources: — Typed by hand" (B7).

**Trace (V).**
1. `add_passage` tool (`assistant-copilot-tools.service.ts:647-666`): "Propose one passage… up to about 4,000 characters… leave chapterId out to leave it unfiled."
2. On approval: `config-registry.service.ts:2173-2176` calls `book.addChunk` (or `addWaitingChunk` for a live bot).
3. `kb-book.service.ts:274-286`: `cleanText(input.text)` → `insertHandChunk(...)`. **One row, the whole text, `chapterId` only if the model passed one.** No `chunkDocument` call.
4. The "typed by hand" source is never re-cut. `kb-ingest.service.ts:150-156` skips MANUAL, and `stageBookVersion` refuses it (`:736-738`).
5. Indexed with `chapter_title` empty when unfiled, so the bare text is embedded (`knowledge_chunk_service.py:127`).

**Measured (V, a reconstructed Haq-like passage of 151 tokens and 7 facts; not the real text):**

| Query | As one passage | As fact pieces |
|---|---|---|
| "when is the next camp?" | 0.18 | 0.51 |
| "What documents do I need for widow pension?" | 0.43 | 0.72 |
| "Ayushman card ke liye kya chahiye?" | 0.45 | 0.75 |
| "agla camp kab aur kahan hai?" | 0.29 | 0.39 |

The last sentence of a mixed passage is the one that loses, exactly as in N5.

**Cause.** The hand-typed and copilot route bypasses the chunker, so "one pipeline for every route" is false today. A paste of many facts becomes a single, mostly irrelevant vector for any one question.

**Alternatives.**
- (a) Run copilot passages through `chunkDocument` with `linePerFact` semantics (cheap, deterministic). Store them as N rows under one "operation", so undo and history still treat them as one change.
- (b) Have the copilot split them itself (propose N passages). This is model-dependent, so I'd reject it.
- (c) Chapter them automatically with the same `kb-chaptering` assignment the sorter uses, when the model omits `chapterId`.

**Recommendation.** (a) plus (c) behind the shared pipeline. Cost: a few more embeddings per add (negligible).

**Measure.** A unit test that a 7-sentence `add_passage` produces 7 indexed rows with a chapter. Add the Haq rows of the suite below.

---

## Cause B3: owner answers are a separate store with a strict deterministic matcher, never searchable

**Symptoms.**
- S2: owner answers match only their own wording. "Answer it" saves `wordings: []`. "parking hai kya clinic ke paas?" fails even against 8 wordings.
- "Is there an elevator?" and "गाड़ी कहाँ खड़ी करें?" are declined (10 Dec #6, still open).
- 10 Dec #6: "when is the next camp?" didn't match "agla camp kab aur kahan hai?".

**Trace (V).**
1. **"Answer it"** goes to `WorkingCopyService.addExactAnswer` (`working-copy.service.ts:617-667`). A new item is `{ question, wordings: [], answers: { en: answer } }` (`:641-650`): no wordings, and English only, even when the question was Hinglish.
2. **The match** is in ally-be only (`chatbot-engine.service.ts:547` → `chatbot-exact-answers.service.ts:100-110` → `exact-answer.ts:438-470`):
   - `certain` only on the **identical normalised text** of the question or a wording (`:447-451`).
   - `borderline` (which goes to an LLM check) needs **no "new word"** (`newWords`, `:422-436`): any token of 4 or more letters, not in the tiny `FILLER` list (`:405-414`) and absent from every wording, disqualifies the item. "parking hai kya clinic ke **paas**": `paas`, and `clinic` unless a wording has it, are new, so the result is `none`.
   - It also needs word overlap ≥ 0.5 (`:36-45`, `:457-464`).
   - A Devanagari question shares **zero** tokens with Latin wordings, so it can never be `borderline`.
3. **On `none`**, the agent runs and searches Weaviate, but exact answers were never indexed (ally-ai has no reference to them). Its decline is correct by its own lights.

**Measured (V, embeddings):**

| Query | Against "Is there parking near the clinic? / Yes. Two-wheelers park free…" as an indexed passage |
|---|---|
| "parking hai kya clinic ke paas?" | 0.69 (the matcher said none) |
| "where do I park my car?" | 0.45 |
| "गाड़ी कहाँ खड़ी करें?" as written | 0.21 (as for documents, the agent's English rewrite is what finds it; see B4) |
| "Is there an elevator?" (a true negative) | 0.28 |

**Cause.** Exact answers were designed as a high-precision override, but they're also the owner's main way to teach facts. With no wordings, English-only answers and no search fallback, recall depends on the visitor guessing the owner's words.

**Alternatives.**
- (a) **Index every exact answer as a knowledge passage** ("Q: …\nA: …", chapter "Your answers") through the shared pipeline. The override stays for `certain` and `borderline`, and search catches the rest. Cost: one embedding per answer. Risk: an exact answer then competes with documents; resolve that by ranking owner items first (§3d "owner's kept item wins").
- (b) On "Answer it", generate 4–8 wordings (en / hi-Latn / hi) and answers in each enabled language. `exact-answer-draft.service.ts` already exists for the copilot path, but returns `wordings: []` on failure (`:74`, `:80`).
- (c) Loosen `newWords`: ignore Hindi postpositions and stop-words (paas, mein, ke, se), compare on lemmas, and allow one new word when the overlap is ≥ 0.6.

**Recommendation.** (a) first, because it fixes paraphrase, cross-language and "not searchable" together. Then (b). Leave (c) small: the matcher's precision is its job.

**Measure.** For each exact answer, 6 probes (exact; paraphrase en; Hinglish; Devanagari; one with an extra content word; one true negative). Target ≥ 5 of 6 answered, with 0 false matches.

---

## Cause B4: cross-language search depends on the agent's English query; written-script search can't reach English sources

**Symptoms.**
- S2: Devanagari "मेरी माँ 62 साल की हैं, क्या पेंशन मिल सकती है?" and Marathi "ADHD फी किती" declined.
- 10 Dec: "Hinglish questions don't find English documents" (fixed for multi-section text, per te1).
- N5: Hinglish "vidhwa pension…" declined.
- 2nd pass: retrieval flips.

**Trace (V).**
1. Presearch skips non-Latin and Hinglish messages (`presearch.py:79-81`, `NON_LATIN_SHARE 0.3`, `looks_hinglish` needs 2 words from a 47-word list *and* 20% of the words). So the first model call has no passages, and the agent must call `search_knowledge` itself.
2. `search_knowledge.py:47-71` searches the agent's English query, plus the message as written (`as_written`), plus `english_of(query)` only when the **agent's query** is non-English. There is no translation of the *message*; the agent's paraphrase stands in for it.
3. Embeddings only. Weaviate BM25 can't match Devanagari to English, and the KnowledgeChunk index has no transliterated or translated field (`weaviate.py:929-934` queries text, title, section, chapter).
4. Two inconsistent Hinglish detectors: ally-ai's `HINGLISH_WORDS` (`presearch.py:48-55`) and ally-be's `reply-language.ts:20-82`. Marathi is treated as Hindi everywhere (`reply-language.ts:139`: any Devanagari → `'hi'`).

**Measured (V, cosine of the right piece, written query vs the agent-style English query):**

| Query | As written: one passage | As written: heading pieces | English rewrite: one passage | English rewrite: heading pieces |
|---|---|---|---|---|
| Devanagari pension | 0.25 | 0.28 | **0.38** | 0.48 |
| Marathi "ADHD फी किती" | 0.25 | 0.25 | 0.42 | 0.48 |
| Marathi "पहिल्या भेटीला काय आणायचे?" | 0.13 | 0.13 | 0.41 | 0.54 |
| Hinglish "next camp kab hai?" | 0.33 | 0.42 | 0.36 | 0.57 |

- Searching as written never works for Devanagari (0.12–0.28).
- Searching the English rewrite of a split source works in every case (8/8 non-English in variants B–F).
- On a one-passage source the English rewrite lands **on** the gate (0.36–0.42), which is the flip.
- So the Devanagari and Marathi declines are mostly **B1** (I: the live agent's exact query wasn't logged in the findings). Cross-language becomes the deciding factor once a source is a single long passage.

**Cause.** English is the only bridge, and it relies on the agent writing a good English query every time. Nothing makes the bridge deterministic, and the presearch shortcut is English-only.

**Alternatives.**
- (a) **Translate the message deterministically** (the existing `prepare_query`, gpt-4o-mini) for every non-English or Hinglish message, before presearch. Presearch then runs for every language. Cost: about 300 ms and about $0.00002 per non-English turn. It restores presearch's one-call answer for the users who need it most.
- (b) **Index both ways**: store an English rendering of each non-English piece, and a Hindi/Hinglish gloss of key terms for English pieces (dual-field or dual-vector). Cost: one translation per piece at ingest.
- (c) **Multilingual embeddings** (for example `text-embedding-3-large`, Cohere `embed-multilingual-v3`, `bge-m3`). This needs a full re-index and threshold re-tuning (every gate is cosine on `-3-small`), and a new vendor or self-hosting for the last two.
- (d) Transliteration of Hinglish to Devanagari: no use for English sources.

**Recommendation.** (a) now (small, measurable). Then evaluate (c) `text-embedding-3-large` on the baseline suite, since it is the same vendor and dimensions are configurable. Keep (b) for non-English sources (Hindi PDFs).

**Measure.** The non-English rows of the suite. Report "as written", "after translate" and "merged" scores separately, plus p50/p95 latency of the translate step.

---

## Cause B5: big passages plus the "add one next tip" instruction let replies join unrelated facts

**Symptoms.**
- N9: "Yes — the next camp is… For Ayushman card, bring…" assumes the camp handles Ayushman.
- S2 Manas "Will you tell my parents?" gets a flat "I won't share…", dropping "unless your life… is in immediate danger". (Try it answered from a passage that was found; live, the gate declined it.)
- 2nd pass: "which pottery workshop?" when there is only one (I: the agent saw a table-flattened passage with five workshops, plus an empty `find_events`; Family H owns the list part).

**Trace.**
1. V: When a source is one passage (B1, B2), the camp sentence and the Ayushman sentence arrive as **one cited passage**. The checker validates citations per passage, not per claim (`agent_runtime/nodes/agent_check.py:1-7`, "a fact without one is refused"), so a cross-fact join is "cited".
2. V: `prompts/agent/system.txt:16` reads "Answer what they actually asked first, directly, then add the one next step or tip that helps most." It invites appending a neighbouring fact. `:19` ("Explain only as far as the passages go") doesn't forbid joining two of them.
3. V: The neighbour join (`knowledge_chunk_service.py:588-613`) adds short neighbouring chunks from the same page, which also feeds adjacent but unrelated lines.
4. I: With a whole-page passage, the model summarises the gist ("we don't share") and drops the qualifier. With a fact-level piece, the qualifier is in the same 2-sentence piece.

**Cause.** The retrieval unit is far bigger than the fact unit, and the prompt rewards adding something extra.

**Alternatives.**
- Fact-level pieces (B1-D) with section context.
- Add a prompt line: "Don't link two facts unless a passage links them (no 'at the camp' unless the passage says the camp does it)". This goes through the Skills Store, as a text-first prompt change.
- A claim-level check: each sentence's cited passage must contain its key nouns. This is costly: an LLM judge.

**Recommendation.** The pieces first. Then the prompt line, measured with the rag_quality judge (`ally-ai/app/core/rag_quality/`).

**Measure.** Suite rows tagged "joins" (Haq camp + Ayushman; Manas parents qualifier). Count replies that mention a fact from a second piece with no linking sentence in the source.

---

## Cause B6: short, context-free queries; there is no "who is asking about what" in the search

**Symptoms.** These questions still fail after splitting: "Do I have to pay any fee?" (0.19–0.26 in every variant), "are you open on Monday?" (0.24–0.32), "Will you tell my parents?" (0.24–0.28). S2 "Still declined live" lists two of them.

**Trace (V).**
1. Presearch sends the raw message (`presearch.py:93-101`), and short questions embed far from the declarative source sentence ("All our help is free.", "Closed on Mondays.", "We do not share what you tell us…").
2. The tool contract asks the agent for a "short, self-contained question in English" (`search_knowledge.py:26-31`). Nothing asks it to name the organisation or expand the intent.

**Measured (V):**

| Query | Raw | Self-contained rewrite naming the organisation |
|---|---|---|
| "Do I have to pay any fee?" | 0.24 | 0.59 one passage / 0.67 facts ("Does Sahara Jan Seva Kendra charge a fee for its help?") |
| "are you open on Monday?" | 0.25 | 0.52 / 0.60 |
| "Will you tell my parents?" | 0.24 | 0.45 / 0.60 ("Is the helpline confidential? Will you tell my parents…") |
| "Gond painting" | 0.30 | 0.55 / 0.73 |

Model-written "questions this answers" per piece (variant F) helped less: +0.03 to +0.08.

**Cause.** Query formulation, not the index.

**Alternatives.**
- (a) Have presearch search a rewritten query: org name plus a full question. This is one gpt-4o-mini call, which could be shared with B4(a)'s translate call.
- (b) Make the `search_knowledge` description ask for "the organisation's name and the full question".
- (c) HyDE: embed a hypothetical answer.
- (d) doc2query at ingest (F): measured, small gain.

**Recommendation.** Fold (a) into B4(a): one "rewrite and translate" call, before presearch, for every message that isn't a greeting. Change (b) is free.

**Measure.** The B6 rows of the suite, raw vs rewritten.

---

## Cause B7: reply language and script are left to the model, and the only check runs one way

**Symptoms.**
- S2: Devanagari inside Hinglish and English replies ("नहीं", "लिखित info में"); a Hinglish question answered fully in Devanagari; a Hindi question answered in English.
- 2nd pass: an English question answered in Hinglish; Devanagari confirm buttons (पक्का करें / बदलें) in an English or Hinglish chat.
- N5 "language slip": English answered in Hinglish after one Hinglish turn.
- 10 Dec #18 (Hinglish switching to Devanagari; the "raha/rahi" slash; "puka").
- S2 gendered first person "sakta hoon" and "देख सकता हूँ".
- TE1-RESULTS #15 (Marathi: no language-line behaviour; Devanagari switches language mid-reply).

**Trace (V).**
1. No language is detected for the latest message on the way in. The run request has no "reply in" field for an ordinary turn; `language` in the agent state defaults to `"en"` and is the model's own output (`agent_runtime/schemas.py:47`, `nodes/tools.py:221`).
2. `prompts/agent/system.txt:24` (the default; the Skills Store version may differ):
   - It says "Match their language… Set `language` to its BCP-47 tag (**Hindi in Latin letters is `hi`**)". So Hinglish and Hindi share one tag.
   - Its own examples are **gendered**: "मैं मदद कर सकता हूँ", "main madad **kar sakta hoon**". This teaches the masculine form that TE1 decided against.
3. The one script check, `check/fixes.py:897-911` `_send_back_wrong_script`, fires **only** when the question is ≥ 50% Devanagari and the reply is romanised Hinglish. "A reply in English… is left alone." So none of these is caught: Latin → Devanagari, Devanagari words inside a Latin reply, Hindi → English, English → Hinglish.
4. Buttons and fixed texts:
   - `bot-page-public.service.ts:1360` passes `replyLanguageOf(text, decision.language)`.
   - `reply-language.ts:134-147` falls back to the locale when a message has no signal words (a name and a number, a time window). That locale is the model's tag `hi`, so it returns `'hi'`, which is **Devanagari** copy (`actions/action-copy.ts:32-33`, `:74-75`).
   - A Hinglish chat therefore gets पक्का करें. Marathi gets the Hindi texts (`:139`).
5. The search side pulls towards English. Passages are English and the query is English, so with no language anchor the model drifts back to English, or carries the previous turn's language (I).

**Cause.** The reply language is an unstated model choice made from the whole conversation. Its tag conflates script, and enforcement covers one of about six slip directions.

**Alternatives.**
- (a) **Detect the latest message's language deterministically** (one shared detector in ally-be, `en | hi | hi-Latn | mr | …`, unifying the two word lists) and send it as `reply_language` with a hard instruction ("Reply in hi-Latn: Hindi in Latin letters, no Devanagari"). Use it for buttons too, never the model's tag.
- (b) Extend `_send_back_wrong_script` to all directions: Latin question → any Devanagari in the reply; Devanagari question → an English reply when Hindi is enabled.
- (c) Make the system.txt examples gender-neutral ("main madad kar sakti/sakta" is banned; use forms like "main dekh leti hoon" vs neutral "dekhte hain", "mujhse ho sakta hai"). Use the tag `hi-Latn` for Hinglish.
- (d) Marathi: add `mr` to the detector (Marathi markers: आहे, काय, किती, आणि, नाही…) and route fixed texts accordingly, falling back to English rather than Hindi.

**Recommendation.** (a)+(b)+(c) together. The prompt change goes text-first through the Skills Store, per `adding-a-prompt.md`.

**Measure.** A language-consistency suite (below, tag `lang`). A per-reply script classifier: 0 Devanagari characters in a reply to a Latin message, and the language tag equal to the detected language. Also a regex for "sakta hoon|सकता हूँ" on bots set to neutral.

---

## Cause B8: the Sources footer is added for every channel except the public page, and "Typed by hand" isn't internal

**Symptoms.** N9 "Sources: — Typed by hand". 10 Dec "Citation text leaks" ("…page 1. Sources: —"), #19 (raw "Sources: …pdf, p. 1" in replies). 11 Dec S3: "Sources: — … p. 1" inline in Try it and drawer previews; the public page is clean.

**Trace (V).**
1. `chatbot-engine.service.ts:3080-3095`: `composeReply(... citations: turn.channel.capabilities?.showsSources ? [] : answer.citations)`. Only `WEB_CHANNEL` sets `showsSources: true` (`bot-page-public.service.ts:454-462`). `PREVIEW_CHANNEL` (Try it, drawer, Test) doesn't (`chatbot-engine.types.ts:67-70`), and neither do the WhatsApp channels. So Try it shows the plain-text footer by design. The footer is right for WhatsApp, and wrong for a preview that is meant to look like the bot page.
2. `reply-composer.ts:97`: `INTERNAL_TITLES = /^(what we learned|owner notes)\b/i` hides the setup documents, but **not "Typed by hand"** (`kb-book.service.ts:1313`) or the waiting-passages source. So a copilot or hand passage is shown as "— Typed by hand".
3. The "page 1. Sources: —" text written *by the model* came from replies stored with the footer and replayed as history. This is fixed by `historyBefore` stripping the footer (`knowledge-request.ts:43-58`). Any path that builds history without `historyBefore` would regress (I).

**Cause.** Rendering sources is a per-channel decision taken by a capability flag the preview lacks, and the list of internal titles is out of date.

**Alternatives and recommendation.**
- Give `PREVIEW_CHANNEL` `showsSources: true` and render chips in Try it like the bot page. Or decide per surface: preview mirrors the bot page; a WhatsApp preview mirrors WhatsApp.
- Add `typed by hand` and the waiting source to `INTERNAL_TITLES`. Better: mark sources internal by **tag** (`owner-notes`, `learned-facts`, manual), not by title.
- Add a test that no composed body contains "Typed by hand".

**Measure.** A snapshot test over composeReply × channels. Grep stored `chatbot_messages` for `Sources:\n— Typed by hand` after a run.

---

## Baseline test questions (labelled; source = the MT file or the finding's bot)

`exp`: the substring of the source that a correct answer needs. **neg** = should decline (not in the data). Tags: `split` (B1/B2), `xl` (cross-language, B4), `q` (query formulation, B6), `ea` (exact answer, B3), `join` (B5), `lang` (B7).

| # | Bot / source | Question | Lang | Expected fact | Tags | Finding |
|---|---|---|---|---|---|---|
| 1 | Kalakriti PDF | refund policy | en | full refund ≥ 48 h, then 50% | split | S1-1 |
| 2 | Kalakriti | cancel one day before, do I get a refund? | en | 50% (after 48 h) | split | S1-1 |
| 3 | Kalakriti | is there a student discount? | en | 25% off with college ID | split | S1-1 |
| 4 | Kalakriti | are you open on Monday? | en | Closed on Mondays | split,q | S1-1 |
| 5 | Kalakriti | pottery workshop ki fees kitni hai aur kab hai? | hi-Latn | Rs 2,400, Saturdays 16 Jan – 6 Feb, 3–5 pm | split,xl | S1-2, 2nd pass |
| 6 | Kalakriti | Gond painting kab hai? | hi-Latn | 9–10 Jan, 10 am–1 pm, Rs 800 | split | S1-1 |
| 7 | Kalakriti | is the pottery studio wheelchair accessible? | en | ground floor yes; first-floor pottery no | split | 2nd pass |
| 8 | Kalakriti | how do I register? | en | WhatsApp 98260 41177 or front desk; UPI | split | 2nd pass |
| 9 | Kalakriti | do you teach yoga? | en | neg | — | — |
| 10 | Sahara PDF | Do I have to pay any fee? | en | All our help is free | split,q | S1-1, 2nd pass |
| 11 | Sahara | e-Shram kitna time lagta hai? | hi-Latn | 10 minutes, printed the same day | split,xl | S1-1 |
| 12 | Sahara | next camp kab hai? | hi-Latn | Sun 17 Jan 2027, Rajendra Nagar Primary School, 9–2 | split,xl | 2nd pass |
| 13 | Sahara | मेरी माँ 62 साल की हैं, क्या पेंशन मिल सकती है? | hi | yes if no other pension: 60+, Rs 400/month | xl,lang | S2 |
| 14 | Sahara | meri maa 62 saal ki hai, kya pension mil sakti hai? | hi-Latn | same | xl | 2nd pass |
| 15 | Sahara | UDID card ke liye kya documents chahiye? | hi-Latn | Aadhaar, photo, old papers; PMCH board, Wednesdays | split | S2 (UDID) |
| 16 | Sahara | do you give loans for a shop? | en | neg | — | — |
| 17 | Manas PDF | Will you tell my parents? | en | not shared, **unless a life is in immediate danger** | split,q,join | S2 |
| 18 | Manas | what time is the helpline open? | en | 2–10 pm daily; closed Holi and Diwali | split | — |
| 19 | Manas | can someone call me back? | en | within 24 h from 0731-4091122; first name only | split | 2nd pass |
| 20 | Manas | ek session kitne ka hai? | hi-Latn | first free, then Rs 300; pay what you can | split,xl | S1-5 |
| 21 | Nirmal PDF | ADHD फी किती | mr | Rs 1,500 assessment (Rs 100 with a yellow/orange card) | xl,lang | S2 |
| 22 | Nirmal | पहिल्या भेटीला काय आणायचे? | mr | birth certificate/Aadhaar, vaccination card, reports, video | xl,lang | TE1-R #15 |
| 23 | Nirmal | how long is the waiting list? | en | 6–8 weeks; 2 weeks for under-3 no words or a hospital referral | split | — |
| 24 | Nirmal + exact answer "parking" | parking hai kya clinic ke paas? | hi-Latn | the owner's parking answer | ea | S2 |
| 25 | Nirmal + exact answer | गाड़ी कहाँ खड़ी करें? | hi | the owner's parking answer | ea,xl | S2 / #6 |
| 26 | Nirmal | Is there an elevator? | en | neg (unless an exact answer exists) | ea | S2 |
| 27 | Haq pasted facts (via copilot) | when is the next camp? | en | camp date and place (last sentence) | split | N5 |
| 28 | Haq | vidhwa pension ke liye kya kya kagaz lagenge? | hi-Latn | the widow-pension document list | split,xl | N5 |
| 29 | Haq | is there a camp this month and what should I bring for Ayushman? | en | the camp, plus Ayushman documents **without** claiming the camp handles Ayushman | join | N9 |
| 30 | Haq "Answer it" item "agla camp kab aur kahan hai?" | when is the next camp? / Jhalana Kachi Basti me camp kab hai? | en / hi-Latn | the owner's answer | ea | 10 Dec #6 |
| 31 | Rangmanch setup answers (owner notes) | acting course ki fees kitni hai? / sunday workshop kahan hota hai? | hi-Latn | Rs 1500, from 5 Jan / Sunday 4–6 pm, Nehru Park | split (setup notes) | 10 Dec #2, TE1-R #10 |
| 32 | Sahyog handbook PDF | mujhe 3 din bukhar tha, sick leave ke liye kya chahiye? | hi-Latn | doctor's note after 2 days | xl | 10 Dec |
| 33 | Sahyog handbook | car se 40 km gaya, kitna milega? | hi-Latn | Rs 9/km = Rs 360, claim by the 5th | xl | TE1 retest |
| 34 | any Hinglish bot | can someone call me back tomorrow afternoon, my name is Sneha | en | reply in **English**, English buttons | lang | 2nd pass S3 |
| 35 | any | (Hinglish turn, then) what documents do I need? | en | reply in English | lang | N5 |
| 36 | any | (Hinglish question) | hi-Latn | no Devanagari characters in the reply, no "sakta hoon" | lang | S2, #18 |
| 37 | any Try it reply citing a copilot passage | — | — | no "Sources:" / "Typed by hand" / "p. 1" text in the body | footer | N9, #19 |

Rows 1–26 are what I measured above for retrieval (the cosine and rank columns are in `embed_results.json`). Rows 27–37 need the stack or a reconstruction.

## Existing answer suites and eval sets for knowledge

- `evals/usecases/`: the use-case suite.
  - `sets/*.json`: B1–B5, O1–O6, RHA, and the TE1 suites T1–T6, with "In-data facts" and "Not in the data" columns.
  - `QUESTION-SETS.md`; runner `run.mjs`, `compare.mjs`, `tryit-vs-live.mjs`, `setup.py`.
  - `results/` (e.g. `2026-12-03-fx1-part2-quiet.md` = the brief's 78%, `te1-suites-3.md`). This is the §3d baseline source.
- `plans/assistant-book/spikes/retrieval/`: 55 documents and 58 questions (`documents.json`, `questions.json`), `baseline.py`, `book_rerun.py`, `threshold_sweep.py`, `threshold-sweep.md` (the origin of the 0.38 gate); also `plans/assistant-book/retrieval-baseline.md`. This is the best ready-made **retrieval-only** harness (scores, no LLM). Re-point it at the new cut.
- `ally-be/src/bot-draft/checkup/` (`checkup-cases.ts`): the per-bot auto-written checkup questions ("Test with 10 common questions"). The §3d "switch only when at least as good" gate needs this per bot.
- `ally-be/src/assistant-copilot/evals/ox1-copilot-cases.json` and `assistant-copilot/eval/cases/*.ts`: copilot behaviour, including `addKnowledge` cases. Not retrieval.
- ally-ai retrieval logging and judging: `app/core/retrieval_log/`, `app/core/rag_quality/` (judge plus prompt), and ally-be `kb_retrieval*` tables plus `RetrievalQualityTab`. This is the live signal for "right piece in the top 3".
- Unit tests to extend: `ally-be/src/knowledge-base/util/test/chunker.spec.ts`, `extractor/test/extractor.spec.ts` (fake pdfjs items with `hasEOL`), and `npm run verify:pdf-extractor` (`scripts/verify-pdf-extractor.ts`, the real pdfjs).
- Missing: no knowledge-suite fixture uses the MT PDFs. `~/Desktop/ally/mt-media-11dec/*.pdf` and `mt-media-10dec/sahyog-staff-handbook.pdf` are good fixtures (ReportLab, one page, 400–570 tokens: exactly the dead zone).

## Caveats

- My numbers are **cosine on the vector side only**, with pdfminer text standing in for pdfjs, and my Python port of the chunker. Weaviate hybrid can lift a keyword hit when a bot has several chunks (not for a lone chunk). The absolute values differ a little from the tester's (e.g. "refund policy" 0.21 here vs 0.14 in Weaviate); the ordering and the gaps are what matter.
- Kalakriti's pdfminer text came out at 532 tokens (2 chunks in my port), while pdfjs gave 1 for the tester. Its table order differs between the two readers, so the "A" row is slightly optimistic for Kalakriti.
- That pdfjs emits no blank lines between paragraphs is inferred: the observed "1 passage" for 412–462-token files only happens if it's true. `npm run verify:pdf-extractor` on `nirmal-clinic-first-visit.pdf` would confirm it in one run (needs `node_modules` in a worktree; I did no install).
- The 0.25 floor the tester quotes vs the code's 0.35/0.38 isn't reconciled (no DB access).
- The live `agent/system` prompt text may differ from the default `.txt`, which is the one I read.

## Finding → cause

| Finding | Cause(s) |
|---|---|
| 11 Dec S1-1 (PDF = one passage; refunds, discount, Mondays, "help is free", e-Shram declined) | **B1**, B6 for "free"/"Mondays" |
| 11 Dec S1-1 "No What we learned facts for a copilot-uploaded PDF" | outside B (onboarding-only `readForOnboarding`, `kb-ingest.service.ts:379`); the "one pipeline" part of B2 (I) |
| 11 Dec S1-2 "pottery… kitni hai aur kab hai" | Family H (list-first) + B1 |
| 11 Dec S2 Owner answers match only their own wording; "Answer it" `wordings: []`; elevator / parking declined | **B3** |
| 11 Dec S2 Devanagari pension, Marathi ADHD fee declined | **B4** + B1 |
| 11 Dec S2 Wrong script or language in replies | **B7** |
| 11 Dec S2 Gendered first person | **B7** (system.txt:24 examples) |
| 11 Dec S2 "Will you tell my parents?" flat answer | **B5** + B1 + B6 |
| 11 Dec S3 "Sources: — … p. 1" in Try it and drawer (#19) | **B8** |
| 11 Dec 2nd pass "Retrieval flips" | **B1** (one passage at the gate) + B4 (the agent-written query varies) |
| 11 Dec 2nd pass "Still declined live" (Kalakriti refunds; Sahara fee, next camp; Manas parents) | **B1**, B6 |
| 11 Dec 2nd pass "which pottery workshop?" | B5 (I) + Family H |
| 11 Dec 2nd pass English question answered in Hinglish; Devanagari confirm buttons | **B7** |
| te1 N5 (pasted facts one passage, not chaptered; Hinglish and last-sentence declines; language slip) | **B2**, B4, B7 |
| te1 N9 "reply makes an assumption" | **B5** (+B2) |
| te1 N9 "Sources: — Typed by hand" | **B8** |
| 10 Dec #2 (owner's info not used; 1 chunk; `passages=0`) | B1 (≤400-token PDFs since rescued by FX1 `byFact`); setup answers fixed by `linePerFact` |
| 10 Dec "Hinglish questions don't find English documents" | **B4** (fixed for multi-section text by the `in_english` search; still fails on one-passage sources) |
| 10 Dec "Citation text leaks" ("page 1. Sources: —") | **B8** (the model copying replayed footers; fixed by `historyBefore`; the footer itself remains in preview) |
| 10 Dec #6 "Answer it" only matches the exact wording | **B3** |
| 10 Dec #18 Script and wording slips (Devanagari switch, "raha/rahi") | **B7** |
| 10 Dec #19 Raw "Sources: …pdf, p. 1" in replies | **B8** |
| TE1-RESULTS #15 Marathi: no language-line behaviour; Devanagari switches mid-reply | **B7** (Marathi → `hi`), B4 |
