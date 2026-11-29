"""Tests for the /knowledge-chunks endpoints.

Service methods are patched on the CLASS rather than through the DI function, matching
the other endpoint test modules here: FastAPI binds
`Depends(get_knowledge_chunk_service)` at import time, so patching the dependency
function itself would have no effect on an already-bound route.
"""

from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient

from app.exceptions.custom_exceptions import (
    VectorDBDeleteFailedException,
    VectorDBUpdateFailedException,
)
from tests.api.v1.endpoints.base import BaseAPITest

SERVICE = "app.core.knowledge_base.knowledge_chunk_service.KnowledgeChunkService"

# The key AuthMiddleware actually checks, per tests/conftest.py's API__X_API_KEY.
#


class _ResolvedKeyAPITest(BaseAPITest):
    """A client whose API key is read from settings rather than hardcoded.

    AuthMiddleware compares the header against ``settings.API.X_API_KEY``. Which source
    supplies that differs by environment — in CI it is the env vars tests/conftest.py
    sets, on a developer machine a repo-root .env wins — so any literal in a test is
    right in one place and 401s in the other. Reading the same value the middleware
    reads is correct in both.
    """

    @pytest.fixture
    def client(self):
        from app.core.config import settings
        from app.main import app

        test_client = TestClient(app)
        test_client.headers.update({"x-api-key": settings.API.X_API_KEY})
        return test_client


def chunk_payload(**overrides):
    payload = {
        "chunk_id": str(uuid4()),
        "document_id": str(uuid4()),
        "document_title": "WHO mhGAP Intervention Guide",
        "chunk_index": 0,
        "text": "Ask directly about intent and plan.",
        "char_start": 0,
        "char_end": 35,
        "page_from": 44,
        "page_to": 44,
        "section_path": "Depression > Assessment",
        "source_url": "",
        "language": "en",
        "tags": ["clinical"],
        "token_count": 9,
    }
    payload.update(overrides)
    return payload


class TestBulkUpsertEndpoint(_ResolvedKeyAPITest):
    def test_bulk_upsert_success(self, client: TestClient):
        item = chunk_payload()

        with patch(f"{SERVICE}.bulk_upsert") as mock_bulk:
            mock_bulk.return_value = {
                "succeeded": [
                    {
                        "chunk_id": item["chunk_id"],
                        "text_hash": "abc123",
                        "embedding_model": "text-embedding-3-small",
                    }
                ],
                "failed": [],
            }

            response = client.post(
                "/api/v1/knowledge-chunks/bulk-upsert", json={"items": [item]}
            )

        assert response.status_code == 200
        data = response.json()
        assert data["succeeded"][0]["chunk_id"] == item["chunk_id"]
        assert data["failed"] == []

    def test_bulk_upsert_reports_partial_failure_as_200(self, client: TestClient):
        """A partly-failed batch is a 200 with per-chunk detail, not an error status.

        ally-be advances indexed_chunk_count from `succeeded` and retries only `failed`.
        A non-2xx would make it retry the whole batch, re-indexing chunks that already
        landed.
        """
        ok, bad = chunk_payload(), chunk_payload()

        with patch(f"{SERVICE}.bulk_upsert") as mock_bulk:
            mock_bulk.return_value = {
                "succeeded": [
                    {
                        "chunk_id": ok["chunk_id"],
                        "text_hash": "h",
                        "embedding_model": "text-embedding-3-small",
                    }
                ],
                "failed": [{"chunk_id": bad["chunk_id"], "error": "empty chunk text"}],
            }

            response = client.post(
                "/api/v1/knowledge-chunks/bulk-upsert", json={"items": [ok, bad]}
            )

        assert response.status_code == 200
        data = response.json()
        assert len(data["succeeded"]) == 1
        assert data["failed"] == [
            {"chunk_id": bad["chunk_id"], "error": "empty chunk text"}
        ]

    def test_bulk_upsert_rejects_empty_items(self, client: TestClient):
        response = client.post(
            "/api/v1/knowledge-chunks/bulk-upsert", json={"items": []}
        )
        assert response.status_code == 422

    def test_bulk_upsert_rejects_blank_text(self, client: TestClient):
        """`text` has min_length=1, so a blank passage is refused at the boundary."""
        response = client.post(
            "/api/v1/knowledge-chunks/bulk-upsert",
            json={"items": [chunk_payload(text="")]},
        )
        assert response.status_code == 422


