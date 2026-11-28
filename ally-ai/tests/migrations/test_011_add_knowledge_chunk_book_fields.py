"""Migration 011: book properties and the state backfill (P0 spike steps)."""

import importlib
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest

migration_011 = importlib.import_module(
    "app.migrations.011-add-knowledge-chunk-book-fields"
)


class _Iter:
    def __init__(self, objects):
        self._objects = list(objects)

    def __aiter__(self):
        return self

    async def __anext__(self):
        if not self._objects:
            raise StopAsyncIteration
        return self._objects.pop(0)


def _collection(existing_props, objects):
    col = MagicMock()
    col.config.get = AsyncMock(
        return_value=SimpleNamespace(
            properties=[SimpleNamespace(name=n) for n in existing_props]
        )
    )
    col.config.add_property = AsyncMock()
    col.iterator = MagicMock(side_effect=lambda **_: _Iter(objects))
    col.data.update = AsyncMock()
    return col


def _client(collections):
    client = MagicMock()
    client.collections.list_all = AsyncMock(
        return_value=[SimpleNamespace(name=n) for n in collections]
    )
    client.collections.get = MagicMock(side_effect=lambda n: collections[n])
    return client


def _obj(uuid, state):
    return SimpleNamespace(uuid=uuid, properties={"state": state})


@pytest.mark.asyncio
async def test_adds_missing_properties_and_backfills_only_nulls():
    col = _collection(["text"], [_obj("a", None), _obj("b", "staged"), _obj("c", None)])
    await migration_011.up(_client({"KnowledgeChunk": col}))

    added = [c.args[0].name for c in col.config.add_property.call_args_list]
    assert added == ["state", "chapter_id", "chapter_title", "chunk_version"]
    updated = [c.kwargs["uuid"] for c in col.data.update.call_args_list]
    assert updated == ["a", "c"]
    for call in col.data.update.call_args_list:
        # Only the state is written; no vector, so the PATCH merge keeps it.
        assert call.kwargs["properties"] == {"state": "live"}
        assert "vector" not in call.kwargs


@pytest.mark.asyncio
async def test_rerun_skips_present_properties_and_writes_nothing():
    col = _collection(
        ["state", "chapter_id", "chapter_title", "chunk_version"],
        [_obj("a", "live")],
    )
    await migration_011.up(_client({"KnowledgeChunk": col}))
    col.config.add_property.assert_not_called()
    col.data.update.assert_not_called()


@pytest.mark.asyncio
async def test_missing_collections_are_skipped():
    client = _client({})
    await migration_011.up(client)
    client.collections.get.assert_not_called()


@pytest.mark.asyncio
async def test_down_is_a_no_op():
    await migration_011.down(MagicMock())
