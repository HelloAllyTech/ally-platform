"""Chunk-index endpoints — the write and reconciliation surface for a knowledge corpus.

Corpus-agnostic. Every route takes a `corpus` query parameter that resolves to that
corpus's own Weaviate collection (see app/core/knowledge_base/corpus.py), so the same
plumbing could serve several consumers without any of them being able to read
another's passages; since the Ally guide's library and Debrief's guidance moved into
ally-be's Context Library, the WhatsApp Q&A bot is the one left. One route takes no
corpus: dropping the collection of a corpus retired into the Context Library.

This module is the plumbing: ally-be pushes chunks here after extracting and chunking a
document, deletes a document's chunks when it re-chunks or archives, and reconciles ids
against its own rows. Retrieval-plus-answering — retrieve, decide whether the corpus
covers the question, compose a reply — lives at /knowledge-agent and is the WhatsApp
bot's loop specifically, not a shared one.
"""

from typing import List
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.core.dependencies import (
    get_knowledge_chunk_mirrors,
    get_knowledge_chunk_service,
    get_vector_db,
)
from app.core.knowledge_base.corpus import RETIRED_CORPUS_COLLECTIONS
from app.core.knowledge_base.knowledge_chunk_service import (
    ChunkAudience,
    KnowledgeChunkService,
)
from app.exceptions.custom_exceptions import (
    EmbeddingFailedException,
    VectorDBDeleteFailedException,
    VectorDBInsertFailedException,
    VectorDBSearchFailedException,
    VectorDBUpdateFailedException,
)
from app.schemas.knowledge_chunk import (
    KnowledgeChunkAudienceRequest,
    KnowledgeChunkAudienceResponse,
    KnowledgeChunkBulkUpsert,
    KnowledgeChunkBulkUpsertResponse,
    KnowledgeChunkDeleteResponse,
    KnowledgeChunkIdsResponse,
    KnowledgeChunkRetiredDeleteResponse,
    KnowledgeChunkSearchRequest,
    KnowledgeChunkSearchResponse,
    KnowledgeChunkSingleDeleteResponse,
    KnowledgeChunkStateRequest,
    KnowledgeChunkStateResponse,
    RetiredCollectionDeleteResponse,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)
router = APIRouter()


@router.post(
    "/bulk-upsert",
    response_model=KnowledgeChunkBulkUpsertResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def bulk_upsert_knowledge_chunks(
    payload: KnowledgeChunkBulkUpsert,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
):
    """
    Index a batch of chunks (ally-be sends 64 at a time; a 300-page PDF is ~500 chunks ≈
    8 calls).

    Answers 200 with per-chunk `succeeded` and `failed` lists rather than failing the
    whole request. ally-be advances kb_documents.indexed_chunk_count from the former and
    retries only the latter, so a batch that reported blanket success while dropping
    chunks would leave a document permanently short of passages while displaying as
    fully indexed.

    Does NOT delete the document's previous chunks — that is a separate explicit call,
    because re-index ordering is ally-be's decision to make.
    """
    try:
        result = await service.bulk_upsert(
            [item.model_dump() for item in payload.items]
        )
        return KnowledgeChunkBulkUpsertResponse(**result)
    except VectorDBInsertFailedException as e:
        # Only raised when the whole request could not be issued; per-object problems
        # come back in `failed` above.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        )
    except Exception:
        logger.exception("Unexpected error in knowledge chunk bulk upsert")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Bulk upsert failed",
        )


@router.get(
    "/ids",
    response_model=KnowledgeChunkIdsResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def list_knowledge_chunk_ids(
    limit: int = Query(200, ge=1, le=1000),
    after: UUID | None = Query(
        None, description="Cursor: the last id of the previous page"
    ),
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
):
    """
    Enumerate indexed chunk ids so ally-be can reconcile this index against its own
    rows.

    The only read here that can surface an object ally-be has FORGOTTEN — every other
    endpoint is keyed by an id the caller already holds. Without it, a vector whose
    Postgres row was hard-deleted is undetectable and permanent, and it still occupies a
    top-k slot a live passage needed.
    """
    try:
        ids = await service.list_ids(limit=limit, after=str(after) if after else None)
        # A short page means the end of the collection; only offer a cursor when there
        # may be more.
        next_cursor = ids[-1] if len(ids) == limit else None
        return KnowledgeChunkIdsResponse(ids=ids, next_cursor=next_cursor)
    except VectorDBSearchFailedException:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The vector index is unavailable",
        )
    except Exception:
        logger.exception("Unexpected error listing knowledge chunk ids")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to list indexed ids",
        )


