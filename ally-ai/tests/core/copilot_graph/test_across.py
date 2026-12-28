"""AF3-M: answers across a person's bots (my_bots), and Open links per bot."""

from __future__ import annotations

from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.analysis import (
    analysis_lines,
    my_bots_lines,
    my_bots_outputs,
)
from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.tool_catalogue import search
from app.core.copilot_graph.understand import ToolArgs
from tests.core.copilot_graph import test_understand as tu

pytestmark = pytest.mark.asyncio

OPEN = "/assistants/23a1c7f2-029b-47df-a875-19661e3be668?section=overview"
MY_BOTS: Dict[str, Any] = {
    "ok": True,
    "days": 30,
    "total_bots": 2,
    "totals": {"messages": 337, "people": 90, "live": 2},
    "bots": [
        {
            "bot": "Sahyog Health Camps",
            "messages": 210,
            "people": 60,
            "waiting_for_person": 1,
            "left_to_do": 0,
            "last_message_at": "2026-12-20T10:00:00.000Z",
            "open": OPEN,
        },
        {
            "bot": "Sahyog Small Steps",
            "messages": 127,
            "people": 30,
            "waiting_for_person": 0,
            "left_to_do": 2,
            "last_message_at": None,
            "open": OPEN.replace("23a1c7f2", "a6a756da"),
        },
    ],
}


class AcrossGateway(tu.LookingGateway):
    def __init__(self, be, result=None, bots=None):
        super().__init__(be)
        self.calls = []
        self.result = result or MY_BOTS
        self.bots = bots if bots is not None else ["A (this bot)", "B"]

    async def context(self) -> Dict[str, Any]:
        got = await super().context()
        bot = {**(got.get("bot") or {}), "bots": self.bots}
        return {**got, "bot": bot, "tools": got["tools"] + ["my_bots", "analyze"]}

    async def look(self, tool, args):
        if tool == "my_bots":
            self.calls.append(args)
            return self.result
        return await super().look(tool, args)


async def _answer(gateway, script, message="Which of my bots is busiest?"):
    return await start_run(
        build_copilot_graph(InMemorySaver()),
        thread_id="t-xb",
        run_id="r1",
        steps=[],
        gateway=gateway,
        language="en",
        message=message,
        planner=tu.Script(script),
    )


async def test_my_bots_is_found_by_the_words_a_builder_uses():
    for query in (
        "which bot is busiest",
        "all my bots this month",
        "saare bots ka haal",
        "सभी बॉट",
        "सगळे बॉट",
    ):
        assert "my_bots" in search(query, ["my_bots", "read_bot", "get_usage"])


async def test_bots_reach_the_gateway_as_a_list():
    assert ToolArgs(bots=["all"]).as_dict() == {"bots": ["all"]}


async def test_a_person_with_two_bots_is_offered_my_bots_without_searching():
    gateway = AcrossGateway(tu.FakeBe({"greeting": "Hello"}))
    state = await _answer(
        gateway,
        [
            {"action": "call", "tool": "my_bots", "args": {}},
            {
                "action": "answer",
                "facts": [
                    {"fact": "Sahyog Health Camps: 210 messages", "read": 0},
                    {"fact": "Sahyog Small Steps: 127 messages", "read": 0},
                ],
            },
        ],
    )
    assert gateway.calls == [{}]
    ids = [line["text_id"] for line in state["outward"]]
    # The lead, a line per bot, and the table with an Open per bot.
    assert ids == ["XB-1", "L-1", "L-1", "AN-2"]
    assert state["outward"][0]["values"] == {"n": 2, "days": 30}
    fact = state["outward"][1]["values"]
    # ally-be checks every figure against these by code.
    assert fact["outputs"]["numbers"]["total_messages"] == 337
    assert ["Sahyog Health Camps", 210, 60, 1, 0] in fact["outputs"]["tables"][0][
        "rows"
    ]
    table = state["outward"][3]["values"]
    assert [o["bot"] for o in table["opens"]] == [
        "Sahyog Health Camps",
        "Sahyog Small Steps",
    ]


async def test_one_bot_says_so_and_a_bot_not_theirs_is_xb5():
    one = {
        **MY_BOTS,
        "total_bots": 1,
        "bots": MY_BOTS["bots"][:1],
        "not_found": 1,
    }
    gateway = AcrossGateway(tu.FakeBe({"greeting": "Hello"}), result=one)
    state = await _answer(
        gateway,
        [
            {"action": "call", "tool": "my_bots", "args": {"bots": ["Disha"]}},
            {
                "action": "answer",
                "facts": [{"fact": "Sahyog Health Camps: 210 messages", "read": 0}],
            },
        ],
    )
    assert [line["text_id"] for line in state["outward"]] == ["L-1", "XB-5"]


async def test_refusing_a_bot_not_theirs_is_xb5():
    gateway = AcrossGateway(tu.FakeBe({"greeting": "Hello"}))
    state = await _answer(
        gateway,
        [{"action": "refuse", "reason_key": "not_theirs"}],
        message="How is Disha First Step doing?",
    )
    assert [line["text_id"] for line in state["outward"]] == ["XB-5"]


async def test_helpers():
    out = my_bots_outputs(MY_BOTS)
    assert out["numbers"]["total_bots"] == 2
    assert out["numbers"]["days"] == 30
    # A date's parts may be cited ("on 20 December").
    assert [2026, 12, 20] in out["tables"][0]["rows"]
    assert my_bots_lines({**MY_BOTS, "bots": MY_BOTS["bots"][:1]}, 0) == []
    lines = analysis_lines(
        {
            "tables": [{"name": "t", "columns": ["bot"], "rows": [["X"]]}],
            "bots": [{"bot": "X", "open": OPEN}],
        },
        1,
    )
    assert lines[0]["values"]["opens"] == [{"bot": "X", "open": OPEN}]


def test_a_table_cell_naming_a_number_shows_the_number():
    """Code that put a number's key in a cell meant the figure (AF3-M yardstick)."""
    result = {
        "numbers": {"registrations_0": 20, "registrations_1": 29},
        "tables": [
            {
                "name": "venues",
                "columns": ["bot", "venue", "registrations"],
                "rows": [
                    ["Disha Career Workshops", "Choosing Hall", "registrations_0"],
                    ["Disha Career Workshops", "Interview Hall", "registrations_1"],
                    ["Disha First Step", "registrations", 0],
                ],
            }
        ],
    }
    (line,) = analysis_lines(result, 1)
    assert [r[2] for r in line["values"]["rows"]] == [20, 29, 0]
    assert line["values"]["rows"][2][1] == "registrations"
