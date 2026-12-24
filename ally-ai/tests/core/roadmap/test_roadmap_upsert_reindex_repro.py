from unittest.mock import AsyncMock, patch

import pytest

from app.core.roadmap.roadmap_opportunity_service import RoadmapOpportunityService
from app.exceptions.custom_exceptions import VectorDBInsertFailedException


@pytest.fixture
def service():
    return RoadmapOpportunityService(AsyncMock(), AsyncMock())


@pytest.mark.asyncio
async def test_upsert_keeps_existing_vector_when_reindex_insert_fails(service):
    service.embedding_service.embed.return_value = [0.1] * 8
    service.vector_db.create_document.side_effect = VectorDBInsertFailedException(
        "Failed to create document"
    )

    with patch.object(service.vector_db, "delete_document", new=AsyncMock()) as delete:
        with pytest.raises(VectorDBInsertFailedException):
            await service.upsert(
                "opp-1",
                "learners abandon the second session",
                "retention",
            )

    delete.assert_not_awaited()