@router.delete(
    "/document/{document_id}",
    response_model=KnowledgeChunkDeleteResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def delete_document_chunks(
    document_id: UUID,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
    mirrors: List[KnowledgeChunkService] = Depends(get_knowledge_chunk_mirrors),
):
    """
    Remove every chunk of one document. Called when ally-be re-chunks, archives or
    deletes it.

    Always 200, never 404: the caller's intent is "make sure these are gone", which is
    satisfied whether or not any existed. `deleted` is the count actually removed, and 0
    is a legitimate result rather than an error.

    MANDATORY on re-chunk. Skipping it leaves the previous generation retrievable, which
    after an edit means the bot can answer with — and cite — text the document no longer
    contains.
    """
    try:
        deleted = await service.delete_document_chunks(str(document_id))
        # MESH3: the same passages in 3-large go too (a failure is a 503, retried).
        for mirror in mirrors:
            await mirror.delete_document_chunks(str(document_id))
        return KnowledgeChunkDeleteResponse(document_id=document_id, deleted=deleted)
    except VectorDBDeleteFailedException as e:
        # Surfaced rather than swallowed: ally-be must not proceed to write the new
        # generation believing the old one is gone, or retrieval serves two versions of
        # the same passage.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        )
    except Exception:
        logger.exception("Unexpected error deleting document chunks")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete document chunks",
        )


@router.delete(
    "/retired-collection",
    response_model=RetiredCollectionDeleteResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def delete_retired_collection(
    collection: str = Query(..., description="A retired corpus's collection"),
    confirm: str | None = Query(
        None, description="Must repeat `collection` exactly, or nothing is dropped"
    ),
    vector_db=Depends(get_vector_db),
):
    """
    Drop the whole collection of a corpus retired into ally-be's Context Library.

    Called once, by ally-be's confirmed platform-admin retirement, after the corpus's
    documents have been distilled or copied there. Only names in
    RETIRED_CORPUS_COLLECTIONS are accepted (400 otherwise), so no live corpus can be
    dropped through here, and
    `confirm` must repeat the name. A missing collection answers `deleted: false`.
    """
    if collection not in RETIRED_CORPUS_COLLECTIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only a retired corpus's collection can be dropped here",
        )
    if confirm != collection:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="confirm must equal collection exactly",
        )
    try:
        deleted = await vector_db.delete_collection(collection)
        logger.info(f"Dropped retired collection {collection}: deleted={deleted}")
        return RetiredCollectionDeleteResponse(deleted=deleted)
    except (VectorDBDeleteFailedException, VectorDBSearchFailedException):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The vector index is unavailable",
        )
    except Exception:
        logger.exception("Unexpected error dropping a retired collection")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to drop the collection",
        )


@router.delete(
    "/document/{document_id}/retired",
    response_model=KnowledgeChunkRetiredDeleteResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def delete_retired_document_chunks(
    document_id: UUID,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
    mirrors: List[KnowledgeChunkService] = Depends(get_knowledge_chunk_mirrors),
):
    """
    Remove one document's RETIRED chunks, and only those (assistant book P9): the
    versions a migration or a live regroup switched away from, called by ally-be's
    purge once its retention window (the 7-day Undo) has passed. Live and staged
    chunks never match. Always 200; `deleted: 0` is legitimate.
    """
    try:
        deleted = await service.delete_retired_document_chunks(str(document_id))
        for mirror in mirrors:
            await mirror.delete_retired_document_chunks(str(document_id))
        return KnowledgeChunkRetiredDeleteResponse(
            document_id=document_id, deleted=deleted
        )
    except VectorDBDeleteFailedException as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        )
    except Exception:
        logger.exception("Unexpected error deleting retired document chunks")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete retired chunks",
        )


@router.put(
    "/document/{document_id}/audience",
    response_model=KnowledgeChunkAudienceResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def set_document_audience(
    document_id: UUID,
    payload: KnowledgeChunkAudienceRequest,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
    mirrors: List[KnowledgeChunkService] = Depends(get_knowledge_chunk_mirrors),
):
    """
    Retarget an already-indexed document at one, some or all organisations.

    Called when an admin changes a document's organisations in ally-be. Updates the
    audience on the existing chunk objects IN PLACE — the one piece of chunk metadata
    that is deliberately mutable. Re-chunking instead would re-embed every passage to
    change a boolean, and because a re-chunk bumps chunk_version it would also break the
    citations already recorded against the old generation in the conversation log.

    Always 200, never 404. `updated: 0` is a legitimate result: a document that is
    queued, mid-ingest or archived has no vectors to retarget, and ally-be sends the
    audience alongside the chunks on the next ingest, so the two stores converge without
    this call having to succeed twice.
    """
    try:
        updated = await service.set_document_audience(
            str(document_id),
            is_global=payload.is_global,
            tenant_ids=payload.tenant_ids,
        )
        for mirror in mirrors:
            await mirror.set_document_audience(
                str(document_id),
                is_global=payload.is_global,
                tenant_ids=payload.tenant_ids,
            )
        return KnowledgeChunkAudienceResponse(document_id=document_id, updated=updated)
    except VectorDBUpdateFailedException as e:
        # Surfaced, not swallowed. A partial retarget is the dangerous state: some
        # passages of one document answer for an organisation the admin just removed.
        # ally-be reports the failure rather than showing the change as saved.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        )
    except Exception:
        logger.exception("Unexpected error retargeting document chunks")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to update the document audience",
        )


