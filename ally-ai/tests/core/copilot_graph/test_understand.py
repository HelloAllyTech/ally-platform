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


# ── slice 3: undo by id, and an interview answer writes only its question ──


class HistoryGateway(LookingGateway):
    async def context(self) -> Dict[str, Any]:
        ctx = await super().context()
        ctx["tools"] = ctx["tools"] + ["read_history", "undo_change"]
        ctx["interview"] = {
            "open": {"question_id": "purpose", "fields": ["purposeNote", "purpose"]},
            "then": [],
        }
        return ctx

    async def look(self, tool, args):
        if tool == "read_history":
            return {"ok": True, "changes": [{"event_id": "e1", "field": "greeting"}]}
        return await super().look(tool, args)

    async def propose(self, tool, args, *, step_id):
        if tool == "undo_change":  # the card puts the greeting back
            return await super().propose(
                "set_field", {"field": "greeting", "value": "Hello"}, step_id=step_id
            )
        return await super().propose(tool, args, step_id=step_id)


async def run_with(gateway, message, actions, kind="request"):
    graph = build_copilot_graph(InMemorySaver())
    script = Script(actions)

    async def classify(inputs):
        return Classified(kind=kind)

    script.classify = classify
    return await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=gateway,
        language="en",
        message=message,
        planner=script,
    )


async def test_an_undo_names_only_a_change_a_read_returned():
    be = FakeBe({"greeting": "Hi"})
    state = await run_with(
        HistoryGateway(be),
        "Undo the last change",
        [
            {"action": "call", "tool": "undo_change", "args": {"event_id": "made-up"}},
            {"action": "call", "tool": "undo_change", "args": {"event_id": "e1"}},
        ],
    )
    hooks = [h.get("decision") for h in state.get("hooks_log") or []]
    assert "unknown_event" in hooks
    planned = [s for s in state.get("steps") or [] if s["tool"] == "undo_change"]
    assert [s["args"]["event_id"] for s in planned] == ["e1"]


async def test_an_interview_answer_writes_only_its_own_question():
    be = FakeBe({"greeting": "Hi", "purposeNote": ""})
    state = await run_with(
        HistoryGateway(be),
        "Helping students stay calm before exams",
        [
            {
                "action": "call",
                "tool": "set_field",
                "args": {"field": "greeting", "value": "Helping students"},
            },
        ],
        kind="answer",
    )
    hooks = [h.get("decision") for h in state.get("hooks_log") or []]
    assert "wrong_question" in hooks
    assert not [s for s in state.get("steps") or [] if s["tool"] == "set_field"]


async def test_a_turn_that_answers_nothing_asks_the_open_question_again():
    class AskingGateway(HistoryGateway):
        async def context(self) -> Dict[str, Any]:
            ctx = await super().context()
            ctx["interview"]["open"]["ask"] = "what the good bot should help with"
            return ctx

    state = await run_with(
        AskingGateway(FakeBe({"purposeNote": ""})),
        "Let's carry on.",
        [],
        kind="closer",
    )
    asks = [ln for ln in state.get("outward") or [] if ln["text_id"] == "ASK"]
    assert [a["values"]["text"] for a in asks] == [
        "What the good bot should help with?"
    ]


async def test_a_request_for_another_setting_asks_the_open_question_too():
    class AskingGateway(HistoryGateway):
        async def context(self) -> Dict[str, Any]:
            ctx = await super().context()
            ctx["interview"]["open"]["ask"] = "what the good bot should help with"
            return ctx

    state = await run_with(
        AskingGateway(FakeBe({"purposeNote": "", "greeting": "Hi"})),
        "Make the greeting warmer",
        [
            {
                "action": "call",
                "tool": "set_field",
                "args": {"field": "greeting", "value": "Hello, friend"},
            },
        ],
    )
    asks = [ln for ln in state.get("outward") or [] if ln["text_id"] == "ASK"]
    assert len(asks) == 1 and asks[0]["values"]["topic"] == "purpose"


async def test_a_model_aside_leaves_the_question():
    from app.core.copilot_graph.understand import _question_of

    ask = (
        "a document, a website or some pasted text it should answer from (the screen"
        " shows the ways to add one; the author may also choose to add it later)"
    )
    assert _question_of(ask) == (
        "A document, a website or some pasted text it should answer from?"
    )
    assert _question_of("who will use it (for example volunteers)") == (
        "Who will use it (for example volunteers)?"
    )
