"""AF2-B: tool search (code only) and the plan schema that names only offered tools."""

from __future__ import annotations

from typing import Any, Dict

import pytest
from pydantic import ValidationError

from app.core.copilot_graph import tool_catalogue as tc
from app.core.copilot_graph.planner import plan_schema
from app.core.copilot_graph.understand import PlanAction
from tests.core.copilot_graph.test_approve import FakeBe
from tests.core.copilot_graph.test_understand import run


@pytest.fixture
def extra_tool(monkeypatch):
    """A searchable (non-core) tool, as AF2-B's builder tools will be."""
    spec = tc.ToolSpec(
        "set_list_rule",
        "change",
        'set_list_rule {"list": "<key>"}: a rule on a list. The person approves it on a card.',  # noqa: E501
        words=("capacity", "one per person", "limit seats", "सीटें", "जागा", "seats"),
    )
    monkeypatch.setitem(tc.CATALOGUE, spec.name, spec)
    return spec


def test_search_finds_by_words_in_any_language(extra_tool):
    permitted = ["read_bot", "set_list_rule"]
    assert tc.search("only 20 seats per workshop", permitted) == ["set_list_rule"]
    assert tc.search("कार्यशाळेत २० जागा", permitted) == ["set_list_rule"]
    assert tc.search("har workshop mein 20 seats", permitted) == ["set_list_rule"]


def test_search_never_widens_permissions(extra_tool):
    assert tc.search("20 seats", ["read_bot"]) == []


def test_search_skips_core_and_already_offered(extra_tool):
    assert tc.search("settings greeting", tc.core_tools()) == []
    assert tc.search("seats", ["set_list_rule"], exclude=["set_list_rule"]) == []


def test_search_empty_query():
    assert tc.search("  ", tc.core_tools()) == []


def test_plan_schema_names_only_offered_tools():
    schema = plan_schema(["read_bot", "set_field"])
    assert schema(action="call", tool="set_field").tool == "set_field"
    with pytest.raises(ValidationError):
        schema(action="call", tool="publish")
    assert plan_schema(None) is PlanAction
    # Strict structured output takes the narrowed form too.
    from app.core.llm.strict_schema import strict_json_schema, strict_problems

    assert not strict_problems(strict_json_schema(schema.model_json_schema()))
    assert plan_schema(["set_field", "read_bot"]) is schema


def test_core_tools_are_described_in_the_prompt():
    from pathlib import Path

    text = (
        Path(__file__).resolve().parents[3] / "app/prompts/copilot_graph/plan.txt"
    ).read_text()
    for name in tc.core_tools():
        assert f"- {name} " in text, name


@pytest.mark.asyncio
async def test_search_tools_step_offers_what_it_found(extra_tool, monkeypatch):
    seen: Dict[str, Any] = {}

    from tests.core.copilot_graph import test_understand as tu

    async def context(self):
        return {
            "bot": {"live": False},
            "actor": {"role": "owner"},
            "tools": ["read_bot", "set_field", "set_list_rule"],
        }

    monkeypatch.setattr(tu.LookingGateway, "context", context)
    original = tu.Script.plan

    async def plan(self, inputs):
        seen.setdefault("offered", []).append(inputs.get("_offered"))
        seen.setdefault("more", []).append(inputs.get("more_tools"))
        return await original(self, inputs)

    monkeypatch.setattr(tu.Script, "plan", plan)
    be = FakeBe({"introduction": "Hi"})
    state, _ = await run(
        be,
        "Hello there",
        [
            {"action": "call", "tool": "search_tools", "args": {"query": "seats"}},
            {"action": "done_planning"},
        ],
    )
    assert "set_list_rule" not in seen["offered"][0]
    assert seen["more"][0] == "none"
    assert "set_list_rule" in seen["offered"][1]
    assert "set_list_rule" in seen["more"][1]


@pytest.mark.asyncio
async def test_the_message_seeds_the_search(extra_tool, monkeypatch):
    seen: Dict[str, Any] = {}
    from tests.core.copilot_graph import test_understand as tu

    async def context(self):
        return {
            "bot": {"live": False},
            "actor": {"role": "owner"},
            "tools": ["read_bot", "set_list_rule"],
        }

    monkeypatch.setattr(tu.LookingGateway, "context", context)

    async def plan(self, inputs):
        seen["offered"] = inputs.get("_offered")
        return PlanAction(action="done_planning")

    monkeypatch.setattr(tu.Script, "plan", plan)
    await run(FakeBe({"introduction": "Hi"}), "Only 20 seats per workshop", [])
    assert "set_list_rule" in seen["offered"]