class TestDeleteDocumentChunksEndpoint(_ResolvedKeyAPITest):
    def test_delete_returns_count(self, client: TestClient):
        document_id = str(uuid4())

        with patch(f"{SERVICE}.delete_document_chunks") as mock_delete:
            mock_delete.return_value = 12
            response = client.delete(f"/api/v1/knowledge-chunks/document/{document_id}")

        assert response.status_code == 200
        assert response.json() == {"document_id": document_id, "deleted": 12}

    def test_delete_nothing_matched_is_still_200(self, client: TestClient):
        """The intent is "make sure these are gone", which zero matches satisfies."""
        with patch(f"{SERVICE}.delete_document_chunks") as mock_delete:
            mock_delete.return_value = 0
            response = client.delete(f"/api/v1/knowledge-chunks/document/{uuid4()}")

        assert response.status_code == 200
        assert response.json()["deleted"] == 0

    def test_delete_failure_is_503_not_swallowed(self, client: TestClient):
        """ally-be must not write the new generation believing the old one is gone.

        If it did, retrieval would serve two versions of the same passage and cite text
        the document no longer contains.
        """
        with patch(f"{SERVICE}.delete_document_chunks") as mock_delete:
            mock_delete.side_effect = VectorDBDeleteFailedException("failed")
            response = client.delete(f"/api/v1/knowledge-chunks/document/{uuid4()}")

        assert response.status_code == 503


class TestSetDocumentAudienceEndpoint(_ResolvedKeyAPITest):
    def test_retargeting_returns_the_updated_count(self, client: TestClient):
        document_id = str(uuid4())
        tenant_id = str(uuid4())

        with patch(f"{SERVICE}.set_document_audience") as mock_set:
            mock_set.return_value = 42
            response = client.put(
                f"/api/v1/knowledge-chunks/document/{document_id}/audience",
                json={"is_global": False, "tenant_ids": [tenant_id]},
            )

        assert response.status_code == 200
        assert response.json() == {"document_id": document_id, "updated": 42}
        assert mock_set.call_args.kwargs["tenant_ids"] == [tenant_id]
        assert mock_set.call_args.kwargs["is_global"] is False

    def test_nothing_indexed_is_still_200(self, client: TestClient):
        """
        A document that is queued, mid-ingest or archived has no vectors to retarget.

        ally-be sends the audience alongside the chunks on the next ingest, so the two
        stores converge without this call having to find anything.
        """
        with patch(f"{SERVICE}.set_document_audience") as mock_set:
            mock_set.return_value = 0
            response = client.put(
                f"/api/v1/knowledge-chunks/document/{uuid4()}/audience",
                json={"is_global": True},
            )

        assert response.status_code == 200
        assert response.json()["updated"] == 0

    def test_failure_is_503_not_reported_as_saved(self, client: TestClient):
        """
        A partial retarget is the dangerous state: some passages of one document still
        answer for an organisation the admin just removed. ally-be surfaces the failure
        rather than showing the change as saved.
        """
        with patch(f"{SERVICE}.set_document_audience") as mock_set:
            mock_set.side_effect = VectorDBUpdateFailedException("failed")
            response = client.put(
                f"/api/v1/knowledge-chunks/document/{uuid4()}/audience",
                json={"is_global": True},
            )

        assert response.status_code == 503


class TestIdsEndpoint(_ResolvedKeyAPITest):
    def test_ids_route_is_not_shadowed_by_the_chunk_id_route(self, client: TestClient):
        """/ids must resolve as a literal, not bind to /{chunk_id}.

        FastAPI matches in declaration order, so if the parameterised route were
        declared first this would 422 on UUID validation — a routing bug that reads as a
        client error.
        """
        ids = [str(uuid4()), str(uuid4())]

        with patch(f"{SERVICE}.list_ids") as mock_list:
            mock_list.return_value = ids
            response = client.get("/api/v1/knowledge-chunks/ids?limit=2")

        assert response.status_code == 200
        data = response.json()
        assert data["ids"] == ids
        # A full page offers a cursor so the caller knows to ask again.
        assert data["next_cursor"] == ids[-1]

    def test_ids_short_page_has_no_cursor(self, client: TestClient):
        with patch(f"{SERVICE}.list_ids") as mock_list:
            mock_list.return_value = [str(uuid4())]
            response = client.get("/api/v1/knowledge-chunks/ids?limit=200")

        assert response.status_code == 200
        assert response.json()["next_cursor"] is None

    def test_ids_empty_collection(self, client: TestClient):
        with patch(f"{SERVICE}.list_ids") as mock_list:
            mock_list.return_value = []
            response = client.get("/api/v1/knowledge-chunks/ids")

        assert response.status_code == 200
        assert response.json() == {"ids": [], "next_cursor": None}


