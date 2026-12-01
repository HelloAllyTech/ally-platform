"""Repro: class-level document state override leaks across collections.

The override cache is a class attribute keyed ONLY by document_id. Setting state on
one collection infects another collection's upserts for the same document id.

Proof: retire a document in the default corpus, then upsert a chunk with the same
id into the debrief corpus WITHOUT an explicit state. The new chunk wrongly inherits
"retired" instead of defaulting to "live" for that other collection.
"""

from unittest.mock import AsyncMock

import pytest

from app.core.knowledge_base.knowledge_chunk_service import KnowledgeChunkService
from app.core.vector_db.constants import VectorDBCollectionNames

DOC_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
CHUNK_ID = "11111111-1111-1111-1111-111111111111"


def make_item(chunk_id: str, document_id: str, text: str):
    return {
        "chunk_id": chunk_id,
        "document_id": document_id,
        "document_title": "Doc",
        "chunk_index": 0,
        "text": text,
        "char_start": 0,
        "char_end": len(text),
        "page_from": 0,
        "page_to": 0,
        "section_path": "",
        "source_url": "",
        "language": "en",
        "tags": [],
        "token_count": 5,
    }


@pytest.fixture(autouse=True)
def vector_only(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "HYBRID_SEARCH", False)
    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "NEIGHBOUR_CHUNKS", False)


@pytest.mark.asyncio
async def test_state_override_leaks_between_collections_on_upsert_default():
    # Two services bound to DIFFERENT collections in the same process
    vdb_a = AsyncMock()
    vdb_b = AsyncMock()
    embedder = AsyncMock()

    svc_a = KnowledgeChunkService(
        vdb_a, embedder, collection_name=VectorDBCollectionNames.KNOWLEDGE_CHUNKS
    )
    svc_b = KnowledgeChunkService(
        vdb_b,
        embedder,
        collection_name=VectorDBCollectionNames.DEBRIEF_KNOWLEDGE_CHUNKS,
    )

    # Step 1: retire the document in collection A (sets the class-level override)
    vdb_a.update_properties_by_filter.return_value = 3
    await svc_a.set_document_state(DOC_ID, state="retired")

    # Step 2: upsert into collection B without an explicit state
    embedder.embed_many.return_value = [[0.1]]
    vdb_b.create_documents_bulk.return_value = {"succeeded": [CHUNK_ID], "failed": []}
    await svc_b.bulk_upsert([make_item(CHUNK_ID, DOC_ID, "Body text")])

    # Expected: the other collection's upsert defaults to LIVE,
    # not inheriting A's override
    props = vdb_b.create_documents_bulk.call_args.args[1][0]["properties"]
    assert props["state"] == "live"  # fails on current code: it is "retired"
