"""The Strategy Agent's fast pass on LangGraph (chunk 15): run guard, graph,
resume, gateway client. No real model or network: a scripted chat model and the
eval harness's fake gateway (or an httpx mock)."""

from __future__ import annotations

import json
import math
from typing import Any, Dict, List, Optional
from unittest.mock import patch

import httpx
import pytest
from langchain_core.messages import AIMessage
from langchain_core.runnables import RunnableLambda
from langgraph.checkpoint.memory import InMemorySaver

from app.core.debrief_graph.circuit import (
    is_model_circuit_open,
    record_model_failure,
    reset_model_circuits,
)
from app.core.strategy_agent.fast_pass import build_fast_pass_graph
from app.core.strategy_agent.gateway import (
    GatewayError,
    HttpStrategyGateway,
    bound_result,
)
from app.core.strategy_agent.guard import (
    RunGuard,
    actual_call_usd,
    estimate_call_max_usd,
)
from app.core.strategy_agent.runner import run_strategy
from app.core.strategy_agent.schemas import (
    FastPassInputs,
    ModelPrice,
    RoleSpec,
    StrategyRunRequest,
)
from app.core.strategy_eval.fixtures import load_fixture
from app.core.strategy_eval.gateway import FakeGateway
from app.core.strategy_eval.graph_agent import INTERPRETER_SCHEMA

PRICES = {
    "gpt-4.1-mini": ModelPrice(input_per_m=0.4, output_per_m=1.6, cache_read_per_m=0.1),
    "gemini-2.5-flash": ModelPrice(input_per_m=0.3, output_per_m=2.5),
}
USAGE = {"input_tokens": 3000, "output_tokens": 400, "total_tokens": 3400}


class ScriptedModel:
    """Answers each structured call with the next scripted item: a dict (parsed),
    None (unreadable) or an Exception (the provider failed)."""

    def __init__(self, name: str, script: List[Any]) -> None:
        self.name = name
        self.script = list(script)
        self.calls: List[Any] = []

    def with_structured_output(self, schema: Dict[str, Any], include_raw: bool = False):
        assert include_raw and schema["title"] == "submit_interpretation"

        async def answer(messages: Any) -> Dict[str, Any]:
            self.calls.append(messages)
            item = self.script.pop(0) if self.script else None
            if isinstance(item, Exception):
                raise item
            raw = AIMessage(
                content="",
                usage_metadata=USAGE,
                response_metadata={"model_name": f"{self.name}-2025-04-14"},
            )
            return {"raw": raw, "parsed": item, "parsing_error": None}

        return RunnableLambda(answer)


def factory(models: Dict[str, ScriptedModel]):
    return lambda name, max_tokens: models.get(name)


def role(model: str = "gpt-4.1-mini", backup: Optional[str] = None) -> RoleSpec:
    schema = json.loads(INTERPRETER_SCHEMA.read_text())
    return RoleSpec(
        task_id="strategy-agent-interpreter",
        prompt_code="strategy_agent_interpreter",
        system="You are the interpreter.",
        schema_name=schema["name"],
        answer_schema=schema["input_schema"],
        model=model,
        backup_model=backup,
    )


@pytest.fixture(autouse=True)
def _circuits():
    reset_model_circuits()
    yield
    reset_model_circuits()


@pytest.fixture
def usage():
    with patch("app.core.strategy_agent.guard.emit_llm_usage") as emit:
        yield emit


def world():
    """A fake gateway with one benched card, one answered card and its answer."""
    gw = FakeGateway(load_fixture("kestrel-peer"), run_id="r")
    gw._t_propose_questions(
        {
            "questions": [
                {
                    "question": "Which buyers come first?",
                    "why": "It decides where to play.",
                    "affects": ["where_to_play"],
                    "format": "single_choice",
                    "options": [{"label": "Helplines"}, {"label": "Universities"}],
                },
                {
                    "question": "Should we sell to hospitals?",
                    "why": "Premise for a segment.",
                    "affects": ["where_to_play"],
                    "format": "single_choice",
                    "options": [{"label": "Yes"}, {"label": "No"}],
                },
            ]
        }
    )
    card = gw.take(gw.bench[0]["questionId"])
    answer_id = gw.record_answer(
        card, {"kind": "answer", "choice": {"optionIds": ["o1"]}}
    )
    gw.batch_answer_ids = [answer_id]
    gw.batch_question_ids = [c["questionId"] for c in gw.bench]
    return gw, answer_id