class TestGetChunkEndpoint(_ResolvedKeyAPITest):
    def test_get_chunk_success(self, client: TestClient):
        chunk_id = str(uuid4())

        with patch(f"{SERVICE}.get") as mock_get:
            mock_get.return_value = {"chunk_id": chunk_id, "text": "passage"}
            response = client.get(f"/api/v1/knowledge-chunks/{chunk_id}")

        assert response.status_code == 200
        assert response.json()["chunk_id"] == chunk_id

    def test_get_chunk_not_found(self, client: TestClient):
        with patch(f"{SERVICE}.get") as mock_get:
            mock_get.return_value = None
            response = client.get(f"/api/v1/knowledge-chunks/{uuid4()}")

        assert response.status_code == 404

    def test_get_chunk_rejects_non_uuid(self, client: TestClient):
        assert client.get("/api/v1/knowledge-chunks/not-a-uuid").status_code == 422


class TestRetiredCollectionEndpoint(_ResolvedKeyAPITest):
    """Dropping a retired corpus's collection: confirmed, and never a live corpus."""

    DROP = "app.core.vector_db.weaviate.WeaviateDB.delete_collection"
    URL = "/api/v1/knowledge-chunks/retired-collection"

    @pytest.mark.parametrize("deleted", [True, False])
    def test_drops_the_retired_collection(self, client: TestClient, deleted):
        with patch(self.DROP) as mock_drop:
            mock_drop.return_value = deleted
            response = client.delete(
                self.URL,
                params={"collection": "CharacterChunk", "confirm": "CharacterChunk"},
            )

        assert response.status_code == 200
        assert response.json() == {"deleted": deleted}
        mock_drop.assert_called_once_with("CharacterChunk")

    @pytest.mark.parametrize("name", ["GuideLibraryChunk", "DebriefKnowledgeChunk"])
    def test_drops_the_corpora_retired_in_phase_6(self, client: TestClient, name):
        with patch(self.DROP) as mock_drop:
            mock_drop.return_value = True
            response = client.delete(
                self.URL, params={"collection": name, "confirm": name}
            )

        assert response.status_code == 200
        mock_drop.assert_called_once_with(name)

    @pytest.mark.parametrize(
        "name", ["KnowledgeChunk", "AgentMemory", "CtxFirstPrinciples_v1"]
    )
    def test_refuses_any_collection_that_is_not_retired(self, client, name):
        with patch(self.DROP) as mock_drop:
            response = client.delete(
                self.URL, params={"collection": name, "confirm": name}
            )

        assert response.status_code == 400
        mock_drop.assert_not_called()

    @pytest.mark.parametrize("confirm", [None, "", "characterchunk"])
    def test_requires_exact_confirmation(self, client, confirm):
        params = {"collection": "CharacterChunk"}
        if confirm is not None:
            params["confirm"] = confirm
        with patch(self.DROP) as mock_drop:
            response = client.delete(self.URL, params=params)

        assert response.status_code == 400
        mock_drop.assert_not_called()

    def test_unreachable_index_is_503(self, client):
        with patch(self.DROP) as mock_drop:
            mock_drop.side_effect = VectorDBDeleteFailedException("down")
            response = client.delete(
                self.URL,
                params={"collection": "CharacterChunk", "confirm": "CharacterChunk"},
            )

        assert response.status_code == 503


