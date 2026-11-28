"""
Migration: add-knowledge-chunk-book-fields

Assistant book, plan phase P2. Adds four properties to the passage collections:

  * `state` (live, staged or retired; FIELD tokenisation). Every search filters
    `state == "live"`, so a set of chunks can exist without answering (the staged
    regroup of P9) and a document version can be retired without deleting it.
  * `chapter_id` (FIELD tokenisation) and `chapter_title`, the chapter a chunk is
    filed under. The title is embedded with the chunk text and searched by keyword.
  * `chunk_version`, ally-be's version number, so state can be set per version.

Follows the P0 spike (plans/assistant-book/weaviate-state-spike.md) step for step:

  * A property added to a populated collection reads back NULL on old objects, and
    `state == "live"` matched 0 of 60 of them until they were backfilled (60 of 60
    after). So the backfill is not optional: without it, the moment the read path's
    state filter ships, every existing chunk drops out of retrieval.
  * The backfill is a CURSOR SCAN that writes only objects whose `state` is null, as
    migration 006 does. A null filter cannot be used (no null-state index, and turning
    it on later is refused with a 422), and `not_equal` matches nulls. `data.update`
    is a PATCH merge, so each object's vector is kept exactly.
  * Re-runnable: a second pass finds nothing to write and resumes after a partial run.
  * `chapter_id`, `chapter_title` and `chunk_version` stay null on old objects.
    Nothing filters on them; ally-be writes them when it re-embeds.

The same four go onto every collection built from KnowledgeChunkProperties that
exists (the retired corpora too), because the state filter lives in corpus-agnostic
code and a filter on a property a collection lacks would take it out of retrieval.

ORDERING: the container runs `scripts/migrate.py all` before the app starts, so the
state filter only goes live after this backfill has finished. If ally-ai ever runs
more than one replica or moves migrations out of the start command, the filter must
ship one release after this migration instead.
"""

from app.core.vector_db.constants import (
    ChunkState,
    KnowledgeChunkProperties,
    VectorDBCollectionNames,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)

#: Objects the cursor fetches per round trip (same as 006).
BACKFILL_PAGE_SIZE = 200

#: Every collection created from KnowledgeChunkProperties.
BOOK_COLLECTIONS = (
    VectorDBCollectionNames.KNOWLEDGE_CHUNKS,
    VectorDBCollectionNames.CHARACTER_CHUNKS,
    VectorDBCollectionNames.GUIDE_LIBRARY_CHUNKS,
    VectorDBCollectionNames.DEBRIEF_KNOWLEDGE_CHUNKS,
)


async def _existing_property_names(collection) -> set:
    """Property names already on the collection: a second add raises."""
    config = await collection.config.get()
    return {prop.name for prop in (config.properties or [])}


async def up(client):
    logger.info("Running migration up: add-knowledge-chunk-book-fields")

    collections = await client.collections.list_all()
    existing = {col.name if hasattr(col, "name") else str(col) for col in collections}
    if isinstance(collections, dict):
        existing = set(collections.keys())

    for collection_name in BOOK_COLLECTIONS:
        if collection_name not in existing:
            logger.info(
                f"Collection {collection_name} does not exist; its creating "
                "migration includes the book properties"
            )
            continue

        collection = client.collections.get(collection_name)
        present = await _existing_property_names(collection)
        for prop in KnowledgeChunkProperties.book_properties():
            if prop.name in present:
                logger.info(f"{collection_name}.{prop.name} already present; skipping")
                continue
            logger.info(f"Adding property {prop.name} to {collection_name}")
            await collection.config.add_property(prop)

        await backfill_state(collection, collection_name)

    logger.info("Migration up completed: add-knowledge-chunk-book-fields")


async def backfill_state(collection, collection_name: str) -> int:
    """
    Set `state = "live"` on every object whose state is null. Returns how many.

    A cursor scan reading the property off each object, never a null filter (see the
    module docstring). No vector is passed, so the update keeps it.
    """
    updated = 0
    seen = 0
    async for obj in collection.iterator(
        return_properties=[KnowledgeChunkProperties.STATE.name],
        cache_size=BACKFILL_PAGE_SIZE,
    ):
        seen += 1
        if obj.properties.get(KnowledgeChunkProperties.STATE.name) is not None:
            continue
        await collection.data.update(
            uuid=obj.uuid,
            properties={KnowledgeChunkProperties.STATE.name: ChunkState.LIVE},
        )
        updated += 1

    logger.info(
        f"{collection_name}: backfilled {updated} of {seen} chunk(s) to state=live"
    )
    return updated


async def down(client):
    """
    Not reversible: Weaviate cannot drop a property. The properties are inert without
    the code that reads them, and the collection is derived data ally-be can rebuild.
    """
    logger.info(
        "Migration down: add-knowledge-chunk-book-fields is not reversible "
        "(Weaviate cannot drop a property); leaving state/chapter fields in place."
    )
