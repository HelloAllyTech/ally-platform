from asyncio import Semaphore
from typing import Any, Dict, List, Optional

import weaviate.classes as wvc
from weaviate.classes.query import Filter
from weaviate.client import WeaviateAsyncClient
from weaviate.collections.classes.grpc import MetadataQuery
from weaviate.collections.classes.internal import QueryReturn
from weaviate.exceptions import (
    AuthenticationFailedException,
    UnexpectedStatusCodeError,
    WeaviateConnectionError,
    WeaviateInsertManyAllFailedError,
)

from app.core.config import settings
from app.core.embeddings.base import BaseEmbeddingService
from app.core.vector_db.base import VectorDB
from app.core.vector_db.constants import VectorDBCollectionNames
from app.exceptions.custom_exceptions import (
    DocumentNotFoundException,
    EmbeddingFailedException,
    VectorDBDeleteFailedException,
    VectorDBFetchFailedException,
    VectorDBInsertFailedException,
    VectorDBSearchFailedException,
    VectorDBUpdateFailedException,
)
from app.utils.logger import get_logger

logger = get_logger(__name__)


def _build_property_filter(filters: Optional[Dict[str, Any]]):
    """
    Build a Weaviate filter from a plain {property: value} dict, ANDing the conditions.

    A LIST, TUPLE or SET value means "any of these", built as an OR of equalities rather
    than as `contains_any`. Same primitive `delete_by_filter` already trusts for exact
    document_id matching, so a set-membership filter is exactly as precise as the delete
    that pairs with it — `contains_any` on a word-tokenised TEXT property would be a
    second, subtly different notion of equality.

    This exists because "any of these ids" has to be a PRE-filter. Applied after the
    search instead, a restriction cannot merely narrow the result — it starves it: the
    engine ranks the whole collection, hands back its global top-k, and the passage that
    was the best match *within the allowed set* is simply not in that window. A scoped
    search that silently returns nothing (or, worse, gets widened by a caller who
    compensates with a bigger k) is the failure this prevents.

    An EMPTY collection raises rather than being dropped. Dropping it would widen the
    query to the whole collection, the opposite of what the caller asked for, and is
    precisely how a corpus boundary leaks — one consumer's material answering another
    consumer's question. `None` is different and is still skipped: that means "no
    restriction on this property" and is how an optional filter is expressed.
    """
    if not filters:
        return None

    conditions = []
    for key, value in filters.items():
        if value is None:
            continue
        if isinstance(value, (list, tuple, set)):
            allowed = list(value)
            if not allowed:
                raise ValueError(
                    f"Filter '{key}' was given an empty set of allowed values. That "
                    "matches nothing, and treating it as no filter would widen the "
                    "search instead of narrowing it."
                )
            conditions.append(
                Filter.any_of([Filter.by_property(key).equal(v) for v in allowed])
            )
        else:
            conditions.append(Filter.by_property(key).equal(value))

    if not conditions:
        return None
    return conditions[0] if len(conditions) == 1 else Filter.all_of(conditions)


def _cosine(a: List[float], b: List[float]) -> float:
    """Cosine similarity of two vectors (0 when either is empty)."""
    dot = sum(x * y for x, y in zip(a, b))
    na = sum(x * x for x in a) ** 0.5
    nb = sum(y * y for y in b) ** 0.5
    return dot / (na * nb) if na and nb else 0.0