class TestKnowledgeBookEndpoints(_ResolvedKeyAPITest):
    """Assistant book (P2): state, single delete and the owner's search."""

    def test_bulk_upsert_accepts_book_fields(self, client: TestClient):
        item = chunk_payload(
            chapter_id="ch-1", chapter_title="Hours", chunk_version=2, state="staged"
        )
        with patch(
            f"{SERVICE}.bulk_upsert", return_value={"succeeded": [], "failed": []}
        ) as upsert:
            response = client.post(
                "/api/v1/knowledge-chunks/bulk-upsert", json={"items": [item]}
            )
        assert response.status_code == 200
        sent = upsert.call_args.args[0][0]
        assert sent["chapter_title"] == "Hours" and sent["state"] == "staged"

    def test_bulk_upsert_state_defaults_to_live(self, client: TestClient):
        with patch(
            f"{SERVICE}.bulk_upsert", return_value={"succeeded": [], "failed": []}
        ) as upsert:
            client.post(
                "/api/v1/knowledge-chunks/bulk-upsert",
                json={"items": [chunk_payload()]},
            )
        assert upsert.call_args.args[0][0]["state"] == "live"

    def test_bulk_upsert_rejects_an_unknown_state(self, client: TestClient):
        response = client.post(
            "/api/v1/knowledge-chunks/bulk-upsert",
            json={"items": [chunk_payload(state="not live")]},
        )
        assert response.status_code == 422

    def test_set_state(self, client: TestClient):
        doc = uuid4()
        with patch(f"{SERVICE}.set_document_state", return_value=3) as setter:
            response = client.put(
                f"/api/v1/knowledge-chunks/document/{doc}/state",
                json={"state": "retired", "chunk_version": 1},
            )
        assert response.status_code == 200
        assert response.json()["updated"] == 3
        assert setter.call_args.args == (str(doc), "retired", 1)

    def test_set_state_except_a_version(self, client: TestClient):
        doc = uuid4()
        with patch(f"{SERVICE}.set_document_state", return_value=5) as setter:
            response = client.put(
                f"/api/v1/knowledge-chunks/document/{doc}/state",
                json={"state": "live", "except_chunk_version": 4},
            )
        assert response.status_code == 200
        assert setter.call_args.args == (str(doc), "live")
        assert setter.call_args.kwargs == {"except_chunk_version": 4}

    def test_set_state_refuses_both_version_filters(self, client: TestClient):
        response = client.put(
            f"/api/v1/knowledge-chunks/document/{uuid4()}/state",
            json={"state": "live", "chunk_version": 1, "except_chunk_version": 4},
        )
        assert response.status_code == 422

    def test_set_state_failure_is_503(self, client: TestClient):
        with patch(
            f"{SERVICE}.set_document_state",
            side_effect=VectorDBUpdateFailedException("down"),
        ):
            response = client.put(
                f"/api/v1/knowledge-chunks/document/{uuid4()}/state",
                json={"state": "live"},
            )
        assert response.status_code == 503

    def test_delete_one_chunk(self, client: TestClient):
        chunk = uuid4()
        with patch(f"{SERVICE}.delete_chunk", return_value=True) as delete:
            response = client.delete(f"/api/v1/knowledge-chunks/{chunk}")
        assert response.status_code == 200
        assert response.json() == {"chunk_id": str(chunk), "deleted": True}
        delete.assert_called_once_with(str(chunk))

    def test_search_requires_a_scope(self, client: TestClient):
        """No scope must never mean the whole corpus."""
        for body in ({"query": "hours"}, {"query": "hours", "document_ids": []}):
            response = client.post("/api/v1/knowledge-chunks/search", json=body)
            assert response.status_code == 422

    def test_search_is_scoped_and_skips_neighbours(self, client: TestClient):
        doc = uuid4()
        hit = {"chunk_id": str(uuid4()), "document_id": str(doc), "text": "x"}
        with patch(f"{SERVICE}.search", return_value=[hit]) as search:
            response = client.post(
                "/api/v1/knowledge-chunks/search",
                json={"query": "hours", "document_ids": [str(doc)]},
            )
        assert response.status_code == 200
        assert response.json()["hits"][0]["chunk_id"] == hit["chunk_id"]
        assert search.call_args.kwargs["document_ids"] == [str(doc)]
        assert search.call_args.kwargs["neighbours"] is False

    def test_search_staged_set_passes_state(self, client: TestClient):
        doc = uuid4()
        with patch(f"{SERVICE}.search", return_value=[]) as search:
            response = client.post(
                "/api/v1/knowledge-chunks/search",
                json={"query": "hours", "document_ids": [str(doc)], "state": "staged"},
            )
        assert response.status_code == 200
        assert search.call_args.kwargs["state"] == "staged"

    def test_search_defaults_to_live_and_refuses_retired(self, client: TestClient):
        doc = uuid4()
        with patch(f"{SERVICE}.search", return_value=[]) as search:
            ok = client.post(
                "/api/v1/knowledge-chunks/search",
                json={"query": "hours", "document_ids": [str(doc)]},
            )
            bad = client.post(
                "/api/v1/knowledge-chunks/search",
                json={
                    "query": "hours",
                    "document_ids": [str(doc)],
                    "state": "retired",
                },
            )
        assert ok.status_code == 200
        assert search.call_args.kwargs["state"] == "live"
        assert bad.status_code == 422

    def test_delete_retired_chunks_of_a_document(self, client: TestClient):
        doc = uuid4()
        with patch(
            f"{SERVICE}.delete_retired_document_chunks", return_value=7
        ) as purge:
            response = client.delete(f"/api/v1/knowledge-chunks/document/{doc}/retired")
        assert response.status_code == 200
        assert response.json() == {"document_id": str(doc), "deleted": 7}
        purge.assert_called_once_with(str(doc))

    def test_delete_retired_failure_is_503(self, client: TestClient):
        with patch(
            f"{SERVICE}.delete_retired_document_chunks",
            side_effect=VectorDBDeleteFailedException("down"),
        ):
            response = client.delete(
                f"/api/v1/knowledge-chunks/document/{uuid4()}/retired"
            )
        assert response.status_code == 503
