"""AF2 step 4: the Rules screen's tools in `understand`."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.tool_catalogue import CATALOGUE, RULE_TOOLS, search
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_list_tools import ListGateway
from tests.core.copilot_graph.test_understand import Script

pytestmark = pytest.mark.asyncio


class RuleGateway(ListGateway):
    async def context(self) -> Dict[str, Any]:
        ctx = await super().context()
        ctx["tools"] = ctx["tools"] + list(RULE_TOOLS) + ["check_rules"]
        return ctx


FIND = {"action": "call", "tool": "search_tools", "args": {"query": "rule"}}


async def run(be, actions):
    graph = build_copilot_graph(InMemorySaver())
    return await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=RuleGateway(be),
        language="en",
        message="x",
        planner=Script([FIND] + actions),
    )


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello"})


async def test_a_rule_reaches_its_card_with_its_typed_parts_once(be):
    call = {
        "action": "call",
        "tool": "set_rule",
        "args": {"op": "add", "when": "every_reply", "then": "limit_questions", "n": 1},
    }
    state = await run(be, [call, call])
    assert be.cards == {
        "card-1": {
            "tool": "set_rule",
            "args": {
                "op": "add",
                "when": "every_reply",
                "then": "limit_questions",
                "n": 1,
            },
        }
    }
    assert {"hook": "plan", "decision": "repeat", "tool": "set_rule"} in (
        state["hooks_log"]
    )


async def test_a_rule_change_with_nothing_in_it_is_never_proposed(be):
    state = await run(be, [{"action": "call", "tool": "remove_rule", "args": {}}])
    assert not be.cards
    assert {"hook": "target", "decision": "rule_without_value"} in state["hooks_log"]


@pytest.mark.parametrize(
    "query,tool",
    [
        ("add a rule: outside hours offer a call back", "set_rule"),
        ("जब कोई परेशान हो तो नियम", "set_rule"),
        ("remove the rule about questions", "remove_rule"),
        ("would this rule clash", "check_rules"),
    ],
)
def test_search_finds_the_rule_tools(query, tool):
    assert tool in search(query, list(CATALOGUE)), query
