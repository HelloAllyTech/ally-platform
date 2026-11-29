"""Request/response shapes for the KnowledgeChunk vector index.

ally-be owns kb_documents/kb_document_chunks in Postgres and pushes chunks here; the
Weaviate object UUID is kb_document_chunks.id, so every write is idempotent by
construction.
"""

from typing import List, Literal, Optional
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from app.core.knowledge_base.knowledge_chunk_service import ChunkAudience


class KnowledgeChunkItem(BaseModel):
    """
    One chunk to index. Mirrors a kb_document_chunks row plus its parent's citation
    metadata.
    """

    chunk_id: UUID = Field(
        ..., description="ally-be kb_document_chunks.id; becomes the object UUID"
    )
    document_id: UUID = Field(..., description="ally-be kb_documents.id")
    document_title: str = Field(
        "",
        description=(
            "Denormalised so a citation renders from the hit alone, with no back-call"
        ),
    )
    chunk_index: int = Field(
        0, ge=0, description="Zero-based position within the document"
    )
    text: str = Field(..., min_length=1, description="The passage; embedded AND stored")
    char_start: int = Field(0, ge=0, description="Offset into kb_documents.raw_text")
    char_end: int = Field(0, ge=0, description="End offset into kb_documents.raw_text")
    page_from: int = Field(
        0, ge=0, description="First source page; 0 when the format has no pages"
    )
    page_to: int = Field(0, ge=0, description="Last source page; 0 when not paginated")
    section_path: str = Field(
        "", description="Heading trail, cited when there is no page number"
    )
    source_url: str = Field("", description="Original URL when fetched from one")
    language: str = Field("", description="BCP-47 tag of this passage")
    tags: List[str] = Field(default_factory=list)
    is_global: bool = Field(
        False,
        description=(
            "True when the parent document is available to every organisation "
            "(ally-be kb_documents.is_global). Defaults to the CLOSED value: a caller "
            "that forgets it indexes a passage nobody retrieves, which is a visible "
            "bug, where defaulting to global would be an invisible leak"
        ),
    )
    tenant_ids: List[str] = Field(
        default_factory=list,
        description=(
            "ally-be tenant ids allowed to retrieve this passage, from "
            "kb_document_tenants. Empty alongside is_global=false means the document "
            "reaches nobody — a real state an admin can save"
        ),
    )
    token_count: int = Field(
        0, ge=0, description="Tokens in `text`, so the agent can budget context"
    )
    # ── Assistant book (P2) ──
    chapter_id: str = Field(
        "", description="ally-be kb_chapters.id; empty when the chunk has no chapter"
    )
    chapter_title: str = Field(
        "",
        description=(
            "Embedded before the text and searched by keyword. Empty embeds the bare "
            "text, exactly as before the book"
        ),
    )
    chunk_version: int = Field(0, ge=0, description="kb_document_chunks.chunk_version")
    state: Literal["live", "staged", "retired"] = Field(
        "live",
        description=(
            "Defaults OPEN (live): ally-ai ships before ally-be, and a closed default "
            "would hide every document indexed by an older ally-be"
        ),
    )


class KnowledgeChunkBulkUpsert(BaseModel):
    items: List[KnowledgeChunkItem] = Field(..., min_length=1)


class KnowledgeChunkUpsertResult(BaseModel):
    chunk_id: UUID
    text_hash: str = Field(
        ...,
        description=(
            "SHA-256 of the embedded text; ally-be stores this to detect a stale vector"
        ),
    )
    embedding_model: str


class KnowledgeChunkFailure(BaseModel):
    chunk_id: str = Field(
        ...,
        description=(
            "Plain string, not UUID: a malformed id is itself a reportable failure "
            "and must survive into the response rather than 422-ing the whole batch"
        ),
    )
    error: str


class KnowledgeChunkBulkUpsertResponse(BaseModel):
    """
    Per-chunk outcomes, deliberately split.

    ally-be advances kb_documents.indexed_chunk_count from `succeeded` and retries only
    what is in `failed`. A batch reporting blanket success while dropping chunks would
    leave a document permanently short of passages while displaying as fully indexed —
    the failure only becomes visible when a worker asks the question those chunks would
    have answered.
    """

    succeeded: List[KnowledgeChunkUpsertResult] = Field(default_factory=list)
    failed: List[KnowledgeChunkFailure] = Field(default_factory=list)


class KnowledgeChunkDeleteResponse(BaseModel):
    document_id: UUID
    deleted: int = Field(
        ..., description="Chunks removed. 0 is legitimate — nothing matched."
    )


class RetiredCollectionDeleteResponse(BaseModel):
    deleted: bool = Field(
        ..., description="False when the collection was already gone — not an error."
    )


