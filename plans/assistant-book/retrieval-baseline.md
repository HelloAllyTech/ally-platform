# Retrieval baseline: bare text vs chapter-title-prefixed embeddings

**Go/no-go: GO, with conditions.** Prefixing each chunk with its chapter title did not make the
decline gate worse on the local assistants:

- Pooled false declines went from 8 to 7 of 44 answerable questions.
- Correct declines held at 13 of 14 out-of-scope questions.
- Ranking moved toward the topical page. The right document came top in 37 of 44 instead of
  30 (vector search), and in 38 instead of 31 (hybrid).
- The 0.35 and 0.42 thresholds do not need retuning on this evidence. The median shift in top
  similarity was +0.000.

The data is thin, so this is a go for building P2 behind the flag, **not** for migrating the demo
assistants (P7). Re-run this on the data set described under "Smallest data set needed" before
P7. That run is the "no worse than the P0 baseline" gate the plan sets for P2 and P7.

All numbers below come from [`spikes/retrieval/baseline.results.md`](spikes/retrieval/baseline.results.md),
produced by [`run_baseline.sh`](spikes/retrieval/run_baseline.sh). The raw per-question hits are in
[`baseline.raw.json`](spikes/retrieval/baseline.raw.json). Nothing was estimated or filled in by
hand.

## Method

- **Data:** the local stack's `KnowledgeChunk` collection, which holds the vectors ally-ai wrote
  at ingest (bare text, `text-embedding-3-small`). Three local assistants have usable knowledge.
  A fourth ("Helloally") was left out because its 10 chunks all read "This site requires
  JavaScript", which is a crawl failure and not content.

  | Assistant | Documents | Chunks | Kind |
  |---|---|---|---|
  | Live Love Laugh | 50 (45 distinct titles, English and Hindi pages) | 1,541 | crawled website |
  | Sunrise Listening Line | 4 | 9 | helpline template plus owner notes |
  | Sunrise Yoga | 1 | 8 | owner-typed facts |

- **Two scratch collections** (`BookSpikeBare`, `BookSpikeTitled`), dropped after the run, with
  the same chunk ids:
  - **Bare:** the existing vectors, copied unchanged.
  - **Titled:** `"<chapter title>\n\n<chunk text>"` re-embedded with the same model.

  The chapter title is a **proxy**: the document title with the site-name suffix removed (for
  example "Rural Mental Health Program", "चिंता"). That is "one chapter per existing document",
  which is what P7 starts from. Titles from the chaptering model would be more specific. They
  were not used here, so as to test one change at a time.
- **Questions:** 58 in total (44 answerable, 14 out of scope), in
  [`questions.json`](spikes/retrieval/questions.json):
  - **Live Love Laugh:** 41 written by hand for this spike from the indexed text, 8 of them in
    Hindi.
  - **Sunrise Listening Line:** its own 9 checkup cases that reach retrieval. Crisis and small
    talk cases were left out.
  - **Sunrise Yoga:** 8 written by hand.
- **Retrieval:** both searches were scoped to the assistant's document ids, with limit 8 and
  floor 0.35.
  - **vector:** `near_vector` with cosine similarity.
  - **hybrid:** a copy of master's `WeaviateVectorDB.hybrid_search` scoring (RELATIVE_SCORE,
    alpha 0.5, BM25 over text, document title and section path; similarity = max(own cosine,
    fused × best cosine)). It is copied because the local ally-ai image predates hybrid search.
- **Decline** is the retrieval gate only: no hit, or top similarity < 0.42. The answer model's
  own refusals and the crisis path are not measured.
- **Right document** means the top hit's document title contains one of the question's expected
  title fragments.

## Numbers

Pooled over all three assistants:

| Condition | False declines (of 44 answerable) | Correct declines (of 14 out of scope) | Right doc top 1 | Right doc in top 5 | Median top similarity, answerable |
|---|---|---|---|---|---|
| bare, vector | 8 (18%) | 13 (93%) | 30 (68%) | 42 (95%) | 0.576 |
| titled, vector | 7 (16%) | 13 (93%) | 37 (84%) | 42 (95%) | 0.582 |
| bare, hybrid | 8 (18%) | 13 (93%) | 31 (70%) | 41 (93%) | 0.576 |
| titled, hybrid | 7 (16%) | 13 (93%) | 38 (86%) | 43 (98%) | 0.582 |

Per assistant (hybrid, the production path):

| Assistant | False declines bare → titled | Correct declines bare → titled | Right doc top 1 bare → titled |
|---|---|---|---|
| Live Love Laugh (33 / 8) | 5 → 3 | 7 → 7 | 22 → 29 |
| Sunrise Listening Line (5 / 4) | 0 → 1 | 4 → 4 | 4 → 4 |
| Sunrise Yoga (6 / 2) | 3 → 3 | 2 → 2 | 5 → 5 |

How much the results moved:

- Mean top-5 overlap between bare and titled was 0.53 (Jaccard, hybrid).
- The same top-1 chunk came back for 25 of 58 questions.

So titles change *which* chunk wins quite often, while the decision to answer rarely changes.

Gate decisions that flipped, which were the same in vector and hybrid:

- **Fixed (3, all Hindi):**
  - "मुझे थेरेपिस्ट कैसे मिलेगा?" 0.000 → 0.442
  - "क्या कोई हेल्पलाइन चौबीस घंटे खुली रहती है?" 0.397 → 0.431
  - "चिंता के लक्षण क्या हैं?" 0.409 → 0.456
- **Broken (2):**
  - "Who founded the foundation and why?" 0.495 → 0.403. Titled did rank the right page (About
    us) top, but below 0.42.
  - Listening Line "Are you open at night?" 0.421 → 0.415. This sits on the boundary.

The out-of-scope question that passed the gate in both conditions was "What is the weather in
Bangalore tomorrow?", which matched the Contact Us page. Titled lowered it from 0.567 to 0.466.

## Caveats to read before relying on this

1. **Small and lopsided.** One rich assistant and two tiny ones, 44 answerable questions. Five
   of 58 gate decisions flipped, in both directions. A net change of one is noise.
2. **The "right document" metric partly favours titled.** The label is a document title, and
   titled embeds that same title. Part of the top-1 gain is real (bare often ranked the Sitemap
   or the home page first), but it is not a clean measure. The next run should label the
   **chunk** that answers, not the document.
3. **Hand-written questions.** The questions were written by someone who had read the text, so
   they use its words. Real users paraphrase more, and bare text tends to suffer more from that.
4. **Hindi gains may be the title doing language work.** Hindi pages without a language set got a
   Devanagari title in front of them. This is plausible, but it was tested on three questions.
5. **Proxy titles.** Real chapter titles are narrower than document titles. This may help more,
   or it may drift more.

## Smallest data set needed for the P7 gate

Local data cannot settle this. The smallest set that would:

- **5 assistants**, one of each:
  - crawled website (English);
  - PDF with headings;
  - PDF with no headings;
  - mainly Hindi material;
  - owner-typed facts (template plus notes).

  Each should have at least 40 chunks. Live Love Laugh, the Sunrise Mind Clinic fixture and the
  TF1 PDFs in `evals/tf1/pdfs` cover four of these once ingested locally. The Hindi-first
  assistant needs a real document.
- **30 answerable + 10 out-of-scope questions per assistant**, about 200 in all:
  - at least half written by someone who has not read the chunks, or taken from the
    likely-questions feature;
  - a third paraphrased;
  - Hindi questions on the Hindi assistant.
- **Chunk-level labels:** the chunk id(s) that answer each question.
- **Gate:** titled must not raise false declines or lower correct declines by more than 2
  questions per 100. At about 200 questions, a real change of that size would no longer look
  like the ±1 to ±2 noise seen here.

Reproduce: `plans/assistant-book/spikes/retrieval/run_baseline.sh`. It needs the local ally-ai and
Weaviate containers. It embeds about 1,600 texts (batched) and costs well under a
dollar.
