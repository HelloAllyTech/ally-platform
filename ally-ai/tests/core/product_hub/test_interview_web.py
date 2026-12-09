"""Product Hub chunk 10o: the deep pass's capped web search, and how the pages a search
returned are read from the provider's own blocks. No network: `research` is faked."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, Dict, List, Optional

import pytest

from app.core.agent_parts.researcher import ResearchOutcome, web_results_of
from app.core.product_hub import interview as iv
from app.core.product_hub.schemas import InterviewRunRequest
from app.core.strategy_agent.schemas import RoleSpec


def role(model: str = "claude-haiku-5-5") -> RoleSpec:
    return RoleSpec(
        task_id="t",
        prompt_code="p",
        system="sys",
        schema_name="submit_findings",
        answer_schema={"type": "object", "properties": {}},
        model=model,
        max_tokens=1000,
    )


def request(web: bool) -> InterviewRunRequest:
    roles = {"researcher": role("gpt-4.1-mini")}
    settings: Dict[str, Any] = {}
    if web:
        roles["web_researcher"] = role()
        settings = {
            "web_searches": 3,
            "web_search_usd": 0.01,
            "web_note": "Outside facts only.",
        }
    return InterviewRunRequest(
        run_id="run-1",
        **{"pass": "deep"},
        gateway_url="http://x",
        token="t",
        cap_usd=0.3,
        prices={},
        roles=roles,
        research_tools=[],
        settings=settings,
    )


class Gateway:
    def __init__(self) -> None:
        self.calls: List[Dict[str, Any]] = []

    async def call(
        self, tool: str, body: Dict[str, Any], call_id: Optional[str] = None
    ) -> Dict[str, Any]:
        self.calls.append({"tool": tool, "body": body, "call_id": call_id})
        if tool == "hub_record_research":
            return {"ok": True, "recorded": ["run-1:0"]}
        return {"ok": True}


CTX = {
    "idea": {"title": "Vendor STT"},
    "criteria": [{"key": "k", "label": "L", "check": "C"}],
}


def test_web_results_come_from_the_search_blocks_not_the_model_words():
    msg = SimpleNamespace(
        content=[
            {
                "type": "web_search_tool_result",
                "content": [
                    {
                        "type": "web_search_result",
                        "url": "https://a.example/prices",
                        "title": "Prices",
                    },
                    {"type": "web_search_result", "url": "javascript:x", "title": "x"},
                ],
            },
            {
                "type": "text",
                "text": "The model says anything here.",
                "citations": [
                    {
                        "type": "web_search_result_location",
                        "url": "https://a.example/prices",
                        "title": "Prices",
                        "cited_text": "Plan B costs $20 a month.",
                    }
                ],
            },
        ]
    )
    out = web_results_of([msg, SimpleNamespace(content="plain text")])
    assert out == [
        {
            "url": "https://a.example/prices",
            "title": "Prices",
            "text": "Plan B costs $20 a month.",
        }
    ]


@pytest.mark.asyncio
async def test_no_web_role_means_no_web_search(monkeypatch):
    called = []

    async def fake(**kw):
        called.append(kw)
        return ResearchOutcome("ok")

    monkeypatch.setattr(iv, "research", fake)
    ctx = iv.InterviewContext(request(web=False), guard=None, gateway=Gateway())
    assert await iv._web_research(ctx, CTX, ["k"]) is None
    assert called == []


@pytest.mark.asyncio
async def test_pages_are_recorded_before_findings_and_searches_are_capped(monkeypatch):
    seen: Dict[str, Any] = {}

    async def fake(**kw):
        seen.update(kw)
        return ResearchOutcome(
            "ok",
            submission={
                "findings": [
                    {"criterionKey": "k", "text": "t", "sourceLabel": "Prices"}
                ]
            },
            web_results=[
                {"url": "https://a.example/prices", "title": "Prices", "text": "x"}
            ],
        )

    monkeypatch.setattr(iv, "research", fake)
    gw = Gateway()
    ctx = iv.InterviewContext(request(web=True), guard=None, gateway=gw)
    out = await iv._web_research(ctx, CTX, ["k"])
    assert seen["web_searches"] == 3
    assert seen["tools"] == [] and seen["call_tool"] is None
    assert "Outside facts only." in seen["brief"].context
    assert [c["tool"] for c in gw.calls] == [
        "hub_record_web_results",
        "hub_record_research",
    ]
    assert gw.calls[0]["call_id"] == "run-1:web:seen"
    assert gw.calls[1]["call_id"] == "run-1:research:web"
    assert out["recorded"] == 1 and out["step"]["name"] == "web_research"


@pytest.mark.asyncio
async def test_a_search_that_returned_no_pages_records_nothing(monkeypatch):
    async def fake(**kw):
        return ResearchOutcome(
            "ok",
            submission={
                "findings": [{"criterionKey": "k", "text": "t", "sourceLabel": "x"}]
            },
        )

    monkeypatch.setattr(iv, "research", fake)
    gw = Gateway()
    ctx = iv.InterviewContext(request(web=True), guard=None, gateway=gw)
    out = await iv._web_research(ctx, CTX, ["k"])
    assert gw.calls == []
    assert out["recorded"] == 0
