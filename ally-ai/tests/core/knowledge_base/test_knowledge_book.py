"""Assistant book (plan phase P2) on the KnowledgeChunk index.

Behaviours whose failure would be silent: a staged or retired chunk answering
(the leak test), a title changing the stored hash so ally-be thinks every vector is
stale, an older ally-be's chunks indexed with no state and so never retrieved, and a
state filter written as `not_equal`, which matches objects with no state.
"""

from unittest.mock import AsyncMock

import pytest

from app.core.knowledge_base.knowledge_chunk_service import (
    ChunkAudience,
    KnowledgeChunkService,
    embedding_text,
)

DOC = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
CHUNK = "11111111-1111-1111-1111-111111111111"


def item(**overrides):
    base = {
        "chunk_id": CHUNK,
        "document_id": DOC,
        "document_title": "Clinic handbook",
        "chunk_index": 0,
        "text": "Open nine to five on weekdays.",
    }
    base.update(overrides)
    return base


@pytest.fixture(autouse=True)
def vector_only(monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "HYBRID_SEARCH", False)
    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "NEIGHBOUR_CHUNKS", False)


@pytest.fixture
def vector_db():
    db = AsyncMock()
    db.create_documents_bulk.return_value = {"succeeded": [CHUNK], "failed": []}
    return db


@pytest.fixture
def embedder():
    e = AsyncMock()
    e.embed_many.return_value = [[0.1, 0.2]]
    e.embed.return_value = [0.1, 0.2]
    return e


@pytest.fixture
def service(vector_db, embedder):
    return KnowledgeChunkService(vector_db, embedder)


def test_embedding_text_prefixes_the_chapter_title():
    assert embedding_text("Body", "Opening hours") == "Opening hours\n\nBody"


def test_embedding_text_without_a_chapter_is_the_bare_text():
    assert embedding_text("Body", "") == "Body"
    assert embedding_text("Body", None) == "Body"
    assert embedding_text("Body", "   ") == "Body"


@pytest.mark.asyncio
async def test_bulk_upsert_embeds_title_but_hashes_raw_text(
    service, embedder, vector_db
):
    result = await service.bulk_upsert(
        [item(chapter_title="Opening hours", chapter_id="ch-1", chunk_version=3)]
    )
    embedder.embed_many.assert_awaited_once_with(
        ["Opening hours\n\nOpen nine to five on weekdays."]
    )
    props = vector_db.create_documents_bulk.call_args.args[1][0]["properties"]
    assert props["text"] == "Open nine to five on weekdays."
    assert props["text_hash"] == service.hash_text("Open nine to five on weekdays.")
    assert result["succeeded"][0]["text_hash"] == props["text_hash"]
    assert props["chapter_title"] == "Opening hours"
    assert props["chapter_id"] == "ch-1"
    assert props["chunk_version"] == 3


@pytest.mark.asyncio
async def test_bulk_upsert_defaults_state_to_live(service, vector_db):
    """An older ally-be sends no state; a closed default would hide its documents."""
    await service.bulk_upsert([item()])
    props = vector_db.create_documents_bulk.call_args.args[1][0]["properties"]
    assert props["state"] == "live"
    assert props["chapter_title"] == ""


@pytest.mark.asyncio
async def test_bulk_upsert_keeps_an_explicit_staged_state(service, vector_db):
    await service.bulk_upsert([item(state="staged")])
    props = vector_db.create_documents_bulk.call_args.args[1][0]["properties"]
    assert props["state"] == "staged"


@pytest.mark.asyncio
async def test_every_search_filters_state_live_with_equality(service, vector_db):
    vector_db.near_vector_search.return_value = []
    await service.search("q", ChunkAudience.unrestricted(), document_ids=[DOC])
    filters = vector_db.near_vector_search.call_args.kwargs["filters"]
    assert filters["state"] == "live"


@pytest.mark.asyncio
async def test_hybrid_search_also_filters_state_live(service, vector_db, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings.KNOWLEDGE_AGENT, "HYBRID_SEARCH", True)
    vector_db.hybrid_search.return_value = []
    await service.search("q", ChunkAudience.for_tenant("t1"))
    assert vector_db.hybrid_search.call_args.kwargs["filters"]["state"] == "live"


@pytest.mark.asyncio
async def test_returned_passage_carries_the_chapter(service, vector_db):
    vector_db.near_vector_search.return_value = [
        {
            "id": CHUNK,
            "similarity": 0.7,
            "document_id": DOC,
            "text": "x",
            "chapter_id": "ch-1",
            "chapter_title": "Opening hours",
        }
    ]
    [passage] = await service.search(
        "q", ChunkAudience.unrestricted(), document_ids=[DOC]
    )
    assert passage["chapter_title"] == "Opening hours"
    assert passage["chapter_id"] == "ch-1"


