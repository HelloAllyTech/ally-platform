"""AF2 step 4: the Lists screen's tools in `understand`, and their receipt lines."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import answer_card, build_copilot_graph, start_run
from app.core.copilot_graph.tool_catalogue import CATALOGUE, LIST_TOOLS, search
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_understand import LookingGateway, Script, ids

pytestmark = pytest.mark.asyncio


class ListGateway(LookingGateway):
    """ally-be's side for a list: its card, and a screen receipt from the read-back."""

    undoes = None

    async def context(self) -> Dict[str, Any]:
        ctx = await super().context()
        ctx["tools"] = ctx["tools"] + list(LIST_TOOLS)
        return ctx

    async def propose(self, tool, args, *, step_id):
        cid = f"card-{len(self.be.cards) + 1}"
        self.be.cards[cid] = {"tool": tool, "args": args}
        return {"confirmation_id": cid, "before_hash": "h", "label": "Add a rule"}

    async def act(self, tool, args, *, call_id, before_hash, confirmation_id):
        self.be.writes.append({"tool": tool, "call_id": call_id})
        return {
            "receipt_id": "chg-1",
            "screen": True,
            "label": "Add a rule to Sessions",
            "undoes": self.undoes,
            "undoes_label": "Rename the list" if self.undoes else None,
            "part": {"kind": "list", "key": "sessions", "label": "Sessions"},
            "diff": [{"field": "list", "before": None, "after": "At most 1"}],
            "checks": [{"check_id": "read_back_is_the_card", "ok": True}],
            "state": "live",
        }


FIND = {"action": "call", "tool": "search_tools", "args": {"query": "list rule"}}


async def run(be, actions, gateway=None):
    # A list tool is not core: search_tools brings it in first.
    actions = [FIND] + actions
    graph = build_copilot_graph(InMemorySaver())
    thread = f"t-{uuid.uuid4().hex[:6]}"
    state = await start_run(
        graph,
        thread_id=thread,
        run_id="r1",
        steps=[],
        gateway=gateway or ListGateway(be),
        language="en",
        message="x",
        planner=Script(actions),
    )
    return graph, thread, state


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello"})


async def test_a_list_rule_goes_to_its_card_with_its_value_as_an_object(be):
    _, _, state = await run(
        be,
        [
            {
                "action": "call",
                "tool": "set_list_rule",
                "args": {
                    "list": "Sessions",
                    "op": "add",
                    "value": '{"kind": "limit_per_person", "max": 1}',
                },
            },
        ],
    )
    assert be.cards["card-1"] == {
        "tool": "set_list_rule",
        "args": {
            "list": "Sessions",
            "op": "add",
            "value": {"kind": "limit_per_person", "max": 1},
        },
    }
    assert ids(state) == ["P-4", "P-11"]


async def test_typed_list_parts_reach_the_card_and_a_repeat_is_one_card(be):
    call = {
        "action": "call",
        "tool": "set_list_abilities",
        "args": {"list": "Sessions", "add": "on", "look_up": "on"},
    }
    again = dict(call, args={**call["args"], "list": "sessions"})
    _, _, state = await run(be, [call, again])
    assert be.cards == {
        "card-1": {
            "tool": "set_list_abilities",
            "args": {"list": "Sessions", "add": "on", "look_up": "on"},
        }
    }
    assert {"hook": "plan", "decision": "repeat", "tool": "set_list_abilities"} in (
        state["hooks_log"]
    )


async def test_a_list_change_without_what_it_changes_is_never_proposed(be):
    _, _, state = await run(
        be,
        [{"action": "call", "tool": "set_list_rule", "args": {"list": "Sessions"}}],
    )
    assert not be.cards
    assert {"hook": "target", "decision": "list_without_value"} in state["hooks_log"]


async def test_a_list_change_without_a_list_is_never_proposed(be):
    _, _, state = await run(
        be,
        [{"action": "call", "tool": "set_list_field", "args": {"op": "add"}}],
    )
    assert not be.cards
    assert {"hook": "target", "decision": "unknown_list"} in state["hooks_log"]


@pytest.mark.parametrize("undoes,line", [(None, "TL-18"), ("chg-0", "TL-19")])
async def test_a_list_receipt_says_the_change_in_the_cards_words(be, undoes, line):
    gateway = ListGateway(be)
    gateway.undoes = undoes
    graph, thread, _ = await run(
        be,
        [
            {
                "action": "call",
                "tool": "set_list",
                "args": {"list": "Sessions", "name": "Bookings"},
            },
        ],
        gateway,
    )
    state = await answer_card(
        graph,
        thread_id=thread,
        run_id="r2",
        confirmation_id="card-1",
        accept=True,
        gateway=gateway,
    )
    out = state["outward"][-1]
    assert out["text_id"] == line
    assert out["values"]["label"] == (
        "Rename the list" if undoes else "Add a rule to Sessions"
    )


def test_list_tools_are_found_in_every_language():
    tools = list(CATALOGUE)
    for words, tool in (
        ("only one booking per person", "set_list_rule"),
        ("add a phone detail to the sessions list", "set_list_field"),
        ("सूची में फोन नंबर जोड़ो", "set_list_field"),
        ("यादी मध्ये फोन नंबर जोडा", "set_list_field"),
    ):
        assert tool in search(words, tools), words