class AudienceSelector(BaseModel):
    """
    Who a retrieval is being performed for. Maps onto `ChunkAudience` in the service.

    Carried as an explicit object rather than a loose pair of optional fields so that a
    caller which omits the whole thing gets a 422 instead of the whole corpus. That is
    the structural answer to the note this collection shipped with — "retrieval that
    forgets a filter leaks, and an un-set filter is the easiest thing in the world to
    forget".
    """

    tenant_id: Optional[UUID] = Field(
        None,
        description=(
            "The organisation the asker belongs to. None means no "
            "organisation-targeted "
            "document is reachable"
        ),
    )
    include_global: bool = Field(
        True, description="Include documents available to every organisation"
    )
    unrestricted: bool = Field(
        False,
        description=(
            "Ignore targeting entirely. Sent for a chatbot that answers from documents "
            "an admin selected, whose scope is those document_ids. Never set on the "
            "organisation-targeted answering path"
        ),
    )

    @model_validator(mode="after")
    def reject_empty_audience(self) -> "AudienceSelector":
        """
        An audience that can match nothing is refused at the boundary.

        Not served as an empty result: `include_global=false` with no `tenant_id` is
        almost always a caller that failed to resolve the asker's organisation and sent
        the default for the other half. Answering "the corpus does not cover that" would
        hide the bug behind a plausible reply.
        """
        if not self.unrestricted and self.tenant_id is None and not self.include_global:
            raise ValueError(
                "audience matches nothing: pass a tenant_id, include_global, or "
                "unrestricted"
            )
        return self

    def to_chunk_audience(self) -> ChunkAudience:
        """The service-layer value object, converted once rather than per endpoint."""
        if self.unrestricted:
            return ChunkAudience.unrestricted()
        return ChunkAudience(
            tenant_id=str(self.tenant_id) if self.tenant_id else None,
            include_global=self.include_global,
        )


class KnowledgeChunkAudienceRequest(BaseModel):
    """
    Retarget an already-indexed document.

    Sent when an admin changes a document's organisations in ally-be. Rewrites the
    audience on the existing chunk objects in place rather than re-chunking — see
    `KnowledgeChunkService.set_document_audience`.
    """

    is_global: bool = Field(
        ..., description="Available to every organisation, ignoring tenant_ids"
    )
    tenant_ids: List[str] = Field(
        default_factory=list,
        description="Organisations that may retrieve it when is_global is false",
    )


class KnowledgeChunkAudienceResponse(BaseModel):
    document_id: UUID
    updated: int = Field(
        ...,
        description=(
            "Chunks retargeted. 0 is legitimate — a document that is queued, "
            "mid-ingest or archived has no vectors to update, and ally-be re-sends the "
            "audience with the chunks on its next ingest"
        ),
    )


class KnowledgeChunkIdsResponse(BaseModel):
    """
    One page of indexed chunk ids, for ally-be's reconciliation sweep.

    Cursor-paginated rather than offset-paginated: offset paging over a collection being
    written to can skip objects, and a sweep that skips an id under-reports drift while
    looking like it passed. `next_cursor` is None when the page was short, i.e. the end
    of the collection.
    """

    ids: List[UUID] = Field(default_factory=list)
    next_cursor: UUID | None = Field(
        None,
        description=(
            "Pass as `after` to fetch the next page; None means this was the last"
        ),
    )


class KnowledgeChunkStateRequest(BaseModel):
    """Activate or retire one document's chunks (optionally one version of them)."""

    state: Literal["live", "staged", "retired"]
    chunk_version: Optional[int] = Field(
        None, ge=0, description="Only this version; None means every version"
    )
    except_chunk_version: Optional[int] = Field(
        None,
        ge=0,
        description=(
            "Every version but this one, including chunks with no version (written "
            "before migration 011). Not together with chunk_version"
        ),
    )

    @model_validator(mode="after")
    def _one_version_filter(self):
        if self.chunk_version is not None and self.except_chunk_version is not None:
            raise ValueError("give chunk_version or except_chunk_version, not both")
        return self


class KnowledgeChunkStateResponse(BaseModel):
    document_id: UUID
    updated: int = Field(..., description="Chunks written. 0 is legitimate")


class KnowledgeChunkRetiredDeleteResponse(BaseModel):
    document_id: UUID
    deleted: int = Field(..., description="Retired chunks removed. 0 is legitimate")


class KnowledgeChunkSingleDeleteResponse(BaseModel):
    chunk_id: UUID
    deleted: bool = Field(..., description="False when it was not in the index")


class KnowledgeChunkSearchRequest(BaseModel):
    """
    The owner's search and the retrieval tester (assistant book P2, K7/K8).

    Scoped to `document_ids`, which is REQUIRED and non-empty: this route searches
    one assistant's own documents, and an omitted scope must never mean "the whole
    corpus". Only live chunks are returned, like every search, unless `state` asks
    for the staged set: the before-and-after check of a live regroup (P9) searches
    the set that would answer after the switch. Never "retired".
    """

    query: str = Field(..., min_length=1, max_length=2000)
    document_ids: List[UUID] = Field(..., min_length=1, max_length=2000)
    limit: int = Field(20, ge=1, le=50)
    min_similarity: float = Field(0.0, ge=0.0, le=1.0)
    state: Literal["live", "staged"] = "live"


class KnowledgeChunkSearchHit(BaseModel):
    chunk_id: str
    document_id: str
    document_title: str = ""
    chapter_id: str = ""
    chapter_title: str = ""
    chunk_index: int = 0
    text: str = ""
    section_path: str = ""
    similarity: float = 0.0


class KnowledgeChunkSearchResponse(BaseModel):
    hits: List[KnowledgeChunkSearchHit] = Field(default_factory=list)