@pytest.mark.asyncio
async def test_set_document_state_by_version(service, vector_db):
    vector_db.update_properties_by_filter.return_value = 4
    assert await service.set_document_state(DOC, "retired", 2) == 4
    _, filters, props = vector_db.update_properties_by_filter.call_args.args
    assert filters == {"document_id": DOC, "chunk_version": 2}
    assert props == {"state": "retired"}


@pytest.mark.asyncio
async def test_set_document_state_except_a_version(service, vector_db):
    vector_db.update_properties_by_filter.return_value = 7
    assert await service.set_document_state(DOC, "retired", except_chunk_version=3) == 7
    call = vector_db.update_properties_by_filter.call_args
    _, filters, props = call.args
    assert filters == {"document_id": DOC}
    assert props == {"state": "retired"}
    assert call.kwargs["exclude"] == {"chunk_version": 3}


@pytest.mark.asyncio
async def test_set_document_state_refuses_both_version_filters(service):
    with pytest.raises(ValueError):
        await service.set_document_state(DOC, "live", 2, except_chunk_version=3)


@pytest.mark.asyncio
async def test_set_document_state_rejects_an_unknown_state(service):
    with pytest.raises(ValueError):
        await service.set_document_state(DOC, "not live")


@pytest.mark.asyncio
async def test_staged_search_filters_state_staged_in_scope(service, vector_db):
    """P9: the before-and-after check reads the staged set, scoped to documents."""
    vector_db.near_vector_search.return_value = []
    await service.search(
        "q", ChunkAudience.unrestricted(), document_ids=[DOC], state="staged"
    )
    filters = vector_db.near_vector_search.call_args.kwargs["filters"]
    assert filters["state"] == "staged"
    assert filters["document_id"] == [DOC]


@pytest.mark.asyncio
async def test_search_never_reads_retired_or_unscoped_staged(service, vector_db):
    with pytest.raises(ValueError):
        await service.search(
            "q", ChunkAudience.unrestricted(), document_ids=[DOC], state="retired"
        )
    with pytest.raises(ValueError):
        await service.search("q", ChunkAudience.unrestricted(), state="staged")
    vector_db.near_vector_search.assert_not_called()


@pytest.mark.asyncio
async def test_delete_retired_matches_only_retired_state(service, vector_db):
    """P9 purge: an equality on retired, so live and staged chunks never match."""
    vector_db.delete_by_filter.return_value = 4
    assert await service.delete_retired_document_chunks(DOC) == 4
    vector_db.delete_by_filter.assert_awaited_once_with(
        "KnowledgeChunk", {"document_id": DOC, "state": "retired"}
    )


@pytest.mark.asyncio
async def test_delete_chunk_deletes_by_id(service, vector_db):
    vector_db.get_document_by_id.return_value = {"id": CHUNK, "document_id": DOC}
    assert await service.delete_chunk(CHUNK) is True
    vector_db.delete_document.assert_awaited_once_with("KnowledgeChunk", CHUNK)


@pytest.mark.asyncio
async def test_delete_chunk_that_is_not_indexed_is_false(service, vector_db):
    vector_db.get_document_by_id.side_effect = Exception("404")
    assert await service.delete_chunk(CHUNK) is False
    vector_db.delete_document.assert_not_called()


# ---- leak test against the real filter builder ----


def test_state_filter_is_an_equality_never_not_equal():
    """The P0 spike: `not_equal` matches objects with no state, and FIELD
    tokenisation stops `equal("live")` matching "not live"."""
    from app.core.vector_db.constants import KnowledgeChunkProperties
    from app.core.vector_db.weaviate import _build_property_filter

    f = _build_property_filter({"state": "live", "document_id": [DOC]})

    def leaves(node):
        children = getattr(node, "filters", None)
        if isinstance(children, list):
            for child in children:
                yield from leaves(child)
        else:
            yield node

    state = [leaf for leaf in leaves(f) if getattr(leaf, "target", None) == "state"]
    assert len(state) == 1
    assert state[0].operator.name == "EQUAL"
    assert state[0].value == "live"
    import weaviate.classes.config as wvc

    assert KnowledgeChunkProperties.STATE.tokenization == wvc.Tokenization.FIELD
    assert KnowledgeChunkProperties.CHAPTER_ID.tokenization == wvc.Tokenization.FIELD


def test_new_collections_get_the_book_properties():
    from app.core.vector_db.constants import KnowledgeChunkProperties

    names = {p.name for p in KnowledgeChunkProperties.get_all_properties()}
    assert {"state", "chapter_id", "chapter_title", "chunk_version"} <= names
