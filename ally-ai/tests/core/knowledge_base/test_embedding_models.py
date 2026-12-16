"""MESH3: the embedding model a run reads knowledge with."""

import asyncio

from app.core.knowledge_base.embedding_models import (
    DEFAULT_EMBEDDING_MODEL,
    EMBEDDING_MODEL_COLLECTIONS,
    LARGE_EMBEDDING_MODEL,
    current_embedding_model,
    normalise,
    set_embedding_model,
    using_embedding_model,
)
from app.core.vector_db.constants import VectorDBCollectionNames


def test_each_model_has_its_own_collection():
    assert EMBEDDING_MODEL_COLLECTIONS == {
        "text-embedding-3-small": VectorDBCollectionNames.KNOWLEDGE_CHUNKS,
        "text-embedding-3-large": VectorDBCollectionNames.KNOWLEDGE_CHUNKS_LARGE,
    }
    assert len(set(EMBEDDING_MODEL_COLLECTIONS.values())) == 2


def test_unknown_or_missing_reads_as_the_default():
    assert normalise(None) == DEFAULT_EMBEDDING_MODEL
    assert normalise("text-embedding-ada-002") == DEFAULT_EMBEDDING_MODEL
    assert normalise(LARGE_EMBEDDING_MODEL) == LARGE_EMBEDDING_MODEL


def test_default_outside_a_run():
    assert current_embedding_model() == DEFAULT_EMBEDDING_MODEL


def test_block_sets_and_restores():
    with using_embedding_model(LARGE_EMBEDDING_MODEL) as model:
        assert model == LARGE_EMBEDDING_MODEL
        assert current_embedding_model() == LARGE_EMBEDDING_MODEL
    assert current_embedding_model() == DEFAULT_EMBEDDING_MODEL


def test_a_run_does_not_leak_into_another():
    async def run(model):
        set_embedding_model(model)
        await asyncio.sleep(0)
        return current_embedding_model()

    async def both():
        return await asyncio.gather(
            asyncio.create_task(run(LARGE_EMBEDDING_MODEL)),
            asyncio.create_task(run(None)),
        )

    assert asyncio.run(both()) == [LARGE_EMBEDDING_MODEL, DEFAULT_EMBEDDING_MODEL]
    assert current_embedding_model() == DEFAULT_EMBEDDING_MODEL
