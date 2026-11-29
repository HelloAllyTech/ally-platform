# Retrieval re-run on real knowledge-book chunks (integration, 29 Nov 2026)

Produced by `book_rerun.py` then `book_rerun_score.py`, on the `book-integration` branch, local
stack only. Same 55 documents and 58 questions as the P0 baseline.

- **bare**: the pre-book vectors, read only from the shared local Weaviate.
- **titled**: P0's proxy (document title minus site suffix), re-embedded into a scratch collection.
- **book**: the same documents re-read by the integration ally-be with `knowledge_book` on, so
  chunks carry the chaptering model's titles (73 titles), embedded by the integration ally-ai, read
  `state == "live"` only from a scratch Weaviate copy. Held documents were approved and the
  creator's copy-DB account funded so all 55 re-read.

**Not a clean title-only comparison.** The re-read also re-chunked from stored text and marked
boilerplate: 1,200 chunks, 182 of them boilerplate (not indexed), so 1,018 live against 1,558
bare. The model left 676 of 1,366 passages unplaced, and code filed them.

Chunks: {'bare': 1558, 'titled': 1558, 'book_live': 1018, 'book_not_live': 0}

Pooled: 44 answerable, 14 out of scope

| Condition | False declines | Correct declines | Right doc top 1 | Right doc top 5 | Median top sim (answerable) |
|---|---|---|---|---|---|
| bare_hybrid | 8 of 44 | 13 of 14 | 31 | 41 | 0.575 |
| titled_hybrid | 7 of 44 | 13 of 14 | 38 | 43 | 0.582 |
| book_hybrid | 6 of 44 | 13 of 14 | 33 | 38 | 0.572 |
| bare_vector | 8 of 44 | 13 of 14 | 30 | 42 | 0.566 |
| titled_vector | 7 of 44 | 13 of 14 | 37 | 42 | 0.582 |
| book_vector | 6 of 44 | 13 of 14 | 32 | 38 | 0.572 |

Per assistant (hybrid): false declines bare / titled / book; right doc top 1 bare / titled / book

- Live Love Laugh (crawled website, English + Hindi, 45 documents) (33 answerable): false declines 5 / 3 / 2; top 1 22 / 29 / 25
- Sunrise Listening Line (helpline template, 4 documents, 9 chunks) (5 answerable): false declines 0 / 1 / 1; top 1 4 / 4 / 4
- Sunrise Yoga (owner facts, 1 document, 8 chunks) (6 answerable): false declines 3 / 3 / 3; top 1 5 / 5 / 4

Gate decisions that flip from bare to book (hybrid):

- fixed: "What is your office address?" 0.388 -> 0.430
- fixed: "क्या कोई हेल्पलाइन चौबीस घंटे खुली रहती है?" 0.397 -> 0.424
- fixed: "आपकी गोपनीयता नीति में संवेदनशील जानकारी का क्या मतलब है?" 0.411 -> 0.544
- broken: "Are you open at night?" 0.421 -> 0.381
