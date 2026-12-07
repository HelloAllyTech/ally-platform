"""Concurrent repro: bulk_upsert can read default state before set_document_state
updates the class-level override, so a newly indexed chunk stays live after a retire.

Schedule: start set_document_state and block at its DB update await; while blocked,
run bulk_upsert for a new chunk WITHOUT an explicit state. The upsert defaults its
`state` to "live" because the override hasn't been written yet. Correct behaviour is to
inherit the retired state for subsequent upserts of that document.
"""

import asyncio
from unittest.mock import AsyncMock

import pytest

from app.core.knowledge_base.knowledge_chunk_service import KnowledgeChunkService

CHUNK_A = "11111111-1111-1111-1111-111111111111"
DOC_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"


def make_item(chunk_id: str, text: str, **overrides):
    item = {
        "chunk_id": chunk_id,
        "document_id": DOC_ID,
        "document_title": "Managing Suicidal Ideation",
        "chunk_index": 0,
        "text": text,
        "char_start": 0,
        "char_end": len(text),
        "page_from": 44,
        "page_to": 44,
        "section_path": "Chapter 3 > Risk assessment",
        "source_url": "",
        "language": "en",
        "tags": ["clinical"],
        "token_count": 12,
    }
    item.update(overrides)
    return item


@pytest.fixture(autouse=True)
def vector_only(monkeypatch):
    """The vector path; keyword search and neighbours (Q4) have their own tests."""
    from app.core.config import settings

    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "HYBRID_SEARCH", False)
    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "NEIGHBOUR_CHUNKS", False)


@pytest.mark.asyncio
async def test_bulk_upsert_reads_live_before_state_override_written():
    vector_db = AsyncMock()
    embedding_service = AsyncMock()
    service = KnowledgeChunkService(vector_db, embedding_service)

    # Block set_document_state at the DB update so the override isn't written yet
    update_started = asyncio.Event()
    allow_update = asyncio.Event()

    async def fake_update_by_filter(*args, **kwargs):
        update_started.set()
        await allow_update.wait()
        return 1

    vector_db.update_properties_by_filter.side_effect = fake_update_by_filter

    # Embedding succeeds and the upsert writes
    embedding_service.embed_many.return_value = [[0.1]]
    vector_db.create_documents_bulk.return_value = {
        "succeeded": [CHUNK_A],
        "failed": [],
    }

    # Start retiring the document, pause before the override is updated
    retire_task = asyncio.create_task(
        service.set_document_state(DOC_ID, state="retired")
    )
    await update_started.wait()

    # While retire is blocked, upsert a new chunk without an explicit state
    await service.bulk_upsert([make_item(CHUNK_A, "Ask directly about intent.")])

    # Now let the retire finish
    allow_update.set()
    await retire_task

    # The new chunk should inherit the retired state, but the race leaves it "live"
    props = vector_db.create_documents_bulk.call_args.args[1][0]["properties"]
    assert props["state"] == "retired"  # fails on current code: it is "live"
