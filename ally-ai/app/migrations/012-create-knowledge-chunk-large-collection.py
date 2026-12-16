"""
Migration: create-knowledge-chunk-large-collection

MESH3 (a model per part): a bot's knowledge may be read with OpenAI's
text-embedding-3-large instead of 3-small (decision 6, 16 Dec: direct OpenAI
embedding models only). A vector from one model is meaningless next to another's,
so the 3-large passages live in their own collection, with the same properties
as KnowledgeChunk (migrations 004, 006 and 011 together), the same COSINE index,
and no vectorizer: ally-ai embeds.

The collection starts empty. ally-be fills it per bot with its re-read job (every
document of the bot re-indexed with `embedding_model=text-embedding-3-large`), and
the bot reads from it only after the job finishes and flips the bot's recipe. Until
then nothing reads it.

Re-runnable: an existing collection is left as it is.
"""

import weaviate.classes.config as wvc

from app.core.vector_db.constants import (
    KnowledgeChunkProperties,
    VectorDBCollectionNames,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)


async def _names(client) -> list:
    collections = await client.collections.list_all()
    return [col.name if hasattr(col, "name") else str(col) for col in collections]


async def up(client):
    """Create the 3-large passage collection."""
    logger.info("Running migration up: create-knowledge-chunk-large-collection")
    name = VectorDBCollectionNames.KNOWLEDGE_CHUNKS_LARGE
    try:
        if name not in await _names(client):
            await client.collections.create(
                name=name,
                properties=KnowledgeChunkProperties.get_all_properties(),
                vectorizer_config=wvc.Configure.Vectorizer.none(),
                vector_index_config=wvc.Configure.VectorIndex.hnsw(
                    distance_metric=wvc.VectorDistances.COSINE,
                ),
            )
            logger.info(f"Collection {name} created successfully")
        else:
            logger.info(f"Collection {name} already exists")
    except Exception as e:
        logger.error(f"Failed to create collection {name}: {type(e).__name__}")
        raise
    logger.info("Migration up completed: create-knowledge-chunk-large-collection")


async def down(client):
    """
    Drop it. Safe: every passage can be rebuilt from ally-be's Postgres. Run it only
    after every bot reading 3-large is back on 3-small (the admin's "Back to before
    the recipe" or the re-read to 3-small), or those bots find no knowledge.
    """
    logger.info("Running migration down: create-knowledge-chunk-large-collection")
    name = VectorDBCollectionNames.KNOWLEDGE_CHUNKS_LARGE
    try:
        if name in await _names(client):
            await client.collections.delete(name)
            logger.info(f"Collection {name} dropped successfully")
    except Exception as e:
        logger.error(f"Failed to drop collection {name}: {type(e).__name__}")
        raise
    logger.info("Migration down completed: create-knowledge-chunk-large-collection")
