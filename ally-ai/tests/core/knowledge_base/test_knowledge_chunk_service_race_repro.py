"""Repro for race: bulk_upsert defaults state=LIVE; set_document_state updates-by-
filter without locking — newly indexed chunks can remain live after a retire.

Minimal: retire a document, then upsert a new chunk for it WITHOUT an explicit state.
The upserted object's properties default `state` to "live" (KnowledgeChunkService
lines 274–281), so the new chunk stays live instead of inheriting the retired state,
which is the leak the concurrent path surfaces.
"""

from unittest.mock import AsyncMock

import pytest

from app.core.knowledge_base.knowledge_chunk_service import KnowledgeChunkService


DOC_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
CHUNK_A = "11111111-1111-1111-1111-111111111111"


def make_item(chunk_id: str, text: str, **overrides):
    item = {
        "chunk_id": chunk_id,
        "document_id": DOC_ID,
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
    item.update(overrides)
    return item


@pytest.fixture(autouse=True)
def vector_only(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "HYBRID_SEARCH", False)
    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "NEIGHBOUR_CHUNKS", False)


@pytest.mark.asyncio
async def test_bulk_upsert_after_retire_writes_new_chunk_live_not_retired():
    # Given a service with mocked dependencies
    vector_db = AsyncMock()
    embedding_service = AsyncMock()
    service = KnowledgeChunkService(vector_db, embedding_service)

    # set_document_state reports an in-place update of existing chunks
    vector_db.update_properties_by_filter.return_value = 1

    # Embedding succeeds and the upsert writes the new chunk
    embedding_service.embed_many.return_value = [[0.1]]
    vector_db.create_documents_bulk.return_value = {
        "succeeded": [CHUNK_A],
        "failed": [],
    }

    # Retire the document's chunks, then index a new one without an explicit state
    await service.set_document_state(DOC_ID, state="retired")
    await service.bulk_upsert([make_item(CHUNK_A, "Ask directly about intent.")])

    # The newly upserted chunk should not come back live after a retire, but it does:
    props = vector_db.create_documents_bulk.call_args[0][1][0]["properties"]
    assert props["state"] == "retired"  # fails on current code: it is "live"
