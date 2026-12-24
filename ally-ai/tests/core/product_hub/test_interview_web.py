"""Product Hub chunk 10o: the deep pass's capped web search, and how the pages a search
returned are read from Gemini's grounding metadata. No network: `research` is faked."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

import pytest

from app.core.agent_parts.researcher import ResearchOutcome, web_results_of
from app.core.product_hub import interview as iv
from app.core.product_hub.schemas import InterviewRunRequest
from app.core.strategy_agent.schemas import RoleSpec


def role(model: str = "gemini-2.5-flash") -> RoleSpec:
    return RoleSpec(
        task_id="t",
        prompt_code="p",
        system="sys",
        schema_name="submit_findings",
        answer_schema={"type": "object", "properties": {"outsideFacts": {}}},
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
        if tool == "hub_plan_web_search":
            return {"ok": True, "facts": body["facts"][:2]}
        if tool == "hub_interview_context":
            return {"ok": True, **CTX}
        return {"ok": True}


FACT = {"criterionKey": "k", "fact": "prices of similar tools", "about": "prices"}


CTX = {
    "idea": {"title": "Vendor STT"},
    "criteria": [{"key": "k", "label": "L", "check": "C"}],
}


def test_web_results_come_from_the_grounding_metadata_not_the_model_words():
    meta = {
        "grounding_chunks": [
            {"web": {"uri": "https://a.example/prices", "title": "a.example"}},
            {"web": {"uri": "javascript:x", "title": "x"}},
            {"web": {"uri": "https://b.example/", "title": ""}},
        ],
        "grounding_supports": [
            {
                "segment": {"text": "Plan B costs $20 a month."},
                "grounding_chunk_indices": [0, 1],
            }
        ],
    }
    # The REST spelling reads the same.
    camel = {
        "groundingChunks": [
            {"web": {"uri": "https://a.example/prices", "title": "a.example"}}
        ]
    }
    out = web_results_of([meta, camel, {}])
    assert out == [
        {
            "url": "https://a.example/prices",
            "title": "a.example",
            "text": "Plan B costs $20 a month.",
        },
        {"url": "https://b.example/", "title": "https://b.example/", "text": ""},
    ]


@pytest.mark.asyncio
async def test_no_web_role_means_no_web_search(monkeypatch):
    called = []

    async def fake(**kw):
        called.append(kw)
        return ResearchOutcome("ok")

    monkeypatch.setattr(iv, "research", fake)
    ctx = iv.InterviewContext(request(web=False), guard=None, gateway=Gateway())

    class Runtime:
        context = ctx

    assert await iv.web_node({"outside_facts": [FACT]}, Runtime()) == {}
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
    out = await iv._web_research(ctx, [FACT])
    # One search per fact ally-be let through, never more than the cap.
    assert seen["web_searches"] == 1
    assert seen["brief"].questions == ["[k] prices of similar tools"]
    assert "outsideFacts" not in seen["submit"].input_schema["properties"]
    assert seen["tools"] == [] and seen["call_tool"] is None
    assert "Outside facts only." in seen["brief"].context
    assert [c["tool"] for c in gw.calls] == [
        "hub_plan_web_search",
        "hub_interview_context",
        "hub_record_web_results",
        "hub_record_research",
    ]
    assert gw.calls[2]["call_id"] == "run-1:web:seen"
    assert gw.calls[3]["call_id"] == "run-1:research:web"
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
    out = await iv._web_research(ctx, [FACT])
    assert "hub_record_research" not in [c["tool"] for c in gw.calls]
    assert out["recorded"] == 0


@pytest.mark.asyncio
async def test_no_outside_fact_named_means_no_search(monkeypatch):
    async def fake(**kw):
        raise AssertionError("nothing to search for")

    monkeypatch.setattr(iv, "research", fake)
    gw = Gateway()
    ctx = iv.InterviewContext(request(web=True), guard=None, gateway=gw)
    out = await iv._web_research(ctx, [])
    # ally-be is still told, so the page can say no search was needed.
    assert [c["tool"] for c in gw.calls] == ["hub_plan_web_search"]
    assert out["step"]["status"] == "skipped" and out["recorded"] == 0


@pytest.mark.asyncio
async def test_record_findings_carries_what_ally_be_dropped_and_why():
    """Prod 12-10: research sent findings and recorded none, and the step log
    said only `recorded: 0`. It now says what was sent, dropped and why."""

    class Dropping(Gateway):
        async def call(self, tool, body, call_id=None):
            self.calls.append({"tool": tool, "body": body, "call_id": call_id})
            return {
                "ok": True,
                "recorded": [],
                "dropped": 1,
                "droppedReasons": [
                    {
                        "criterionKey": "k",
                        "sourceLabel": "Analytics: language quality",
                        "reason": "source_not_returned",
                    }
                ],
            }

    ctx = iv.InterviewContext(request(web=False), guard=None, gateway=Dropping())
    out = await iv._record_findings(
        ctx,
        {"findings": [{"criterionKey": "k", "text": "t", "sourceLabel": "x"}]},
        "run-1:research",
    )
    assert out["sent"] == 1 and out["recorded"] == [] and out["dropped"] == 1
    assert out["droppedReasons"][0]["reason"] == "source_not_returned"


@pytest.mark.asyncio
async def test_research_leaves_part_of_the_cap_for_the_question(monkeypatch):
    """12-23, live: 2 of 6 interviews spent the cap on research and asked nothing."""

    class Guard:
        cap_usd = 0.3

    guard = Guard()
    seen: List[float] = []

    async def spent(ctx):
        seen.append(ctx.guard.cap_usd)
        return {"steps": [], "findings": 0}

    monkeypatch.setattr(iv, "_research_all", spent)

    class Runtime:
        context = iv.InterviewContext(request(web=True), guard=guard, gateway=Gateway())

    out = await iv.research_node({}, Runtime())
    assert seen == [pytest.approx(0.225)]
    assert guard.cap_usd == 0.3
    assert "status" not in out
