"""The Hub agent (chunk 10c): reads through the gateway, ends with one cited answer."""

from __future__ import annotations

from typing import Any, Dict, List

import pytest

from app.core.debrief_graph.circuit import reset_model_circuits
from app.core.product_hub.hub_agent import (
    answer_graph,
    build_hub_agent_graph,
    clean_answer,
)
from app.core.product_hub.hub_agent_runner import run_hub_agent
from app.core.product_hub.schemas import HubAgentRunRequest
from app.core.strategy_agent.schemas import ModelPrice, RoleSpec, ToolDef

from ..agent_parts.fakes import chat, tool_call

PRICES = {"gpt-4o-mini": ModelPrice(input_per_m=0.15, output_per_m=0.6)}


@pytest.fixture(autouse=True)
def _usage(monkeypatch):
    reset_model_circuits()
    rows: List[Dict[str, Any]] = []
    monkeypatch.setattr(
        "app.core.strategy_agent.guard.emit_llm_usage",
        lambda provider, model, task, tokens, **k: rows.append(
            {"model": model, "task": task}
        ),
    )
    return rows


class FakeGateway:
    def __init__(self, answers: Dict[str, Any]):
        self.answers = answers
        self.calls: List[Any] = []

    async def call(self, name: str, args: Dict[str, Any]) -> Dict[str, Any]:
        self.calls.append((name, args))
        return self.answers.get(name, {"ok": True})

    async def aclose(self) -> None:
        pass


def request(mode="answer", cap=1.0) -> HubAgentRunRequest:
    return HubAgentRunRequest(
        run_id="run-1",
        mode=mode,
        words="do we already have something for offline mode?",
        gateway_url="http://be",
        token="t",
        cap_usd=cap,
        prices=PRICES,
        role=RoleSpec(
            task_id="product-hub-agent",
            prompt_code="product_hub_agent_answer",
            system="sys",
            schema_name="submit_answer",
            answer_schema={"type": "object", "properties": {}},
            model="gpt-4o-mini",
            max_tokens=800,
        ),
        tools=[ToolDef(name="hub_search", description="search", input_schema={})],
    )


async def run(gw, model, req=None):
    return await run_hub_agent(
        build_hub_agent_graph(),
        req or request(),
        gateway=gw,
        models_factory=lambda n, t: {"gpt-4o-mini": model}.get(n),
    )


@pytest.mark.asyncio
async def test_reads_then_answers_with_refs(_usage):
    gw = FakeGateway({"hub_search": {"hits": [{"ref": "opportunity:OPP-0001"}]}})
    model = chat(
        "gpt-4o-mini",
        script=[
            tool_call("hub_search", {"query": "offline"}),
            tool_call(
                "submit_answer",
                {"text": "Yes: OPP-0001.", "refs": ["opportunity:OPP-0001"]},
                1,
            ),
        ],
    )
    out = await run(gw, model)
    assert out["status"] == "finished"
    assert out["answer"] == {"text": "Yes: OPP-0001.", "refs": ["opportunity:OPP-0001"]}
    assert gw.calls == [("hub_search", {"query": "offline"})]
    # Every step must be a tool call, so a text reply cannot end the run unanswered.
    assert model.tool_choices and set(model.tool_choices) <= {"any", "submit_answer"}
    assert out["estimated_cost_usd"] > 0
    assert {r["task"] for r in _usage} == {"product_hub_agent"}


@pytest.mark.asyncio
async def test_no_budget_means_no_model_call():
    model = chat("gpt-4o-mini", script=[])
    out = await run(FakeGateway({}), model, request(cap=0.0))
    assert out["status"] == "budget_spent" and not model.seen


@pytest.mark.asyncio
async def test_a_blank_answer_fails_the_run():
    model = chat(
        "gpt-4o-mini", script=[tool_call("submit_answer", {"text": " ", "refs": []})]
    )
    out = await run(FakeGateway({}), model)
    assert out["status"] == "failed" and out["answer"] is None


@pytest.mark.asyncio
async def test_home_answers_on_the_shared_answer_graph(_usage):
    """13g G5: Home calls the one answer graph the generator's researcher runs, with
    Home's job: its tools, `submit_answer`, an answer cleaned to text and refs."""
    from app.api.v1.endpoints import product_hub as endpoint
    from app.core.product_hub.generator import researcher

    assert answer_graph() is answer_graph()
    assert researcher.answer_graph is answer_graph
    assert endpoint.answer_graph is answer_graph
    gw = FakeGateway({"hub_search": {"hits": [{"ref": "opportunity:OPP-0002"}]}})
    model = chat(
        "gpt-4o-mini",
        script=[
            tool_call("hub_search", {"query": "offline"}),
            tool_call(
                "submit_answer",
                {"text": "Yes: OPP-0002.", "refs": ["opportunity:OPP-0002", 7]},
                1,
            ),
        ],
    )
    out = await run_hub_agent(
        answer_graph(),
        request(),
        gateway=gw,
        models_factory=lambda n, t: {"gpt-4o-mini": model}.get(n),
    )
    assert out["status"] == "finished"
    assert out["answer"] == {"text": "Yes: OPP-0002.", "refs": ["opportunity:OPP-0002"]}
    assert gw.calls == [("hub_search", {"query": "offline"})]
    assert [s["name"] for s in out["steps"]] == ["answer"]
    assert {r["task"] for r in _usage} == {"product_hub_agent"}


def test_clean_answer_keeps_only_string_refs():
    assert clean_answer({"text": "a", "refs": ["x", 3, None]}) == {
        "text": "a",
        "refs": ["x"],
    }
    assert clean_answer(None) is None
