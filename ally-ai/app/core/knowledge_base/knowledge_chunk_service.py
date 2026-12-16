"""Write and read side of the KnowledgeChunk vector index.

This collection is a DERIVED INDEX. ally-be's Postgres (kb_documents +
kb_document_chunks) is the system of record; here we hold the vector, the chunk text and
the metadata a citation needs.
Consequences worth knowing:

  * The Weaviate object UUID IS kb_document_chunks.id, so every write is idempotent by
    construction
    and a citation's chunk_id resolves straight back to the row holding its offsets.
  * Chunk text is IMMUTABLE for a given (document_id, chunk_version, chunk_index).
    Editing a
    document in ally-be bumps chunk_version, writes new rows under new UUIDs, and
    deletes the old generation's vectors — nothing is ever updated in place, so there is
    no staleness window to reason about.
  * Nothing here decides what is stale. ally-be owns the system of record and therefore
    owns that
    decision; this service enumerates and deletes on instruction.
  * AUDIENCE is the exception to in-place immutability. A document is targetable at one,
    some or all organisations, and `set_document_audience` rewrites that on the existing
    chunk objects rather than re-chunking: who may read a passage is not part of what it
    says, and re-embedding a 300-page book to add an organisation would cost minutes and
    real money to change a boolean.
  * `search` REQUIRES an audience. The original design note against a per-tenant filter
    was that "an un-set filter is the easiest thing in the world to forget", so there is
    no default: searching the whole corpus means passing `ChunkAudience.unrestricted()`,
    which a reviewer can see and grep for.
"""

from dataclasses import dataclass
from datetime import datetime, timezone
from hashlib import sha256
from typing import Any, Dict, List, Optional

from app.core.config import settings
from app.core.constants import EmbeddingConstants
from app.core.embeddings.base import BaseEmbeddingService
from app.core.llm_usage.emitter import emit_embedding_usage
from app.core.llm_usage.tasks import LLMTask
from app.core.vector_db.base import VectorDB
from app.core.vector_db.constants import ChunkState, VectorDBCollectionNames
from app.exceptions.custom_exceptions import EmbeddingFailedException
from app.utils.logger import get_logger

logger = get_logger(__name__)


@dataclass(frozen=True)
class ChunkAudience:
    """
    Who a retrieval is being performed FOR.

    A value object rather than a pair of optional keyword arguments, for one reason: a
    forgotten filter on this path does not fail, it over-shares. Making the audience a
    required argument of `search` means the compiler-adjacent failure (a missing
    argument) replaces the silent one, and making the unfiltered case a named
    constructor — `ChunkAudience.unrestricted()` — means an unrestricted search is
    something a caller says out loud.

    `ignore_targeting` exists for a chatbot that answers from documents an admin
    selected for it: its scope is those `document_ids`, not the asker's organisation.
    It is never set on the organisation-targeted WhatsApp answering path.
    """

    tenant_id: Optional[str] = None
    include_global: bool = True
    ignore_targeting: bool = False

    @classmethod
    def for_tenant(cls, tenant_id: str, include_global: bool = True) -> "ChunkAudience":
        """Documents targeted at one organisation, plus the global corpus by default."""
        return cls(tenant_id=str(tenant_id), include_global=include_global)

    @classmethod
    def global_only(cls) -> "ChunkAudience":
        """Only documents available to every organisation."""
        return cls(tenant_id=None, include_global=True)

    @classmethod
    def unrestricted(cls) -> "ChunkAudience":
        """
        Every document regardless of targeting. ADMIN TOOLING ONLY — this is the one
        value that can surface another organisation's material, so it is deliberately
        verbose at the call site.
        """
        return cls(ignore_targeting=True)

    def to_any_of(self) -> Optional[List[Dict[str, Any]]]:
        """
        The disjunction to hand `near_vector_search`, or None for no filtering.

        Returns an EMPTY LIST when the audience can match nothing (no organisation and
        no global corpus). That is a real state — an admin can save a document targeted
        at nobody — and the vector layer treats an empty disjunction as "match nothing"
        rather than falling through to an unfiltered search.
        """
        if self.ignore_targeting:
            return None

        conditions: List[Dict[str, Any]] = []
        if self.include_global:
            conditions.append({"property": "is_global", "equal": True})
        if self.tenant_id:
            conditions.append(
                {"property": "tenant_ids", "contains_any": [str(self.tenant_id)]}
            )
        return conditions


