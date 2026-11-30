# Weaviate spike: adding `state` to a populated collection

**Answer.** A property added to a collection that already holds objects reads back as `null` on
every old object. `state == "live"` matches **none** of them until they are backfilled. After a
cursor backfill, the filter matches all of them, inside `near_vector` and inside `hybrid`, and
the vectors are left exactly as they were. Two more filters break in ways that matter:
`not_equal` matches null objects, and `is_none` cannot be used on this collection at all.

Where this ran: local Weaviate **1.28.3**, the same image the production compose template pins
(`infra/ansible/templates/ally_ai_docker_compose.yml.j2`). Python client 4.16.9, the version in the
ally-ai container. It used scratch collections only (`BookSpikeState`, `BookSpikeState2`), created
with migration 004's config (no vectorizer, HNSW cosine, default inverted index, so
`indexNullState` is off) and dropped afterwards. `KnowledgeChunk` was never written to.

- Scripts: [`spikes/weaviate/state_property_spike.py`](spikes/weaviate/state_property_spike.py),
  [`spikes/weaviate/state_property_followup.py`](spikes/weaviate/state_property_followup.py)
- Raw output: [`state_property_spike.out.txt`](spikes/weaviate/state_property_spike.out.txt),
  [`state_property_followup.out.txt`](spikes/weaviate/state_property_followup.out.txt)

## What was proven

| # | Check | Result |
|---|---|---|
| 1 | `add_property` (state, chapter_id, chapter_title, chunk_version) on a collection holding 60 objects | Works, with no downtime and no re-index |
| 2 | Adding the same property again | Raises `WeaviateInvalidInputError`. Guard by existing names, as migration 006 does |
| 3 | Old object read back | `state=None`, `chunk_version=None`, `chapter_id=None` |
| 4 | `state == "live"` before backfill | **0 of 60** old objects match |
| 5 | `state != "retired"` before backfill | **60 of 60** match: `not_equal` treats null as "not equal" |
| 6 | `not_equal` on a mixed set (60 null, 5 live, 5 staged, 5 retired) | `near_vector` returned 70, which is correct. `aggregate` counted **74** for both `!= retired` and `!= live`. The count path and the search path disagree in 1.28.3 |
| 7 | `is_none(True)` filter | Fails: `fetch doc ids for prop/value pair: Null` (no null index) |
| 8 | Turn on `indexNullState` later (REST `PUT /v1/schema/{class}`) | **422**: "IndexNullState cannot be changed when updating a schema" |
| 9 | Cursor backfill (`iterator`, `data.update` only where `state` is null) | 60 updated, about 0.5 ms each locally. A second pass found 0 left |
| 10 | Does `data.update` keep the vector and other properties? | Yes. The vector is identical and text and document_id are unchanged (it is a PATCH merge) |
| 11 | `state == "live"` after backfill | 65 = 60 old + 5 new live. Staged and retired are excluded |
| 12 | `near_vector` + state filter | 65 hits, all `live` |
| 13 | `hybrid` + `document_id == <uuid>` AND `state == "live"` | 40 of 40 expected. Also correct with `near_vector` |
| 14 | Flip staged to live in place (`data.update`) | Counts move as expected. This is the P9 cutover shape |
| 15 | Word vs field tokenisation | With word tokenisation, `equal("live")` also matched `"not live"`. Enum-like and id-like properties must use `Tokenization.FIELD` |

A side finding from 13: the first run used fake ids such as `"doc-a"`. Word tokenisation split
these, dropped `"a"` as a stopword, and `document_id == "doc-a"` matched every document. Real
UUIDs are not affected, but it is one more reason to make the new id-like properties `FIELD`.

## Exact steps for ally-ai migration 011

File: `ally-ai/app/migrations/011-add-knowledge-chunk-book-fields.py`. It follows the 006 pattern
line for line where it can.

1. **Extend `KnowledgeChunkProperties`** in `app/core/vector_db/constants.py`, so that a fresh
   environment gets the fields from migration 004:
   - `STATE`: `TEXT`, `tokenization=FIELD`, `index_filterable=True`, `index_searchable=False`.
     Values are `live`, `staged` and `retired`.
   - `CHAPTER_ID`: `TEXT`, `tokenization=FIELD`, `index_searchable=False`.
   - `CHAPTER_TITLE`: `TEXT`, word tokenisation (searchable, because P2 adds it to the BM25
     `query_properties`).
   - `CHUNK_VERSION`: `INT`.

   Add all four to `get_all_properties()`.
2. **`up(client)`**: for each collection built from that list that exists (`KnowledgeChunk`,
   and also `CharacterChunk`, `GuideLibraryChunk` and `DebriefKnowledgeChunk` if they are
   present, for the reason 006 gives: the filter lives in corpus-agnostic code):
   1. Read existing property names (`config.get()`).
   2. `add_property` for each of the four that is missing. Skip ones already present, because a
      second add raises.
   3. Backfill with a **cursor scan**: `collection.iterator(return_properties=["state"], cache_size=200)`.
      For each object whose `state` is `None`, call
      `data.update(uuid=..., properties={"state": "live"})`. Pass no vector, so it is kept
      (check 10).
      - Do **not** filter on null (check 7). Do **not** try to enable `indexNullState` (check 8).
      - Leave `chapter_id`, `chapter_title` and `chunk_version` null. Nothing filters on them,
        and P7 writes them when it re-embeds.
   4. Log `backfilled N of M` per collection. A re-run resumes, because it only writes nulls.
3. **`down(client)`**: no-op with a log line. Weaviate cannot drop a property (006 explains
   why).
4. **Write path, in the same release:** `bulk_upsert` writes `state` on every object.
   **Default `"live"` when the caller omits it.** ally-ai ships before ally-be, so for a while
   today's ally-be calls the new ally-ai without a `state`. A closed default (`staged`) would
   hide every document indexed in that window. The P9 staged write passes `"staged"`
   explicitly.
5. **Read path, in the same release:** every `search` adds `Filter.by_property("state").equal("live")`,
   ANDed with the existing filters (`document_ids`, `language`, audience `any_of`). Never use
   `not_equal("retired")` (checks 5 and 6). Never use `contains_any` over states with null.
6. **Ordering in production:** the container start command runs `scripts/migrate.py all`
   before `app.main` starts. The filter therefore goes live only after the backfill has
   finished, and no old process writes state-less objects afterwards. If ally-ai ever runs more
   than one replica, or migrations move out of the start command, the filter must ship one
   release after 011.
7. **Tests**, in `tests/migrations/test_011_...`, copying 006's tests:
   - property added once, skipped on re-run;
   - only null objects updated;
   - `search` sends the state filter;
   - `bulk_upsert` defaults to `live`.

   Add a leak test: a `staged` object is never returned.
8. **Ops check before ally-be P2 ships:** count objects whose `state` is not `live`, `staged`
   or `retired` with one cursor scan. It must be 0. Locally there are 3,115 `KnowledgeChunk`
   objects. At about 0.5 ms an update, a corpus of that size backfills in seconds. The
   production object count was not checked, because this spike was not allowed to read
   production.

## Not proven here

- Backfill time on the production corpus. Production size was not read.
- Behaviour under concurrent writes during the backfill. The local run was single-writer. Step 6
  avoids the case rather than testing it.
- The `aggregate` vs search mismatch on `not_equal` (check 6) was seen and reproduced in two
  runs, but its cause in Weaviate was not investigated. The rule "never use `not_equal`" avoids
  it.