class Gw:
    """The fake gateway under the runner's interface, failing on demand."""

    def __init__(self, inner: FakeGateway, fail_on: Optional[str] = None) -> None:
        self.inner = inner
        self.fail_on = fail_on
        self.calls: List[tuple] = []

    async def call(self, tool, body, call_id=None):
        self.calls.append((tool, call_id))
        if tool == self.fail_on:
            self.fail_on = None
            raise GatewayError(tool, 400, "bad request")
        return await self.inner.call(tool, body)

    async def aclose(self):
        return None


def interpretation(answer_id: str, stale: str) -> Dict[str, Any]:
    return {
        "changes": [
            {
                "op": "add",
                "sectionKey": "where_to_play",
                "statement": "Helplines are the first buyers.",
                "status": "decided",
                "confidence": 0.8,
                "addSources": {"answerIds": [answer_id]},
                "reason": "The owner picked helplines.",
            }
        ],
        "changeSummary": [
            {"sectionKey": "where_to_play", "summary": "Helplines first."}
        ],
        "supersede": [
            {"questionId": stale, "reason": "Hospitals were ruled out."},
            {"questionId": "not-shown", "reason": "ignored"},
        ],
        "followUps": [],
    }


def request(answer_ids, question_ids, cap=1.0, r=None, run_id="run-1"):
    return StrategyRunRequest(
        run_id=run_id,
        kind="fast",
        gateway_url="http://be/api/v1/internal/agent-gateway",
        token="t",
        cap_usd=cap,
        prices=PRICES,
        roles={"interpreter": r or role()},
        fast=FastPassInputs(
            user="<answers>...</answers>",
            answer_ids=answer_ids,
            question_ids=question_ids,
        ),
    )


# ------------------------------------------------------------------ run guard


def test_estimates_and_costs_match_ally_be_formulas():
    # ally-be estimateCallMaxUsd: ceil(chars/3)+800 input tokens, maxTokens output.
    assert estimate_call_max_usd("gpt-4.1-mini", 3000, 6000, PRICES) == round(
        1800 / 1e6 * 0.4 + 6000 / 1e6 * 1.6, 4
    )
    # actualCallUsd: cached tokens at the cache-read rate, out of the full-rate count.
    assert actual_call_usd("gpt-4.1-mini", 3000, 400, 1000, PRICES) == round(
        2000 / 1e6 * 0.4 + 1000 / 1e6 * 0.1 + 400 / 1e6 * 1.6, 4
    )
    assert math.isinf(estimate_call_max_usd("unpriced", 10, 10, PRICES))


@pytest.mark.asyncio
async def test_guard_stops_before_a_call_the_cap_cannot_take(usage):
    model = ScriptedModel("gpt-4.1-mini", [{"changes": []}])
    guard = RunGuard("r", 0.001, PRICES, factory({"gpt-4.1-mini": model}))
    res = await guard.structured("interpreter", role(), "x" * 3000)
    assert res.status == "budget" and model.calls == [] and not usage.called


@pytest.mark.asyncio
async def test_guard_falls_back_to_the_backup_and_trips_the_breaker(usage):
    primary = ScriptedModel("gpt-4.1-mini", [RuntimeError("down")] * 6)
    backup = ScriptedModel("gemini-2.5-flash", [{"changes": []}] * 6)
    models = factory({"gpt-4.1-mini": primary, "gemini-2.5-flash": backup})
    guard = RunGuard("r", 5.0, PRICES, models)
    for _ in range(5):
        res = await guard.structured(
            "interpreter", role(backup="gemini-2.5-flash"), "hi"
        )
        assert res.status == "ok" and res.model == "gemini-2.5-flash"
    assert is_model_circuit_open("gpt-4.1-mini")
    # Open breaker: the backup goes first, the primary isn't tried.
    tried = len(primary.calls)
    await guard.structured("interpreter", role(backup="gemini-2.5-flash"), "hi")
    assert len(primary.calls) == tried
    row = usage.call_args
    assert row.args[1] == "gemini-2.5-flash" and row.args[2] == "strategy_agent"
    assert row.kwargs["metadata"] == {
        "feature": "strategy-agent",
        "aiTaskId": "strategy-agent-interpreter",
        "promptCode": "strategy_agent_interpreter",
        "runId": "r",
        "role": "interpreter",
        "engine": "ai",
    }


