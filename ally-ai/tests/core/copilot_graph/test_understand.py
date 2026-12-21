"""AF1 slice 2b: `understand` (load, classify, plan) with a scripted planner."""

from __future__ import annotations

import uuid
from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.understand import Classified, PlanAction
from tests.core.copilot_graph.test_approve import FakeBe, FakeGateway

pytestmark = pytest.mark.asyncio


class LookingGateway(FakeGateway):
    async def context(self) -> Dict[str, Any]:
        return {
            "bot": {"live": False},
            "actor": {"role": "owner"},
            "tools": ["read_bot", "get_allowed_actions", "set_field"],
        }

    async def look(self, tool, args):
        field = args.get("field")
        if field:
            if field not in self.be.values:
                return {"refused": "Unknown setting.", "code": "refused"}
            return {
                "ok": True,
                "field": field,
                "label": field.capitalize(),
                "value": self.be.values[field],
            }
        return {
            "ok": True,
            "fields": [
                {"field": k, "label": k.capitalize(), "value": v}
                for k, v in self.be.values.items()
            ],
        }


class Script:
    def __init__(self, actions: List[Dict[str, Any]]):
        self.actions = [PlanAction(**a) for a in actions]
        self.classified = 0

    async def classify(self, inputs):
        self.classified += 1
        return Classified(kind="request", intent="change")

    async def plan(self, inputs):
        return (
            self.actions.pop(0) if self.actions else PlanAction(action="done_planning")
        )


async def run(be, message, actions, language="en"):
    graph = build_copilot_graph(InMemorySaver())
    script = Script(actions)
    state = await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=LookingGateway(be),
        language=language,
        message=message,
        planner=script,
    )
    return state, script


def ids(state):
    return [line["text_id"] for line in state.get("outward") or []]


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello", "tone": "plain"})


async def test_a_change_is_read_then_put_on_a_card(be):
    state, _ = await run(
        be,
        "Change the greeting to Namaste",
        [
            {"action": "call", "tool": "read_bot", "args": {}},
            {
                "action": "call",
                "tool": "set_field",
                "args": {"field": "greeting", "value": "Namaste"},
            },
            {"action": "done_planning"},
        ],
    )
    assert be.writes == []
    assert [c["step_id"] for c in state["cards"]] == ["r1:s1"]
    assert ids(state) == ["P-4", "P-11"]


async def test_a_field_no_read_returned_is_never_proposed(be):
    state, _ = await run(
        be,
        "Change the colour",
        [
            {
                "action": "call",
                "tool": "set_field",
                "args": {"field": "colour", "value": "red"},
            },
            {"action": "done_planning"},
        ],
    )
    assert not state.get("cards")
    assert ids(state) == ["R-13"]


async def test_a_look_answers_only_from_reads(be):
    state, _ = await run(
        be,
        "What does the greeting say?",
        [
            {"action": "call", "tool": "read_bot", "args": {"field": "greeting"}},
            {
                "action": "answer",
                "facts": [
                    {"fact": "The greeting is Hello", "read": 0},
                    {"fact": "It was set yesterday", "read": 7},
                ],
            },
        ],
    )
    assert ids(state) == ["L-1"]
    assert state["hooks_log"][-1]["decision"] == "fact_without_read"


async def test_a_refusal_is_its_fixed_text(be):
    state, _ = await run(
        be,
        "Change the crisis message",
        [
            {"action": "refuse", "reason_key": "crisis_text"},
        ],
    )
    assert ids(state) == ["R-3"] and be.writes == []


async def test_a_closer_writes_nothing_and_asks_no_model(be):
    state, script = await run(be, "ठीक आहे", [], language="mr")
    assert ids(state) == ["P-9"] and script.classified == 0