@router.put(
    "/document/{document_id}/state",
    response_model=KnowledgeChunkStateResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def set_document_state(
    document_id: UUID,
    payload: KnowledgeChunkStateRequest,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
    mirrors: List[KnowledgeChunkService] = Depends(get_knowledge_chunk_mirrors),
):
    """
    Activate (live) or retire a document's chunks, optionally one chunk_version only
    (assistant book P2; P9's staged regroup flips staged to live here). In place: no
    re-embedding. Always 200; `updated: 0` is legitimate.
    """
    try:
        updated = 0
        for index, target in enumerate([service, *mirrors]):
            if payload.except_chunk_version is not None:
                # Assistant book P7: the migration retires (or brings back) every
                # version but its own, including chunks written before migration 011.
                count = await target.set_document_state(
                    str(document_id),
                    payload.state,
                    except_chunk_version=payload.except_chunk_version,
                )
            else:
                count = await target.set_document_state(
                    str(document_id), payload.state, payload.chunk_version
                )
            # The count is 3-small's, as before; a mirror only follows it.
            if index == 0:
                updated = count
        return KnowledgeChunkStateResponse(document_id=document_id, updated=updated)
    except VectorDBUpdateFailedException as e:
        # Surfaced: a half-applied state change leaves two versions answering, or none.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        )
    except Exception:
        logger.exception("Unexpected error setting document chunk state")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to set the chunk state",
        )


@router.post(
    "/search",
    response_model=KnowledgeChunkSearchResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def search_knowledge_chunks(
    payload: KnowledgeChunkSearchRequest,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
):
    """
    Search one assistant's documents by meaning: the owner's search box and the
    retrieval tester (assistant book P2). Scoped by the required `document_ids`, the
    same pre-filter the answering path uses; live chunks only; no neighbour joining,
    so each hit is exactly one chunk the owner can open. Embeds the query, so ally-be
    meters it (`usage-context.ts`).
    """
    try:
        passages = await service.search(
            payload.query,
            # The scope is the document ids, as for a chatbot that answers from
            # documents its owner selected (see ChunkAudience.ignore_targeting).
            ChunkAudience.unrestricted(),
            limit=payload.limit,
            min_similarity=payload.min_similarity,
            document_ids=[str(d) for d in payload.document_ids],
            neighbours=False,
            state=payload.state,
        )
        return KnowledgeChunkSearchResponse(hits=passages)
    except EmbeddingFailedException:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The query could not be embedded",
        )
    except VectorDBSearchFailedException:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The vector index is unavailable",
        )
    except Exception:
        logger.exception("Unexpected error in knowledge chunk search")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Search failed",
        )


@router.delete(
    "/{chunk_id}",
    response_model=KnowledgeChunkSingleDeleteResponse,
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def delete_knowledge_chunk(
    chunk_id: UUID,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
    mirrors: List[KnowledgeChunkService] = Depends(get_knowledge_chunk_mirrors),
):
    """
    Remove one chunk's vector (assistant book P2): a chunk deleted by hand, or the old
    vector of an edited chunk, whose new text is a new object under a new id. Always
    200: `deleted: false` means it was not indexed, which satisfies the intent.
    """
    try:
        deleted = await service.delete_chunk(str(chunk_id))
        for mirror in mirrors:
            await mirror.delete_chunk(str(chunk_id))
        return KnowledgeChunkSingleDeleteResponse(chunk_id=chunk_id, deleted=deleted)
    except VectorDBDeleteFailedException as e:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(e)
        )
    except Exception:
        logger.exception("Unexpected error deleting a knowledge chunk")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to delete the chunk",
        )


@router.get(
    "/{chunk_id}",
    status_code=status.HTTP_200_OK,
    tags=["knowledge_chunks"],
)
async def get_knowledge_chunk(
    chunk_id: UUID,
    service: KnowledgeChunkService = Depends(get_knowledge_chunk_service),
):
    """
    One indexed chunk. Resolves a citation from the admin conversation log, and
    debugging.
    """
    passage = await service.get(str(chunk_id))
    if passage is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Chunk {chunk_id} is not in the index",
        )
    return passage