@pytest.mark.asyncio
async def test_guard_gives_one_repair_turn(usage):
    model = ScriptedModel("gpt-4.1-mini", [None, {"changes": []}])
    guard = RunGuard("r", 1.0, PRICES, factory({"gpt-4.1-mini": model}))
    res = await guard.structured("interpreter", role(), "hi")
    assert res.status == "ok" and len(model.calls) == 2
    assert "Fix this" in model.calls[1][-1].content
    # Both calls are paid and recorded.
    assert usage.call_count == 2
    assert res.cost_usd == pytest.approx(
        2 * actual_call_usd("gpt-4.1-mini", 3000, 400, 0, PRICES)
    )
    bad = ScriptedModel("gpt-4.1-mini", [None, None])
    res = await RunGuard("r", 1.0, PRICES, factory({"gpt-4.1-mini": bad})).structured(
        "interpreter", role(), "hi"
    )
    assert res.status == "failed" and "Unusable" in res.error


@pytest.mark.asyncio
async def test_guard_refuses_a_model_with_no_price(usage):
    res = await RunGuard("r", 1.0, PRICES, factory({})).structured(
        "interpreter", role(model="mystery-model"), "hi"
    )
    assert res.status == "failed"


# ------------------------------------------------------------------ the graph


@pytest.mark.asyncio
async def test_fast_pass_applies_retires_and_publishes(usage):
    gw, answer_id = world()
    stale = gw.bench[0]["questionId"]
    model = ScriptedModel("gpt-4.1-mini", [interpretation(answer_id, stale)])
    gateway = Gw(gw)
    out = await run_strategy(
        build_fast_pass_graph(InMemorySaver()),
        request([answer_id], gw.batch_question_ids),
        gateway=gateway,
        models_factory=factory({"gpt-4.1-mini": model}),
    )
    assert out["status"] == "finished", out
    [element] = gw.elements.values()
    assert element["status"] == "decided"
    assert element["sources"]["answerIds"] == [answer_id]
    assert gw.bench == []  # the stale card was retired
    assert len(gw.versions) == 1
    assert [s["name"] for s in out["steps"]] == [
        "interpret",
        "apply",
        "retire",
        "publish",
    ]
    assert out["estimated_cost_usd"] == actual_call_usd(
        "gpt-4.1-mini", 3000, 400, 0, PRICES
    )
    assert [t for t, _ in gateway.calls] == [
        "apply_answer_changes",
        "supersede_questions",
        "publish_version",
    ]
    assert all(cid and cid.startswith("run-1:") for _, cid in gateway.calls)


@pytest.mark.asyncio
async def test_a_skip_only_batch_calls_no_model(usage):
    gw, _ = world()
    model = ScriptedModel("gpt-4.1-mini", [])
    out = await run_strategy(
        build_fast_pass_graph(InMemorySaver()),
        request([], gw.batch_question_ids),
        gateway=Gw(gw),
        models_factory=factory({"gpt-4.1-mini": model}),
    )
    assert out["status"] == "finished" and model.calls == [] and not usage.called


@pytest.mark.asyncio
async def test_budget_spent_writes_nothing(usage):
    gw, answer_id = world()
    gateway = Gw(gw)
    out = await run_strategy(
        build_fast_pass_graph(InMemorySaver()),
        request([answer_id], [], cap=0.0001),
        gateway=gateway,
        models_factory=factory({"gpt-4.1-mini": ScriptedModel("gpt-4.1-mini", [{}])}),
    )
    assert out["status"] == "budget_spent" and gateway.calls == []


