"""AF2 step 4: the chat page's tools in `understand`."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.tool_catalogue import CATALOGUE, PAGE_TOOLS, search
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_list_tools import ListGateway
from tests.core.copilot_graph.test_understand import Script

pytestmark = pytest.mark.asyncio


class PageGateway(ListGateway):
    async def context(self) -> Dict[str, Any]:
        ctx = await super().context()
        ctx["tools"] = ctx["tools"] + list(PAGE_TOOLS)
        return ctx


FIND = {"action": "call", "tool": "search_tools", "args": {"query": "chat page"}}


async def run(be, actions):
    graph = build_copilot_graph(InMemorySaver())
    return await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=PageGateway(be),
        language="en",
        message="x",
        planner=Script([FIND] + actions),
    )


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello"})


async def test_a_start_card_reaches_its_card_with_its_typed_parts(be):
    call = {
        "action": "call",
        "tool": "set_start_cards",
        "args": {"op": "add", "title": "Fees", "send": "What are the fees?"},
    }
    state = await run(be, [call, call])
    assert be.cards == {
        "card-1": {
            "tool": "set_start_cards",
            "args": {"op": "add", "title": "Fees", "send": "What are the fees?"},
        }
    }
    assert {"hook": "plan", "decision": "repeat", "tool": "set_start_cards"} in (
        state["hooks_log"]
    )


async def test_invited_emails_go_to_the_card_as_given(be):
    await run(
        be,
        [
            {
                "action": "call",
                "tool": "set_access",
                "args": {"op": "add", "emails": "ravi@example.org"},
            }
        ],
    )
    assert be.cards["card-1"]["args"] == {"op": "add", "emails": "ravi@example.org"}


async def test_a_page_change_with_nothing_in_it_is_never_proposed(be):
    state = await run(be, [{"action": "call", "tool": "set_chat_page", "args": {}}])
    assert not be.cards
    assert {"hook": "target", "decision": "page_without_value"} in state["hooks_log"]


@pytest.mark.parametrize(
    "query,tool",
    [
        ("change the welcome on the chat page", "set_chat_page"),
        ("chat page ka rang badlo", "set_chat_page"),
        ("start cards on the page", "set_start_cards"),
        ("पेज पर कार्ड जोड़ो", "set_start_cards"),
        ("invite these emails to the page", "set_access"),
    ],
)
def test_search_finds_the_page_tools(query, tool):
    assert tool in search(query, list(CATALOGUE)), query
    assert CATALOGUE[tool].kind == "change"
