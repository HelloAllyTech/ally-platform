"""MESH3: reading a bot's knowledge with text-embedding-3-large."""

import asyncio
import importlib
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

from app.core import dependencies
from app.core.knowledge_agent.agent import KnowledgeAgentService
from app.core.knowledge_base.corpus import KbCorpus
from app.core.knowledge_base.embedding_models import using_embedding_model
from app.core.vector_db.constants import (
    KnowledgeChunkProperties,
    VectorDBCollectionNames,
)

migration_012 = importlib.import_module(
    "app.migrations.012-create-knowledge-chunk-large-collection"
)

LARGE = "text-embedding-3-large"
LIMITS = {"top_k": 4, "min_similarity": 0.3}


def _client(names):
    client = MagicMock()
    client.collections.list_all = AsyncMock(
        return_value=[SimpleNamespace(name=n) for n in names]
    )
    client.collections.create = AsyncMock()
    client.collections.delete = AsyncMock()
    return client


def test_migration_creates_the_large_collection_with_every_property():
    client = _client([VectorDBCollectionNames.KNOWLEDGE_CHUNKS])
    asyncio.run(migration_012.up(client))
    kwargs = client.collections.create.await_args.kwargs
    assert kwargs["name"] == "KnowledgeChunkLarge"
    assert [p.name for p in kwargs["properties"]] == [
        p.name for p in KnowledgeChunkProperties.get_all_properties()
    ]


def test_migration_is_rerunnable_and_down_drops_it():
    client = _client(["KnowledgeChunkLarge"])
    asyncio.run(migration_012.up(client))
    client.collections.create.assert_not_awaited()
    asyncio.run(migration_012.down(client))
    client.collections.delete.assert_awaited_once_with("KnowledgeChunkLarge")


def _agent():
    small = MagicMock()
    small.search = AsyncMock(return_value=[])
    large = MagicMock()
    large.search = AsyncMock(return_value=[])
    asked = []

    def factory(model):
        asked.append(model)
        return large

    return KnowledgeAgentService(small, chunk_service_for=factory), small, large, asked


def test_a_run_reads_three_small_by_default():
    agent, small, large, asked = _agent()
    asyncio.run(agent.retrieve("q", MagicMock(), limits=LIMITS))
    small.search.assert_awaited_once()
    large.search.assert_not_awaited()
    assert asked == []


def test_a_run_reads_the_bots_model():
    agent, small, large, asked = _agent()

    async def run():
        with using_embedding_model(LARGE):
            await agent.retrieve("q", MagicMock(), limits=LIMITS)

    asyncio.run(run())
    large.search.assert_awaited_once()
    small.search.assert_not_awaited()
    assert asked == [LARGE]


def test_no_mirror_for_a_call_aimed_at_one_model_or_another_corpus(monkeypatch):
    monkeypatch.setattr(dependencies, "_MIRRORS_READY", set())
    assert (
        asyncio.run(
            dependencies.get_knowledge_chunk_mirrors(
                corpus=KbCorpus.WHATSAPP_QA, embedding_model=LARGE
            )
        )
        == []
    )


def test_mirror_only_once_the_collection_exists(monkeypatch):
    monkeypatch.setattr(dependencies, "_MIRRORS_READY", set())
    db = MagicMock()
    db.collection_exists = AsyncMock(return_value=False)
    monkeypatch.setattr(dependencies, "_get_vector_db_cached", lambda: db)
    mirror = MagicMock()
    monkeypatch.setattr(
        dependencies, "_get_knowledge_chunk_service_for_model", lambda m: mirror
    )
    get = dependencies.get_knowledge_chunk_mirrors
    assert asyncio.run(get(corpus=KbCorpus.WHATSAPP_QA, embedding_model=None)) == []
    db.collection_exists = AsyncMock(return_value=True)
    assert asyncio.run(get(corpus=KbCorpus.WHATSAPP_QA, embedding_model=None)) == [
        mirror
    ]


def test_an_unanswerable_check_skips_the_mirror(monkeypatch):
    monkeypatch.setattr(dependencies, "_MIRRORS_READY", set())
    db = MagicMock()
    db.collection_exists = AsyncMock(side_effect=RuntimeError("down"))
    monkeypatch.setattr(dependencies, "_get_vector_db_cached", lambda: db)
    assert (
        asyncio.run(
            dependencies.get_knowledge_chunk_mirrors(
                corpus=KbCorpus.WHATSAPP_QA, embedding_model=None
            )
        )
        == []
    )
