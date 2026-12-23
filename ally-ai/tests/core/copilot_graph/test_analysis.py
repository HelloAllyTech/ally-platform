"""AF3-X step 4: `analyze` in the plan, and an answer's numbers left to ally-be."""

from __future__ import annotations

from typing import Any, Dict

import pytest

from app.core.copilot_graph.analysis import (
    analysis_lines,
    analysis_outputs,
    for_plan,
    unknown_slots,
)
from app.core.copilot_graph.tool_catalogue import search
from app.core.copilot_graph.understand import ToolArgs
from tests.core.copilot_graph import test_understand as tu

pytestmark = pytest.mark.asyncio

RESULT: Dict[str, Any] = {
    "ok": True,
    "numbers": {"total": 210, "hindi": 37.5},
    "tables": [
        {
            "name": "by_day",
            "columns": ["day", "n"],
            "rows": [["Mon", 40]],
            "total_rows": 1,
        }
    ],
    "charts": [
        {
            "name": "weekly",
            "title": "Each week",
            "columns": ["week", "n"],
            "rows": [["W1", 50]],
            "chart_ref": "r:weekly",
        }
    ],
    "receipt": {"run_id": "r"},
}


class AnalyzeGateway(tu.LookingGateway):
    def __init__(self, be):
        super().__init__(be)
        self.calls = []

    async def context(self) -> Dict[str, Any]:
        got = await super().context()
        return {**got, "tools": got["tools"] + ["analyze"]}

    async def look(self, tool, args):
        if tool == "analyze":
            self.calls.append(args)
            return RESULT
        return await super().look(tool, args)


async def test_analyze_is_found_by_the_words_a_builder_uses():
    for query in (
        "how many conversations last month",
        "कितने लोग",
        "kitne log",
        "chart of chats per week",
    ):
        assert "analyze" in search(query, ["analyze", "read_bot", "get_usage"])


async def test_code_and_datasets_reach_the_gateway():
    args = ToolArgs(code="out.number('total', 1)", datasets=["conversations"])
    assert args.as_dict() == {
        "code": "out.number('total', 1)",
        "datasets": ["conversations"],
    }


async def test_an_answer_from_an_analysis_carries_its_outputs_and_charts():
    be = tu.FakeBe({"greeting": "Hello"})
    gateway = AnalyzeGateway(be)
    tu_run_gateway = gateway

    from langgraph.checkpoint.memory import InMemorySaver

    from app.core.copilot_graph.graph import build_copilot_graph, start_run

    script = tu.Script(
        [
            {
                "action": "call",
                "tool": "search_tools",
                "args": {"query": "how many conversations"},
            },
            {
                "action": "call",
                "tool": "analyze",
                "args": {
                    "code": "out.number('total', len(df))",
                    "datasets": ["conversations"],
                },
            },
            {
                "action": "answer",
                "facts": [{"fact": "{{total}} conversations this month", "read": 1}],
            },
        ]
    )
    state = await start_run(
        build_copilot_graph(InMemorySaver()),
        thread_id="t-an",
        run_id="r1",
        steps=[],
        gateway=tu_run_gateway,
        language="en",
        message="How many conversations this month?",
        planner=script,
    )
    assert gateway.calls[0]["datasets"] == ["conversations"]
    out = state["outward"]
    assert [line["text_id"] for line in out] == ["L-1", "AN-1", "AN-2"]
    fact = out[0]["values"]
    # The slot stays a slot: ally-be fills it from these outputs.
    assert fact["fact"] == "{{total}} conversations this month"
    assert fact["outputs"]["numbers"] == {"total": 210, "hindi": 37.5}
    assert out[1]["values"]["chart_ref"] == "r:weekly"
    assert "svg" not in out[1]["values"]


async def test_the_plan_never_sees_a_chart_s_svg_or_the_receipt():
    shown = for_plan(RESULT)
    assert "chart_ref" not in shown["charts"][0]
    assert shown["charts"][0]["drawn"] is True
    assert "receipt" not in shown
    assert RESULT["charts"][0]["chart_ref"]  # the read itself keeps it


async def test_helpers():
    assert unknown_slots("{{total}} and {{nope}}", RESULT) == ["nope"]
    assert analysis_outputs(RESULT)["tables"] == [{"rows": [["Mon", 40]]}]
    assert [line["text_id"] for line in analysis_lines(RESULT, 2)] == ["AN-1", "AN-2"]