@pytest.mark.asyncio
async def test_a_killed_run_resumes_without_paying_twice(usage):
    gw, answer_id = world()
    stale = gw.bench[0]["questionId"]
    model = ScriptedModel("gpt-4.1-mini", [interpretation(answer_id, stale)])
    graph = build_fast_pass_graph(InMemorySaver())
    models = factory({"gpt-4.1-mini": model})
    # The publish call dies (not a transient error, so no RetryPolicy retry).
    first = await run_strategy(
        graph,
        request([answer_id], gw.batch_question_ids),
        gateway=Gw(gw, fail_on="publish_version"),
        models_factory=models,
    )
    assert first["status"] == "failed" and gw.versions == []
    gateway = Gw(gw)
    second = await run_strategy(
        graph,
        request([answer_id], gw.batch_question_ids),
        gateway=gateway,
        models_factory=models,
    )
    assert second["status"] == "finished" and second["resumed"] is True
    assert len(model.calls) == 1  # the interpreter ran once
    assert usage.call_count == 1
    assert [t for t, _ in gateway.calls] == ["publish_version"]
    assert len(gw.elements) == 1 and len(gw.versions) == 1
    # Its cost is reported once, with the run that completes.
    assert second["estimated_cost_usd"] == first["estimated_cost_usd"]
    # A finished run answers its stored result and does nothing.
    third = await run_strategy(
        graph,
        request([answer_id], gw.batch_question_ids),
        gateway=Gw(gw),
        models_factory=models,
    )
    assert third["status"] == "finished" and len(model.calls) == 1


@pytest.mark.asyncio
async def test_transient_gateway_errors_are_retried_with_the_same_call_id(usage):
    gw, answer_id = world()
    model = ScriptedModel("gpt-4.1-mini", [interpretation(answer_id, "x")])

    class Flaky(Gw):
        failed = False

        async def call(self, tool, body, call_id=None):
            if tool == "apply_answer_changes" and not self.failed:
                self.failed = True
                self.calls.append((tool, call_id))
                raise GatewayError(tool, 503, "busy")
            return await super().call(tool, body, call_id)

    gateway = Flaky(gw)
    out = await run_strategy(
        build_fast_pass_graph(InMemorySaver()),
        request([answer_id], []),
        gateway=gateway,
        models_factory=factory({"gpt-4.1-mini": model}),
    )
    assert out["status"] == "finished"
    applies = [c for t, c in gateway.calls if t == "apply_answer_changes"]
    assert applies == ["run-1:apply", "run-1:apply"]


@pytest.mark.asyncio
async def test_follow_ups_go_to_the_bench(usage):
    gw, answer_id = world()
    value = interpretation(answer_id, "none")
    value["followUps"] = [
        {
            "text": "Which helpline size first?",
            "why": "Narrows the first buyer.",
            "affects": ["where_to_play"],
            "format": "single_choice",
            "options": [{"id": "a", "label": "Small"}, {"id": "b", "label": "Large"}],
            "origin": {"kind": "not_sure_followup"},
        }
    ] * 3
    before = len(gw.bench)
    out = await run_strategy(
        build_fast_pass_graph(InMemorySaver()),
        request([answer_id], []),
        gateway=Gw(gw),
        models_factory=factory(
            {"gpt-4.1-mini": ScriptedModel("gpt-4.1-mini", [value])}
        ),
    )
    assert out["status"] == "finished"
    assert len(gw.bench) == before + 2  # at most two


# ------------------------------------------------------------------ gateway client


@pytest.mark.asyncio
async def test_http_gateway_sends_the_token_and_call_id():
    seen: Dict[str, Any] = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen["auth"] = req.headers.get("authorization")
        seen["call"] = req.headers.get("x-agent-call-id")
        seen["path"] = req.url.path
        return httpx.Response(200, json={"ok": True})

    gw = HttpStrategyGateway("http://be/api/v1/internal/agent-gateway/", "tok")
    gw._client = httpx.AsyncClient(
        base_url="http://be/api/v1/internal/agent-gateway",
        headers={"Authorization": "Bearer tok"},
        transport=httpx.MockTransport(handler),
    )
    assert await gw.call("apply_answer_changes", {}, call_id="r:apply") == {"ok": True}
    assert seen == {
        "auth": "Bearer tok",
        "call": "r:apply",
        "path": "/api/v1/internal/agent-gateway/tools/apply_answer_changes",
    }
    await gw.aclose()


def test_tool_results_are_bounded():
    small = {"ok": True}
    assert bound_result(small) == small
    big = bound_result({"text": "x" * 20_000}, limit=100)
    assert big["truncated"] is True and len(big["text"]) == 100


def test_breaker_helper_reexport_is_debriefs():
    record_model_failure("m", at=0)
    assert not is_model_circuit_open("m", at=1)
