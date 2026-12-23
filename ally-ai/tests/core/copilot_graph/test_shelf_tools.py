"""AF2 step 4: the shelf's tools in `understand`."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.tool_catalogue import CATALOGUE, SHELF_TOOLS, search
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_list_tools import ListGateway
from tests.core.copilot_graph.test_understand import Script


class ShelfGateway(ListGateway):
    async def context(self) -> Dict[str, Any]:
        ctx = await super().context()
        ctx["tools"] = ctx["tools"] + list(SHELF_TOOLS) + ["find_shelf_parts"]
        return ctx


FIND = {"action": "call", "tool": "search_tools", "args": {"query": "shelf part"}}


async def run(be, actions):
    graph = build_copilot_graph(InMemorySaver())
    return await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=ShelfGateway(be),
        language="en",
        message="x",
        planner=Script([FIND] + actions),
    )


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello"})


@pytest.mark.asyncio
async def test_a_shelf_part_reaches_its_card_once(be):
    call = {
        "action": "call",
        "tool": "add_shelf_part",
        "args": {"part": "Call-back requests"},
    }
    state = await run(be, [call, call])
    assert be.cards == {
        "card-1": {"tool": "add_shelf_part", "args": {"part": "Call-back requests"}}
    }
    assert {"hook": "plan", "decision": "repeat", "tool": "add_shelf_part"} in (
        state["hooks_log"]
    )


@pytest.mark.asyncio
async def test_a_shelf_change_with_nothing_in_it_is_never_proposed(be):
    state = await run(be, [{"action": "call", "tool": "save_part", "args": {}}])
    assert not be.cards
    assert {"hook": "target", "decision": "shelf_without_value"} in state["hooks_log"]


@pytest.mark.parametrize(
    "query,tool",
    [
        ("add a ready-made part from the shelf", "add_shelf_part"),
        ("which shelf parts can I add", "find_shelf_parts"),
        ("save this list to reuse on other bots", "save_part"),
        ("take the waiting part back out", "remove_shelf_part"),
    ],
)
def test_search_finds_the_shelf_tools(query, tool):
    assert tool in search(query, list(CATALOGUE)), query