class WeaviateDB(VectorDB):
    #: Objects fetched per page by `update_properties_by_filter`. Weaviate has no
    #: update-by-filter, so that sweep is a paged read plus one update per object; a
    #: failure costs one page of retries.
    UPDATE_PAGE_SIZE = 200

    #: Refuse rather than rewrite beyond this many objects. Comfortably above any
    #: legitimate caller (ally-be caps a document at 3000 chunks), so reaching it means
    #: the filter matched far more than the caller meant.
    UPDATE_MAX_OBJECTS = 10_000

    def __init__(
        self, client: WeaviateAsyncClient, embedding_service: BaseEmbeddingService
    ) -> None:
        self.embedding_service = embedding_service
        self._semaphore = Semaphore(settings.WEAVIATE.CONCURRENT_REQUESTS)
        super().__init__(client)

    async def similarity_search(
        self, vector: List[float], top_k: int = 1
    ) -> QueryReturn:
        """
        Perform a similarity search in the vector database using the provided vector.

        This method retrieves the "CONVERSATIONS" collection from the
        Weaviate client and executes a near vector query to find the
        top_k most similar items. The search request includes
        metadata retrieval with a certainty score.

        Parameters:
            vector (List[float]): The embedding vector to search for similar items.
            top_k (int, optional): The maximum number of similar results to return.
            Defaults to 1.

        Returns:
            QueryReturn: The result of the similarity search, including the matching
            items and associated metadata.

        Raises:
            VectorDBSearchFailedException: If a connection or authentication error
            occurs while querying Weaviate.
        """
        collection = self.client.collections.get(VectorDBCollectionNames.CONVERSATIONS)

        try:
            async with self._semaphore:
                return await collection.query.near_vector(
                    near_vector=vector,
                    limit=top_k,
                    return_metadata=wvc.query.MetadataQuery(certainty=True),
                )

        except WeaviateConnectionError as e:
            logger.exception(f"Weaviate connection error: {type(e).__name__}")
            raise VectorDBSearchFailedException(
                "Weaviate connection error. Please try again later."
            ) from e

        except AuthenticationFailedException as e:
            logger.exception(f"Weaviate authentication error: {type(e).__name__}")
            raise VectorDBSearchFailedException(
                "Weaviate authentication failed. Please try again later."
            ) from e

    async def fetch_relevant_conversations(
        self, query: str, top_k: int = 1
    ) -> QueryReturn:
        """
        Fetches the most relevant conversations from Weaviate for the given query.

        This function generates an embedding for the provided query
        using the embedding service, and then performs a similarity
        search in Weaviate to retrieve the top matching conversations.

        Parameters:
            query (str): The query string to search for relevant conversations.
            top_k (int, optional): The maximum number of conversations to return.
            Defaults to 1.

        Returns:
            QueryReturn: The result of the similarity search, which includes the most
            relevant conversations and associated metadata.

        Raises:
            VectorDBFetchFailedException: If the embedding generation fails or if the
            similarity search encounters an error.
        """
        try:
            vector = await self.embedding_service.embed(query)

            logger.info("Fetching relevant conversations for query")
            return await self.similarity_search(vector, top_k)

        except EmbeddingFailedException as e:
            raise VectorDBFetchFailedException(
                "Embedding failed. Please try again later."
            ) from e

        except VectorDBSearchFailedException as e:
            raise VectorDBFetchFailedException(
                "Weaviate search failed. Please try again later."
            ) from e

    async def create_document(
        self,
        collection_name: str,
        document_data: Dict[str, Any],
        vector: List[float],
        document_id: str,
    ) -> str:
        """
        Create a new document in the Weaviate database.

        Parameters:
            collection_name (str): Name of the collection to store the document in.
            document_data (Dict[str, Any]): Data to be stored in the document.
            vector (List[float]): The embedding vector for the document.
            document_id (str): UUID to use as the document ID.

        Returns:
            str: The UUID of the created document.

        Raises:
            VectorDBInsertFailedException: If document insertion fails.
        """
        try:
            # Get the collection
            collection = self.client.collections.get(collection_name)

            # Create the document with the specified UUID
            async with self._semaphore:
                result_id = await collection.data.insert(
                    properties=document_data, vector=vector, uuid=document_id
                )

            # Return the UUID of the created document
            return str(result_id)

        except UnexpectedStatusCodeError as e:
            if "already exists" in str(e):
                logger.warning(
                    f"Document with ID {document_id} already exists, returning ID."
                )
                return document_id
            logger.exception(
                f"Failed to create document due to unexpected status code: {e}"
            )
            raise VectorDBInsertFailedException("Failed to create document") from e
        except Exception as e:
            logger.exception(f"Failed to create document: {type(e).__name__}")
            raise VectorDBInsertFailedException("Failed to create document") from e

    async def create_documents_bulk(
        self,
        collection_name: str,
        documents: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Insert many objects in one round trip. See VectorDB.create_documents_bulk.

        Two things worth knowing about `insert_many`:

        * It does NOT raise on per-object failure. The returned BatchObjectReturn
          carries an
          `errors` mapping keyed by the object's INDEX in the submitted list, and
          callers that ignore it get silent data loss. So the errors are translated back
          to ids here, which is the only identifier the caller reasons in.
        * It is an upsert only in the sense that a duplicate UUID is reported as a
          per-object
          error, not silently merged. Callers re-indexing a document therefore delete
          the old generation first (delete_by_filter) rather than relying on overwrite
          semantics.

        An object with an empty vector is rejected before the request rather than
        written: these collections are created with vectorizer_config=none, so Weaviate
        will not generate one, and a vector-less object is accepted, stored, and then
        never returned by any similarity search. That failure is invisible until someone
        asks the question the chunk would have answered, which is exactly the kind of
        silence worth spending a guard on.
        """
        if not documents:
            return {"succeeded": [], "failed": []}

        failed: List[Dict[str, str]] = []
        writable: List[Dict[str, Any]] = []

        for doc in documents:
            doc_id = str(doc.get("id", ""))
            if not doc.get("vector"):
                failed.append(
                    {
                        "id": doc_id,
                        "error": (
                            "missing embedding vector — the object would be stored "
                            "but never retrievable, since this collection has no "
                            "vectorizer"
                        ),
                    }
                )
                continue
            writable.append(doc)

        if not writable:
            return {"succeeded": [], "failed": failed}

        try:
            collection = self.client.collections.get(collection_name)

            batch = [
                wvc.data.DataObject(
                    uuid=str(doc["id"]),
                    properties=doc["properties"],
                    vector=doc["vector"],
                )
                for doc in writable
            ]

            async with self._semaphore:
                result = await collection.data.insert_many(batch)

        except WeaviateInsertManyAllFailedError as e:
            # The client raises instead of returning when EVERY object fails, which
            # would otherwise turn a per-object result into a whole-request exception.
            # Translate it back into the per-object contract: the caller tracks progress
            # per chunk, so an all-failed batch has to look like N failures, not one
            # unexplained error, or its retry bookkeeping silently loses the batch.
            logger.error(f"Bulk insert: all {len(writable)} object(s) failed")
            failed.extend({"id": str(doc["id"]), "error": str(e)} for doc in writable)
            return {"succeeded": [], "failed": failed}

        except Exception as e:
            logger.exception(f"Bulk insert failed: {type(e).__name__}")
            raise VectorDBInsertFailedException("Failed to bulk insert documents")

        # `errors` is keyed by position in the submitted batch; map it back to ids so
        # the caller never has to reason about our batching.
        errors = getattr(result, "errors", None) or {}
        succeeded: List[str] = []
        for index, doc in enumerate(writable):
            doc_id = str(doc["id"])
            error = errors.get(index)
            if error is None:
                succeeded.append(doc_id)
            else:
                message = getattr(error, "message", None) or str(error)
                logger.warning(f"Bulk insert rejected one object in {collection_name}")
                failed.append({"id": doc_id, "error": message})

        return {"succeeded": succeeded, "failed": failed}

    async def delete_by_filter(
        self,
        collection_name: str,
        filters: Dict[str, Any],
    ) -> int:
        """
        Delete every object matching property equality filters. See
        VectorDB.delete_by_filter.

        The empty-filter guard is a ValueError raised BEFORE touching Weaviate, not a
        silent no-op: `delete_many` with a match-everything filter would empty the
        collection, and a caller that passed an accidentally-empty dict (a None document
        id stringified away, say) deserves an exception rather than a successful-looking
        wipe.
        """
        conditions = [
            Filter.by_property(key).equal(value)
            for key, value in (filters or {}).items()
            if value is not None
        ]
        if not conditions:
            raise ValueError(
                "delete_by_filter requires at least one non-null filter; an empty "
                "filter would match every object in the collection"
            )

        try:
            collection = self.client.collections.get(collection_name)
            where = conditions[0] if len(conditions) == 1 else Filter.all_of(conditions)

            async with self._semaphore:
                result = await collection.data.delete_many(where=where)

            # `failed` is non-zero when some matches could not be removed. Reported
            # rather than swallowed: the caller re-indexing a document needs to know the
            # old generation may still be retrievable, or it will serve duplicate
            # citations from two versions.
            failed_count = int(getattr(result, "failed", 0) or 0)
            if failed_count:
                logger.error(
                    f"delete_by_filter left {failed_count} object(s) "
                    f"in {collection_name}"
                )
            return int(getattr(result, "successful", 0) or 0)

        except Exception as e:
            logger.exception(f"delete_by_filter failed: {type(e).__name__}")
            raise VectorDBDeleteFailedException("Failed to delete documents by filter")

    async def get_document_by_id(
        self, collection_name: str, document_id: str, include_vector: bool = True
    ) -> Dict[str, Any]:
        """
        Get a document by its ID from the Weaviate database.

        Parameters:
            collection_name (str): Name of the collection to retrieve the document from.
            document_id (str): ID of the document to retrieve.
            include_vector (bool): Whether to include the vector in the response.

        Returns:
            Dict[str, Any]: The document data.

        Raises:
            DocumentNotFoundException: If the document is not found.
        """
        try:
            # Get the collection
            collection = self.client.collections.get(collection_name)

            # Get the document
            async with self._semaphore:
                result = await collection.query.fetch_objects(
                    limit=1,
                    filters=wvc.query.Filter.by_id().equal(document_id),
                    include_vector=include_vector,
                )

            if not result.objects or len(result.objects) == 0:
                raise DocumentNotFoundException(
                    f"Document with ID {document_id} not found"
                )

            # Extract document properties
            obj = result.objects[0]
            document = {"id": obj.uuid, **obj.properties}

            # Include vector if requested and available
            if include_vector and obj.vector:
                document["vector"] = obj.vector

            return document

        except DocumentNotFoundException as e:
            # Re-raise DocumentNotFoundException
            raise e
        except Exception as e:
            logger.exception(f"Failed to get document: {type(e).__name__}")
            raise DocumentNotFoundException(f"Document with ID {document_id} not found")

    async def update_properties_by_filter(
        self,
        collection_name: str,
        filters: Dict[str, Any],
        properties: Dict[str, Any],
        exclude: Optional[Dict[str, Any]] = None,
    ) -> int:
        """
        Merge properties into every object matching a filter. See
        VectorDB.update_properties_by_filter.

        `exclude` is applied with `not_equal`, which matches objects where the property
        is null (the P0 state spike), so "every version but 3" includes the pre-011
        objects that carry no chunk_version. It only narrows: it never counts as the
        required equality filter.

        Weaviate has no update-by-filter, so this collects the matching ids and then
        updates them one at a time. `data.update` is a MERGE — properties left out are
        untouched — and no vector is passed, so the embedding is preserved.

        Ids are collected FIRST, and paged with `offset` rather than the `after` cursor.
        Both parts are deliberate. The cursor is the paging mode that cannot be joined
        to a filter, and every use of this method is filtered by definition. Collecting
        before writing means the page boundaries are decided against one consistent read
        rather than against a set being mutated underneath the sweep; page-then-write
        walks a moving target, and an object skipped that way silently keeps the
        properties it used to have.

        `UPDATE_MAX_OBJECTS` bounds the collection phase. It sits well above any
        legitimate caller — ally-be caps a document at 3000 chunks — so reaching it
        means the filter matched something far wider than intended, and refusing beats
        rewriting a corpus.
        """
        conditions = [
            Filter.by_property(key).equal(value)
            for key, value in (filters or {}).items()
            if value is not None
        ]
        if not conditions:
            raise ValueError(
                "update_properties_by_filter requires at least one non-null filter; an "
                "empty filter would rewrite every object in the collection"
            )
        if not properties:
            raise ValueError(
                "update_properties_by_filter requires at least one property to write"
            )

        conditions += [
            Filter.by_property(key).not_equal(value)
            for key, value in (exclude or {}).items()
            if value is not None
        ]
        where = conditions[0] if len(conditions) == 1 else Filter.all_of(conditions)
        updated = 0

        try:
            collection = self.client.collections.get(collection_name)

            ids: List[str] = []
            offset = 0
            while True:
                async with self._semaphore:
                    page = await collection.query.fetch_objects(
                        limit=self.UPDATE_PAGE_SIZE,
                        offset=offset,
                        filters=where,
                        return_properties=[],
                    )
                if not page.objects:
                    break

                ids.extend(str(obj.uuid) for obj in page.objects)
                if len(page.objects) < self.UPDATE_PAGE_SIZE:
                    break
                if len(ids) >= self.UPDATE_MAX_OBJECTS:
                    raise ValueError(
                        f"update_properties_by_filter matched more than "
                        f"{self.UPDATE_MAX_OBJECTS} objects in {collection_name}; "
                        "refusing to continue"
                    )
                offset += self.UPDATE_PAGE_SIZE

            for object_id in ids:
                async with self._semaphore:
                    await collection.data.update(uuid=object_id, properties=properties)
                updated += 1

            return updated

        except Exception as e:
            logger.exception(
                f"update_properties_by_filter failed after {updated} update(s): "
                f"{type(e).__name__}"
            )
            # The count is logged before raising: a partial update leaves the collection
            # in a mixed state, and the caller needs to know a retry is a resume rather
            # than a fresh start.
            raise VectorDBUpdateFailedException("Failed to update documents by filter")

    async def update_document(
        self,
        collection_name: str,
        document_id: str,
        document_data: Dict[str, Any],
        vector: List[float],
    ) -> None:
        """
        Update an existing document in the Weaviate database.

        Parameters:
            collection_name (str): Name of the collection containing the document.
            document_id (str): ID of the document to update.
            document_data (Dict[str, Any]): Updated data for the document.
            vector (List[float]): Updated embedding vector.

        Raises:
            VectorDBUpdateFailedException: If the document update fails.
        """
        try:
            # Get the collection
            collection = self.client.collections.get(collection_name)

            # Update the document directly without checking existence
            async with self._semaphore:
                await collection.data.update(
                    uuid=document_id, properties=document_data, vector=vector
                )

        except Exception as e:
            logger.exception(f"Failed to update document: {type(e).__name__}")
            raise VectorDBUpdateFailedException("Failed to update document")

    async def delete_document(self, collection_name: str, document_id: str) -> None:
        """
        Delete a document from the Weaviate database.

        Parameters:
            collection_name (str): Name of the collection containing the document.
            document_id (str): ID of the document to delete.

        Raises:
            VectorDBDeleteFailedException: If the document deletion fails.
        """
        try:
            # Get the collection
            collection = self.client.collections.get(collection_name)

            # Delete the document
            async with self._semaphore:
                await collection.data.delete_by_id(document_id)

        except Exception as e:
            logger.exception(f"Failed to delete document: {type(e).__name__}")
            raise VectorDBDeleteFailedException("Failed to delete document")

    async def list_document_ids(
        self,
        collection_name: str,
        limit: int = 200,
        after: Optional[str] = None,
    ) -> List[str]:
        """
        One page of object UUIDs. See VectorDB.list_document_ids.

        `return_properties=[]` keeps this to ids on the wire — a reconciliation sweep
        over a whole collection has no use for properties, and fetching them would
        multiply the payload for nothing.
        """
        try:
            collection = self.client.collections.get(collection_name)

            async with self._semaphore:
                result = await collection.query.fetch_objects(
                    limit=limit,
                    after=after,
                    return_properties=[],
                )

            return [str(obj.uuid) for obj in result.objects]

        except Exception as e:
            logger.exception(f"list_document_ids failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to list document ids")

    async def search_documents(
        self,
        collection_name: str,
        query: str,
        limit: int = 10,
        filters: Optional[Dict[str, Any]] = None,
        include_vector: bool = False,
    ) -> Dict[str, Any]:
        """
        Search for documents in the vector database based on a query string.

        Args:
            collection_name: Name of the collection to search in
            query: Query string to search for
            limit: Maximum number of results to return
            filters: Optional filters to apply to the search
            include_vector: Whether to include the vector in the response

        Returns:
            Dictionary containing the search results
        """
        try:
            # Get the collection
            collection = self.client.collections.get(collection_name)

            # Generate vector embedding for the query
            vector = await self.embedding_service.embed(query)

            # Build query filters if provided
            query_filters = None
            if filters:
                # Check if we have document IDs to filter by
                if "id" in filters:
                    doc_ids = filters.pop("id")

                    # Handle single ID or list of IDs
                    if isinstance(doc_ids, list):
                        if len(doc_ids) == 1:
                            id_filter = Filter.by_id().equal(doc_ids[0])
                        else:
                            # For multiple IDs, create OR conditions
                            id_conditions = [
                                Filter.by_id().equal(doc_id) for doc_id in doc_ids
                            ]
                            id_filter = Filter.any_of(id_conditions)
                    else:
                        id_filter = Filter.by_id().equal(doc_ids)

                    # Start with ID filter
                    query_filters = id_filter

                # Process other filters
                if filters:
                    filter_conditions = []
                    for key, value in filters.items():
                        if isinstance(value, list):
                            # For list values (like tags), check if any value matches
                            # Create individual filter conditions for each value
                            or_conditions = [
                                Filter.by_property(key).equal(item) for item in value
                            ]
                            if or_conditions:
                                # For a single item, just add it directly
                                if len(or_conditions) == 1:
                                    filter_conditions.append(or_conditions[0])
                                else:
                                    # For multiple items, use a list of conditions
                                    # with Filter.any_of
                                    filter_conditions.append(
                                        Filter.any_of(or_conditions)
                                    )
                        else:
                            # For single values
                            filter_conditions.append(
                                Filter.by_property(key).equal(value)
                            )

                    # Combine all conditions with AND
                    if filter_conditions:
                        property_filter = (
                            filter_conditions[0]
                            if len(filter_conditions) == 1
                            else Filter.all_of(filter_conditions)
                        )

                        # Combine with ID filter if it exists
                        if query_filters:
                            query_filters = Filter.all_of(
                                [query_filters, property_filter]
                            )
                        else:
                            query_filters = property_filter

            # Aggregation calls: one for total count, one for category breakdown.
            async with self._semaphore:
                # Get total count. This is a separate call because a grouped aggregation
                # omits any documents where the grouped-by property is not set.
                total_agg_result = await collection.aggregate.near_vector(
                    near_vector=vector,
                    filters=query_filters,
                    distance=settings.REFERENCE_DOCUMENTS_DISTANCE_THRESHOLD,
                )
                total = total_agg_result.total_count

                # Get category breakdown
                cat_agg_result = await collection.aggregate.near_vector(
                    near_vector=vector,
                    filters=query_filters,
                    distance=settings.REFERENCE_DOCUMENTS_DISTANCE_THRESHOLD,
                    group_by="category",
                )
                categories = {}
                for group in cat_agg_result.groups:
                    category_name = group.grouped_by.value
                    category_count = group.total_count
                    categories[category_name] = category_count

            # Execute the main query with the appropriate parameters
            async with self._semaphore:
                result = await collection.query.near_vector(
                    near_vector=vector,
                    limit=limit,
                    filters=query_filters,
                    include_vector=include_vector,
                    distance=settings.REFERENCE_DOCUMENTS_DISTANCE_THRESHOLD,
                    return_metadata=MetadataQuery(
                        distance=True
                    ),  # Correctly specify metadata to return
                )
            # Process the results
            documents = []
            for obj in result.objects:
                document = {
                    "id": str(obj.uuid),  # Convert UUID to string
                    **obj.properties,
                }

                # Add distance score (similarity score)
                if obj.metadata and obj.metadata.distance is not None:
                    document["score"] = (
                        1.0 - obj.metadata.distance
                    )  # Convert distance to similarity score
                else:
                    document["score"] = None

                if include_vector and obj.vector:
                    document["vector"] = obj.vector
                documents.append(document)

            # Return the search results
            return {
                "documents": documents,
                "total": total if total is not None else len(documents),
                "categories": categories,
            }
        except Exception as e:
            logger.exception(f"Failed to search documents: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to search documents")

    @staticmethod
    def _build_condition(entry: Dict[str, Any]):
        """
        Turn one declarative condition from `any_of` into a Weaviate filter.

        Deliberately a CLOSED set of two operators rather than a general expression
        language. This is reached from the audience filter on the request path, and the
        one failure that must be impossible is a condition that quietly evaluates to
        "everything" — so an entry naming no property, or an operator this does not
        implement, raises instead of degrading into a match-all.
        """
        prop = entry.get("property")
        if not prop:
            raise ValueError("an any_of condition must name a property")

        if "equal" in entry:
            return Filter.by_property(prop).equal(entry["equal"])
        if "contains_any" in entry:
            values = entry["contains_any"] or []
            if not values:
                # `contains_any([])` is accepted by the client and matches nothing, but
                # spelling it out here keeps the intent readable at the call site.
                raise ValueError(
                    f"contains_any on '{prop}' was given no values; pass an empty "
                    "any_of list to mean 'match nothing' instead"
                )
            return Filter.by_property(prop).contains_any(values)

        raise ValueError(
            f"unsupported any_of condition for '{prop}': expected 'equal' or "
            "'contains_any'"
        )

    async def near_vector_search(
        self,
        collection_name: str,
        vector: List[float],
        limit: int = 10,
        min_similarity: float = 0.0,
        filters: Optional[Dict[str, Any]] = None,
        any_of: Optional[List[Dict[str, Any]]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Similarity search from a caller-supplied vector. See
        VectorDB.near_vector_search.

        Weaviate returns DISTANCE; with the cosine metric, similarity = 1 - distance.
        The conversion happens here so callers only ever reason in similarity, which is
        what the standalone roadmap app's threshold (0.5) was expressed in.
        """
        # An `any_of` that came in EMPTY is answered before any I/O. It means the caller
        # computed a disjunction that nothing can satisfy — an audience matching no
        # documents, say — and the one thing that must not happen is falling through to
        # an unfiltered search. `None` (no disjunction asked for) is a different case
        # continues below.
        if any_of is not None and not any_of:
            return []

        try:
            collection = self.client.collections.get(collection_name)

            query_filters = _build_property_filter(filters)

            if any_of:
                disjunction = Filter.any_of(
                    [self._build_condition(entry) for entry in any_of]
                )
                query_filters = (
                    disjunction
                    if query_filters is None
                    else Filter.all_of([query_filters, disjunction])
                )

            # A similarity floor is a distance ceiling.
            max_distance = 1.0 - min_similarity

            async with self._semaphore:
                result = await collection.query.near_vector(
                    near_vector=vector,
                    limit=limit,
                    filters=query_filters,
                    distance=max_distance,
                    return_metadata=MetadataQuery(distance=True),
                )

            hits: List[Dict[str, Any]] = []
            for obj in result.objects:
                distance = getattr(obj.metadata, "distance", None)
                similarity = 1.0 - distance if distance is not None else 0.0
                hits.append(
                    {"id": str(obj.uuid), "similarity": similarity, **obj.properties}
                )
            return hits

        except Exception as e:
            logger.exception(f"near_vector_search failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to run similarity search")

    async def hybrid_search(
        self,
        collection_name: str,
        query: str,
        vector: List[float],
        limit: int = 10,
        min_similarity: float = 0.0,
        alpha: float = 0.5,
        filters: Optional[Dict[str, Any]] = None,
        any_of: Optional[List[Dict[str, Any]]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Keyword (BM25) and vector search in one query (Q4: 28 of 40 in-data misses
        were search misses, many on exact names, numbers and products).

        Weaviate's fused score is normalised within the result set (its best is
        always 1.0), so it can't stand in for similarity: every threshold downstream
        (the decline gate, the selection band) is cosine. Each hit keeps its cosine
        similarity, from its own vector, and a strong keyword match is lifted to its
        fused score times the set's best cosine when that is higher, so it ranks
        and is kept beside the vector matches. The similarity floor applies as in
        `near_vector_search`.
        """
        if any_of is not None and not any_of:
            return []
        try:
            collection = self.client.collections.get(collection_name)
            query_filters = _build_property_filter(filters)
            if any_of:
                disjunction = Filter.any_of(
                    [self._build_condition(entry) for entry in any_of]
                )
                query_filters = (
                    disjunction
                    if query_filters is None
                    else Filter.all_of([query_filters, disjunction])
                )
            async with self._semaphore:
                result = await collection.query.hybrid(
                    query=query,
                    vector=vector,
                    alpha=alpha,
                    limit=limit,
                    filters=query_filters,
                    # chapter_title (assistant book P2): empty on chunks with no
                    # chapter, so bare-text assistants score exactly as before.
                    query_properties=[
                        "text",
                        "document_title",
                        "section_path",
                        "chapter_title",
                    ],
                    fusion_type=wvc.query.HybridFusion.RELATIVE_SCORE,
                    include_vector=True,
                    return_metadata=MetadataQuery(score=True),
                )
            rows = []
            for obj in result.objects:
                own = (
                    obj.vector.get("default") if isinstance(obj.vector, dict) else None
                )
                rows.append(
                    (
                        obj,
                        _cosine(vector, own) if own else 0.0,
                        float(getattr(obj.metadata, "score", 0.0) or 0.0),
                    )
                )
            best = max((cos for _, cos, _ in rows), default=0.0)
            hits: List[Dict[str, Any]] = []
            for obj, cos, fused in rows:
                similarity = max(cos, fused * best)
                if similarity < min_similarity:
                    continue
                hits.append(
                    {
                        "id": str(obj.uuid),
                        "similarity": similarity,
                        "vector_similarity": cos,
                        **obj.properties,
                    }
                )
            hits.sort(key=lambda h: h["similarity"], reverse=True)
            return hits
        except Exception as e:
            logger.exception(f"hybrid_search failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to run hybrid search")

    async def chunks_at(
        self,
        collection_name: str,
        wanted: Dict[str, List[int]],
    ) -> List[Dict[str, Any]]:
        """The chunks at these positions, by document id (Q4 neighbour chunks): one
        query for every document's positions."""
        if not wanted:
            return []
        try:
            collection = self.client.collections.get(collection_name)
            per_doc = [
                Filter.by_property("document_id").equal(doc)
                & Filter.by_property("chunk_index").contains_any(indexes)
                # Only live neighbours (assistant book P2): a staged or retired
                # chunk at the same position must never be joined to a hit.
                & Filter.by_property("state").equal("live")
                for doc, indexes in wanted.items()
                if indexes
            ]
            if not per_doc:
                return []
            limit = sum(len(i) for i in wanted.values())
            async with self._semaphore:
                result = await collection.query.fetch_objects(
                    filters=per_doc[0] if len(per_doc) == 1 else Filter.any_of(per_doc),
                    limit=limit,
                )
            return [{"id": str(o.uuid), **o.properties} for o in result.objects]
        except Exception as e:
            logger.exception(f"chunks_at failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to read neighbouring chunks")

    # ---- Context Library primitives -------------------------------------------------
    #
    # The methods below serve app/core/context_library. They are additive: nothing above
    # calls them, and they leave the single-vector methods' behaviour untouched. Unlike
    # those, they take the collection name as caller data — a Context Library collection
    # is created on demand per versioned name — so the caller (ContextChunkService)
    # validates every name against CONTEXT_COLLECTION_PATTERN before it reaches here.

    async def collection_exists(self, collection_name: str) -> bool:
        """
        Whether a collection exists.

        Raised as VectorDBSearchFailedException on failure rather than answered False:
        "cannot reach Weaviate" read as "no such collection" would turn an outage into
        an empty result, and the caller would report that the index holds nothing.
        """
        try:
            async with self._semaphore:
                return bool(await self.client.collections.exists(collection_name))
        except Exception as e:
            logger.exception(f"collection_exists failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to check the collection")

    async def ensure_collection(
        self, collection_name: str, **create_kwargs: Any
    ) -> bool:
        """
        Create a collection unless it already exists. Returns True when this call
        created it.

        Idempotent under a race: two writers can both see "missing" and both try to
        create. The loser's create fails, so a failed create is followed by a second
        existence check, and only a collection that is STILL missing is an error.

        Creating explicitly matters because Weaviate's auto-schema would otherwise
        create a missing collection on first insert with an inferred configuration — no
        named vectors, default tokenisation — which retrieval would then silently run
        against.
        """
        if await self.collection_exists(collection_name):
            return False
        try:
            async with self._semaphore:
                await self.client.collections.create(
                    name=collection_name, **create_kwargs
                )
            logger.info(f"Created collection {collection_name}")
            return True
        except Exception as e:
            if await self.collection_exists(collection_name):
                logger.info(f"Collection {collection_name} was created concurrently")
                return False
            logger.exception(f"ensure_collection failed: {type(e).__name__}")
            raise VectorDBInsertFailedException("Failed to create the collection")

    async def delete_collection(self, collection_name: str) -> bool:
        """
        Drop a whole collection. Returns False when it did not exist.

        No guard lives here beyond existence: the confirmation that a caller really
        meant this collection is the service's job, which knows what a legitimate name
        looks like.
        """
        if not await self.collection_exists(collection_name):
            return False
        try:
            async with self._semaphore:
                await self.client.collections.delete(collection_name)
            return True
        except Exception as e:
            logger.exception(f"delete_collection failed: {type(e).__name__}")
            raise VectorDBDeleteFailedException("Failed to delete the collection")

    async def insert_with_named_vectors(
        self,
        collection_name: str,
        documents: List[Dict[str, Any]],
    ) -> Dict[str, Any]:
        """
        Insert-or-replace many objects that carry NAMED vectors, in one round trip.

        Each document is ``{"id", "properties", "vectors": {name: vector}}``. Returns
        ``{"succeeded": [id], "failed": [{"id", "error"}]}`` — the same per-object
        contract as `create_documents_bulk`, for the same reason: `insert_many` reports
        per-object errors by batch INDEX instead of raising, so they are mapped back to
        ids here or they are lost.

        Batch import overwrites an existing object with the same UUID, which is what
        makes this an upsert: the caller uses its own row id as the object UUID.

        A document with no non-empty vector at all is refused before the request. These
        collections have no vectorizer, so such an object would be stored, match BM25,
        and never be reachable by any vector retriever — a silent half-indexed state.
        """
        if not documents:
            return {"succeeded": [], "failed": []}

        failed: List[Dict[str, str]] = []
        writable: List[Dict[str, Any]] = []
        for doc in documents:
            vectors = {
                name: vector
                for name, vector in (doc.get("vectors") or {}).items()
                if vector
            }
            if not vectors:
                failed.append(
                    {"id": str(doc.get("id", "")), "error": "missing embedding vectors"}
                )
                continue
            writable.append({**doc, "vectors": vectors})

        if not writable:
            return {"succeeded": [], "failed": failed}

        try:
            collection = self.client.collections.get(collection_name)
            batch = [
                wvc.data.DataObject(
                    uuid=str(doc["id"]),
                    properties=doc["properties"],
                    vector=doc["vectors"],
                )
                for doc in writable
            ]
            async with self._semaphore:
                result = await collection.data.insert_many(batch)

        except WeaviateInsertManyAllFailedError as e:
            # Every object failed: still a per-object outcome, not a request failure.
            logger.error(f"Named-vector insert: all {len(writable)} object(s) failed")
            failed.extend({"id": str(doc["id"]), "error": str(e)} for doc in writable)
            return {"succeeded": [], "failed": failed}

        except Exception as e:
            logger.exception(f"Named-vector insert failed: {type(e).__name__}")
            raise VectorDBInsertFailedException("Failed to bulk insert documents")

        errors = getattr(result, "errors", None) or {}
        succeeded: List[str] = []
        for index, doc in enumerate(writable):
            error = errors.get(index)
            if error is None:
                succeeded.append(str(doc["id"]))
            else:
                message = getattr(error, "message", None) or str(error)
                logger.warning(
                    f"Named-vector insert rejected one object in {collection_name}"
                )
                failed.append({"id": str(doc["id"]), "error": message})

        return {"succeeded": succeeded, "failed": failed}

    async def delete_by_property_values(
        self,
        collection_name: str,
        property_name: str,
        values: List[str],
    ) -> int:
        """
        Delete every object whose `property_name` is one of `values`. Returns the count.

        Uses `contains_any`, so it is exact only on a FIELD-tokenised property (the
        Context Library's `chunk_id` is one); on a word-tokenised property it would
        match on shared words. An empty `values` raises rather than reaching Weaviate,
        for the same reason as `delete_by_filter`: a filter that degrades to match-all
        empties the collection.
        """
        if not values:
            raise ValueError(
                "delete_by_property_values requires at least one value; an empty list "
                "must never reach Weaviate as a match-all"
            )
        try:
            collection = self.client.collections.get(collection_name)
            async with self._semaphore:
                result = await collection.data.delete_many(
                    where=Filter.by_property(property_name).contains_any(list(values))
                )
            failed_count = int(getattr(result, "failed", 0) or 0)
            if failed_count:
                logger.error(
                    f"delete_by_property_values left {failed_count} object(s) "
                    f"in {collection_name}"
                )
            return int(getattr(result, "successful", 0) or 0)
        except Exception as e:
            logger.exception(f"delete_by_property_values failed: {type(e).__name__}")
            raise VectorDBDeleteFailedException("Failed to delete documents")

    async def list_ids_with_properties(
        self,
        collection_name: str,
        properties: List[str],
        limit: int = 200,
        after: Optional[str] = None,
    ) -> List[Dict[str, Any]]:
        """
        One cursor page of ``{"id", **properties}``, for reconciliation sweeps that need
        a little more than the id — the Context Library compares `text_hash` to spot a
        stale vector without fetching the text.

        Cursor (`after`) paging for the reason given on `list_document_ids`: offset
        paging over a collection being written to can skip objects.
        """
        try:
            collection = self.client.collections.get(collection_name)
            async with self._semaphore:
                result = await collection.query.fetch_objects(
                    limit=limit,
                    after=after,
                    return_properties=list(properties),
                )
            return [
                {"id": str(obj.uuid), **(obj.properties or {})}
                for obj in result.objects
            ]
        except Exception as e:
            logger.exception(f"list_ids_with_properties failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to list document ids")

    async def bm25_search(
        self,
        collection_name: str,
        query: str,
        query_properties: Optional[List[str]] = None,
        limit: int = 10,
        filters: Optional[Dict[str, Any]] = None,
        any_of: Optional[List[Dict[str, Any]]] = None,
        contains_all: Optional[Dict[str, List[str]]] = None,
        return_properties: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Keyword (BM25) search with PRE-filters. One dict per hit: {"id", "score",
        **properties}, in rank order.

        Filters are applied inside the query for the reason `_build_property_filter`
        gives: a post-filter over a fixed top-k starves recall. An empty `any_of` means
        "match nothing" and returns [] without I/O, exactly as in `near_vector_search`.
        """
        if any_of is not None and not any_of:
            return []
        try:
            collection = self.client.collections.get(collection_name)
            query_filters = self._compose_filters(filters, any_of, contains_all)
            async with self._semaphore:
                result = await collection.query.bm25(
                    query=query,
                    query_properties=query_properties,
                    filters=query_filters,
                    limit=limit,
                    return_metadata=MetadataQuery(score=True),
                    return_properties=return_properties,
                )
            hits: List[Dict[str, Any]] = []
            for obj in result.objects:
                score = getattr(obj.metadata, "score", None)
                hits.append(
                    {
                        "id": str(obj.uuid),
                        "score": float(score) if score is not None else 0.0,
                        **(obj.properties or {}),
                    }
                )
            return hits
        except Exception as e:
            logger.exception(f"bm25_search failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to run keyword search")

    async def named_vector_search(
        self,
        collection_name: str,
        vector: List[float],
        target_vector: str,
        limit: int = 10,
        filters: Optional[Dict[str, Any]] = None,
        any_of: Optional[List[Dict[str, Any]]] = None,
        contains_all: Optional[Dict[str, List[str]]] = None,
        return_properties: Optional[List[str]] = None,
    ) -> List[Dict[str, Any]]:
        """
        `near_vector_search` against ONE named vector of a multi-vector collection. One
        dict per hit: {"id", "similarity", **properties}, in rank order.

        A separate method rather than a `target_vector` argument on
        `near_vector_search`, so the single-vector path keeps its exact behaviour —
        including its similarity floor, which this deliberately does not have: the
        Context Library fuses ranks across retrievers, and a floor would drop hits
        before fusion could weigh them.
        """
        if any_of is not None and not any_of:
            return []
        try:
            collection = self.client.collections.get(collection_name)
            query_filters = self._compose_filters(filters, any_of, contains_all)
            async with self._semaphore:
                result = await collection.query.near_vector(
                    near_vector=vector,
                    target_vector=target_vector,
                    limit=limit,
                    filters=query_filters,
                    return_metadata=MetadataQuery(distance=True),
                    return_properties=return_properties,
                )
            hits: List[Dict[str, Any]] = []
            for obj in result.objects:
                distance = getattr(obj.metadata, "distance", None)
                similarity = 1.0 - distance if distance is not None else 0.0
                hits.append(
                    {
                        "id": str(obj.uuid),
                        "similarity": similarity,
                        **(obj.properties or {}),
                    }
                )
            return hits
        except Exception as e:
            logger.exception(f"named_vector_search failed: {type(e).__name__}")
            raise VectorDBSearchFailedException("Failed to run similarity search")

    @classmethod
    def _compose_filters(
        cls,
        filters: Optional[Dict[str, Any]],
        any_of: Optional[List[Dict[str, Any]]],
        contains_all: Optional[Dict[str, List[str]]],
    ):
        """
        AND together equality filters, an `any_of` disjunction and `contains_all`
        conditions, reusing `_build_property_filter` and `_build_condition` so every
        search path shares one notion of each operator.

        An empty `contains_all` value list is skipped: "contains all of nothing" is
        vacuously true, so dropping it does not widen anything — unlike an empty
        `any_of` or an empty equality set, which the callers and
        `_build_property_filter` treat as "match nothing".
        """
        parts = []
        base = _build_property_filter(filters)
        if base is not None:
            parts.append(base)
        if any_of:
            parts.append(Filter.any_of([cls._build_condition(e) for e in any_of]))
        for prop, values in (contains_all or {}).items():
            if values:
                parts.append(Filter.by_property(prop).contains_all(list(values)))
        if not parts:
            return None
        return parts[0] if len(parts) == 1 else Filter.all_of(parts)