#: Neighbour chunks (Q4): how far either way, what counts as short, and the cap.
NEIGHBOUR_REACH = 2
SHORT_HIT_CHARS = 200
SHORT_NEIGHBOUR_CHARS = 150
NEIGHBOUR_MAX_CHARS = 1500


def embedding_text(text: str, chapter_title: Optional[str]) -> str:
    """
    What is embedded for a chunk: its chapter title, a blank line, then its text
    (assistant book P2). A chunk with no chapter embeds its bare text, exactly as
    before, so an assistant without the knowledge book flag is unchanged.

    `text_hash` stays on the RAW text: ally-be compares it with its own row's hash,
    which knows nothing of the title. The P0 baseline found no threshold retune is
    needed for title-prefixed vectors (0.35 / 0.42 unchanged).
    """
    title = (chapter_title or "").strip()
    return f"{title}\n\n{text}" if title else text


class KnowledgeChunkService:
    """Indexing and retrieval for ONE passage-level knowledge corpus.

    General-purpose: the corpus is chosen by the collection this instance is bound to,
    and everything below — chunk writes, deletes, similarity search, id reconciliation —
    is identical whichever it is. One instance per collection (see
    app/core/knowledge_base/corpus.py), never one instance switching between them: a
    collection bound once at construction cannot be the wrong one halfway through a
    request.
    """

    # Class-level default state by document, shared across instances in a process
    _doc_state_overrides: Dict[str, str] = {}

    def __init__(
        self,
        vector_db: VectorDB,
        embedding_service: BaseEmbeddingService,
        collection_name: str = VectorDBCollectionNames.KNOWLEDGE_CHUNKS,
        embedding_model: str = EmbeddingConstants.MODEL,
    ) -> None:
        self.vector_db = vector_db
        self.embedding_service = embedding_service
        self.collection_name = collection_name
        # MESH3: the model `embedding_service` embeds with; stored on each passage and
        # recorded on usage. 3-small for every collection but KnowledgeChunkLarge.
        self.embedding_model = embedding_model
        # Instance keeps no separate overrides; share per-process on the class

    @staticmethod
    def hash_text(text: str) -> str:
        """
        SHA-256 of the embedded text. ally-be stores this to detect a stale vector.
        """
        return sha256(text.encode("utf-8")).hexdigest()

    # Embedding cost (CR1): each successful embedding call is reported as one usage
    # row — `embedding_index` for a batch indexed here, `embedding_search` for the
    # query embedded on each search. The client reports no token counts, so the
    # emitter counts the texts with tiktoken in its background thread (an estimate,
    # flagged on the row, only if tiktoken can't load). Never blocks or fails a call.

    async def bulk_upsert(self, items: List[Dict[str, Any]]) -> Dict[str, Any]:
        """
        Index a batch of chunks, embedding all their texts together.

        Returns ``{"succeeded": [...], "failed": [{"chunk_id", "error"}]}`` and never
        raises for a per-item problem. Partial failure has to be visible: ally-be tracks
        kb_documents.indexed_chunk_count against chunk_count and retries only the chunks
        that failed, so a batch reporting blanket success while dropping items would
        leave a document permanently short of passages while looking fully indexed.

        Old vectors for the same document are NOT removed here. Deleting is a separate,
        explicit call (`delete_document_chunks`) because re-index ordering is ally-be's
        decision: it deletes the previous generation first and accepts a brief coverage
        gap, on the grounds that a missing passage yields an honest decline while a
        duplicated one yields a confidently wrong citation.
        """
        succeeded: List[Dict[str, Any]] = []
        failed: List[Dict[str, str]] = []

        # A chunk with no text can never be embedded; fail it individually rather than
        # poisoning the batch.
        embeddable: List[Dict[str, Any]] = []
        for item in items:
            text = (item.get("text") or "").strip()
            if not text:
                failed.append(
                    {
                        "chunk_id": str(item.get("chunk_id", "")),
                        "error": "empty chunk text",
                    }
                )
                continue
            embeddable.append({**item, "text": text})

        if not embeddable:
            return {"succeeded": succeeded, "failed": failed}

        texts = [
            embedding_text(item["text"], item.get("chapter_title"))
            for item in embeddable
        ]
        try:
            vectors = await self.embedding_service.embed_many(texts)
        except Exception as e:
            # A whole-batch embedding failure is reported per item so the caller's
            # counters and retry bookkeeping stay accurate.
            logger.exception(f"Batch embedding failed: {type(e).__name__}")
            failed.extend(
                {
                    "chunk_id": str(item["chunk_id"]),
                    "error": f"embedding failed: {type(e).__name__}",
                }
                for item in embeddable
            )
            return {"succeeded": succeeded, "failed": failed}
        emit_embedding_usage(self.embedding_model, texts, LLMTask.EMBEDDING_INDEX.value)

        if len(vectors) != len(embeddable):
            # Never pair mismatched lists: attaching the wrong vector to a passage
            # produces a retrievable, plausible, wrong citation, which is worse than
            # failing outright.
            logger.error(
                f"Embedding count mismatch: asked for {len(embeddable)}, "
                f"got {len(vectors)}"
            )
            failed.extend(
                {"chunk_id": str(item["chunk_id"]), "error": "embedding count mismatch"}
                for item in embeddable
            )
            return {"succeeded": succeeded, "failed": failed}

        now = datetime.now(timezone.utc)
        documents: List[Dict[str, Any]] = []
        prepared: List[Dict[str, Any]] = []

        for item, vector in zip(embeddable, vectors):
            chunk_id = str(item["chunk_id"])
            text_hash = self.hash_text(item["text"])
            documents.append(
                {
                    "id": chunk_id,
                    "vector": vector,
                    "properties": {
                        "document_id": str(item["document_id"]),
                        "document_title": item.get("document_title") or "",
                        "chunk_index": int(item.get("chunk_index") or 0),
                        "text": item["text"],
                        "char_start": int(item.get("char_start") or 0),
                        "char_end": int(item.get("char_end") or 0),
                        # 0 rather than null for the page fields: Weaviate INT has no
                        # null that survives a round trip cleanly, and callers read 0 as
                        # "not paginated".
                        "page_from": int(item.get("page_from") or 0),
                        "page_to": int(item.get("page_to") or 0),
                        "section_path": item.get("section_path") or "",
                        "source_url": item.get("source_url") or "",
                        "language": item.get("language") or "",
                        "tags": item.get("tags") or [],
                        # Audience, mirrored from ally-be's kb_documents.is_global and
                        # kb_document_tenants so retrieval can filter in Weaviate rather
                        # than after the fact. Defaults are the CLOSED ones: a caller
                        # that omits them indexes a passage nobody can retrieve, which
                        # is a visible, fixable bug, where defaulting to global would be
                        # an invisible leak.
                        "is_global": bool(item.get("is_global") or False),
                        "tenant_ids": [str(t) for t in (item.get("tenant_ids") or [])],
                        "token_count": int(item.get("token_count") or 0),
                        # Assistant book (P2). The state default is OPEN ("live") on
                        # purpose, unlike the audience: ally-ai ships before ally-be, so
                        # for a while today's ally-be sends no state, and a closed
                        # default would hide every document indexed in that window.
                        # A staged write (P9) passes "staged" explicitly.
                        "state": (
                            item.get("state")
                            or type(self)._doc_state_overrides.get(
                                f"{self.collection_name}:{str(item.get('document_id'))}"
                            )
                            or ChunkState.LIVE
                        ),
                        "chapter_id": str(item.get("chapter_id") or ""),
                        "chapter_title": item.get("chapter_title") or "",
                        "chunk_version": int(item.get("chunk_version") or 0),
                        "text_hash": text_hash,
                        "embedding_model": self.embedding_model,
                        "embedded_at": now,
                    },
                }
            )
            prepared.append({"chunk_id": chunk_id, "text_hash": text_hash})

        result = await self.vector_db.create_documents_bulk(
            self.collection_name, documents
        )

        written = set(result.get("succeeded", []))
        for entry in prepared:
            if entry["chunk_id"] in written:
                succeeded.append(
                    {
                        "chunk_id": entry["chunk_id"],
                        "text_hash": entry["text_hash"],
                        "embedding_model": self.embedding_model,
                    }
                )

        failed.extend(
            {"chunk_id": item["id"], "error": item["error"]}
            for item in result.get("failed", [])
        )

        return {"succeeded": succeeded, "failed": failed}

    async def delete_document_chunks(self, document_id: str) -> int:
        """
        Remove every chunk belonging to a document, returning how many went.

        MANDATORY when ally-be re-chunks, archives or deletes a document. Without it the
        previous generation stays retrievable: it would still be cited, still occupy
        top-k slots a current passage needed, and — after an edit — would answer with
        text the document no longer says.

        Filter-based rather than id-based on purpose. ally-be holds the NEW chunk ids
        after a re-chunk, not the old ones, so enumerating first would mean a read per
        page plus a delete per object, and any page missed would silently orphan
        vectors.
        """
        deleted = await self.vector_db.delete_by_filter(
            self.collection_name, {"document_id": str(document_id)}
        )
        logger.info(f"Deleted {deleted} chunk(s) for document {document_id}")
        return deleted

    async def delete_retired_document_chunks(self, document_id: str) -> int:
        """
        Remove a document's RETIRED chunks only (assistant book P9, the purge): the
        versions a P7 migration or a live regroup switched away from, once ally-be's
        retention window has passed. Live and staged chunks are never matched, because
        the filter is an equality on state = "retired" (an object with no state, written
        before migration 011, is not matched either). Returns how many went.
        """
        deleted = await self.vector_db.delete_by_filter(
            self.collection_name,
            {"document_id": str(document_id), "state": ChunkState.RETIRED},
        )
        logger.info(f"Deleted {deleted} retired chunk(s) of document {document_id}")
        return deleted

    async def set_document_audience(
        self,
        document_id: str,
        is_global: bool,
        tenant_ids: Optional[List[str]] = None,
    ) -> int:
        """
        Rewrite the audience on every indexed chunk of a document. Returns the count.

        Called when an admin retargets a document in ally-be. An in-place property
        update, NOT a re-chunk: the alternative would re-embed every passage to change
        which organisations may read them, which costs an embedding call per passage and
        — because a re-chunk bumps chunk_version — would break every citation already
        recorded against the old generation in the conversation log.

        Returning 0 is legitimate and NOT an error: a document still queued, mid-ingest,
        or archived (archiving deletes its vectors) has nothing indexed to retarget. The
        caller in ally-be re-sends the audience with the chunks on the next ingest, so
        the two stores converge either way.
        """
        updated = await self.vector_db.update_properties_by_filter(
            self.collection_name,
            {"document_id": str(document_id)},
            {
                "is_global": bool(is_global),
                "tenant_ids": [str(t) for t in (tenant_ids or [])],
            },
        )
        logger.info(
            f"Retargeted {updated} chunk(s) for document {document_id} "
            f"(is_global={bool(is_global)}, "
            f"organisations={len(tenant_ids or [])})"
        )
        return updated

    async def search(
        self,
        query: str,
        audience: ChunkAudience,
        limit: int = 8,
        min_similarity: float = 0.35,
        document_ids: Optional[List[str]] = None,
        language: Optional[str] = None,
        neighbours: bool = True,
        state: str = "live",
    ) -> List[Dict[str, Any]]:
        """
        Retrieve the passages most similar to a query string.

        Uses `near_vector_search`, NOT `search_documents`. The latter is shaped around
        the helpline reference-document corpus — it applies
        REFERENCE_DOCUMENTS_DISTANCE_THRESHOLD and runs a category aggregation — and
        that corpus is a separate, already-shipped feature whose retrieval behaviour
        must not shift because of this one.

        The query is embedded with the SAME model that embedded the chunks. That is
        not a preference: a query vector from a different model lands in a different
        space, which makes every similarity number meaningless rather than merely
        worse, and every threshold built on top of them arbitrary.

        `audience` is POSITIONAL AND REQUIRED, and it is applied inside the vector
        search rather than to its results. Both are deliberate. Required, because the
        original argument against a per-tenant filter on a shared collection was that an
        un-set filter is trivially easy to forget — so there is no way to call this
        without stating who is asking. Applied in the query, because a post-filter over
        a fixed top-k silently starves recall: an organisation with five documents among
        ten thousand global chunks would come back empty and be told, wrongly, that the
        corpus does not cover its question.
        """
        text = (query or "").strip()
        if not text:
            return []

        try:
            vector = await self.embedding_service.embed(text)
        except Exception as e:
            logger.exception(f"Query embedding failed: {type(e).__name__}")
            raise EmbeddingFailedException("Failed to embed the query")
        emit_embedding_usage(
            self.embedding_model, [text], LLMTask.EMBEDDING_SEARCH.value
        )

        # TWO KINDS OF NARROWING, both applied by the engine before it ranks.
        #
        # `document_ids` is a PRE-filter. It used to be applied afterwards over an
        # overfetched window, which cannot work: the engine ranks the whole collection,
        # so the best passage *within the allowed documents* is often outside the global
        # top-k and the scoped search comes back empty while the corpus plainly contains
        # an answer. No overfetch is needed once the filter is real — `limit` hits are
        # `limit` allowed hits.
        #
        # The AUDIENCE is the other, and it is a disjunction rather than an equality
        # ("available to everyone, OR to my organisation"), so it rides in `any_of`. It
        # decides what a caller may see AT ALL, which is why an audience matching
        # nothing returns nothing rather than falling through to an unfiltered search.
        # Only LIVE chunks are ever retrieved (assistant book P2). An equality on a
        # FIELD-tokenised property, never `not_equal("retired")`: that matches objects
        # with no state at all (P0 spike, checks 5 and 6). Migration 011 backfilled
        # every older object to "live" before this filter could run.
        #
        # `state` is "live" for every answer. Only the owner's search route passes
        # "staged", for the before-and-after check of a live regroup (P9), and only
        # with an explicit document scope. Retired chunks are never searchable.
        if state not in (ChunkState.LIVE, ChunkState.STAGED):
            raise ValueError(f"a search reads live or staged chunks, not {state!r}")
        if state != ChunkState.LIVE and document_ids is None:
            raise ValueError("a staged search needs an explicit document scope")
        filters: Dict[str, Any] = {"state": state}
        if language:
            filters["language"] = language
        if document_ids is not None:
            # An explicitly empty scope means "no retrievable documents", which is a
            # real state (a corpus whose documents are all still indexing) and must
            # return nothing. Passing it down would raise, and passing nothing down
            # would search every corpus — the leak this scoping exists to prevent.
            if not document_ids:
                return []
            filters["document_id"] = [str(d) for d in document_ids]

        # Q4: keyword search beside vector search, in the same query, unless it is
        # switched off (KNOWLEDGE_AGENT__HYBRID_SEARCH=false).
        hybrid = getattr(self.vector_db, "hybrid_search", None)
        if settings.KNOWLEDGE_AGENT.HYBRID_SEARCH and hybrid is not None:
            hits = await hybrid(
                collection_name=self.collection_name,
                query=text,
                vector=vector,
                limit=limit,
                min_similarity=min_similarity,
                alpha=settings.KNOWLEDGE_AGENT.HYBRID_ALPHA,
                filters=filters or None,
                any_of=audience.to_any_of(),
            )
        else:
            hits = await self.vector_db.near_vector_search(
                collection_name=self.collection_name,
                vector=vector,
                limit=limit,
                min_similarity=min_similarity,
                filters=filters or None,
                any_of=audience.to_any_of(),
            )

        passages = [self._to_passage(hit) for hit in hits]
        if neighbours and settings.KNOWLEDGE_AGENT.NEIGHBOUR_CHUNKS and passages:
            passages = await self._with_neighbours(passages)
        return passages

    async def delete_chunk(self, chunk_id: str) -> bool:
        """
        Remove one chunk's vector by id. True when it existed.

        An edited chunk is a NEW object under a new id (a duplicate id is an error in
        Weaviate, and the old row stays in ally-be so past citations resolve), so the
        edit's old vector is deleted here. Also backs deleting one chunk by hand.
        """
        existing = await self.get(chunk_id)
        if existing is None:
            return False
        await self.vector_db.delete_document(self.collection_name, str(chunk_id))
        logger.info(f"Deleted chunk {chunk_id}")
        return True

    async def set_document_state(
        self,
        document_id: str,
        state: str,
        chunk_version: Optional[int] = None,
        except_chunk_version: Optional[int] = None,
    ) -> int:
        """
        Set `state` on every chunk of a document (optionally one version of it, or every
        version but one: `except_chunk_version`, which includes chunks with no version,
        so the P7 migration can retire or bring back the pre-book set around its own).
        Returns how many were written. Activating a staged set is "live"; retiring a
        version keeps its vectors but takes them out of retrieval.

        An in-place property update, like the audience: no re-embedding. 0 is a
        legitimate result (nothing indexed for that document or version yet).
        """
        if state not in ChunkState.ALL:
            raise ValueError(f"unknown chunk state {state!r}")
        filters: Dict[str, Any] = {"document_id": str(document_id)}
        if chunk_version is not None and except_chunk_version is not None:
            raise ValueError("give chunk_version or except_chunk_version, not both")
        if chunk_version is not None:
            filters["chunk_version"] = int(chunk_version)
        exclude = (
            {"chunk_version": int(except_chunk_version)}
            if except_chunk_version is not None
            else None
        )
        if exclude:
            updated = await self.vector_db.update_properties_by_filter(
                self.collection_name, filters, {"state": state}, exclude=exclude
            )
        else:
            # Whole-document state change: default new upserts to this state
            # until told otherwise. Set it BEFORE the DB write so concurrent upserts
            # inherit the state even if they interleave.
            if chunk_version is None and except_chunk_version is None:
                key = f"{self.collection_name}:{document_id}"
                if state == ChunkState.LIVE:
                    type(self)._doc_state_overrides.pop(key, None)
                else:
                    type(self)._doc_state_overrides[key] = state
            updated = await self.vector_db.update_properties_by_filter(
                self.collection_name, filters, {"state": state}
            )
        logger.info(
            f"Set state={state} on {updated} chunk(s) of document {document_id}"
            + (f" version {chunk_version}" if chunk_version is not None else "")
            + (
                f" except version {except_chunk_version}"
                if except_chunk_version is not None
                else ""
            )
        )
        return updated

    async def as_the_agent_saw(
        self, passages: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Passages fetched by id, with the neighbours a search gives them (Q4): the
        checkup's judge reads what the agent read, so a detail from a neighbour isn't
        judged invented."""
        if not settings.KNOWLEDGE_AGENT.NEIGHBOUR_CHUNKS or not passages:
            return passages
        return await self._with_neighbours(passages)

    async def _with_neighbours(
        self, passages: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Each passage with its short neighbours on the same page (Q4).

        The page reader cuts pages into fragments: "Dr Priti Udhay" is a chunk of its
        own before "Head - Oculoplasty & Aesthetic Services", "Call Us 95949 04015"
        sits in the navigation, a list's items are one chunk each. The question's
        words land on one fragment and the answer is next to it. Walking up to
        NEIGHBOUR_REACH chunks each way, a neighbour joins when the found chunk is
        short or the neighbour is, and the walk stops at the first that doesn't.
        Never fails a search: if the neighbours can't be read, the passages go as
        they are.
        """
        chunks_at = getattr(self.vector_db, "chunks_at", None)
        if chunks_at is None:
            return passages
        wanted: Dict[str, List[int]] = {}
        for p in passages:
            if not p["document_id"]:
                continue
            around = [
                p["chunk_index"] + d
                for d in range(-NEIGHBOUR_REACH, NEIGHBOUR_REACH + 1)
                if d and p["chunk_index"] + d >= 0
            ]
            wanted.setdefault(p["document_id"], []).extend(around)
        try:
            found = await chunks_at(
                collection_name=self.collection_name,
                wanted={d: sorted(set(i)) for d, i in wanted.items()},
            )
        except Exception:
            return passages
        at = {
            (str(c.get("document_id") or ""), int(c.get("chunk_index") or 0)): c
            for c in found
        }
        out = []
        for p in passages:
            short = len(p["text"]) < SHORT_HIT_CHARS
            before: List[str] = []
            after: List[str] = []
            for step, side in ((-1, before), (1, after)):
                for d in range(1, NEIGHBOUR_REACH + 1):
                    c = at.get((p["document_id"], p["chunk_index"] + step * d))
                    text = (c or {}).get("text") or ""
                    if not text or not (short or len(text) < SHORT_NEIGHBOUR_CHARS):
                        break
                    side.append(text)
            if not before and not after:
                out.append(p)
                continue
            text = "\n".join([*reversed(before), p["text"], *after])
            out.append({**p, "text": text[:NEIGHBOUR_MAX_CHARS]})
        return out

    @staticmethod
    def _to_passage(hit: Dict[str, Any]) -> Dict[str, Any]:
        """
        Normalise a raw Weaviate hit into the passage shape the agent and admin API use.
        """
        return {
            "chunk_id": hit["id"],
            "document_id": str(hit.get("document_id") or ""),
            "document_title": hit.get("document_title") or "",
            "chunk_index": int(hit.get("chunk_index") or 0),
            "text": hit.get("text") or "",
            "char_start": int(hit.get("char_start") or 0),
            "char_end": int(hit.get("char_end") or 0),
            "page_from": int(hit.get("page_from") or 0),
            "page_to": int(hit.get("page_to") or 0),
            "section_path": hit.get("section_path") or "",
            "source_url": hit.get("source_url") or "",
            "language": hit.get("language") or "",
            "token_count": int(hit.get("token_count") or 0),
            "chapter_id": hit.get("chapter_id") or "",
            "chapter_title": hit.get("chapter_title") or "",
            "similarity": round(float(hit.get("similarity", 0.0)), 4),
        }

    async def list_ids(
        self, limit: int = 200, after: Optional[str] = None
    ) -> List[str]:
        """
        One page of indexed chunk ids, for RECONCILIATION by ally-be.

        Every other read here is keyed by an id the caller already holds, which by
        construction cannot surface an object the caller has FORGOTTEN. That leaves one
        drift mode with no detection path: a vector whose Postgres row was hard-deleted.
        Nothing removes it — a document delete calls delete_document_chunks, but a row
        that vanished outright never triggered anything — so it lingers, still occupying
        a top-k slot a real passage needed.
        """
        return await self.vector_db.list_document_ids(
            self.collection_name, limit=limit, after=after
        )

    async def get(self, chunk_id: str) -> Optional[Dict[str, Any]]:
        """
        One indexed chunk. Backs citation resolution in the admin log and debugging.
        """
        try:
            document = await self.vector_db.get_document_by_id(
                self.collection_name, chunk_id, include_vector=False
            )
        except Exception:
            return None
        return self._to_passage({**document, "id": str(document.get("id", chunk_id))})
