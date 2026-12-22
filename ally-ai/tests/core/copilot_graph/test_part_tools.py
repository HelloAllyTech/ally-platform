"""AF2 step 3: passages, Restore and open_screen in `understand`, scripted."""

from __future__ import annotations

import uuid
from typing import Any, Dict

import pytest
from langgraph.checkpoint.memory import InMemorySaver

from app.core.copilot_graph.approval import _passage_line, _quote
from app.core.copilot_graph.graph import build_copilot_graph, start_run
from app.core.copilot_graph.tool_catalogue import CATALOGUE, search
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_understand import LookingGateway, Script, ids

pytestmark = pytest.mark.asyncio

PASSAGE = {
    "passage_id": "p-cost",
    "source": "About Mann Mitra",
    "text": "After that each session costs ₹200.",
}


class PartGateway(LookingGateway):
    async def context(self) -> Dict[str, Any]:
        ctx = await super().context()
        ctx["tools"] = ctx["tools"] + [
            "find_fact",
            "search_knowledge",
            "read_history",
            "edit_passage",
            "add_passage",
            "remove_passage",
            "restore_change",
            "open_screen",
        ]
        return ctx

    async def look(self, tool, args):
        if tool in ("find_fact", "search_knowledge"):
            return {"ok": True, "passages": [PASSAGE], "fields": []}
        if tool == "read_history":
            return {
                "ok": True,
                "changes": [{"event_id": "evt-tone", "field": "tone"}],
            }
        return await super().look(tool, args)

    async def propose(self, tool, args, *, step_id):
        cid = f"card-{len(self.be.cards) + 1}"
        self.be.cards[cid] = {"tool": tool, "args": args}
        return {"confirmation_id": cid, "before_hash": "h", "label": "Knowledge"}


async def run(be, actions, message="x"):
    graph = build_copilot_graph(InMemorySaver())
    return await start_run(
        graph,
        thread_id=f"t-{uuid.uuid4().hex[:6]}",
        run_id="r1",
        steps=[],
        gateway=PartGateway(be),
        language="en",
        message=message,
        planner=Script(actions),
    )


@pytest.fixture
def be():
    return FakeBe({"greeting": "Hello", "tone": "plain"})


async def test_a_fact_found_is_edited_on_one_card(be):
    state = await run(
        be,
        [
            {"action": "call", "tool": "find_fact", "args": {"value": "200"}},
            {
                "action": "call",
                "tool": "edit_passage",
                "args": {"passage_ids": ["p-cost"], "old": "₹200", "new": "₹250"},
            },
        ],
    )
    assert be.cards["card-1"] == {
        "tool": "edit_passage",
        "args": {"passage_ids": ["p-cost"], "old": "₹200", "new": "₹250"},
    }
    assert ids(state) == ["P-4", "P-11"]


async def test_a_passage_no_read_returned_is_never_proposed(be):
    state = await run(
        be,
        [
            {
                "action": "call",
                "tool": "edit_passage",
                "args": {"passage_id": "p-made-up", "old": "a", "new": "b"},
            },
        ],
    )
    assert not be.cards
    assert {"hook": "target", "decision": "unknown_passage"} in state["hooks_log"]


async def test_an_added_passage_carries_only_its_words(be):
    await run(
        be,
        [
            {
                "action": "call",
                "tool": "add_passage",
                "args": {"text": "Open on Sundays from January.", "field": "x"},
            },
        ],
    )
    assert be.cards["card-1"]["args"] == {"text": "Open on Sundays from January."}


async def test_restore_names_a_history_row_and_which_value(be):
    await run(
        be,
        [
            {"action": "call", "tool": "read_history", "args": {}},
            {
                "action": "call",
                "tool": "restore_change",
                "args": {"event_id": "evt-tone", "to": "before"},
            },
        ],
    )
    assert be.cards["card-1"]["args"] == {"event_id": "evt-tone", "to": "before"}


async def test_open_screen_is_a_line_and_writes_nothing(be):
    state = await run(
        be,
        [
            {"action": "call", "tool": "open_screen", "args": {"screen": "safety"}},
            {"action": "call", "tool": "open_screen", "args": {"screen": "Hack"}},
            {
                "action": "call",
                "tool": "open_screen",
                "args": {"screen": "knowledge_source", "source": "Fees"},
            },
        ],
    )
    assert ids(state) == ["TL-12", "TL-12"]
    assert state["outward"][0]["values"] == {"screen": "safety"}
    assert state["outward"][1]["values"]["source"] == "Fees"
    assert not be.cards and be.writes == []


def test_receipt_lines_by_tool():
    diff = {"before": "old words", "after": "x" * 300}
    edit = _passage_line("edit_passage", {"diff": [diff]}, "r", "Guide")
    assert edit["text_id"] == "TL-14" and edit["values"]["source"] == "Guide"
    assert len(edit["values"]["after"]) == 201
    added = _passage_line(
        "add_passage", {"diff": [diff], "state": "waiting"}, "r", "Knowledge"
    )
    assert added["text_id"] == "TL-16"
    removed = _passage_line("remove_passage", {"diff": [diff]}, "r", "Guide")
    assert removed["text_id"] == "TL-17"
    assert removed["values"]["before"] == "old words"
    assert _quote(3) == 3


def test_remove_passage_is_found_by_search_in_every_language():
    tools = list(CATALOGUE)
    for words in (
        "delete the old passage",
        "पुराना अंश हटाओ",
        "जुनी माहिती काढून टाका",
    ):
        assert "remove_passage" in search(words, tools), words
