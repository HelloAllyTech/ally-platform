"""SV3-48: a short answer to the planner's own question carries the earlier request."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.understand import Classified, PlanAction
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_understand import LookingGateway

pytestmark = pytest.mark.asyncio


class Recording:
    def __init__(self, actions: List[Dict[str, Any]]):
        self.actions = [PlanAction(**a) for a in actions]
        self.inputs: List[Dict[str, Any]] = []

    async def classify(self, inputs):
        return Classified(kind="request", intent="change")

    async def plan(self, inputs):
        self.inputs.append(inputs)
        return (
            self.actions.pop(0) if self.actions else PlanAction(action="done_planning")
        )


async def turn(graph, run_id, message, planner):
    return await start_run(
        graph,
        thread_id="t-sv3-48",
        run_id=run_id,
        steps=[],
        gateway=LookingGateway(FakeBe({"greeting": "Hello"})),
        language="hinglish",
        message=message,
        planner=planner,
    )


async def test_the_next_turn_sees_the_question_and_the_earlier_request():
    graph = build_copilot_graph(InMemorySaver())
    request = "Silai class har Tue/Thu 11 baje, 16 seats a class"
    first = Recording(
        [{"action": "ask", "text": "31 March 2027 tak rakhna hai?", "options": []}]
    )
    state = await turn(graph, "r1", request, first)
    assert state["last_ask"] == {
        "asked": "31 March 2027 tak rakhna hai?",
        "request": request,
    }

    second = Recording([])
    state = await turn(graph, "r2", "haan", second)
    slot = second.inputs[0]["open_question"]
    assert "you_asked" in slot and "31 March 2027" in slot and "16 seats" in slot
    assert second.inputs[0]["message"] == "haan"
    # One turn only: nothing asked this turn, so nothing carries further.
    assert state.get("last_ask") is None


async def test_an_interview_question_is_not_kept_as_the_planner_s_own():
    graph = build_copilot_graph(InMemorySaver())
    planner = Recording(
        [{"action": "ask", "text": "What is it called?", "topic": "name"}]
    )
    state = await turn(graph, "r1", "Start", planner)
    assert state.get("last_ask") is None
